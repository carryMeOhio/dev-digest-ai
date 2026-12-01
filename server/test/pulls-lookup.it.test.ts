/**
 * GET /pulls/lookup — resolve (repo full_name, number) → PR ids (used by the MCP
 * server). Local-first: refreshes from GitHub when it can, falls back to the
 * persisted row when it can't. Gated on Docker (needs Postgres).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { and, eq } from 'drizzle-orm';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** A GitHub client whose PR fetch always fails (offline / no token / PR missing). */
class FailingGitHub extends MockGitHubClient {
  override async getPullRequest(): Promise<never> {
    throw new Error('github unavailable');
  }
}

let repoSeq = 0;

d('GET /pulls/lookup (Testcontainers pg)', () => {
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

  const appWith = (github: MockGitHubClient) =>
    buildApp({ config: config(), db: pg.handle.db, overrides: { github } });

  async function addRepo() {
    const name = `lookup-${repoSeq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    return repo!;
  }

  async function addPr(repoId: string, number: number, headSha = 'old-sha') {
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number,
        title: 'Stale title',
        author: 'someone',
        branch: 'feat/x',
        base: 'main',
        headSha,
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'open',
      })
      .returning();
    return pr!;
  }

  it('refreshes an existing PR from GitHub', async () => {
    const repo = await addRepo();
    const pr = await addPr(repo.id, 482);
    const app = await appWith(new MockGitHubClient());

    const res = await app.inject({
      method: 'GET',
      url: `/pulls/lookup?repo=${encodeURIComponent(repo.fullName)}&number=482`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.pr_id).toBe(pr.id);
    expect(body.repo).toBe(repo.fullName);
    expect(body.refreshed).toBe(true);
    expect(body.head_sha).toBe('a1b2c3d4');
    await app.close();
  });

  it('creates the PR row when it was never synced', async () => {
    const repo = await addRepo();
    const app = await appWith(new MockGitHubClient());

    const res = await app.inject({
      method: 'GET',
      url: `/pulls/lookup?repo=${encodeURIComponent(repo.fullName)}&number=900`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.number).toBe(900);

    const [row] = await pg.handle.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.repoId, repo.id), eq(t.pullRequests.number, 900)));
    expect(row?.id).toBe(body.pr_id);
    await app.close();
  });

  it('falls back to the persisted row when GitHub fails', async () => {
    const repo = await addRepo();
    const pr = await addPr(repo.id, 7, 'persisted-sha');
    const app = await appWith(new FailingGitHub());

    const res = await app.inject({
      method: 'GET',
      url: `/pulls/lookup?repo=${encodeURIComponent(repo.fullName)}&number=7`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.pr_id).toBe(pr.id);
    expect(body.refreshed).toBe(false);
    expect(body.head_sha).toBe('persisted-sha');
    await app.close();
  });

  it('404 pr_not_found when GitHub fails and there is no row', async () => {
    const repo = await addRepo();
    const app = await appWith(new FailingGitHub());

    const res = await app.inject({
      method: 'GET',
      url: `/pulls/lookup?repo=${encodeURIComponent(repo.fullName)}&number=123`,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('pr_not_found');
    await app.close();
  });

  it('404 repo_not_found for an unknown repo', async () => {
    const app = await appWith(new MockGitHubClient());
    const res = await app.inject({ method: 'GET', url: '/pulls/lookup?repo=nobody%2Fnothing&number=1' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('repo_not_found');
    await app.close();
  });
});
