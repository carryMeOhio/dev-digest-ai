// Covers (SPEC-04, hermetic service test):
//  NFR-10 one log line when a multi-run starts and one when it finishes, carrying
//         multi-run id, PR id, agent count, final status, wall time and total cost
//         only (no diff text, prompt text or secrets)
import { describe, it, expect, vi, afterEach } from 'vitest';
import { MultiAgentService } from '../src/modules/multi-agent/service.js';
import { ReviewService } from '../src/modules/reviews/public.js';
import type { MultiAgentRepository } from '../src/modules/multi-agent/repository.js';
import type { Container } from '../src/platform/container.js';

const ranAt = new Date('2026-01-01T00:00:00.000Z');
const finishedAt = new Date('2026-01-01T00:00:05.000Z');
const SECRET_PROMPT = 'SYSTEM_PROMPT_SECRET_TEXT';

const agents = ['a1', 'a2'].map((id) => ({ id, name: id, provider: 'openai', model: 'm', systemPrompt: SECRET_PROMPT }));

function fakeRepo(): MultiAgentRepository {
  return {
    pullExists: async () => true,
    createWithRuns: async () => ({ multiRunId: 'mr-1', runIds: ['r1', 'r2'] }),
    setFinished: async () => undefined,
    getHeader: async () => ({ id: 'mr-1', prId: 'pr-1', ranAt, finishedAt, prNumber: 7, prTitle: 'T' }),
    columnRows: async () =>
      ['r1', 'r2'].map((runId, i) => ({
        runId,
        agentId: agents[i]!.id,
        agentName: agents[i]!.name,
        provider: 'openai',
        model: 'm',
        status: 'done',
        ranAt,
        durationMs: 1000,
        costUsd: 0.02,
        error: null,
        score: 80,
        reviewId: null,
        verdict: null,
        summary: null,
        reviewScore: null,
      })),
    findingsForReviews: async () => [],
  } as unknown as MultiAgentRepository;
}

const container = {
  config: { multiAgentConcurrency: 4 },
  agentsRepo: { getById: async (_ws: string, id: string) => agents.find((a) => a.id === id) },
} as unknown as Container;

afterEach(() => vi.restoreAllMocks());

describe('MultiAgentService logging (NFR-10)', () => {
  it('logs exactly one start line and one finish line with only the allowed fields', async () => {
    vi.spyOn(ReviewService.prototype, 'runQueuedJobs').mockResolvedValue(undefined);
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const svc = new MultiAgentService(container, fakeRepo());

    await svc.start('ws-1', 'pr-1', ['a1', 'a2'], logger);
    await vi.waitFor(() => expect(logger.info).toHaveBeenCalledTimes(2));

    const [start, finish] = logger.info.mock.calls as [[Record<string, unknown>, string], [Record<string, unknown>, string]];
    // would fail if: extra fields (prompt/diff/secret) were logged, or a line was missing/duplicated
    expect(Object.keys(start[0]).sort()).toEqual(['agentCount', 'multiRunId', 'prId']);
    expect(start[0]).toMatchObject({ multiRunId: 'mr-1', prId: 'pr-1', agentCount: 2 });
    expect(Object.keys(finish[0]).sort()).toEqual(['agentCount', 'multiRunId', 'prId', 'status', 'totalCostUsd', 'wallMs']);
    expect(finish[0]).toMatchObject({
      multiRunId: 'mr-1',
      prId: 'pr-1',
      agentCount: 2,
      status: 'done',
      wallMs: 5000,
      totalCostUsd: 0.04,
    });
    expect(logger.error).not.toHaveBeenCalled();
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(SECRET_PROMPT);
  });
});
