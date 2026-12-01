import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockLLMProvider, MockRepoIntel } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { and, eq } from 'drizzle-orm';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

d('GET /pulls/:id/smart-diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  let prId: string;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    prId = pr!.id;
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({}),
        llm: { openai: new MockLLMProvider('openai') },
        repoIntel: new MockRepoIntel(),
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const get = (id: string) => app.inject({ method: 'GET', url: `/pulls/${id}/smart-diff` });
  type Body = {
    groups: Array<{ role: string; files: Array<{ path: string; finding_lines: number[] }> }>;
    split_suggestion: { too_big: boolean };
  };
  const linesOf = (b: Body, path: string) =>
    b.groups.flatMap((g) => g.files).find((x) => x.path === path)?.finding_lines;

  it('seeded #482: all files are core, with finding_lines for the seeded findings', async () => {
    const res = await get(prId);
    expect(res.statusCode).toBe(200);
    const body = res.json() as Body;
    // src/config.ts is application code (core), not wiring — only tooling
    // config files (tsconfig, eslintrc, .env, docker-compose) classify as wiring.
    expect(body.groups.map((g) => g.role)).toEqual(['core']);
    // no rank data -> changed lines desc
    expect(body.groups[0]!.files.map((x) => x.path)).toEqual([
      'src/middleware/ratelimit.ts',
      'src/api/public/webhooks.ts',
      'src/api/users.ts',
      'src/config.ts',
    ]);
    expect(linesOf(body, 'src/config.ts')).toEqual([12]);
    expect(linesOf(body, 'src/api/users.ts')).toEqual([52]);
    expect(linesOf(body, 'src/middleware/ratelimit.ts')).toEqual([]);
    expect(body.split_suggestion.too_big).toBe(false);
  });

  it('dismissing the config finding empties its finding_lines', async () => {
    const [finding] = await pg.handle.db
      .select({ id: t.findings.id })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .where(and(eq(t.reviews.prId, prId), eq(t.findings.file, 'src/config.ts')));
    const dismiss = await app.inject({ method: 'POST', url: `/findings/${finding!.id}/dismiss` });
    expect(dismiss.statusCode).toBe(200);

    const body = (await get(prId)).json() as Body;
    expect(linesOf(body, 'src/config.ts')).toEqual([]);
    expect(linesOf(body, 'src/api/users.ts')).toEqual([52]);
  });

  it('unknown id -> 404', async () => {
    const res = await get('00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
  });

  it('non-uuid id -> 422', async () => {
    const res = await get('not-a-uuid');
    expect(res.statusCode).toBe(422);
  });

  it('a PR in another workspace -> 404', async () => {
    const [ws] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'x', name: 'y', fullName: 'x/y' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws!.id,
        repoId: repo!.id,
        number: 1,
        title: 'foreign',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/a.ts', additions: 1, deletions: 0 });
    const res = await get(pr!.id);
    expect(res.statusCode).toBe(404);
  });
});
