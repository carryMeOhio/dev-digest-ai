import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { PrBriefRecord } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = (env = 'test') => loadConfig({ ...process.env, NODE_ENV: env } as NodeJS.ProcessEnv);

const INTENT = {
  intent: 'Add rate limiting.',
  in_scope: [],
  out_of_scope: [],
  risk_areas: [],
  self_confidence: 'high',
};
const derivation = (summary: string) => ({
  summary,
  risk_areas: [{ title: 'Risk', explanation: 'e', severity: 'high', kind: 'auth', file: 'src/config.ts', line: 3 }],
  review_focus: [{ file: 'src/config.ts', line: null, reason: 'look' }],
});
const PATCH = '@@ -1,2 +1,5 @@ ctx\n+a\n+b\n+c';

let seq = 0;

d('Brief module (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makePr(ws = workspaceId) {
    const name = `brief-repo-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId: repo!.id,
        number: 1,
        title: 'Add rate limiting',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'head-1',
        body: 'body',
      })
      .returning();
    await pg.handle.db
      .insert(t.prFiles)
      .values({ prId: pr!.id, path: 'src/config.ts', additions: 3, deletions: 0, patch: PATCH });
    return { pr: pr!, repo: repo! };
  }

  function appWith(llm: MockLLMProvider, git = new MockGitClient({}), env = 'test') {
    return buildApp({
      config: config(env),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git, github: new MockGitHubClient(), llm: { openai: llm } },
    });
  }
  const llmWith = (summary: string) =>
    new MockLLMProvider('openai', {
      structuredBySchema: { BriefDerivation: derivation(summary), PrIntentDerivation: INTENT },
    });
  const briefCalls = (l: MockLLMProvider) =>
    l.calls.filter((c) => c.method === 'completeStructured' && (c.req as { schemaName: string }).schemaName === 'BriefDerivation');

  it('GET 404 brief_not_found, then 404 pr_not_found for random uuid, 422 for bad id (AC-2, AC-3)', async () => {
    const app = await appWith(llmWith('s'));
    const { pr } = await makePr();
    const r1 = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(r1.statusCode).toBe(404);
    expect(r1.json().error.code).toBe('brief_not_found');
    const r2 = await app.inject({ method: 'GET', url: `/pulls/00000000-0000-4000-8000-000000000099/brief` });
    expect([r2.statusCode, r2.json().error.code]).toEqual([404, 'pr_not_found']);
    expect((await app.inject({ method: 'GET', url: '/pulls/abc/brief' })).statusCode).toBe(422);
    expect((await app.inject({ method: 'POST', url: '/pulls/abc/brief/generate' })).statusCode).toBe(422);
    await app.close();
  });

  it('POST persists one row; GET returns the same record; row fields match (AC-1, AC-9, AC-10, AC-52)', async () => {
    const llm = llmWith('first');
    const app = await appWith(llm);
    const { pr } = await makePr();
    const post = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    expect(post.statusCode).toBe(200);
    const rec = PrBriefRecord.parse(post.json());
    expect(rec).toMatchObject({ status: 'ready', summary: 'first', head_sha: 'head-1', stale: false, tokens_in: 100, tokens_out: 50, cost_usd: 0.001, model: 'gpt-4.1' });
    expect(rec.risk_areas[0]).toMatchObject({ file: 'src/config.ts', line: 3 });
    const got = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(PrBriefRecord.parse(got.json())).toEqual(rec);
    const rows = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, pr.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ headSha: 'head-1', status: 'ready', error: null, model: 'gpt-4.1', tokensIn: 100, tokensOut: 50 });
    expect(briefCalls(llm)).toHaveLength(1);
    await app.close();
  });

  it('a second POST with a different mock replaces the single row (AC-9) and a new head sha marks stale (AC-4)', async () => {
    const { pr } = await makePr();
    const a1 = await appWith(llmWith('one'));
    await a1.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    await a1.close();
    const a2 = await appWith(llmWith('two'));
    await a2.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    const got = (await a2.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).json();
    expect(got.summary).toBe('two');
    expect(await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, pr.id))).toHaveLength(1);
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'head-2' }).where(eq(t.pullRequests.id, pr.id));
    const stale = (await a2.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).json();
    expect(stale.stale).toBe(true);
    await a2.close();
  });

  it('failing POST: first failure is 200 failed and GET stays 404; later failure keeps old content (AC-25, AC-27, AC-28)', async () => {
    const { pr } = await makePr();
    const bad = new MockLLMProvider('openai', { structuredBySchema: { BriefDerivation: { bad: true }, PrIntentDerivation: INTENT } });
    const app = await appWith(bad);
    const f1 = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    expect(f1.statusCode).toBe(200);
    expect(f1.json().status).toBe('failed');
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).statusCode).toBe(404);
    await app.close();

    const ok = await appWith(llmWith('kept'));
    await ok.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    await ok.close();
    const app2 = await appWith(bad);
    const f2 = await app2.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    expect(f2.json()).toMatchObject({ status: 'failed', summary: 'kept' });
    const got = (await app2.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).json();
    expect(got).toMatchObject({ status: 'ready', summary: 'kept', error: null });
    await app2.close();
  });

  it('PR from another workspace -> 404 on GET and POST (NFR-4)', async () => {
    const [ws2] = await pg.handle.db.insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const { pr } = await makePr(ws2!.id);
    const llm = llmWith('x');
    const app = await appWith(llm);
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` })).statusCode).toBe(404);
    expect(briefCalls(llm)).toHaveLength(0);
    await app.close();
  });

  it('repo-level spec union reaches the prompt (AC-11)', async () => {
    const { pr, repo } = await makePr();
    const [agent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: `brief-agent-${seq++}`, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'x', repoIntel: false, enabled: true })
      .returning();
    await pg.handle.db.insert(t.agentContextDocs).values({ agentId: agent!.id, repoId: repo.id, path: 'docs/spec.md', order: 0 });
    const llm = llmWith('s');
    const app = await appWith(llm, new MockGitClient({ files: { 'docs/spec.md': 'SPEC_MARKER_TEXT' } }));
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    const msgs = (briefCalls(llm)[0]!.req as { messages: { content: string }[] }).messages;
    expect(msgs[1]!.content).toContain('## Specifications');
    expect(msgs[1]!.content).toContain('SPEC_MARKER_TEXT');
    await app.close();
  });

  it('the 11th POST in a minute is 429 (AC-14)', async () => {
    const { pr } = await makePr();
    // the global limiter (and so the per-route override) is only registered outside NODE_ENV=test
    const app = await appWith(llmWith('s'), new MockGitClient({}), 'development');
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      codes.push((await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` })).statusCode);
    }
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
    await app.close();
  });

  it('GET is fast (NFR-1, soft)', async () => {
    const { pr } = await makePr();
    const app = await appWith(llmWith('s'));
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief/generate` });
    const t0 = Date.now();
    await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    const ms = Date.now() - t0;
    console.info(`NFR-1 GET brief ms=${ms}`);
    expect(ms).toBeLessThan(2000);
    await app.close();
  });
});
