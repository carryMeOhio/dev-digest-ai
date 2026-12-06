import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { eq, and } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { RunTrace, type Review, type ContextDocList } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[context.it] Docker not available — skipping.');

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;
const REVIEW: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };
const BIG = 'word '.repeat(5000);

d('project context (API + run)', () => {
  let pg: PgFixture;
  let ws: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
  const makeApp = (git: MockGitClient) =>
    buildApp({
      config,
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git,
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });

  afterEach(async () => {
    await pg.handle.db
      .delete(t.settings)
      .where(and(eq(t.settings.workspaceId, ws), eq(t.settings.key, 'project_context_budget')));
  });

  async function makeRepo() {
    const name = `ctx-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    return repo!;
  }
  async function makePr(repoId: string) {
    const db = pg.handle.db;
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws, repoId, number: 900 + seq, title: 'x', author: 'dev', branch: 'f', base: 'main',
        headSha: 'c7f1a93b', additions: 1, deletions: 0, filesCount: 1, status: 'needs_review',
      })
      .returning();
    await db.insert(t.prFiles).values({
      prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
    });
    return pr!;
  }
  async function makeAgent(name = `ctx-agent-${seq++}`) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({
        workspaceId: ws, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'You are a reviewer.',
        repoIntel: false, enabled: true,
      })
      .returning();
    return a!;
  }
  async function makeSkill(name = `ctx-skill-${seq++}`) {
    const [s] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: ws, name, description: 'd', type: 'rubric', source: 'manual', body: 'SKILL_BODY_MARKER', enabled: true })
      .returning();
    return s!;
  }

  async function runTrace(app: Awaited<ReturnType<typeof makeApp>>, agentId: string, prId: string) {
    const res = await app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload: { agentId } });
    expect(res.statusCode).toBe(200);
    await waitForPrRuns(pg.handle.db, prId, { expected: 1 });
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, prId));
    expect(run!.status, run!.error ?? 'run should succeed').toBe('done');
    let row: { trace: unknown } | undefined;
    for (let i = 0; i < 200 && !row; i++) {
      [row] = await pg.handle.db.select().from(t.runTraces).where(eq(t.runTraces.runId, run!.id));
      if (!row) await new Promise((r) => setTimeout(r, 25));
    }
    expect(row, 'trace persisted').toBeDefined();
    return RunTrace.parse(row!.trace);
  }

  const put = (app: any, kind: 'agents' | 'skills', id: string, repoId: string, paths: string[]) =>
    app.inject({ method: 'PUT', url: `/${kind}/${id}/context/${repoId}`, payload: { paths } });

  it('lists only eligible tracked docs; content 404s for non-docs/deleted (AC-1, AC-13)', async () => {
    const repo = await makeRepo();
    const git = new MockGitClient({
      files: { 'docs/a.md': '# A', 'specs/b.md': '# B', 'src/index.ts': 'x', 'node_modules/x/c.md': 'x', 'notes.txt': 'x' },
    });
    const app = await makeApp(git);
    const list = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs` })).json() as ContextDocList;
    expect(list.docs.map((x) => x.path)).toEqual(['docs/a.md', 'specs/b.md']);
    const ts = await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs/content?path=src/index.ts` });
    expect(ts.statusCode).toBe(404);
    expect(ts.json().error.code).toBe('doc_not_found');
    const gone = await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs/content?path=docs/deleted.md` });
    expect(gone.statusCode).toBe(404);
    const ok = await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs/content?path=docs/a.md` });
    expect(ok.json().content).toBe('# A');
    await app.close();
  });

  it('foreign repo id -> 404', async () => {
    const app = await makeApp(new MockGitClient({ files: {} }));
    const res = await app.inject({
      method: 'GET', url: '/repos/99999999-9999-4999-8999-999999999999/context/docs',
    });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('Used-by counts distinct agents, direct + via enabled skill links only (AC-5)', async () => {
    const repo = await makeRepo();
    const other = await makeRepo();
    const [A, B, C, D] = [await makeAgent(), await makeAgent(), await makeAgent(), await makeAgent()];
    const sOn = await makeSkill();
    const sOff = await makeSkill();
    const db = pg.handle.db;
    await db.insert(t.agentContextDocs).values([
      { agentId: A!.id, repoId: repo.id, path: 'docs/a.md', order: 0 },
      { agentId: D!.id, repoId: other.id, path: 'docs/a.md', order: 0 },
    ]);
    await db.insert(t.skillContextDocs).values([
      { skillId: sOn.id, repoId: repo.id, path: 'docs/a.md', order: 0 },
      { skillId: sOff.id, repoId: repo.id, path: 'docs/a.md', order: 0 },
    ]);
    await db.insert(t.agentSkills).values([
      { agentId: A!.id, skillId: sOn.id, order: 0, enabled: true }, // A counted once
      { agentId: B!.id, skillId: sOn.id, order: 0, enabled: true },
      { agentId: C!.id, skillId: sOff.id, order: 0, enabled: false }, // link off
    ]);
    const app = await makeApp(new MockGitClient({ files: { 'docs/a.md': 'x' } }));
    const list = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs` })).json() as ContextDocList;
    expect(list.docs.find((x) => x.path === 'docs/a.md')!.used_by).toBe(2);
    await app.close();
  });

  it('attachments are per repo, ordered, and appended paths come back last (AC-20, AC-21, AC-57)', async () => {
    const r1 = await makeRepo();
    const r2 = await makeRepo();
    const agent = await makeAgent();
    const app = await makeApp(new MockGitClient({ files: { 'docs/a.md': 'a', 'docs/b.md': 'b', 'docs/c.md': 'c' } }));
    expect((await put(app, 'agents', agent.id, r1.id, ['docs/b.md', 'docs/a.md'])).statusCode).toBe(200);
    const again = await put(app, 'agents', agent.id, r1.id, ['docs/b.md', 'docs/a.md', 'docs/c.md']);
    expect(again.json().paths).toEqual(['docs/b.md', 'docs/a.md', 'docs/c.md']);
    const get1 = await app.inject({ method: 'GET', url: `/agents/${agent.id}/context/${r1.id}` });
    expect(get1.json().paths).toEqual(['docs/b.md', 'docs/a.md', 'docs/c.md']);
    const get2 = await app.inject({ method: 'GET', url: `/agents/${agent.id}/context/${r2.id}` });
    expect(get2.json().paths).toEqual([]);
    const unknown = await put(app, 'agents', agent.id, r1.id, ['nope.md']);
    expect(unknown.statusCode).toBe(404);
    await app.close();
  });

  it('foreign-workspace agent -> 404 and no rows written (AC-19)', async () => {
    const db = pg.handle.db;
    const repo = await makeRepo();
    const [ws2] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await db
      .insert(t.agents)
      .values({
        workspaceId: ws2!.id, name: 'foreign', provider: 'openai', model: 'gpt-4.1',
        systemPrompt: 'x', repoIntel: false, enabled: true,
      })
      .returning();
    const app = await makeApp(new MockGitClient({ files: { 'docs/a.md': 'a' } }));
    const res = await put(app, 'agents', foreign!.id, repo.id, ['docs/a.md']);
    expect(res.statusCode).toBe(404);
    const rows = await db.select().from(t.agentContextDocs).where(eq(t.agentContextDocs.agentId, foreign!.id));
    expect(rows).toHaveLength(0);
    await app.close();
  });

  it('settings budget round-trips and defaults to 8000 (AC-59, AC-60)', async () => {
    const app = await makeApp(new MockGitClient({ files: {} }));
    expect((await app.inject({ method: 'GET', url: '/settings' })).json().project_context_budget).toBe(8000);
    const putRes = await app.inject({ method: 'PUT', url: '/settings', payload: { project_context_budget: 4000 } });
    expect(putRes.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/settings' })).json().project_context_budget).toBe(4000);
    await app.close();
  });

  it('rejected budget keeps the previous value (AC-61)', async () => {
    const app = await makeApp(new MockGitClient({ files: {} }));
    await app.inject({ method: 'PUT', url: '/settings', payload: { project_context_budget: 4000 } });
    const bad = await app.inject({ method: 'PUT', url: '/settings', payload: { project_context_budget: 0 } });
    expect(bad.statusCode).toBe(422);
    expect((await app.inject({ method: 'GET', url: '/settings' })).json().project_context_budget).toBe(4000);
    await app.close();
  });

  it('list and rescan of 2000 docs is timed (NFR-1, NFR-2; soft)', async () => {
    const repo = await makeRepo();
    const files = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`docs/d${i}.md`, `# doc ${i}\nbody`]));
    const app = await makeApp(new MockGitClient({ files }));
    let t0 = Date.now();
    const first = await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs` });
    const cold = Date.now() - t0;
    t0 = Date.now();
    await app.inject({ method: 'GET', url: `/repos/${repo.id}/context/docs` });
    const warm = Date.now() - t0;
    t0 = Date.now();
    await app.inject({ method: 'POST', url: `/repos/${repo.id}/context/rescan` });
    const rescan = Date.now() - t0;
    console.info(`NFR-1/2 cold=${cold}ms warm=${warm}ms rescan=${rescan}ms`);
    expect((first.json() as ContextDocList).docs).toHaveLength(2000);
    expect(cold).toBeLessThan(30_000);
    await app.close();
  });

  describe('in a review run', () => {
    it('included + budget-skipped docs land in the trace; specs_read = included (AC-47, AC-48, AC-60)', async () => {
      const repo = await makeRepo();
      const pr = await makePr(repo.id);
      const agent = await makeAgent();
      const git = new MockGitClient({ diff: DIFF, files: { 'docs/small.md': 'SMALL_MARKER', 'docs/big.md': BIG } });
      const app = await makeApp(git);
      await put(app, 'agents', agent.id, repo.id, ['docs/small.md', 'docs/big.md']);
      await app.inject({ method: 'PUT', url: '/settings', payload: { project_context_budget: 4000 } });
      const trace = await runTrace(app, agent.id, pr.id);
      expect(trace.context_docs.map((c) => [c.path, c.status, c.reason ?? null])).toEqual([
        ['docs/small.md', 'included', null],
        ['docs/big.md', 'skipped', 'budget'],
      ]);
      expect(trace.specs_read).toEqual(['docs/small.md']);
      expect(trace.prompt_assembly.specs).toContain('SMALL_MARKER');
      expect(trace.prompt_assembly.specs).not.toContain('word word');
      expect(trace.prompt_assembly.user).toContain('## Project context');
      await app.close();
    });

    it('no clone -> run still done, all repo_unavailable, specs null (AC-41, AC-45)', async () => {
      const repo = await makeRepo();
      const pr = await makePr(repo.id);
      const agent = await makeAgent();
      const okApp = await makeApp(new MockGitClient({ diff: DIFF, files: { 'docs/a.md': 'x' } }));
      await put(okApp, 'agents', agent.id, repo.id, ['docs/a.md']);
      await okApp.close();

      const app = await makeApp(new MockGitClient({ diff: DIFF, notCloned: true }));
      const trace = await runTrace(app, agent.id, pr.id);
      expect(trace.context_docs.map((c) => c.reason)).toEqual(['repo_unavailable']);
      expect(trace.prompt_assembly.specs ?? null).toBeNull();
      expect(trace.prompt_assembly.user).not.toContain('## Project context');
      await app.close();
    });

    it('all-skipped prompt equals the no-attachments prompt (AC-45)', async () => {
      const repoA = await makeRepo();
      const repoB = await makeRepo();
      const prA = await makePr(repoA.id);
      const prB = await makePr(repoB.id);
      const withDocs = await makeAgent();
      const without = await makeAgent();
      const git = new MockGitClient({ diff: DIFF, files: { 'docs/big.md': BIG } });
      const app = await makeApp(git);
      await put(app, 'agents', withDocs.id, repoA.id, ['docs/big.md']);
      await app.inject({ method: 'PUT', url: '/settings', payload: { project_context_budget: 10 } });
      const a = await runTrace(app, withDocs.id, prA.id);
      const b = await runTrace(app, without.id, prB.id);
      expect(a.context_docs[0]!.status).toBe('skipped');
      expect(a.prompt_assembly.user).toBe(b.prompt_assembly.user);
      expect(a.prompt_assembly.specs ?? null).toBeNull();
      await app.close();
    });

    it('a skill-attached doc appears only inside ## Project context (AC-46)', async () => {
      const repo = await makeRepo();
      const pr = await makePr(repo.id);
      const agent = await makeAgent();
      const skill = await makeSkill();
      await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: skill.id, order: 0, enabled: true });
      const app = await makeApp(new MockGitClient({ diff: DIFF, files: { 'docs/s.md': 'SKILL_DOC_MARKER' } }));
      await put(app, 'skills', skill.id, repo.id, ['docs/s.md']);
      const trace = await runTrace(app, agent.id, pr.id);
      expect(trace.context_docs).toMatchObject([{ path: 'docs/s.md', source: 'skill', status: 'included' }]);
      expect(trace.prompt_assembly.skills ?? '').not.toContain('SKILL_DOC_MARKER');
      const user = trace.prompt_assembly.user;
      const ctxStart = user.indexOf('## Project context');
      expect(ctxStart).toBeGreaterThan(-1);
      expect(user.indexOf('SKILL_DOC_MARKER')).toBeGreaterThan(ctxStart);
      expect(user.split('SKILL_DOC_MARKER')).toHaveLength(2);
      await app.close();
    });
  });
});
