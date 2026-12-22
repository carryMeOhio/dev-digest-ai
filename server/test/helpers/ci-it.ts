import fs from 'node:fs';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/platform/config.js';
import { MockGitHubClient, MockAuthProvider } from '../../src/adapters/mocks.js';
import { RUNNER_BUNDLE_URL } from '../../src/modules/ci/constants.js';
import * as t from '../../src/db/schema.js';
import type { PgFixture } from './pg.js';

/** Shared setup for the CI integration tests (testcontainers DB only). */
export const runnerBundleBuilt = fs.existsSync(RUNNER_BUNDLE_URL);

let seq = 0;

export async function defaultWorkspaceId(pg: PgFixture): Promise<string> {
  const [ws] = await pg.handle.db.select().from(t.workspaces);
  return ws!.id;
}

export async function makeAgentAndRepo(
  pg: PgFixture,
  workspaceId: string,
  opts: { provider?: 'openrouter' | 'openai'; defaultBranch?: string } = {},
) {
  const n = seq++;
  const [agent] = await pg.handle.db
    .insert(t.agents)
    .values({
      workspaceId,
      name: `CI Agent ${n}`,
      provider: opts.provider ?? 'openrouter',
      model: 'm',
      systemPrompt: 'review',
    })
    .returning();
  const name = `ci-repo-${n}`;
  const [repo] = await pg.handle.db
    .insert(t.repos)
    .values({
      workspaceId,
      owner: 'acme',
      name,
      fullName: `acme/${name}`,
      defaultBranch: opts.defaultBranch ?? 'trunk',
    })
    .returning();
  return { agent: agent!, repo: repo! };
}

export function appFor(pg: PgFixture, github: MockGitHubClient, workspace?: { id: string; name: string }) {
  return buildApp({
    config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
    db: pg.handle.db,
    overrides: {
      github,
      ...(workspace ? { auth: new MockAuthProvider(undefined, workspace) } : {}),
    },
  });
}
