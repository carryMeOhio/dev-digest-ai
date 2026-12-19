// Covers: S6 — AC-53 (agent_runs source=ci, model/pr null, PR runs & cost unaffected), AC-54 (ci_runs link),
// AC-55 (concurrent refresh -> one row per run), AC-84 (installation flips to active), AC-50 (second refresh ingests nothing).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { appFor, defaultWorkspaceId, makeAgentAndRepo } from './helpers/ci-it.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const artifact = (n: number) => ({
  kind: 'ok' as const,
  text: JSON.stringify({ findings_count: n, cost_usd: 0.02, agent: 'ignored', duration_ms: 2000, verdict: 'comment', blockers: 0 }),
});

d('CI refresh (testcontainers)', () => {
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

  let base = 9000;
  async function setup() {
    const a = ++base * 10;
    const b = a + 1;
    const { agent, repo } = await makeAgentAndRepo(pg, ws);
    const [inst] = await pg.handle.db
      .insert(t.ciInstallations)
      .values({ agentId: agent.id, repo: repo.fullName, targetType: 'gha', workflowFile: 'wf.yml' })
      .returning();
    const gh = new MockGitHubClient({
      workflowRuns: [
        { id: a, url: `https://github.com/a/b/actions/runs/${a}`, conclusion: 'success', ranAt: '2026-02-01T00:00:00Z', prNumber: 482 },
        { id: b, url: `https://github.com/a/b/actions/runs/${b}`, conclusion: 'success', ranAt: '2026-02-02T00:00:00Z', prNumber: null },
      ],
      artifacts: { [a]: artifact(2), [b]: artifact(0) },
    });
    // Other tests' installations share this DB: only answer for this test's repo.
    const orig = gh.listWorkflowRuns.bind(gh);
    gh.listWorkflowRuns = async (r, f) => (`${r.owner}/${r.name}` === repo.fullName ? orig(r, f) : []);
    return { agent, inst: inst!, gh, a, b };
  }

  it('ingests runs as source=ci agent_runs linked from ci_runs, activates the installation, leaves PR data alone (AC-53/54/84)', async () => {
    const { agent, inst, gh, a, b } = await setup();
    const app = await appFor(pg, gh);
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    const before = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/runs` });

    const res = await app.inject({ method: 'POST', url: '/ci/runs/refresh' });
    expect(res.json().ingested).toBe(2);

    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agent.id));
    expect(rows).toHaveLength(2);
    // CI runs have no PR row and no model, and are marked as CI.
    expect(rows.every((r) => r.source === 'ci' && r.model === null && r.prId === null)).toBe(true);
    const links = await pg.handle.db.select().from(t.ciRuns).where(eq(t.ciRuns.ciInstallationId, inst.id));
    expect(links.map((l) => l.agentRunId).sort()).toEqual(rows.map((r) => r.id).sort());
    expect(links.find((l) => l.githubRunId === String(a))).toMatchObject({ status: 'succeeded', findingsCount: 2, verdict: 'comment' });
    expect(links.find((l) => l.githubRunId === String(b))!.status).toBe('no_findings');
    // First successful ingest flips pending -> active.
    const [after] = await pg.handle.db.select().from(t.ciInstallations).where(eq(t.ciInstallations.id, inst.id));
    expect(after!.status).toBe('active');

    // Seeded PR #482 run history is unchanged by CI ingest.
    const post = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/runs` });
    expect(post.json()).toEqual(before.json());
    await app.close();
  });

  it('a second refresh ingests nothing new (AC-50)', async () => {
    const { gh } = await setup();
    const app = await appFor(pg, gh);
    await app.inject({ method: 'POST', url: '/ci/runs/refresh' });
    const fetchesAfterFirst = gh.artifactFetches.length;
    const again = await app.inject({ method: 'POST', url: '/ci/runs/refresh' });
    // Already-stored GitHub run ids are skipped: no new artifact downloads, nothing ingested.
    expect(again.json()).toEqual({ ingested: 0 });
    expect(gh.artifactFetches.length).toBe(fetchesAfterFirst);
    await app.close();
  });

  it('two concurrent refreshes yield exactly one row per GitHub run (AC-55)', async () => {
    const { agent, gh } = await setup();
    const app = await appFor(pg, gh);
    await Promise.all([
      app.inject({ method: 'POST', url: '/ci/runs/refresh' }),
      app.inject({ method: 'POST', url: '/ci/runs/refresh' }),
    ]);
    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agent.id));
    // A losing concurrent insert rolls back its agent_runs row too (no orphans).
    expect(rows).toHaveLength(2);
    await app.close();
  });
});
