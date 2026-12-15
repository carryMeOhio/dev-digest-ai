import { and, asc, count, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { EvalConfigSnapshot } from '@devdigest/shared';
import type { CaseScore, CaseSnapshot, RunAggregate } from './types.js';

export type EvalCaseRow = typeof t.evalCases.$inferSelect;
export type EvalRunRow = typeof t.evalRuns.$inferSelect;
export type EvalResultRow = typeof t.evalRunResults.$inferSelect;

/** Scored fields persisted in eval_run_results.result (enough to re-score, NFR-8). */
export type StoredResult = CaseScore;

export interface LatestResultRow {
  caseId: string;
  runId: string;
  ranAt: Date;
  pass: boolean | null;
  error: string | null;
  result: StoredResult | null;
}

export interface NewCase {
  workspaceId: string;
  ownerId: string;
  name: string;
  kind: 'must_find' | 'must_not_flag';
  status: 'draft' | 'confirmed';
  inputDiff: string;
  inputFiles: string[];
  inputMeta: unknown;
  expectedOutput: unknown;
  notes: string | null;
  sourceFindingId: string | null;
}

export interface CasePatch {
  name: string;
  kind: 'must_find' | 'must_not_flag';
  inputDiff: string;
  inputFiles: string[];
  expectedOutput: unknown;
  notes: string | null;
}

export interface NewRun {
  workspaceId: string;
  agentId: string;
  scope: 'full' | 'subset';
  provider: string;
  model: string;
  agentVersion: number;
  promptHash: string;
  datasetVersion: string;
  configSnapshot: EvalConfigSnapshot;
  caseCount: number;
}

export interface NewSnapshot {
  caseId: string;
  caseVersion: number;
  ord: number;
  caseSnapshot: CaseSnapshot;
}

export interface CaseResultUpdate {
  status: 'done' | 'error';
  pass: boolean;
  error: string | null;
  result: StoredResult;
  durationMs: number;
  costUsd: number | null;
  finishedAt: Date;
}

export class RunInProgressError extends Error {
  constructor() {
    super('an eval run is already in progress for this agent');
    this.name = 'RunInProgressError';
  }
}

const OWNER_AGENT = 'agent' as const;

function isUniqueViolation(err: unknown, constraintHint: string): boolean {
  // postgres-js surfaces code/constraint_name on the error (possibly under .cause).
  const e = err as { code?: string; constraint_name?: string; cause?: unknown; message?: string };
  const hit = (x: { code?: string; constraint_name?: string; message?: string }) =>
    x.code === '23505' &&
    (x.constraint_name === constraintHint || (x.message ?? '').includes(constraintHint));
  if (hit(e)) return true;
  return e.cause ? hit(e.cause as typeof e) : false;
}

export class EvalRepository {
  constructor(private db: Db) {}

  // ------------------------------------------------------------ cases

  async listCases(workspaceId: string, agentId: string): Promise<EvalCaseRow[]> {
    return this.db
      .select()
      .from(t.evalCases)
      .where(this.agentCases(workspaceId, agentId))
      .orderBy(asc(t.evalCases.createdAt));
  }

  /** Latest non-pending result per case for one agent (DISTINCT ON case_id). */
  async latestResults(
    workspaceId: string,
    agentId: string,
    caseIds: string[],
  ): Promise<Map<string, LatestResultRow>> {
    if (caseIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([t.evalRunResults.caseId], {
        caseId: t.evalRunResults.caseId,
        runId: t.evalRunResults.runId,
        ranAt: t.evalRuns.startedAt,
        pass: t.evalRunResults.pass,
        error: t.evalRunResults.error,
        result: t.evalRunResults.result,
      })
      .from(t.evalRunResults)
      .innerJoin(t.evalRuns, eq(t.evalRunResults.runId, t.evalRuns.id))
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.agentId, agentId),
          ne(t.evalRunResults.status, 'pending'),
          inArray(t.evalRunResults.caseId, caseIds),
        ),
      )
      .orderBy(t.evalRunResults.caseId, desc(t.evalRuns.startedAt));
    return new Map(
      rows.map((r) => [r.caseId, { ...r, result: r.result as StoredResult | null }]),
    );
  }

  async getCase(workspaceId: string, id: string): Promise<EvalCaseRow | null> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)));
    return row ?? null;
  }

  async findCaseBySource(
    workspaceId: string,
    findingId: string,
    agentId: string,
  ): Promise<EvalCaseRow | null> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.sourceFindingId, findingId),
          eq(t.evalCases.ownerId, agentId),
          eq(t.evalCases.ownerKind, OWNER_AGENT),
        ),
      );
    return row ?? null;
  }

  async insertCase(values: NewCase): Promise<EvalCaseRow> {
    const [row] = await this.db
      .insert(t.evalCases)
      .values({ ...values, ownerKind: OWNER_AGENT })
      .returning();
    return row!;
  }

  /** Edits bump `version` and `updated_at` (AC-14). */
  async updateCase(
    workspaceId: string,
    id: string,
    patch: CasePatch,
  ): Promise<EvalCaseRow | null> {
    const [row] = await this.db
      .update(t.evalCases)
      .set({ ...patch, version: sql`${t.evalCases.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning();
    return row ?? null;
  }

  async confirmCase(workspaceId: string, id: string): Promise<EvalCaseRow | null> {
    const [row] = await this.db
      .update(t.evalCases)
      .set({ status: 'confirmed', version: sql`${t.evalCases.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning();
    return row ?? null;
  }

  async deleteCase(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  async confirmedCases(
    workspaceId: string,
    agentId: string,
    ids?: string[],
  ): Promise<EvalCaseRow[]> {
    const conds = [this.agentCases(workspaceId, agentId), eq(t.evalCases.status, 'confirmed')];
    if (ids && ids.length > 0) conds.push(inArray(t.evalCases.id, ids));
    return this.db
      .select()
      .from(t.evalCases)
      .where(and(...conds))
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
  }

  async countCases(
    workspaceId: string,
    agentId: string,
  ): Promise<{ confirmed: number; draft: number }> {
    const rows = await this.db
      .select({ status: t.evalCases.status, n: count() })
      .from(t.evalCases)
      .where(this.agentCases(workspaceId, agentId))
      .groupBy(t.evalCases.status);
    const out = { confirmed: 0, draft: 0 };
    for (const r of rows) out[r.status] = Number(r.n);
    return out;
  }

  // ------------------------------------------------------------ runs

  /** One transaction: the run plus a pending result row (with snapshot) per case. */
  async createRunWithSnapshots(run: NewRun, snapshots: NewSnapshot[]): Promise<EvalRunRow> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx.insert(t.evalRuns).values(run).returning();
        if (snapshots.length > 0) {
          await tx
            .insert(t.evalRunResults)
            .values(snapshots.map((s) => ({ ...s, runId: row!.id })));
        }
        return row!;
      });
    } catch (err) {
      if (isUniqueViolation(err, 'eval_runs_one_running_per_agent')) throw new RunInProgressError();
      throw err;
    }
  }

  async getRun(
    workspaceId: string,
    id: string,
  ): Promise<{ run: EvalRunRow; agentName: string | null; results: EvalResultRow[] } | null> {
    const [r] = await this.db
      .select({ run: t.evalRuns, agentName: t.agents.name })
      .from(t.evalRuns)
      .leftJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.id, id)));
    if (!r) return null;
    const results = await this.db
      .select()
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, id))
      .orderBy(asc(t.evalRunResults.ord));
    return { run: r.run, agentName: r.agentName, results };
  }

  /** Pending results of a run, by ord (the executor's work list). */
  async pendingResults(runId: string): Promise<EvalResultRow[]> {
    return this.db
      .select()
      .from(t.evalRunResults)
      .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.status, 'pending')))
      .orderBy(asc(t.evalRunResults.ord));
  }

  async listRuns(
    workspaceId: string,
    agentId: string,
    since: Date,
  ): Promise<{ run: EvalRunRow; agentName: string | null; casesDone: number }[]> {
    return this.runsWithProgress(
      and(
        eq(t.evalRuns.workspaceId, workspaceId),
        eq(t.evalRuns.agentId, agentId),
        gte(t.evalRuns.startedAt, since),
      ),
    );
  }

  async recentRuns(
    workspaceId: string,
    limit: number,
  ): Promise<{ run: EvalRunRow; agentName: string | null; casesDone: number }[]> {
    return this.runsWithProgress(eq(t.evalRuns.workspaceId, workspaceId), limit);
  }

  /** Last `n` completed full runs per agent, newest first within each agent. */
  async fullCompletedRunsPerAgent(
    workspaceId: string,
    n: number,
  ): Promise<{ run: EvalRunRow; agentName: string | null; casesDone: number }[]> {
    const ranked = this.db
      .select({
        id: t.evalRuns.id,
        rn: sql<number>`row_number() over (partition by ${t.evalRuns.agentId} order by ${t.evalRuns.startedAt} desc)`.as(
          'rn',
        ),
      })
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.status, 'completed'),
          eq(t.evalRuns.scope, 'full'),
        ),
      )
      .as('ranked');
    const rows = await this.db
      .select({ run: t.evalRuns, agentName: t.agents.name })
      .from(ranked)
      .innerJoin(t.evalRuns, eq(t.evalRuns.id, ranked.id))
      .leftJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(sql`${ranked.rn} <= ${n}`)
      .orderBy(desc(t.evalRuns.startedAt));
    return rows.map((r) => ({ ...r, casesDone: r.run.caseCount }));
  }

  /** Agents with at least one case, with confirmed/draft counts (AC-69). */
  async agentsWithCases(workspaceId: string): Promise<
    { agentId: string; name: string; model: string; confirmed: number; draft: number }[]
  > {
    const rows = await this.db
      .select({
        agentId: t.agents.id,
        name: t.agents.name,
        model: t.agents.model,
        confirmed: sql<number>`count(*) filter (where ${t.evalCases.status} = 'confirmed')`,
        draft: sql<number>`count(*) filter (where ${t.evalCases.status} = 'draft')`,
      })
      .from(t.evalCases)
      .innerJoin(t.agents, eq(t.evalCases.ownerId, t.agents.id))
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.ownerKind, OWNER_AGENT),
          eq(t.agents.workspaceId, workspaceId),
        ),
      )
      .groupBy(t.agents.id, t.agents.name, t.agents.model)
      .orderBy(asc(t.agents.name));
    return rows.map((r) => ({ ...r, confirmed: Number(r.confirmed), draft: Number(r.draft) }));
  }

  async runningRunsCount(workspaceId: string): Promise<number> {
    const [r] = await this.db
      .select({ n: count() })
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.status, 'running')));
    return Number(r?.n ?? 0);
  }

  async saveCaseResult(resultId: string, u: CaseResultUpdate): Promise<void> {
    await this.db
      .update(t.evalRunResults)
      .set({
        status: u.status,
        pass: u.pass,
        error: u.error,
        result: u.result,
        durationMs: u.durationMs,
        costUsd: u.costUsd,
        finishedAt: u.finishedAt,
      })
      .where(eq(t.evalRunResults.id, resultId));
  }

  async completeRun(
    id: string,
    agg: RunAggregate,
    finishedAt: Date,
    durationMs: number,
  ): Promise<void> {
    await this.db
      .update(t.evalRuns)
      .set({
        status: 'completed',
        recall: agg.recall,
        precision: agg.precision,
        citationAccuracy: agg.citation_accuracy,
        invalidCitations: agg.invalid_citations,
        passed: agg.passed,
        costUsd: agg.cost_usd,
        durationMs,
        finishedAt,
      })
      .where(eq(t.evalRuns.id, id));
  }

  async failRun(id: string, error: string): Promise<void> {
    await this.db
      .update(t.evalRuns)
      .set({
        status: 'failed',
        error,
        finishedAt: sql`now()`,
        durationMs: sql`(extract(epoch from now() - ${t.evalRuns.startedAt}) * 1000)::int`,
      })
      .where(and(eq(t.evalRuns.id, id), eq(t.evalRuns.status, 'running')));
  }

  /** Boot reaper: mark orphaned running runs failed (AC-37, NFR-13). Returns the count. */
  async reapRunning(): Promise<number> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({
        status: 'failed',
        error: 'api_restarted',
        finishedAt: sql`now()`,
        durationMs: sql`(extract(epoch from now() - ${t.evalRuns.startedAt}) * 1000)::int`,
      })
      .where(eq(t.evalRuns.status, 'running'))
      .returning({ id: t.evalRuns.id });
    return rows.length;
  }

  // ------------------------------------------------------------ helpers

  private agentCases(workspaceId: string, agentId: string) {
    return and(
      eq(t.evalCases.workspaceId, workspaceId),
      eq(t.evalCases.ownerKind, OWNER_AGENT),
      eq(t.evalCases.ownerId, agentId),
    );
  }

  private async runsWithProgress(
    where: ReturnType<typeof and>,
    limit?: number,
  ): Promise<{ run: EvalRunRow; agentName: string | null; casesDone: number }[]> {
    const q = this.db
      .select({
        run: t.evalRuns,
        agentName: t.agents.name,
        casesDone: sql<number>`(select count(*) from ${t.evalRunResults} where ${t.evalRunResults.runId} = ${t.evalRuns.id} and ${t.evalRunResults.status} <> 'pending')`,
      })
      .from(t.evalRuns)
      .leftJoin(t.agents, eq(t.evalRuns.agentId, t.agents.id))
      .where(where)
      .orderBy(desc(t.evalRuns.startedAt));
    const rows = await (limit ? q.limit(limit) : q);
    return rows.map((r) => ({ ...r, casesDone: Number(r.casesDone) }));
  }
}
