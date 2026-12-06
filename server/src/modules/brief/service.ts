import { BriefDerivation, type PrBriefRecord, type PrIntentRecord } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError } from '../../platform/errors.js';
import { TimeoutError, withTimeout } from '../../platform/resilience.js';
import { classifyPath } from '../../platform/path-roles.js';
import type { ProjectContextDoc } from '../../platform/prompt.js';
import type { PullRow } from '../../db/rows.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { IntentService, stripHtmlComments } from '../intent/public.js';
import { toBlastRadiusResponse } from '../../platform/blast-radius-map.js';
import { MAX_CALLERS_PER_SYMBOL } from '../repo-intel/constants.js';
import { resolveRepoProjectContext } from '../context/run-context.js';
import { BriefRepository } from './repository.js';
import type { BriefRow, BriefStore, RepoRow } from './types.js';
import { GENERATE_TIMEOUT_MS } from './constants.js';
import { changedLineRanges } from './ranges.js';
import { buildBriefPrompt, type BriefPromptInput } from './prompt.js';
import { groundBrief } from './grounding.js';

export interface BriefLog {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
}

export interface BriefDeps {
  store: BriefStore;
  ensureIntent: (ws: string, pull: PullRow, repo: RepoRow) => Promise<PrIntentRecord | null>;
  resolveSpecs: (ws: string, repo: RepoRow) => Promise<ProjectContextDoc[]>;
}

/** Redact provider-key-shaped substrings from error text (NFR-5). */
export function redactSecrets(s: string): string {
  return s.replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{8,})/g, '[redacted]');
}

export function toBriefRecord(row: BriefRow, pullHeadSha: string): PrBriefRecord {
  return {
    pr_id: row.prId,
    status: row.status,
    error: row.error,
    summary: row.json.summary,
    risk_areas: row.json.risk_areas,
    review_focus: row.json.review_focus,
    model: row.model,
    tokens_in: row.tokensIn,
    tokens_out: row.tokensOut,
    cost_usd: row.costUsd,
    head_sha: row.headSha,
    generated_at: row.generatedAt.toISOString(),
    stale: row.headSha !== pullHeadSha,
  };
}

/**
 * Brief service: one grounded structured LLM call per generate; nothing is
 * persisted on failure. In-flight generations are tracked on the instance.
 */
export class BriefService {
  private store: BriefStore;
  private deps: Pick<BriefDeps, 'ensureIntent' | 'resolveSpecs'>;
  private inFlight = new Set<string>();

  constructor(
    private container: Container,
    deps: Partial<BriefDeps> = {},
  ) {
    this.store = deps.store ?? new BriefRepository(container.db);
    const intent = new IntentService(container);
    this.deps = {
      ensureIntent: deps.ensureIntent ?? ((ws, pull, repo) => intent.ensureIntent(ws, pull, repo)),
      resolveSpecs:
        deps.resolveSpecs ??
        (async (ws, repo) =>
          (
            await resolveRepoProjectContext(container, {
              workspaceId: ws,
              repo: { id: repo.id, owner: repo.owner, name: repo.name },
              log: { info: () => undefined },
            })
          ).docs),
    };
  }

  private async requirePull(workspaceId: string, prId: string): Promise<PullRow> {
    const pull = await this.store.getPull(workspaceId, prId);
    if (!pull) throw new AppError('pr_not_found', 'Pull request not found', 404);
    return pull;
  }

  async get(workspaceId: string, prId: string): Promise<PrBriefRecord> {
    const pull = await this.requirePull(workspaceId, prId);
    const row = await this.store.get(prId);
    if (!row) throw new AppError('brief_not_found', 'No brief generated for this PR yet', 404);
    return toBriefRecord(row, pull.headSha);
  }

