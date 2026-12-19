// Covers: S2 — upsert key is one row per (agent, repo, target); duplicate github_run_id is rejected (AC-28, AC-55).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { defaultWorkspaceId, makeAgentAndRepo } from './helpers/ci-it.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

d('ci schema constraints (testcontainers)', () => {
  let pg: PgFixture;
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('rejects a second installation for the same (agent, repo, target)', async () => {
    const { agent } = await makeAgentAndRepo(pg, await defaultWorkspaceId(pg));
    const row = { agentId: agent.id, repo: 'acme/x', targetType: 'gha' as const };
    await pg.handle.db.insert(t.ciInstallations).values(row);
    // Same key twice would create duplicate tab rows.
    await expect(pg.handle.db.insert(t.ciInstallations).values(row)).rejects.toThrow();
    // A different target for the same agent/repo is a different key.
    await pg.handle.db.insert(t.ciInstallations).values({ ...row, targetType: 'circle' });
  });

  it('rejects a duplicate github_run_id but allows multiple NULLs', async () => {
    await pg.handle.db.insert(t.ciRuns).values({ githubRunId: '4242' });
    await expect(pg.handle.db.insert(t.ciRuns).values({ githubRunId: '4242' })).rejects.toThrow();
    // Legacy rows without a GitHub run id must not collide.
    await pg.handle.db.insert(t.ciRuns).values([{ githubRunId: null }, { githubRunId: null }]);
  });
});
