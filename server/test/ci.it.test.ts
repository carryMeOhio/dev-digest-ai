// Covers: S5 — AC-5 (preview writes nothing), AC-22/AC-24 (one commit on default branch, PR reused),
// AC-28 (one row, version stored, active stays active), AC-90 (provider guard), NFR-6 (workspace
// isolation), AC-61 (list = 100 newest first), AC-69/74 tab data.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { appFor, defaultWorkspaceId, makeAgentAndRepo, runnerBundleBuilt } from './helpers/ci-it.js';

const d = (await dockerAvailable()) && runnerBundleBuilt ? describe : describe.skip;

d('CI module routes (testcontainers)', () => {
  let pg: PgFixture;
  let ws: string;
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    ws = await defaultWorkspaceId(pg);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const body = (repo: string, extra: Record<string, unknown> = {}) => ({ repo, ...extra });

  it('preview returns files and writes no GitHub call and no row (AC-5)', async () => {
    const { agent, repo } = await makeAgentAndRepo(pg, ws);
    const gh = new MockGitHubClient();
    const app = await appFor(pg, gh);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci/preview`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(200);
    // 4 fixed files (manifest, memory, runner, workflow) with no skills linked.
    expect(res.json().map((f: { path: string }) => f.path)).toContain('.devdigest/memory.jsonl');
    expect(gh.committed).toHaveLength(0);
    expect(gh.openedPrs).toHaveLength(0);
    expect(await pg.handle.db.select().from(t.ciInstallations).where(eq(t.ciInstallations.agentId, agent.id))).toHaveLength(0);
    await app.close();
  });

  it('install commits once on the repo default branch, reuses the PR and keeps one row (AC-22/24/28)', async () => {
    const { agent, repo } = await makeAgentAndRepo(pg, ws, { defaultBranch: 'trunk' });
    const gh = new MockGitHubClient();
    const app = await appFor(pg, gh);
    const url = `/agents/${agent.id}/export-ci`;
    const r1 = await app.inject({ method: 'POST', url, payload: body(repo.fullName) });
    expect(r1.statusCode).toBe(200);
    expect(gh.committed).toHaveLength(1);
    expect(gh.committed[0]).toMatchObject({ base: 'trunk', branch: 'devdigest/ci' });
    expect(r1.json().installation).toMatchObject({ status: 'pending', agent_version: 1 });

    // Activate the row, bump the agent version, then re-install.
    await pg.handle.db.update(t.ciInstallations).set({ status: 'active' }).where(eq(t.ciInstallations.agentId, agent.id));
    await pg.handle.db.update(t.agents).set({ version: 2 }).where(eq(t.agents.id, agent.id));
    const r2 = await app.inject({ method: 'POST', url, payload: body(repo.fullName) });
    expect(r2.statusCode).toBe(200);
    // Second install reuses the open PR rather than opening another.
    expect(gh.openedPrs).toHaveLength(1);
    expect(gh.committed[1]!.resetToBase).toBe(false);
    const rows = await pg.handle.db.select().from(t.ciInstallations).where(eq(t.ciInstallations.agentId, agent.id));
    // Upsert: one row, new version stored, an active row stays active (D4).
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'active', agentVersion: 2 });
    await app.close();
  });

  it('openai agent -> 422 provider_not_supported and no GitHub call (AC-90)', async () => {
    const { agent, repo } = await makeAgentAndRepo(pg, ws, { provider: 'openai' });
    const gh = new MockGitHubClient();
    const app = await appFor(pg, gh);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(repo.fullName) });
    expect([res.statusCode, res.json().error.code]).toEqual([422, 'provider_not_supported']);
    expect(gh.committed).toHaveLength(0);
    await app.close();
  });

  it("another workspace's agent and repo ids give 404 with no GitHub call (NFR-6)", async () => {
    const { agent, repo } = await makeAgentAndRepo(pg, ws);
    const [ws2] = await pg.handle.db.insert(t.workspaces).values({ name: `other-${Date.now()}` }).returning();
    const gh = new MockGitHubClient();
    const app = await appFor(pg, gh, { id: ws2!.id, name: ws2!.name });
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/export-ci`, payload: body(repo.fullName) });
    expect(res.statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}/ci` })).statusCode).toBe(404);
    expect(gh.committed).toHaveLength(0);
    await app.close();
  });

  it('GET /ci/runs returns the 100 newest of 110, newest first (AC-61); tab caps at 20 (AC-74)', async () => {
    const { agent } = await makeAgentAndRepo(pg, ws);
    for (let i = 0; i < 110; i++) {
      const ranAt = new Date(Date.UTC(2026, 0, 1, 0, i));
      const [ar] = await pg.handle.db
        .insert(t.agentRuns)
        .values({ workspaceId: ws, agentId: agent.id, ranAt, source: 'ci', status: 'done' })
        .returning();
      await pg.handle.db.insert(t.ciRuns).values({ agentRunId: ar!.id, ranAt, githubRunId: `bulk-${agent.id}-${i}`, prNumber: i, source: 'ci' });
    }
    const app = await appFor(pg, new MockGitHubClient());
    const res = await app.inject({ method: 'GET', url: '/ci/runs' });
    const list = res.json() as { pr_number: number; ran_at: string }[];
    expect(list).toHaveLength(100);
    // Newest first: PR numbers 109 down to 10 drop the 10 oldest.
    expect(list[0]!.pr_number).toBe(109);
    const times = list.map((r) => Date.parse(r.ran_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const tab = await app.inject({ method: 'GET', url: `/agents/${agent.id}/ci` });
    expect(tab.json().runs).toHaveLength(20);
    await app.close();
  });
});
