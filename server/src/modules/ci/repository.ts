import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { WorkflowRunSummary } from '@devdigest/shared';
import type { IngestRecord } from './ingest.js';

export type InstallationRow = typeof t.ciInstallations.$inferSelect;
export type RepoRow = typeof t.repos.$inferSelect;

export interface InstallationWithLastRun {
  installation: InstallationRow;
  lastRunStatus: string | null;
  lastRunAt: Date | null;
}

export interface CiRunListRow {
  id: string;
  ciInstallationId: string | null;
  prNumber: number | null;
  ranAt: Date | null;
  status: string | null;
  findingsCount: number | null;
  costUsd: number | null;
  githubUrl: string | null;
  source: string | null;
  verdict: string | null;
  repo: string | null;
  agentName: string | null;
  durationMs: number | null;
}

export interface GhaInstallationRow {
  id: string;
  agentId: string;
  workspaceId: string;
  repo: string;
  workflowFile: string;
}

export interface UpsertInstallation {
  agentId: string;
  repo: string;
  workflowFile: string;
  agentVersion: number;
  triggers: string[];
  postAs: string;
}

class DuplicateRun extends Error {}

/** CI data-access layer. The ONLY place in the module that touches Drizzle. */
export class CiRepository {
  constructor(private db: Db) {}

  async findRepoByFullName(workspaceId: string, fullName: string): Promise<RepoRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, fullName)));
    return row;
  }

  /** One row per (agent, repo, target); re-install refreshes values but keeps status (D4). */
  async upsertInstallation(v: UpsertInstallation): Promise<InstallationRow> {
    const [row] = await this.db
      .insert(t.ciInstallations)
      .values({
        agentId: v.agentId,
        repo: v.repo,
        targetType: 'gha',
        status: 'pending',
        workflowFile: v.workflowFile,
        agentVersion: v.agentVersion,
        triggers: v.triggers,
        postAs: v.postAs,
      })
      .onConflictDoUpdate({
        target: [t.ciInstallations.agentId, t.ciInstallations.repo, t.ciInstallations.targetType],
        set: {
          installedAt: new Date(),
          workflowFile: v.workflowFile,
          agentVersion: v.agentVersion,
          triggers: v.triggers,
          postAs: v.postAs,
        },
      })
      .returning();
    return row!;
  }

  async listInstallations(
    workspaceId: string,
    agentId: string,
  ): Promise<InstallationWithLastRun[]> {
    const rows = await this.db
      .select({ installation: t.ciInstallations })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.agentId, agentId)))
      .orderBy(desc(t.ciInstallations.installedAt));
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.installation.id);
    const last = await this.db
      .selectDistinctOn([t.ciRuns.ciInstallationId], {
        installationId: t.ciRuns.ciInstallationId,
        status: t.ciRuns.status,
        ranAt: t.ciRuns.ranAt,
      })
      .from(t.ciRuns)
      .where(inArray(t.ciRuns.ciInstallationId, ids))
      .orderBy(t.ciRuns.ciInstallationId, desc(t.ciRuns.ranAt));
    const byId = new Map(last.map((l) => [l.installationId, l]));
    return rows.map((r) => ({
      installation: r.installation,
      lastRunStatus: byId.get(r.installation.id)?.status ?? null,
      lastRunAt: byId.get(r.installation.id)?.ranAt ?? null,
    }));
  }

  async listRuns(
    workspaceId: string,
    opts: { agentId?: string; limit: number },
  ): Promise<CiRunListRow[]> {
    const where = opts.agentId
      ? and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.agentId, opts.agentId))
      : eq(t.agentRuns.workspaceId, workspaceId);
    return this.db
      .select({
        id: t.ciRuns.id,
        ciInstallationId: t.ciRuns.ciInstallationId,
        prNumber: t.ciRuns.prNumber,
        ranAt: t.ciRuns.ranAt,
        status: t.ciRuns.status,
        findingsCount: t.ciRuns.findingsCount,
        costUsd: t.ciRuns.costUsd,
        githubUrl: t.ciRuns.githubUrl,
        source: t.ciRuns.source,
        verdict: t.ciRuns.verdict,
        repo: t.ciRuns.repo,
        agentName: t.agents.name,
        durationMs: t.agentRuns.durationMs,
      })
      .from(t.ciRuns)
      .innerJoin(t.agentRuns, eq(t.ciRuns.agentRunId, t.agentRuns.id))
      .leftJoin(t.agents, eq(t.agentRuns.agentId, t.agents.id))
      .where(where)
      .orderBy(desc(t.ciRuns.ranAt))
      .limit(opts.limit);
  }

  // ---- ingest ----------------------------------------------------------

  /** Which of these GitHub run ids are already stored. */
  async existingRunIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .select({ id: t.ciRuns.githubRunId })
      .from(t.ciRuns)
      .where(inArray(t.ciRuns.githubRunId, ids));
    return new Set(rows.map((r) => r.id).filter((x): x is string => x !== null));
  }

  async listGhaInstallations(workspaceId: string): Promise<GhaInstallationRow[]> {
    return this.db
      .select({
        id: t.ciInstallations.id,
        agentId: t.ciInstallations.agentId,
        workspaceId: t.agents.workspaceId,
        repo: t.ciInstallations.repo,
        workflowFile: t.ciInstallations.workflowFile,
      })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.targetType, 'gha')));
  }

  /**
   * One transaction per workflow run: agent_runs + ci_runs, then activate the
   * installation. A concurrent duplicate (unique github_run_id) rolls back so
   * only one agent_runs row survives (AC-55). Returns false when skipped.
   */
  async ingestRun(args: {
    installation: GhaInstallationRow;
    run: WorkflowRunSummary;
    record: IngestRecord;
  }): Promise<boolean> {
    const { installation, run, record } = args;
    const ranAt = new Date(run.ranAt);
    try {
      await this.db.transaction(async (tx) => {
        const [agentRun] = await tx
          .insert(t.agentRuns)
          .values({
            workspaceId: installation.workspaceId,
            agentId: installation.agentId,
            prId: null,
            ranAt,
            provider: null,
            model: null,
            durationMs: record.durationMs,
            costUsd: record.costUsd,
            status: record.kind === 'ok' ? 'done' : 'failed',
            error: record.kind === 'failed' ? record.reason : null,
            source: 'ci',
            findingsCount: record.findingsCount,
            blockers: record.blockers,
          })
          .returning({ id: t.agentRuns.id });
        const inserted = await tx
          .insert(t.ciRuns)
          .values({
            agentRunId: agentRun!.id,
            ciInstallationId: installation.id,
            prNumber: record.prNumber,
            githubRunId: String(run.id),
            githubUrl: run.url,
            repo: installation.repo,
            verdict: record.verdict,
            status: record.status,
            findingsCount: record.findingsCount,
            costUsd: record.costUsd,
            ranAt,
            source: 'ci',
          })
          .onConflictDoNothing({ target: t.ciRuns.githubRunId })
          .returning({ id: t.ciRuns.id });
        if (inserted.length === 0) throw new DuplicateRun();
        await tx
          .update(t.ciInstallations)
          .set({ status: 'active' })
          .where(
            and(eq(t.ciInstallations.id, installation.id), eq(t.ciInstallations.status, 'pending')),
          );
      });
      return true;
    } catch (err) {
      if (err instanceof DuplicateRun) return false;
      throw err;
    }
  }
}
