import type {
  AgentColumn,
  AgentEstimates,
  MultiAgentColumnStatus,
  MultiAgentRun,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { ReviewService, findingRowToDto, type Logger } from '../reviews/public.js';
import type { AgentRow } from '../../db/rows.js';
import { MultiAgentRepository } from './repository.js';
import { buildGroups } from './grouping.js';
import { deriveMultiRunStatus, meanEstimate, totalCost, wallClockMs } from './helpers.js';
import { DELETED_AGENT_LABEL } from './constants.js';

export class MultiAgentService {
  constructor(
    private container: Container,
    private repo: MultiAgentRepository = new MultiAgentRepository(container.db),
  ) {}

  async start(workspaceId: string, prId: string, agentIds: string[], logger: Logger): Promise<MultiAgentRun> {
    // Validate everything before any write (AC-3).
    if (!(await this.repo.pullExists(workspaceId, prId))) throw new NotFoundError('Pull request not found');
    const agents: AgentRow[] = [];
    for (const id of agentIds) {
      const agent = await this.container.agentsRepo.getById(workspaceId, id);
      if (!agent) throw new NotFoundError('Agent not found');
      agents.push(agent);
    }

    const created = await this.repo.createWithRuns({ workspaceId, prId, agents });
    if ('conflict' in created) {
      throw new AppError('multi_run_active', 'A multi-agent review is already running for this PR', 409, {
        multi_agent_run_id: created.conflict,
      });
    }
    const { multiRunId, runIds } = created;
    const agentCount = agents.length;
    logger.info({ multiRunId, prId, agentCount }, 'multi-agent run started');

    const jobs = agents.map((agent, i) => ({ agent, runId: runIds[i]! }));
    void new ReviewService(this.container)
      .runQueuedJobs(
        workspaceId,
        prId,
        jobs,
        { concurrency: this.container.config.multiAgentConcurrency },
        logger,
      )
      .catch((err: unknown) => {
        logger.error({ multiRunId, prId, err: err instanceof Error ? err.message : 'unknown' }, 'multi-agent run failed');
      })
      .finally(async () => {
        try {
          await this.repo.setFinished(multiRunId);
          const r = await this.get(workspaceId, multiRunId);
          logger.info(
            {
              multiRunId,
              prId,
              agentCount,
              status: r.status,
              wallMs: r.total_duration_ms,
              totalCostUsd: r.total_cost_usd,
            },
            'multi-agent run finished',
          );
        } catch {
          // Finish bookkeeping is best-effort; the boot reaper finalizes stragglers.
        }
      });

    return this.get(workspaceId, multiRunId);
  }

  async get(workspaceId: string, id: string): Promise<MultiAgentRun> {
    const header = await this.repo.getHeader(workspaceId, id);
    if (!header) throw new NotFoundError('Multi-agent run not found');

    const rows = await this.repo.columnRows(id);
    const reviewIds = rows.flatMap((r) => (r.reviewId ? [r.reviewId] : []));
    const findingRows = await this.repo.findingsForReviews(reviewIds);
    const byReview = new Map<string, ReturnType<typeof findingRowToDto>[]>();
    for (const f of findingRows) {
      const list = byReview.get(f.reviewId) ?? [];
      list.push(findingRowToDto(f));
      byReview.set(f.reviewId, list);
    }

    const columns: AgentColumn[] = rows.map((r) => ({
      run_id: r.runId,
      agent_id: r.agentId,
      agent_name: r.agentName ?? DELETED_AGENT_LABEL,
      provider: r.provider,
      model: r.model,
      status: (r.status ?? 'failed') as MultiAgentColumnStatus,
      verdict: r.verdict,
      score: r.reviewScore ?? r.score,
      summary: r.summary,
      duration_ms: r.durationMs,
      cost_usd: r.costUsd,
      error: r.error,
      started_at: r.ranAt.toISOString(),
      findings: r.reviewId ? (byReview.get(r.reviewId) ?? []) : [],
    }));

    const status = deriveMultiRunStatus(columns.map((c) => c.status));
    return {
      id: header.id,
      pr_id: header.prId,
      pr_number: header.prNumber,
      pr_title: header.prTitle,
      ran_at: header.ranAt.toISOString(),
      status,
      agent_count: columns.length,
      concurrency: this.container.config.multiAgentConcurrency,
      total_duration_ms: wallClockMs(header.ranAt, header.finishedAt, status),
      total_cost_usd: totalCost(columns),
      columns,
      groups: buildGroups(columns),
    };
  }

  async latest(workspaceId: string, prId: string): Promise<MultiAgentRun | null> {
    if (!(await this.repo.pullExists(workspaceId, prId))) throw new NotFoundError('Pull request not found');
    const id = await this.repo.latestIdForPull(workspaceId, prId);
    return id ? this.get(workspaceId, id) : null;
  }

  async estimates(workspaceId: string, prId: string): Promise<AgentEstimates> {
    if (!(await this.repo.pullExists(workspaceId, prId))) throw new NotFoundError('Pull request not found');
    const [agents, rows, summaries] = await Promise.all([
      this.container.agentsRepo.list(workspaceId),
      this.repo.estimateRows(workspaceId),
      this.repo.lastSummaries(workspaceId, prId),
    ]);
    const byAgent = new Map<string, { durationMs: number | null; costUsd: number | null }[]>();
    for (const r of rows) {
      const list = byAgent.get(r.agentId) ?? [];
      list.push(r);
      byAgent.set(r.agentId, list);
    }
    return {
      pr_id: prId,
      concurrency: this.container.config.multiAgentConcurrency,
      estimates: agents.map((a) => ({
        agent_id: a.id,
        agent_name: a.name,
        enabled: a.enabled,
        provider: a.provider,
        model: a.model,
        ...meanEstimate(byAgent.get(a.id) ?? []),
        last_summary: summaries.get(a.id) ?? null,
      })),
    };
  }
}
