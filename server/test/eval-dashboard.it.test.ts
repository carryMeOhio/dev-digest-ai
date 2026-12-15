// Covers: AC-69 (agents with cases only, last full run, sparkline), AC-70 (20 newest runs, newest first), AC-78 (draft_count), AC-43 (subset/failed excluded from last_run), AC-71 (server side: has_cases false)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EvalDashboard } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { appWith, defaultWorkspaceId, insertAgent, insertCase } from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('GET /eval/dashboard (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  const db = () => pg.handle.db;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    ws = await defaultWorkspaceId(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const snapshot = { provider: 'openai', model: 'm', agent_version: 1, system_prompt: 's', strategy: 'single-pass', skills: [] } as never;
  const run = (agentId: string, minutesAgo: number, over: Partial<typeof t.evalRuns.$inferInsert> = {}) => {
    const at = new Date(Date.now() - minutesAgo * 60_000);
    return db().insert(t.evalRuns).values({
      workspaceId: ws, agentId, status: 'completed', scope: 'full', provider: 'openai', model: 'm', agentVersion: 1,
      promptHash: 'h', datasetVersion: 'd', configSnapshot: snapshot, caseCount: 2, passed: 1, recall: 0.5, precision: 0.5,
      citationAccuracy: 1, startedAt: at, finishedAt: at, durationMs: 10, ...over,
    }).returning();
  };

  it('AC-71: empty workspace -> has_cases false, no agents, no runs', async () => {
    // Would fail if: the empty state could not be detected from the payload.
    const app = await appWith(db());
    const body = EvalDashboard.parse((await app.inject({ method: 'GET', url: '/eval/dashboard' })).json());
    expect([body.has_cases, body.agents.length, body.recent_runs.length]).toEqual([false, 0, 0]);
    await app.close();
  });

  it('AC-69/70/78/43: agent rows, drafts, last full run, 20 newest runs', async () => {
    // Would fail if: case-less agents listed, subset/failed runs used for last_run, or recent runs not capped/sorted.
    const app = await appWith(db());
    const withCases = await insertAgent(db(), ws, 'with-cases');
    await insertAgent(db(), ws, 'no-cases');
    await insertCase(db(), ws, withCases.id);
    await insertCase(db(), ws, withCases.id);
    await insertCase(db(), ws, withCases.id, { status: 'draft' });

    for (let i = 0; i < 25; i++) await run(withCases.id, 100 + i * 10, { recall: 0.5 });
    const [fullNewest] = await run(withCases.id, 50, { recall: 0.9 }); // newest full completed
    await run(withCases.id, 5, { scope: 'subset', recall: 0.1 });
    await run(withCases.id, 2, { status: 'failed', recall: null });

    const body = EvalDashboard.parse((await app.inject({ method: 'GET', url: '/eval/dashboard' })).json());
    expect(body.has_cases).toBe(true);
    expect(body.agents.map((a) => a.name)).toEqual(['with-cases']);
    const row = body.agents[0]!;
    expect([row.case_count, row.draft_count]).toEqual([2, 1]);
    expect(row.last_run!.id).toBe(fullNewest!.id);
    expect(row.recall_series.length).toBeLessThanOrEqual(10);
    expect(row.recall_series.at(-1)).toBe(0.9);

    expect(body.recent_runs).toHaveLength(20);
    const times = body.recent_runs.map((r) => new Date(r.started_at).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(body.recent_runs[0]!.status).toBe('failed');
    await app.close();
  });
});
