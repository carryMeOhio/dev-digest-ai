import type {
  CreateEvalRunInput,
  EvalCompare,
  EvalConfigSnapshot,
  EvalRunDetail,
  EvalRunList,
  EvalRunSummary,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, ConfigError, NotFoundError } from '../../platform/errors.js';
import { activeSkills } from '../reviews/public.js';
import { EvalRepository, RunInProgressError } from './repository.js';
import { EvalRunExecutor, type EvalLog } from './run-executor.js';
import { datasetVersion, promptHash } from './hashing.js';
import { lineDiff } from './prompt-diff.js';
import { toRunDetail, toRunSummary } from './mappers.js';
import type { CaseSnapshot } from './types.js';

const MAX_CASES_PER_RUN = 50;
const DAY_MS = 86_400_000;

const delta = (a: number | null, b: number | null): number | null =>
  a == null || b == null ? null : b - a;
const passRate = (r: EvalRunSummary): number | null => (r.total > 0 ? r.passed / r.total : null);

export class EvalRunService {
  private executor: EvalRunExecutor;

  constructor(
    private container: Container,
    private repo: EvalRepository = new EvalRepository(container.db),
  ) {
    this.executor = new EvalRunExecutor(container, repo);
  }

  /** Validates, snapshots, persists, then runs in the background. Returns the run id (202). */
  async start(
    ws: string,
    agentId: string,
    input: CreateEvalRunInput,
    log: EvalLog,
  ): Promise<{ id: string }> {
    const agent = await this.container.agentsRepo.getById(ws, agentId);
    if (!agent) throw new NotFoundError('Agent not found');

    const confirmed = await this.repo.confirmedCases(ws, agentId);
    if (confirmed.length === 0) {
      throw new AppError('no_eval_cases', 'The agent has no confirmed eval cases', 409);
    }

    let selected = confirmed;
    if (input.case_ids) {
      const byId = new Map(confirmed.map((c) => [c.id, c]));
      const picked = [...new Set(input.case_ids)];
      if (picked.some((id) => !byId.has(id))) {
        throw new AppError('unknown_case', 'A selected case is not a confirmed case of this agent', 422);
      }
      selected = picked.map((id) => byId.get(id)!);
    }
    if (selected.length > MAX_CASES_PER_RUN) {
      throw new AppError('too_many_cases', `At most ${MAX_CASES_PER_RUN} cases per run`, 422);
    }

    try {
      await this.container.llm(agent.provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        throw new AppError('provider_key_missing', `No API key configured for ${agent.provider}`, 409);
      }
      throw err;
    }

    const skills = activeSkills(await this.container.agentsRepo.linkedSkills(agentId)).map((l) => ({
      id: l.skill.id,
      name: l.skill.name,
      body: l.skill.body,
    }));
    const config: EvalConfigSnapshot = {
      provider: agent.provider,
      model: agent.model,
      agent_version: agent.version,
      system_prompt: agent.systemPrompt,
      strategy: agent.strategy,
      skills,
    };

    let run;
    try {
      run = await this.repo.createRunWithSnapshots(
        {
          workspaceId: ws,
          agentId,
          scope: selected.length === confirmed.length ? 'full' : 'subset',
          provider: agent.provider,
          model: agent.model,
          agentVersion: agent.version,
          promptHash: promptHash(agent.systemPrompt, skills),
          datasetVersion: datasetVersion(selected.map((c) => ({ id: c.id, version: c.version }))),
          configSnapshot: config,
          caseCount: selected.length,
        },
        selected.map((c, ord) => ({
          caseId: c.id,
          caseVersion: c.version,
          ord,
          caseSnapshot: {
            name: c.name,
            kind: c.kind,
            input_diff: c.inputDiff ?? '',
            expectations: (c.expectedOutput as CaseSnapshot['expectations'] | null) ?? [],
            input_meta: (c.inputMeta as CaseSnapshot['input_meta']) ?? null,
          } satisfies CaseSnapshot,
        })),
      );
    } catch (err) {
      if (err instanceof RunInProgressError) {
        throw new AppError('eval_run_in_progress', 'An eval run is already in progress for this agent', 409);
      }
      throw err;
    }

    const runId = run.id;
    void this.executor.execute(runId, ws, log).catch(async () => {
      log.warn({ runId, outcome: 'run_failed' }, 'eval run failed');
      try {
        await this.repo.failRun(runId, 'run_failed');
      } catch {
        /* the boot reaper will catch it */
      }
    });
    return { id: runId };
  }

  async list(ws: string, agentId: string, days: number): Promise<EvalRunList> {
    const agent = await this.container.agentsRepo.getById(ws, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const rows = await this.repo.listRuns(ws, agentId, new Date(Date.now() - days * DAY_MS));
    return { runs: rows.map((r) => toRunSummary(r.run, r.agentName, r.casesDone)) };
  }

  async get(ws: string, runId: string): Promise<EvalRunDetail> {
    const r = await this.repo.getRun(ws, runId);
    if (!r) throw new NotFoundError('Eval run not found');
    return toRunDetail(r.run, r.agentName, r.results);
  }

  async compare(ws: string, aId: string, bId: string): Promise<EvalCompare> {
    const [ra, rb] = await Promise.all([this.repo.getRun(ws, aId), this.repo.getRun(ws, bId)]);
    if (!ra || !rb) throw new NotFoundError('Eval run not found');
    if (ra.run.status !== 'completed' || rb.run.status !== 'completed') {
      throw new AppError('eval_run_not_completed', 'Both runs must be completed to compare', 409);
    }
    const a = toRunDetail(ra.run, ra.agentName, ra.results);
    const b = toRunDetail(rb.run, rb.agentName, rb.results);

    const aSkills = new Map(a.config.skills.map((s) => [s.id, s]));
    const bSkills = new Map(b.config.skills.map((s) => [s.id, s]));
    const ref = (s: { id: string; name: string }) => ({ id: s.id, name: s.name });
    const pa = passRate(a);
    const pb = passRate(b);

    return {
      a: toRunSummary(ra.run, ra.agentName, a.cases_done),
      b: toRunSummary(rb.run, rb.agentName, b.cases_done),
      deltas: {
        recall: delta(a.recall, b.recall),
        precision: delta(a.precision, b.precision),
        citation_accuracy: delta(a.citation_accuracy, b.citation_accuracy),
        invalid_citations: b.invalid_citations - a.invalid_citations,
        pass_rate: delta(pa, pb),
        cost_usd: delta(a.cost_usd, b.cost_usd),
      },
      prompt_diff: lineDiff(a.config.system_prompt, b.config.system_prompt),
      provider_change:
        a.config.provider !== b.config.provider
          ? { from: a.config.provider, to: b.config.provider }
          : null,
      model_change:
        a.config.model !== b.config.model ? { from: a.config.model, to: b.config.model } : null,
      skills: {
        added: b.config.skills.filter((s) => !aSkills.has(s.id)).map(ref),
        removed: a.config.skills.filter((s) => !bSkills.has(s.id)).map(ref),
        changed: b.config.skills
          .filter((s) => aSkills.has(s.id) && aSkills.get(s.id)!.body !== s.body)
          .map(ref),
      },
      same_dataset: a.dataset_version === b.dataset_version,
    };
  }

  /** Boot reaper: runs left 'running' by a dead process become failed (AC-37). */
  async reapStaleRuns(): Promise<number> {
    return this.repo.reapRunning();
  }
}
