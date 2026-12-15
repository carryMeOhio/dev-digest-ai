// Shared seeding helpers for the eval integration tests (*.it.test.ts only; takes a ready Drizzle db).
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import * as t from '../../src/db/schema.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/platform/config.js';
import { MockLLMProvider } from '../../src/adapters/mocks.js';
import type { PgFixture } from './pg.js';

type Db = PgFixture['handle']['db'];

export const PATCH = '@@ -1,2 +1,3 @@\n const x = 1;\n+const y = 2;\n const z = 3;';
export const DIFF = (file: string) =>
  `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n${PATCH}\n`;

export const reviewJson = (file: string, line = 2) => ({
  verdict: 'comment', summary: 's', score: 80,
  findings: [{ id: 'f', severity: 'WARNING', category: 'bug', title: 'T', file, start_line: line, end_line: line, rationale: 'r', confidence: 0.9 }],
});

export function appWith(db: Db, llm?: MockLLMProvider) {
  return buildApp({
    config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
    db,
    overrides: { llm: { openai: llm ?? new MockLLMProvider('openai', { structured: reviewJson('a.ts') }) } },
  });
}

export async function defaultWorkspaceId(db: Db): Promise<string> {
  const [ws] = await db.select().from(t.workspaces).orderBy(t.workspaces.createdAt);
  return ws!.id;
}

export async function otherWorkspaceId(db: Db): Promise<string> {
  const [ws] = await db.insert(t.workspaces).values({ name: `other-${randomUUID().slice(0, 6)}` } as never).returning();
  return ws!.id;
}

export async function insertAgent(db: Db, workspaceId: string, name = `agent-${randomUUID().slice(0, 6)}`) {
  const [a] = await db
    .insert(t.agents)
    .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'sys' })
    .returning();
  return a!;
}

/** repo + PR + pr_file(a.ts) + review by `agentId` + one finding. */
export async function insertFinding(
  db: Db,
  workspaceId: string,
  agentId: string | null,
  state: 'accepted' | 'dismissed' | 'untriaged',
  opts: { withFiles?: boolean } = {},
) {
  const name = `r-${randomUUID().slice(0, 8)}`;
  const [repo] = await db.insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` }).returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId, repoId: repo!.id, number: 1, title: 'PR', author: 'a', branch: 'f', base: 'main',
      headSha: 'sha1', additions: 1, deletions: 0, filesCount: 1, status: 'needs_review',
    })
    .returning();
  if (opts.withFiles !== false) {
    await db.insert(t.prFiles).values({ prId: pr!.id, path: 'a.ts', additions: 1, deletions: 0, patch: PATCH });
  }
  const [review] = await db.insert(t.reviews).values({ workspaceId, prId: pr!.id, agentId, kind: 'review' }).returning();
  const [f] = await db
    .insert(t.findings)
    .values({
      reviewId: review!.id, file: 'a.ts', startLine: 2, endLine: 2, severity: 'WARNING', category: 'bug',
      title: 'Null deref', rationale: 'r', confidence: 0.9,
      acceptedAt: state === 'accepted' ? new Date() : null,
      dismissedAt: state === 'dismissed' ? new Date() : null,
    })
    .returning();
  return { finding: f!, pr: pr!, review: review!, repo: repo! };
}

export async function insertCase(
  db: Db, workspaceId: string, agentId: string,
  over: Partial<typeof t.evalCases.$inferInsert> = {},
) {
  const [c] = await db
    .insert(t.evalCases)
    .values({
      workspaceId, ownerKind: 'agent', ownerId: agentId, name: `case-${randomUUID().slice(0, 6)}`,
      inputDiff: DIFF('a.ts'), inputFiles: ['a.ts'], expectedOutput: [{ file: 'a.ts', start_line: 2 }],
      kind: 'must_find', status: 'confirmed', ...over,
    })
    .returning();
  return c!;
}

export async function waitRun(db: Db, runId: string, timeoutMs = 10_000) {
  const t0 = Date.now();
  for (;;) {
    const [r] = await db.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    if (r && r.status !== 'running') return r;
    if (Date.now() - t0 > timeoutMs) throw new Error('eval run did not finish');
    await new Promise((res) => setTimeout(res, 25));
  }
}
