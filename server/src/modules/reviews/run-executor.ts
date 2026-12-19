import PQueue from 'p-queue';
import type { Container } from '../../platform/container.js';
import type {
  ContextDocApplied,
  Provider,
  Review,
  RunTrace,
  SkillApplied,
  UnifiedDiff,
} from '@devdigest/shared';
import { reviewPullRequest, countBlockers } from '@devdigest/reviewer-core';
import { RunLogger } from '../../platform/run-logger.js';
import * as schema from '../../db/schema.js';
import type { AgentRow } from '../../db/rows.js';
import type { ReviewRepository, FindingRow, PullRow, ReviewRow } from './repository.js';
import { REVIEW_STRATEGY } from './constants.js';
import { taskLine } from './helpers.js';
import { loadDiff } from './diff-loader.js';
import { activeSkills, skillBlock } from './skills.js';
import { resolveProjectContext } from '../context/run-context.js';
import type { ProjectContextDoc } from '../../platform/prompt.js';
import { IntentService } from '../intent/service.js';
import { renderIntentForPrompt } from '../intent/prompt.js';

/** Thrown by a run when the user cancels it mid-flight (between map files). */
export class RunCancelledError extends Error {
  constructor() {
    super('Run cancelled');
    this.name = 'RunCancelledError';
  }
}

/** Minimal structured logger (pino-compatible: (obj, msg)) for runtime logs. */
export type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
};

// A reduced "Review per file" — same schema as Review (the model returns a small
// Review per file; we merge findings + take the worst verdict / mean score).
export type RunOutcome = {
  review: ReviewRow;
  findings: FindingRow[];
  grounding: string;
  raw: Review;
};

/**
 * Owns the background execution of queued agent runs (extracted from
 * ReviewService; behaviour unchanged). Loads the diff + intent once, then
 * map-reduces each agent, streaming events over the runBus and persisting each
 * review. Per-agent failures are isolated.
 */
export class ReviewRunExecutor {
  constructor(
    private container: Container,
    private repo: ReviewRepository,
    private agents: Container['agentsRepo'],
  ) {}

  /**
   * Background execution of the queued agent runs (NOT awaited by the route).
   * Loads the diff + intent once, then map-reduces each agent, streaming events
   * over the runBus and persisting each review. Per-agent failures are isolated.
   */
  async executeRuns(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    jobs: { agent: AgentRow; runId: string }[],
    logger?: Logger,
    opts?: { concurrency?: number },
  ): Promise<void> {
    // ONE logger fanned out over every queued run: shared pre-work (diff +
    // intent) is streamed into each target agent's Live Log and persisted into
    // each run's trace. Per-agent work below narrows it to a single run.
    const runLog = new RunLogger(
      this.container.runBus,
      jobs.map((j) => j.runId),
      logger,
      { prId: pull.id },
    );

    // Pre-work failure (e.g. diff load) fails EVERY queued run. The error was
    // already emitted via runLog (fanned out → in each run's buffer); here we
    // mark the rows failed and persist the buffered log so it survives a reload.
    const failAll = async (msg: string) => {
      for (const { runId, agent } of jobs) {
        await this.repo
          .completeAgentRun(runId, {
            status: 'failed',
            durationMs: 0,
            tokensIn: 0,
            tokensOut: 0,
            costUsd: null,
            findingsCount: 0,
            grounding: '0/0 passed',
            error: msg,
          })
          .catch(() => undefined);
        await this.repo
          .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed'))
          .catch(() => undefined);
        this.container.runBus.complete(runId);
      }
    };

    let diff: UnifiedDiff;
    try {
      diff = await runLog.step('Loading PR diff', () => loadDiff(this.container, this.repo, workspaceId, pull, repo), {
        kind: 'tool',
      });
    } catch (err) {
      runLog.error(`Failed to load PR diff: ${(err as Error).message}`);
      await failAll(`Failed to load PR diff: ${(err as Error).message}`);
      return;
    }
    runLog.info(`Diff ready — ${diff.files.length} changed file(s); starting ${jobs.length} agent run(s)`);

    // Intent Layer: best-effort shared pre-work. Logged with info (NOT step —
    // RunLogger.step emits an error event on failure). Never fails the run.
    let intentText = '';
    try {
      const rec = await new IntentService(this.container).ensureIntent(
        workspaceId,
        pull,
        repo,
        runLog,
      );
      if (rec && rec.status === 'ready') intentText = renderIntentForPrompt(rec);
    } catch (err) {
      runLog.info(`Intent unavailable: ${(err as Error).message} — continuing without it`);
    }

    if (opts?.concurrency === undefined) {
      for (const job of jobs) {
        await this.runJob(workspaceId, pull, repo, diff, job, runLog, intentText, logger);
      }
      return;
    }

    // Capped concurrent mode (multi-agent): each job is claimed with a guarded
    // queued → running update, so a run cancelled while queued is skipped.
    const queue = new PQueue({ concurrency: opts.concurrency });
    for (const job of jobs) {
      void queue.add(async () => {
        if (!(await this.repo.markRunStarted(job.runId))) {
          await this.repo
            .saveRunTrace(job.runId, this.traceFromBuffer(job.runId, pull, job.agent, '0/0 passed'))
            .catch(() => undefined);
          return;
        }
        await this.runJob(workspaceId, pull, repo, diff, job, runLog, intentText, logger);
      });
    }
    await queue.onIdle();
  }

