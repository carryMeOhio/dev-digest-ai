// Covers: AC-76 (DELETE /agents/:id removes the agent's eval cases, runs and run results, and only those)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { appWith, defaultWorkspaceId, insertAgent, insertCase, waitRun } from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('agent delete cascades eval data (Testcontainers pg)', () => {
  let pg: PgFixture;
  afterAll(async () => {
    await pg?.stop();
  });
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });

  it('removes cases, runs and results of the deleted agent but not another agent', async () => {
    // Would fail if: eval rows were orphaned (owner_id has no FK) or another agent's rows were deleted.
    const db = pg.handle.db;
    const ws = await defaultWorkspaceId(db);
    const app = await appWith(db);
    const doomed = await insertAgent(db, ws);
    const keeper = await insertAgent(db, ws);
    await insertCase(db, ws, doomed.id);
    await insertCase(db, ws, keeper.id);
    const runId = (await app.inject({ method: 'POST', url: `/agents/${doomed.id}/eval-runs`, payload: {} })).json().id;
    await waitRun(db, runId);

    const res = await app.inject({ method: 'DELETE', url: `/agents/${doomed.id}` });
    expect(res.statusCode).toBe(200);

    expect(await db.select().from(t.evalCases).where(eq(t.evalCases.ownerId, doomed.id))).toHaveLength(0);
    expect(await db.select().from(t.evalRuns).where(eq(t.evalRuns.agentId, doomed.id))).toHaveLength(0);
    expect(await db.select().from(t.evalRunResults).where(eq(t.evalRunResults.runId, runId))).toHaveLength(0);
    expect(await db.select().from(t.evalCases).where(eq(t.evalCases.ownerId, keeper.id))).toHaveLength(1);
    await app.close();
  });
});
