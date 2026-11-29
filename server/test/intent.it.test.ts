import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { and, eq } from 'drizzle-orm';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DERIVATION = {
  intent: 'Add rate limiting to public endpoints.',
  in_scope: ['limiter middleware'],
  out_of_scope: ['auth changes'],
  risk_areas: [{ label: 'request throughput', kind: 'perf' }],
  self_confidence: 'high',
};

let seq = 0;

d('Intent module (Testcontainers pg)', () => {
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

  async function makePr(body: string | null) {
    const name = `intent-repo-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 482,
        title: 'Add rate limiting',
        author: 'a',
        branch: 'feat/rl',
        base: 'main',
        headSha: 'a1b2c3d4',
        body,
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0 });
    return pr!;
  }

  function appWith(llm: MockLLMProvider, github = new MockGitHubClient({ files: { 'docs/plans/rate-limit.md': '# Plan' } })) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient({}), github, llm: { openai: llm } },
    });
  }
  const llmOk = () => new MockLLMProvider('openai', { structuredBySchema: { PrIntentDerivation: DERIVATION } });
  const structuredCalls = (l: MockLLMProvider) => l.calls.filter((c) => c.method === 'completeStructured');

  it('GET → 404 intent_not_found before any derivation', async () => {
    const app = await appWith(llmOk());
    const pr = await makePr('x');
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('intent_not_found');
    await app.close();
  });

  it('refresh derives + persists; issue + doc → high; GET returns it', async () => {
    const app = await appWith(llmOk());
    const pr = await makePr('Add rate limiting. Closes #471. Plan: docs/plans/rate-limit.md');
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent/refresh` });
    expect(res.statusCode).toBe(200);
    const rec = res.json();
    expect(rec.status).toBe('ready');
    expect(rec.confidence).toBe('high');
    expect(rec.intent).toBe(DERIVATION.intent);
    expect(rec.prompt_version).toBe('intent-v1');
    expect(rec.model).toBe('gpt-4.1-mini');
    expect(rec.sources).toEqual(
      expect.arrayContaining([
        { kind: 'issue', ref: '#471', fetched: true },
        { kind: 'doc', ref: 'docs/plans/rate-limit.md', fetched: true },
      ]),
    );
    const got = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` });
    expect(got.statusCode).toBe(200);
    expect(got.json().input_hash).toBe(rec.input_hash);
    await app.close();
  });

  it('title/commits-only PR with no description is low confidence', async () => {
    const app = await appWith(
      new MockLLMProvider('openai', {
        structuredBySchema: { PrIntentDerivation: { ...DERIVATION, out_of_scope: [], self_confidence: 'medium' } },
      }),
    );
    const pr = await makePr(null);
    const rec = (await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent/refresh` })).json();
    expect(rec.confidence).toBe('low');
    expect(rec.confidence_reasons).toContain('No PR description');
    await app.close();
  });

  it('a cache hit makes no second intent LLM call; refresh forces one', async () => {
    const llm = llmOk();
    const app = await appWith(llm);
    const pr = await makePr('Closes #471');
    const { IntentService } = await import('../src/modules/intent/service.js');
    const svc = new IntentService(app.container);
    const repoRow = (await pg.handle.db.select().from(t.repos)).find((r) => r.id === pr.repoId)!;
    await svc.ensureIntent(workspaceId, pr, repoRow);
    expect(structuredCalls(llm)).toHaveLength(1);
    await svc.ensureIntent(workspaceId, pr, repoRow);
    expect(structuredCalls(llm)).toHaveLength(1);
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent/refresh` });
    expect(structuredCalls(llm)).toHaveLength(2);
    await app.close();
  });

  it('refresh-derived intent is a cache hit for the executor path even when diff.files differ from pr_files', async () => {
    const llm = llmOk();
    const app = await appWith(llm);
    const pr = await makePr('Closes #471');
    const { IntentService } = await import('../src/modules/intent/service.js');
    const svc = new IntentService(app.container);
    const repoRow = (await pg.handle.db.select().from(t.repos)).find((r) => r.id === pr.repoId)!;
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent/refresh` });
    expect(structuredCalls(llm)).toHaveLength(1);
    // the executor calls ensureIntent(workspaceId, pull, repo, runLog); paths come from the DB
    const infos: string[] = [];
    const log = { info: (m: string) => void infos.push(m), tool: () => undefined };
    const rec = await svc.ensureIntent(workspaceId, pr, repoRow, log);
    expect(rec?.status).toBe('ready');
    expect(structuredCalls(llm)).toHaveLength(1);
    expect(infos.some((m) => m.startsWith('Intent cache hit'))).toBe(true);
    await app.close();
  });

  it('the seeded PR #482 intent card is a cache hit (hash matches ensureIntent)', async () => {
    const llm = llmOk();
    const app = await appWith(llm);
    const [repoRow] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.fullName, 'acme/payments-api'));
    const [pr] = await pg.handle.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.repoId, repoRow!.id), eq(t.pullRequests.number, 482)));
    const { IntentService } = await import('../src/modules/intent/service.js');
    const infos: string[] = [];
    const log = { info: (m: string) => void infos.push(m), tool: () => undefined };
    const rec = await new IntentService(app.container).ensureIntent(workspaceId, pr!, repoRow!, log);
    expect(structuredCalls(llm)).toHaveLength(0);
    expect(infos.some((m) => m.startsWith('Intent cache hit'))).toBe(true);
    expect(rec?.status).toBe('ready');
    expect(rec?.input_hash).toBeTruthy();
    expect(rec?.intent).toMatch(/^Add rate limiting to public API endpoints/);
    await app.close();
  });

  it('refresh → 409 intent_disabled when the setting is off', async () => {
    const app = await appWith(llmOk());
    const pr = await makePr('x');
    const put = await app.inject({ method: 'PUT', url: '/settings', payload: { intent_layer_enabled: false } });
    expect(put.statusCode).toBe(200);
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent/refresh` });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('intent_disabled');
    await app.inject({ method: 'PUT', url: '/settings', payload: { intent_layer_enabled: true } });
    await app.close();
  });

  it('an LLM failure returns 200 with status failed', async () => {
    const app = await appWith(
      new MockLLMProvider('openai', { structuredBySchema: { PrIntentDerivation: { bad: true } } }),
    );
    const pr = await makePr('x');
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent/refresh` });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('failed');
    expect(res.json().error).toBeTruthy();
    await app.close();
  });
});