  /** One agent's run + run-level logging; never throws (per-agent isolation). */
  private async runJob(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    diff: UnifiedDiff,
    { agent, runId }: { agent: AgentRow; runId: string },
    runLog: RunLogger,
    intentText: string,
    logger?: Logger,
  ): Promise<void> {
    const agentStart = Date.now();
    logger?.info(
      { runId, agent: agent.name, provider: agent.provider, model: agent.model, prId: pull.id },
      `review: agent "${agent.name}" started (${agent.provider}/${agent.model})`,
    );
    try {
      const outcome = await this.runOneAgent(workspaceId, pull, repo, diff, agent, runId, runLog, intentText);
      logger?.info(
        {
          runId,
          agent: agent.name,
          findings: outcome.findings.length,
          grounding: outcome.grounding,
          durationMs: Date.now() - agentStart,
        },
        `review: agent "${agent.name}" done — ${outcome.findings.length} finding(s)`,
      );
    } catch (err) {
      // runOneAgent already persisted the failure/cancel (status + error +
      // trace) and completed the bus; here we only log at the run level.
      const cancelled = err instanceof RunCancelledError;
      logger?.[cancelled ? 'info' : 'error'](
        { runId, agent: agent.name, err: (err as Error).message, durationMs: Date.now() - agentStart },
        `review: agent "${agent.name}" ${cancelled ? 'cancelled' : 'failed'}`,
      );
    }
  }

