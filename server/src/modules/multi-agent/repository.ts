import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { AgentRow, FindingRow } from '../../db/rows.js';
import { ESTIMATE_SAMPLE } from './constants.js';

/**
 * Multi-agent data access. The only layer here that touches Drizzle.
 * Every query is scoped by workspace (directly, or through the scoped multi-run / PR).
 */

export type MultiRunHeader = {
  id: string;
  prId: string;
  ranAt: Date;
  finishedAt: Date | null;
  prNumber: number | null;
  prTitle: string | null;
};

export type ColumnRow = {
  runId: string;
  agentId: string | null;
  agentName: string | null;
  provider: string | null;
  model: string | null;
  status: string | null;
  ranAt: Date;
  durationMs: number | null;
  costUsd: number | null;
  error: string | null;
  score: number | null;
  reviewId: string | null;
  verdict: string | null;
  summary: string | null;
  reviewScore: number | null;
};

export class MultiAgentRepository {
  constructor(private db: Db) {}

  /** True when the PR belongs to the workspace. */
  async pullExists(workspaceId: string, prId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.id, prId), eq(t.pullRequests.workspaceId, workspaceId)));
    return !!row;
  }

  /**
   * Atomically refuse when a column of this PR's multi-run is in flight, else create the
   * multi-run and one `queued` run per agent in request order (AC-1, AC-4).
   */
  async createWithRuns(input: {
    workspaceId: string;
    prId: string;
    agents: AgentRow[];
  }): Promise<{ conflict: string } | { multiRunId: string; runIds: string[] }> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.prId}))`);

      const [active] = await tx
        .select({ id: t.multiAgentRuns.id })
        .from(t.multiAgentRuns)
        .innerJoin(t.agentRuns, eq(t.agentRuns.multiAgentRunId, t.multiAgentRuns.id))
        .where(
          and(
            eq(t.multiAgentRuns.prId, input.prId),
            eq(t.multiAgentRuns.workspaceId, input.workspaceId),
            inArray(t.agentRuns.status, ['queued', 'running']),
          ),
        )
        .limit(1);
      if (active) return { conflict: active.id };

      const [multi] = await tx
        .insert(t.multiAgentRuns)
        .values({ workspaceId: input.workspaceId, prId: input.prId })
        .returning({ id: t.multiAgentRuns.id });
      const multiRunId = multi!.id;

      const runIds: string[] = [];
      for (const [i, agent] of input.agents.entries()) {
        const [run] = await tx
          .insert(t.agentRuns)
          .values({
            workspaceId: input.workspaceId,
            agentId: agent.id,
            prId: input.prId,
            provider: agent.provider,
            model: agent.model,
            status: 'queued',
            multiAgentRunId: multiRunId,
            multiAgentPosition: i,
            source: 'local',
          })
          .returning({ id: t.agentRuns.id });
        runIds.push(run!.id);
      }
      return { multiRunId, runIds };
    });
  }

  async getHeader(workspaceId: string, id: string): Promise<MultiRunHeader | undefined> {
    const [row] = await this.db
      .select({
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
        ranAt: t.multiAgentRuns.ranAt,
        finishedAt: t.multiAgentRuns.finishedAt,
        prNumber: t.pullRequests.number,
        prTitle: t.pullRequests.title,
      })
      .from(t.multiAgentRuns)
      .leftJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(and(eq(t.multiAgentRuns.id, id), eq(t.multiAgentRuns.workspaceId, workspaceId)));
    return row;
  }

  async latestIdForPull(workspaceId: string, prId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: t.multiAgentRuns.id })
      .from(t.multiAgentRuns)
      .where(and(eq(t.multiAgentRuns.prId, prId), eq(t.multiAgentRuns.workspaceId, workspaceId)))
      .orderBy(desc(t.multiAgentRuns.ranAt))
      .limit(1);
    return row?.id ?? null;
  }

  /** Columns in request order. Deleted runs are simply absent (AC-23). */
  async columnRows(multiRunId: string): Promise<ColumnRow[]> {
    return this.db
      .select({
        runId: t.agentRuns.id,
        agentId: t.agentRuns.agentId,
        agentName: t.agents.name,
        provider: t.agentRuns.provider,
        model: t.agentRuns.model,
        status: t.agentRuns.status,
        ranAt: t.agentRuns.ranAt,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        error: t.agentRuns.error,
        score: t.agentRuns.score,
        reviewId: t.reviews.id,
        verdict: t.reviews.verdict,
        summary: t.reviews.summary,
        reviewScore: t.reviews.score,
      })
      .from(t.agentRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .leftJoin(t.reviews, eq(t.reviews.runId, t.agentRuns.id))
      .where(eq(t.agentRuns.multiAgentRunId, multiRunId))
      .orderBy(asc(t.agentRuns.multiAgentPosition), asc(t.agentRuns.ranAt));
  }

  async findingsForReviews(reviewIds: string[]): Promise<FindingRow[]> {
    if (reviewIds.length === 0) return [];
    return this.db.select().from(t.findings).where(inArray(t.findings.reviewId, reviewIds));
  }

  async setFinished(id: string): Promise<void> {
    await this.db
      .update(t.multiAgentRuns)
      .set({ finishedAt: sql`now()` })
      .where(and(eq(t.multiAgentRuns.id, id), sql`${t.multiAgentRuns.finishedAt} is null`));
  }

  /** Each workspace agent's last ESTIMATE_SAMPLE `done` local runs across all PRs; CI runs are excluded (AC-25). */
  async estimateRows(
    workspaceId: string,
  ): Promise<{ agentId: string; durationMs: number | null; costUsd: number | null }[]> {
    const rows = await this.db.execute(sql`
      select agent_id as "agentId", duration_ms as "durationMs", cost_usd as "costUsd"
      from (
        select agent_id, duration_ms, cost_usd,
               row_number() over (partition by agent_id order by ran_at desc) as rn
        from agent_runs
        where workspace_id = ${workspaceId} and status = 'done' and source = 'local' and agent_id is not null
      ) x
      where rn <= ${ESTIMATE_SAMPLE}
    `);
    return [...rows] as unknown as { agentId: string; durationMs: number | null; costUsd: number | null }[];
  }

  /** Latest review summary per agent on this PR (AC-25, AC-28). */
  async lastSummaries(workspaceId: string, prId: string): Promise<Map<string, string>> {
    const rows = await this.db
      .selectDistinctOn([t.reviews.agentId], { agentId: t.reviews.agentId, summary: t.reviews.summary })
      .from(t.reviews)
      .where(
        and(
          eq(t.reviews.prId, prId),
          eq(t.reviews.workspaceId, workspaceId),
          eq(t.reviews.kind, 'review'),
          sql`${t.reviews.agentId} is not null`,
        ),
      )
      .orderBy(t.reviews.agentId, desc(t.reviews.createdAt));
    const out = new Map<string, string>();
    for (const r of rows) if (r.agentId && r.summary) out.set(r.agentId, r.summary);
    return out;
  }
}
