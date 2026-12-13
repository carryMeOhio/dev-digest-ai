import type { EvalDashboard } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { RECENT_RUNS_LIMIT, SPARKLINE_RUNS } from './constants.js';
import { EvalRepository } from './repository.js';
import { toRunSummary } from './mappers.js';

export class EvalDashboardService {
  constructor(
    container: Container,
    private repo: EvalRepository = new EvalRepository(container.db),
  ) {}

  async get(ws: string): Promise<EvalDashboard> {
    const [agents, fullRuns, recent] = await Promise.all([
      this.repo.agentsWithCases(ws),
      this.repo.fullCompletedRunsPerAgent(ws, SPARKLINE_RUNS),
      this.repo.recentRuns(ws, RECENT_RUNS_LIMIT),
    ]);

    // fullRuns is newest first; group per agent.
    const byAgent = new Map<string, typeof fullRuns>();
    for (const r of fullRuns) {
      const list = byAgent.get(r.run.agentId) ?? [];
      list.push(r);
      byAgent.set(r.run.agentId, list);
    }

    return {
      agents: agents.map((a) => {
        const runs = byAgent.get(a.agentId) ?? [];
        const latest = runs[0];
        return {
          agent_id: a.agentId,
          name: a.name,
          model: a.model,
          case_count: a.confirmed,
          draft_count: a.draft,
          last_run: latest ? toRunSummary(latest.run, latest.agentName, latest.casesDone) : null,
          recall_series: [...runs]
            .reverse()
            .map((r) => r.run.recall)
            .filter((v): v is number => v != null),
        };
      }),
      recent_runs: recent.map((r) => toRunSummary(r.run, r.agentName, r.casesDone)),
      has_cases: agents.length > 0,
    };
  }
}