  /** Execute a single agent's review against a PR, streaming progress. */
  private async runOneAgent(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    diff: UnifiedDiff,
    agent: AgentRow,
    runId: string,
    parentLog: RunLogger,
    intentText = '',
  ): Promise<RunOutcome> {
    const start = Date.now();
    // Narrow the fanned-out pre-work logger to THIS run; the shared diff/intent
    // events are already in this run's buffer, so the persisted trace below
    // (built from the buffer) includes them too.
    const runLog = parentLog.forRun(runId, { agent: agent.name });

    runLog.info(`Starting review with agent "${agent.name}" (${agent.provider}/${agent.model})`);

    try {
      // Resolve the agent's LLM provider. (container.llm throws if the provider
      // key is missing — caught below and persisted as a failed run.)
      const llm = await runLog.step(
        `Resolving ${agent.provider} provider`,
        () => this.container.llm(agent.provider as Provider),
        { kind: 'tool' },
      );

      // Per-agent repo-intel toggle (Agent editor). When an agent opts out we
      // skip all enrichment entirely so its prompt is identical to the
      // repo-intel-off baseline — independent of the global REPO_INTEL_ENABLED
      // flag, which still gates the facade internally.
      const repoIntelOn = agent.repoIntel !== false;
      if (!repoIntelOn) runLog.info('Repo intel disabled for this agent — skipping context enrichment');

      // T1.3 — callers-in-prompt. Best-effort: when repo-intel is off the facade
      // returns []; we omit the section and behavior is identical to the
      // pre-T1.3 prompt (acceptance #10).
      const callersDigest = repoIntelOn
        ? await this.buildCallersDigest(pull.repoId, diff, runLog)
        : undefined;

      // T3 — repo skeleton + "changed files are top-5%" framing. Both best-
      // effort: when repo-intel is off / unindexed the facade degrades and the
      // prompt is identical to the pre-T3 shape.
      const repoMap = repoIntelOn ? await this.buildRepoMapDigest(pull.repoId, runLog) : undefined;
      const rankNote = repoIntelOn ? await this.buildRankNote(pull.repoId, diff, runLog) : '';

      const task = taskLine(pull) + rankNote;

      // ---- Skills: the agent's linked, enabled rule blocks -------------------
      const { blocks: skillBlocks, applied: skillsApplied } = await this.resolveSkills(
        agent,
        runLog,
      );

      // ---- Project context: attached docs (best-effort, never fails the run) --
      let contextDocs: ProjectContextDoc[] = [];
      let contextApplied: ContextDocApplied[] = [];
      try {
        const pc = await resolveProjectContext(this.container, { workspaceId, repo, agent, runLog });
        contextDocs = pc.docs;
        contextApplied = pc.applied;
      } catch (err) {
        runLog.info(
          `project context: could not load attachments (${(err as Error).message}) — continuing without project context`,
        );
      }

      // ---- Engine: assemble → single-pass → grounding -----------------------
      // The pure review pipeline lives in @devdigest/reviewer-core (shared with
      // the CI runner). The service owns only I/O: repo-intel context resolution
      // above, and persistence + observability below.
      const outcome = await reviewPullRequest({
        systemPrompt: agent.systemPrompt,
        model: agent.model,
        diff,
        llm,
        // Per-agent review strategy (configured in the Agent editor); falls back
        // to the studio default. single-pass = whole diff in one call.
        strategy: agent.strategy ?? REVIEW_STRATEGY,
        // Linked skills, in the order set in the agent's Skills tab. Omitted
        // entirely when none are active, so a skills-off run assembles a prompt
        // byte-identical to the pre-skills one — that is what makes the
        // with/without comparison a clean A/B.
        ...(skillBlocks.length > 0 ? { skills: skillBlocks } : {}),
        // T1.3 — pass the callers digest only when we built one. assemblePrompt
        // omits the section when this is empty/undefined.
        // Attached project docs; omitted when none were included (byte-identical prompt).
        ...(contextDocs.length > 0 ? { specs: contextDocs } : {}),
        ...(callersDigest ? { callers: callersDigest } : {}),
        // T3 — repo skeleton, same omit-when-empty contract.
        ...(repoMap ? { repoMap } : {}),
        // PR author's description/body — untrusted; assemblePrompt wraps +
        // truncates it. Omitted when the PR has no body.
        ...(pull.body ? { prDescription: pull.body } : {}),
        // Derived PR intent (untrusted hint) — omitted when empty/disabled/failed
        // so the prompt stays byte-identical to the intent-less one.
        ...(intentText ? { intent: intentText } : {}),
        task,
        sessionId: `${repo.owner}/${repo.name}#${pull.number}:${agent.name}`,
        onEvent: (e) => runLog.event(e.kind, e.msg, e.data),
        checkCancelled: () => {
          if (this.container.runBus.isCancelled(runId)) throw new RunCancelledError();
        },
      });
      const { tokensIn, tokensOut, costUsd, grounding } = outcome;

      const keptFindings = outcome.review.findings;

      // ---- Persist review + findings ----------------------------------------
      const review = await this.repo.insertReview({
        workspaceId,
        prId: pull.id,
        agentId: agent.id,
        runId,
        kind: 'review',
        verdict: outcome.review.verdict,
        summary: outcome.review.summary,
        score: outcome.review.score,
        model: agent.model,
      });
      const findingRows = await this.repo.insertFindings(review.id, keptFindings);
      runLog.result(`Persisted review ${review.id} with ${findingRows.length} finding(s)`);

      // Mark the commit this review ran against so the PR list can tell
      // reviewed / needs-review (head moved) / stale apart.
      await this.repo.markReviewed(pull.id, pull.headSha);

      const durationMs = Date.now() - start;

      // Deterministic blocker count (severity ≥ the agent's gate) — the signal
      // the timeline colors on, NOT the model's self-reported verdict.
      const blockers = countBlockers(keptFindings, agent.ciFailOn);

      // ---- Observability: agent_runs + ONE run_traces document --------------
      await this.repo.completeAgentRun(runId, {
        status: 'done',
        durationMs,
        tokensIn,
        tokensOut,
        costUsd,
        findingsCount: findingRows.length,
        grounding,
        score: outcome.review.score,
        blockers,
        error: null,
      });

      const trace: RunTrace = {
        config: {
          agent: agent.name,
          version: String(agent.version),
          provider: agent.provider,
          model: agent.model,
          pr: pull.number,
          source: 'local',
        },
        stats: {
          duration_ms: durationMs,
          tokens_in: tokensIn,
          tokens_out: tokensOut,
          cost_usd: costUsd,
          findings: findingRows.length,
          grounding,
        },
        prompt_assembly: outcome.assembly,
        tool_calls: outcome.chunks.map((c) => ({
          tool: 'review_file',
          args: c.label,
          meta: outcome.mode,
          ms: Math.round(durationMs / Math.max(outcome.chunks.length, 1)),
        })),
        raw_output: outcome.raw,
        memory_pulled: [],
        specs_read: contextApplied.filter((a) => a.status === 'included').map((a) => a.path),
        skills_applied: skillsApplied,
        context_docs: contextApplied,
        // Persisted log = the run's FULL event buffer (incl. shared pre-work:
        // diff load + intent), not just events recorded inside this method.
        log: runLog.logFor(runId),
      };
      runLog.info('Run complete; trace persisted');
      await this.repo.saveRunTrace(runId, trace);
      this.container.runBus.complete(runId);

      return { review, findings: findingRows, grounding, raw: outcome.review };
    } catch (err) {
      // Failure/cancel: persist status + the error text + the log-so-far so the
      // run (and WHY it failed) is visible on the UI after a reload.
      const cancelled = err instanceof RunCancelledError;
      const status = cancelled ? 'cancelled' : 'failed';
      const msg = cancelled ? 'Cancelled by user' : (err as Error).message;
      runLog.error(cancelled ? 'Run cancelled by user' : `Run failed: ${msg}`);
      await this.repo
        .completeAgentRun(runId, {
          status,
          durationMs: Date.now() - start,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: null,
          findingsCount: 0,
          grounding: '0/0 passed',
          error: msg,
        })
        .catch(() => undefined);
      await this.repo
        .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed', Date.now() - start))
        .catch(() => undefined);
      this.container.runBus.complete(runId);
      throw err;
    }
  }

