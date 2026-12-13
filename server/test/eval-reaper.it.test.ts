// Covers: AC-37 (boot marks running eval runs failed before accepting requests), NFR-13 (finished_at and duration_ms set on the reaped run)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { appWith, defaultWorkspaceId, insertAgent } from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('eval run boot reaper (Testcontainers pg)', () => {
  let pg: PgFixture;
  afterAll(async () => {
    await pg?.stop();
  });
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });

  it('buildApp() fails orphaned running runs and leaves finished ones alone', async () => {
    // Would fail if: running rows survived a restart, or completed rows were touched.
    const db = pg.handle.db;
    const ws = await defaultWorkspaceId(db);
    const agent = await insertAgent(db, ws);
    const other = await insertAgent(db, ws);
    const base = {
      workspaceId: ws, scope: 'full' as const, provider: 'openai', model: 'm', agentVersion: 1, promptHash: 'h',
      datasetVersion: 'd', caseCount: 1,
      configSnapshot: { provider: 'openai', model: 'm', agent_version: 1, system_prompt: 's', strategy: 'single-pass', skills: [] } as never,
    };
    const [orphan] = await db.insert(t.evalRuns).values({ ...base, agentId: agent.id, status: 'running' }).returning();
    const [finished] = await db.insert(t.evalRuns).values({ ...base, agentId: other.id, status: 'completed', finishedAt: new Date() }).returning();

    const app = await appWith(db);
    const [a] = await db.select().from(t.evalRuns).where(eq(t.evalRuns.id, orphan!.id));
    const [b] = await db.select().from(t.evalRuns).where(eq(t.evalRuns.id, finished!.id));
    expect(a!.status).toBe('failed');
    expect(a!.finishedAt).not.toBeNull();
    expect(a!.durationMs).not.toBeNull();
    expect(b!.status).toBe('completed');
    await app.close();
  });
});