  async generate(workspaceId: string, prId: string, log: BriefLog): Promise<PrBriefRecord> {
    const pull = await this.requirePull(workspaceId, prId);
    if (this.inFlight.has(prId)) {
      throw new AppError('brief_in_progress', 'A brief is already being generated for this PR', 409);
    }
    this.inFlight.add(prId);
    let model: string | null = null;
    try {
      const existing = await this.store.get(prId);
      try {
        const choice = await resolveFeatureModel(this.container, workspaceId, 'risk_brief');
        model = choice.model;
        return await this.run(workspaceId, pull, choice, log);
      } catch (err) {
        const reason =
          err instanceof TimeoutError
            ? `Brief generation timed out after ${GENERATE_TIMEOUT_MS / 1000}s`
            : redactSecrets((err as Error)?.message ?? String(err)).slice(0, 500);
        log.warn(
          { prId, model, errorClass: (err as Error)?.name ?? 'Error' },
          'brief generation failed',
        );
        if (existing) return { ...toBriefRecord(existing, pull.headSha), status: 'failed', error: reason };
        return {
          pr_id: prId,
          status: 'failed',
          error: reason,
          summary: '',
          risk_areas: [],
          review_focus: [],
          model,
          tokens_in: null,
          tokens_out: null,
          cost_usd: null,
          head_sha: pull.headSha,
          generated_at: new Date().toISOString(),
          stale: false,
        };
      }
    } finally {
      this.inFlight.delete(prId);
    }
  }

  private async run(
    workspaceId: string,
    pull: PullRow,
    choice: { provider: 'openai' | 'anthropic' | 'openrouter'; model: string },
    log: BriefLog,
  ): Promise<PrBriefRecord> {
    const c = this.container;
    const repoRow = await this.store.getRepo(pull.repoId);
    if (!repoRow) throw new AppError('repo_not_found', 'Repository not found', 404);

    const files = await this.store.listFiles(pull.id);
    const rangesByPath = new Map<string, [number, number][]>();
    const rows = files.map((f) => {
      const ranges = changedLineRanges(f.patch);
      rangesByPath.set(f.path, ranges);
      return {
        path: f.path,
        role: classifyPath(f.path),
        additions: f.additions,
        deletions: f.deletions,
        ranges,
      };
    });

    let intent: BriefPromptInput['intent'] = null;
    try {
      const rec = await this.deps.ensureIntent(workspaceId, pull, repoRow);
      if (rec && rec.status === 'ready' && rec.intent.trim()) {
        intent = { intent: rec.intent, in_scope: rec.in_scope, out_of_scope: rec.out_of_scope };
      }
    } catch {
      intent = null;
    }

    let blast: BriefPromptInput['blast'] = null;
    try {
      const r = toBlastRadiusResponse(
        await c.repoIntel.getBlastRadius(
          pull.repoId,
          files.map((f) => f.path),
        ),
        MAX_CALLERS_PER_SYMBOL,
      );
      if (!r.degraded) {
        const endpoints = new Set<string>(r.unattributed_endpoints);
        const crons = new Set<string>();
        for (const d of r.blast.downstream) {
          d.endpoints_affected.forEach((e) => endpoints.add(e));
          d.crons_affected.forEach((e) => crons.add(e));
        }
        blast = {
          summary: r.blast.summary,
          stats: r.stats,
          endpoints: [...endpoints],
          crons: [...crons],
          truncated: r.truncated,
        };
      }
    } catch {
      blast = null;
    }

    let specs: ProjectContextDoc[] = [];
    try {
      specs = await this.deps.resolveSpecs(workspaceId, repoRow);
    } catch {
      specs = [];
    }

    const prompt = buildBriefPrompt(
      {
        title: pull.title,
        body: stripHtmlComments(pull.body ?? ''),
        intent,
        blast,
        stats: {
          files: files.length,
          additions: files.reduce((n, f) => n + f.additions, 0),
          deletions: files.reduce((n, f) => n + f.deletions, 0),
          rows,
        },
        specs,
      },
      (s) => c.tokenizer.count(s),
    );

    const llm = await c.llm(choice.provider);
    const result = await withTimeout(
      llm.completeStructured<BriefDerivation>({
        model: choice.model,
        schema: BriefDerivation,
        schemaName: 'BriefDerivation',
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        timeoutMs: GENERATE_TIMEOUT_MS,
      }),
      GENERATE_TIMEOUT_MS,
    );

    const { brief, dropped } = groundBrief(result.data, rangesByPath);
    const row = await this.store.upsert(pull.id, {
      json: brief,
      status: 'ready',
      error: null,
      model: choice.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      costUsd: result.costUsd,
      headSha: pull.headSha,
      generatedAt: new Date(),
    });
    log.info(
      {
        prId: pull.id,
        model: choice.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        costUsd: result.costUsd,
        dropped,
      },
      'brief generated',
    );
    return toBriefRecord(row, pull.headSha);
  }
}