  /**
   * Build a compact "Callers of changed symbols" digest for the prompt.
   *
   * Returns `undefined` when nothing should be added (flag off, no callers
   * found, or repo-intel errors) — `reviewPullRequest` omits the section in
   * that case (acceptance #10: flag off → identical prompt).
   *
   * Compact format: one bullet per caller, grouped by file. Trimmed (limit 10
   * rows per `getCallerSignatures` call) so the section stays under ~600
   * tokens even on heavy PRs.
   */
  private async buildCallersDigest(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return undefined;
    let rows;
    try {
      rows = await this.container.repoIntel.getCallerSignatures(repoId, changedFiles, 10);
    } catch (err) {
      // Never let an enrichment break the run — surface only as a Live Log info.
      runLog.info(`callers digest: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
    if (rows.length === 0) return undefined;

    const byFile = new Map<string, string[]>();
    for (const r of rows) {
      const lines = byFile.get(r.file) ?? [];
      lines.push(`- \`${r.symbol}\` — ${r.signature}`);
      byFile.set(r.file, lines);
    }
    const out: string[] = [];
    for (const [file, lines] of byFile) {
      out.push(`### ${file}`);
      out.push(...lines);
    }
    runLog.info(`callers digest: ${rows.length} caller signature(s) attached`);
    return out.join('\n');
  }

