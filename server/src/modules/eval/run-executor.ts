import { reviewPullRequest } from '@devdigest/reviewer-core';
import type { EvalResultFinding } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { skillBlock } from '../reviews/public.js';
import { EVAL_MAX_DIFF_TOKENS, type EvalCaseErrorCode } from './constants.js';
import { aggregateRun, scoreCase } from './scoring.js';
import { EvalRepository } from './repository.js';
import type { AggregateCaseInput, CaseSnapshot } from './types.js';

/** Minimal logger surface (ids, counts, durations only: NFR-7). */
export interface EvalLog {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
}

function classifyError(err: unknown): EvalCaseErrorCode {
  const e = err as { name?: string; message?: string };
  if (e?.name === 'TimeoutError' || /timed? ?out/i.test(e?.message ?? '')) return 'llm_timeout';
  if (/not valid JSON|schema|validation|zod|structured/i.test(e?.message ?? '')) {
    return 'structured_output_invalid';
  }
  return 'review_failed';
}

/**
 * Runs an eval run's cases through reviewPullRequest using ONLY the persisted
 * config + case snapshots (AC-28). No repo map, callers, specs, intent or
 * memory (AC-29/30); no review-pipeline table writes (AC-31).
 */
export class EvalRunExecutor {
  constructor(
    private container: Container,
    private repo: EvalRepository = new EvalRepository(container.db),
  ) {}

  async execute(runId: string, workspaceId: string, log: EvalLog): Promise<void> {
    const loaded = await this.repo.getRun(workspaceId, runId);
    if (!loaded) return;
    const { run } = loaded;
    const cfg = run.configSnapshot;
    const pending = await this.repo.pendingResults(runId);
    const llm = await this.container.llm(cfg.provider as 'openai' | 'anthropic' | 'openrouter');
    const skills = cfg.skills.map((s) => skillBlock(s.name, s.body));
    const startedAt = Date.now();
    const done: AggregateCaseInput[] = [];

    for (const [caseIndex, row] of pending.entries()) {
      const snap = row.caseSnapshot as CaseSnapshot;
      const t0 = Date.now();
      let findings: EvalResultFinding[] = [];
      let dropped = 0;
      let costUsd: number | null = null;
      let error: EvalCaseErrorCode | null = null;

      try {
        const diff = parseUnifiedDiff(snap.input_diff);
        if (this.container.tokenizer.count(diff.raw) > EVAL_MAX_DIFF_TOKENS) {
          error = 'diff_too_large';
        } else {
          const out = await reviewPullRequest({
            systemPrompt: cfg.system_prompt,
            model: cfg.model,
            diff,
            llm,
            strategy: cfg.strategy,
            ...(skills.length ? { skills } : {}),
          });
          findings = out.review.findings.map((f) => ({
            file: f.file,
            start_line: f.start_line,
            end_line: f.end_line,
            severity: String(f.severity),
            title: f.title,
          }));
          dropped = out.dropped.length;
          costUsd = out.costUsd;
        }
      } catch (err) {
        error = classifyError(err);
      }

      const score = scoreCase({
        kind: snap.kind,
        expectations: snap.expectations,
        findings,
        dropped,
        error,
      });
      const durationMs = Date.now() - t0;
      await this.repo.saveCaseResult(row.id, {
        status: error ? 'error' : 'done',
        pass: score.pass,
        error,
        result: score,
        durationMs,
        costUsd: error ? null : costUsd,
        finishedAt: new Date(),
      });
      done.push({
        pass: score.pass,
        tp: score.tp,
        fp: score.fp,
        must_find_total: score.must_find_total,
        kept: score.kept,
        invalid_citations: score.invalid_citations,
        duration_ms: durationMs,
        cost_usd: error ? null : costUsd,
      });
      log.info(
        {
          runId,
          agentId: run.agentId,
          caseIndex,
          durationMs,
          outcome: error ?? (score.pass ? 'pass' : 'fail'),
          expected: score.expected_count,
          got: score.got_count,
          dropped: score.invalid_citations,
        },
        'eval case finished',
      );
    }

    const agg = aggregateRun(done);
    await this.repo.completeRun(runId, agg, new Date(), Date.now() - startedAt);
  }
}
