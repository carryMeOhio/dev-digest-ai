import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlastRadiusResponse } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockLLMProvider, MockRepoIntel } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

d('GET /pulls/:id/blast-radius (Testcontainers pg)', () => {
  let pg: PgFixture;
  let prId: string;
  let intel: MockRepoIntel;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    prId = pr!.id;
    intel = new MockRepoIntel({
      blast: {
        changedSymbols: [{ file: 'src/middleware/ratelimit.ts', name: 'rateLimit', kind: 'function' }],
        callers: [{ file: 'src/api/users.ts', symbol: 'usersRoute', viaSymbol: 'rateLimit', line: 52, rank: 1 }],
        impactedEndpoints: ['GET /users'],
        factsByFile: { 'src/api/users.ts': { endpoints: ['GET /users'], crons: [] } },
        degraded: false,
      },
    });
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({}),
        llm: { openai: new MockLLMProvider('openai') },
        repoIntel: intel,
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const get = (id: string) => app.inject({ method: 'GET', url: `/pulls/${id}/blast-radius` });

  it('200 with a body valid against the schema; changed paths come from pr_files', async () => {
    const res = await get(prId);
    expect(res.statusCode).toBe(200);
    const body = BlastRadiusResponse.parse(res.json());
    expect(body.blast.downstream[0]!.symbol).toBe('rateLimit');
    expect(body.blast.downstream[0]!.endpoints_affected).toEqual(['GET /users']);
    expect(body.stats).toEqual({ symbols: 1, callers: 1, endpoints: 1, crons: 0 });
    expect(intel.blastCalls[0]!.changedFiles).toContain('src/middleware/ratelimit.ts');
  });

  it('unknown id -> 404', async () => {
    const res = await get('00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
  });

  it('non-uuid id -> 422', async () => {
    const res = await get('not-a-uuid');
    expect(res.statusCode).toBe(422);
  });
});