  /**
   * T3 — fetch the cached repo skeleton for the prompt's `## Repo skeleton`
   * slot. Returns `undefined` when repo-intel is off / the repo isn't indexed
   * (the facade degrades), so the prompt stays identical to the pre-T3 shape.
   */
  private async buildRepoMapDigest(
    repoId: string,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    try {
      const map = await this.container.repoIntel.getRepoMap(repoId);
      if (map.degraded || map.text.trim().length === 0) return undefined;
      runLog.info(`repo map: ${map.tokens} token(s) attached (cached=${map.cached})`);
      return map.text;
    } catch (err) {
      runLog.info(`repo map: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
  }

  /**
   * T3 — a one-line "N of M changed files are in the top 5% most-depended-on"
   * note appended to the task framing, so the model prioritises hot core files.
   * Empty string when repo-intel is off / no changed file is hot.
   */
  private async buildRankNote(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return '';
    try {
      const ranks = await this.container.repoIntel.getFileRank(repoId, changedFiles);
      if (ranks.length === 0) return '';
      const hot = ranks.filter((r) => r.percentile >= 95);
      if (hot.length === 0) return '';
      runLog.info(`file rank: ${hot.length}/${changedFiles.length} changed file(s) in top 5%`);
      return `\n\n${hot.length} of ${changedFiles.length} changed file(s) are in the top 5% most-depended-on (high blast risk) — prioritise their correctness.`;
    } catch {
      return '';
    }
  }

  /**
   * Resolve the rule blocks this agent contributes to the prompt.
   *
   * TWO gates, both of which must be open: `skills.enabled` (the skill is live
   * at all, toggled on the Skills page) and `agent_skills.enabled` (this agent
   * uses it, toggled in the agent's Skills tab). A skill that fails either one
   * contributes nothing — no block, no tokens, no log line — which is what makes
   * "enabled shows up in the trace, disabled doesn't" literally true rather than
   * a styling difference.
   *
   * Each body is prefixed with its skill's name so the assembled `## Skills /
   * rules` section reads as distinct blocks. The naming happens HERE rather than
   * in reviewer-core because the engine is pure: it takes resolved strings and
   * knows nothing about skill records.
   *
   * Token counts are estimates — cl100k_base via the tokenizer adapter, not the
   * serving model's own tokenizer — and exist to answer "what did attaching this
   * skill cost me?" in the trace.
   */
  private async resolveSkills(
    agent: AgentRow,
    runLog: RunLogger,
  ): Promise<{ blocks: string[]; applied: SkillApplied[] }> {
    let links;
    try {
      links = await this.container.agentsRepo.linkedSkills(agent.id);
    } catch (err) {
      // Never fail a review because the skill lookup broke; degrade to no skills
      // (the same prompt as before this feature existed) and say so.
      runLog.error(`skills: could not be loaded (${(err as Error).message}) — running without them`);
      return { blocks: [], applied: [] };
    }

    const active = activeSkills(links);
    if (active.length === 0) {
      runLog.info('skills: none attached');
      return { blocks: [], applied: [] };
    }

    const blocks = active.map((l) => skillBlock(l.skill.name, l.skill.body));
    const applied: SkillApplied[] = active.map((l, i) => ({
      id: l.skill.id,
      name: l.skill.name,
      type: l.skill.type,
      source: l.skill.source,
      order: i,
      tokens: this.container.tokenizer.count(blocks[i]!),
    }));

    for (const sk of applied) {
      runLog.info(`skill "${sk.name}" (${sk.type}) attached — ~${sk.tokens} token(s)`);
    }
    const total = applied.reduce((sum, sk) => sum + sk.tokens, 0);
    runLog.info(`skills: ${applied.length} attached (~${total} token(s))`);

    return { blocks, applied };
  }

  /**
   * A minimal RunTrace whose `log` is the run's full SSE buffer — persisted on
   * failure/cancel (and pre-work failures) so the events (and WHY it failed)
   * survive a reload, not just the in-memory stream.
   */
  private traceFromBuffer(
    runId: string,
    pull: PullRow,
    agent: AgentRow,
    grounding: string,
    durationMs = 0,
  ): RunTrace {
    return {
      config: {
        agent: agent.name,
        version: String(agent.version),
        provider: agent.provider,
        model: agent.model,
        pr: pull.number,
        source: 'local',
      },
      stats: { duration_ms: durationMs, tokens_in: 0, tokens_out: 0, cost_usd: null, findings: 0, grounding },
      prompt_assembly: { system: agent.systemPrompt, skills: null, memory: null, specs: null, user: '' },
      tool_calls: [],
      raw_output: '',
      memory_pulled: [],
      specs_read: [],
      // A failed run may not have reached skill resolution; the empty list is
      // honest here rather than a guess at what would have been attached.
      skills_applied: [],
      context_docs: [],
      log: this.container.runBus.buffer(runId).map((e) => ({ t: e.t, kind: e.kind, msg: e.msg })),
    };
  }
}
