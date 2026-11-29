import 'dotenv/config';
import { createDb, type Db } from './client.js';
import * as t from './schema.js';
import { eq, and } from 'drizzle-orm';
import {
  GENERAL_REVIEWER_PROMPT,
  SECURITY_REVIEWER_PROMPT,
  PERFORMANCE_REVIEWER_PROMPT,
  TEST_QUALITY_REVIEWER_PROMPT,
  API_CONTRACT_REVIEWER_PROMPT,
} from './seed-prompts.js';
import { SEED_SKILLS } from './seed-skills.js';
import { FIXTURE_PRS } from './seed-fixtures.js';
import { SkillsRepository } from '../modules/skills/repository.js';
import { computeInputHash } from '../modules/intent/input-hash.js';
import { PROMPT_VERSION, MAX_BODY_CHARS, MAX_COMMIT_CHARS } from '../modules/intent/constants.js';
import { stripHtmlComments } from '../modules/intent/service.js';
import { defaultFeatureModel } from '../modules/settings/feature-models.js';

/** Default provider/model for the built-in reviewer agents. */
const DEFAULT_PROVIDER = 'openrouter' as const;
const DEFAULT_MODEL = 'deepseek/deepseek-v4-flash';

/**
 * Seed the starter's demo data. Idempotent: re-running upserts the default
 * workspace/user and the demo fixtures.
 *
 * Seeds: default workspace + system user + membership, default settings,
 * demo repo (acme/payments-api), PR #482 with files/commits, a sample review
 * with a few findings, and the three built-in agents (General + Security +
 * Performance), all on the default openrouter/deepseek-v4-flash provider+model.
 *
 * Also seeds the skills library (built-in rule blocks + their agent links) and
 * the two control-experiment fixture PRs (#701 test quality, #702 API contract).
 * The remaining tables (conventions, memory, eval, …) start empty until their
 * features are built.
 */

export const DEFAULT_WORKSPACE_NAME = 'default';
export const SYSTEM_USER_EMAIL = 'you@local';


/** Placeholder code lines for seeded diff patches. */
function seedLines(tag: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => `  // ${tag} ${i + 1}`);
}

/** Build a single-hunk unified-diff patch; +/- counts follow adds/dels exactly. */
function seedPatch(h: {
  oldStart: number;
  newStart: number;
  before: string[];
  dels: string[];
  adds: string[];
  after: string[];
}): string {
  const oldCount = h.before.length + h.dels.length + h.after.length;
  const newCount = h.before.length + h.adds.length + h.after.length;
  return [
    `@@ -${h.oldStart},${oldCount} +${h.newStart},${newCount} @@`,
    ...h.before.map((l) => ` ${l}`),
    ...h.dels.map((l) => `-${l}`),
    ...h.adds.map((l) => `+${l}`),
    ...h.after.map((l) => ` ${l}`),
  ].join('\n');
}

export async function seed(db: Db): Promise<{ workspaceId: string; userId: string }> {
  // ---- workspace + user (no-auth defaults) ----
  let [ws] = await db
    .select()
    .from(t.workspaces)
    .where(eq(t.workspaces.name, DEFAULT_WORKSPACE_NAME));
  if (!ws) {
    [ws] = await db
      .insert(t.workspaces)
      .values({ name: DEFAULT_WORKSPACE_NAME })
      .returning();
  }
  const workspaceId = ws!.id;

  let [user] = await db.select().from(t.users).where(eq(t.users.email, SYSTEM_USER_EMAIL));
  if (!user) {
    [user] = await db
      .insert(t.users)
      .values({ email: SYSTEM_USER_EMAIL, name: 'You' })
      .returning();
  }
  const userId = user!.id;

  await db
    .insert(t.workspaceMembers)
    .values({ workspaceId, userId, role: 'owner' })
    .onConflictDoNothing();

  // ---- default settings ----
  const defaultSettings: Record<string, unknown> = {
    polling_interval_min: 5,
    theme: 'dark',
    density: 'regular',
    sync_to_folder: true,
  };
  for (const [key, value] of Object.entries(defaultSettings)) {
    await db
      .insert(t.settings)
      .values({ workspaceId, userId, key, value })
      .onConflictDoNothing();
  }

  // ---- demo repo (acme/payments-api) ----
  let [repo] = await db
    .select()
    .from(t.repos)
    .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, 'acme/payments-api')));
  if (!repo) {
    [repo] = await db
      .insert(t.repos)
      .values({
        workspaceId,
        owner: 'acme',
        name: 'payments-api',
        fullName: 'acme/payments-api',
        defaultBranch: 'main',
        clonePath: null,
        createdBy: userId,
      })
      .returning();
  }
  const repoId = repo!.id;

  // ---- PR #482 (rate limiting) ----
  let [pr] = await db
    .select()
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.repoId, repoId), eq(t.pullRequests.number, 482)));
  if (!pr) {
    const seedTitle = 'Add rate limiting to public API endpoints';
    const seedBranch = 'feat/rate-limit-public';
    const seedHeadSha = 'a1b2c3d4e5f6';
    const seedBody =
      'Add rate limiting to public API endpoints to prevent abuse from unauthenticated clients.\n\nCloses #471. Plan: docs/plans/rate-limit.md';
    const seedFiles = [
      {
        path: 'src/middleware/ratelimit.ts',
        additions: 84,
        deletions: 0,
        patch: seedPatch({
          oldStart: 0,
          newStart: 1,
          before: [],
          dels: [],
          adds: seedLines('rateLimit', 84),
          after: [],
        }),
      },
      {
        path: 'src/api/public/webhooks.ts',
        additions: 31,
        deletions: 6,
        patch: seedPatch({
          oldStart: 10,
          newStart: 10,
          before: seedLines('before', 3),
          dels: seedLines('legacy', 6),
          adds: seedLines('limited', 31),
          after: seedLines('after', 3),
        }),
      },
      {
        path: 'src/config.ts',
        additions: 4,
        deletions: 0,
        // new line 12 is the first add (the seeded CRITICAL finding anchors here)
        patch: seedPatch({
          oldStart: 9,
          newStart: 9,
          before: ['  port: 3000,', '  env: "production",', '  // billing'],
          dels: [],
          adds: [
            "  stripeKey: 'sk_live_xxx',",
            '  rateLimitWindowMs: 60000,',
            '  rateLimitMax: 100,',
            '  redisUrl: process.env.REDIS_URL,',
          ],
          after: ['};', ''],
        }),
      },
      {
        path: 'src/api/users.ts',
        additions: 7,
        deletions: 2,
        // new lines 45-51 are adds, 52-53 context: covers the N+1 finding range 45-52
        patch: seedPatch({
          oldStart: 43,
          newStart: 43,
          before: ['  const ids = await listUserIds();', '  const out = [];'],
          dels: ['  for (const id of ids) {', '    out.push(await getUser(id));'],
          adds: [
            '  const limited = await limiter.check(req);',
            '  if (!limited.ok) return reply.code(429).send();',
            '  for (const id of ids) {',
            '    const user = await getUser(id);',
            '    const orders = await listOrders(user.id);',
            '    out.push({ ...user, orders });',
            '  }',
          ],
          after: ['  return out;', '}'],
        }),
      },
    ];
    const seedCommitMessage = 'Add token-bucket rate limiter';

    // Hash with the same pure helper + inputs IntentService.ensureIntent uses, so
    // the first review / Refresh is a cache hit instead of overwriting this card.
    // NOTE: the hash includes the model; if the workspace later picks a different
    // review_intent model in Settings, the hash won't match and the card is
    // re-derived — intended.
    const seedChoice = defaultFeatureModel('review_intent');
    const seedInputHash = await computeInputHash({
      provider: seedChoice.provider,
      model: seedChoice.model,
      title: seedTitle,
      body: stripHtmlComments(seedBody).slice(0, MAX_BODY_CHARS),
      branch: seedBranch,
      headSha: seedHeadSha,
      paths: seedFiles.map((f) => f.path),
      commitSubjects: [(seedCommitMessage.split('\n')[0] ?? '').slice(0, MAX_COMMIT_CHARS)],
    });

    [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: 482,
        title: seedTitle,
        author: 'marisa.koch',
        branch: seedBranch,
        base: 'main',
        headSha: seedHeadSha,
        additions: 247,
        deletions: 38,
        filesCount: 9,
        status: 'needs_review',
        body: seedBody,
      })
      .returning();

    // derived intent (so the Overview Intent card renders without an LLM key)
    await db.insert(t.prIntent).values({
      prId: pr!.id,
      intent:
        'Add rate limiting to public API endpoints to prevent abuse from unauthenticated clients.',
      inScope: [
        'Add middleware for rate limiting',
        'Apply to /api/public/* routes',
        'Return 429 with Retry-After header',
      ],
      outOfScope: [
        'Authentication changes',
        'Adding new endpoints',
        'Logging / observability for the limiter',
      ],
      riskAreas: [
        { label: 'Auth surface touched', kind: 'auth' },
        { label: 'New dependency: ioredis', kind: 'dependency' },
        { label: 'Adds Redis round-trip per request', kind: 'perf' },
      ],
      confidence: 'high',
      confidenceReasons: [
        'Linked issue #471 has a body',
        'Linked plan docs/plans/rate-limit.md was read',
      ],
      sources: [
        { kind: 'description', ref: 'PR description', fetched: true },
        { kind: 'issue', ref: '#471', fetched: true },
        { kind: 'doc', ref: 'docs/plans/rate-limit.md', fetched: true },
      ],
      model: seedChoice.model,
      inputHash: seedInputHash,
      promptVersion: PROMPT_VERSION,
      status: 'ready',
    });

    // pr_files (subset)
    await db.insert(t.prFiles).values(seedFiles.map((f) => ({ prId: pr!.id, ...f })));

    // pr_commits
    await db.insert(t.prCommits).values({
      prId: pr!.id,
      sha: seedHeadSha,
      message: seedCommitMessage,
      author: 'marisa.koch',
    });

    // a sample review + findings so the PR shows results before the first run
    const [review] = await db
      .insert(t.reviews)
      .values({
        workspaceId,
        prId: pr!.id,
        kind: 'review',
        verdict: 'request_changes',
        summary:
          'Solid middleware approach, but a Stripe secret key is committed in plaintext and the user-list endpoint introduces an N+1 query under the new limiter.',
        score: 61,
        model: 'seed',
      })
      .returning();

    await db.insert(t.findings).values([
      {
        reviewId: review!.id,
        file: 'src/config.ts',
        startLine: 12,
        endLine: 12,
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key in commit',
        rationale: 'Line 12 contains a literal `sk_live_` Stripe secret key.',
        suggestion: 'Move to env var and rotate the key immediately.',
        confidence: 0.98,
      },
      {
        reviewId: review!.id,
        file: 'src/api/users.ts',
        startLine: 45,
        endLine: 52,
        severity: 'WARNING',
        category: 'perf',
        title: 'N+1 query in user list endpoint',
        rationale: 'Loop issues one query per user → N+1.',
        suggestion: 'Use a single IN query and group in memory.',
        confidence: 0.86,
      },
    ]);
  }

  // ---- built-in agents (the three starter presets) ----
  // Prompt bodies live in ./seed-prompts.ts (mirrored in docs/agent-prompts/*.md).
  const seedAgents: Array<typeof t.agents.$inferInsert> = [
    {
      workspaceId,
      name: 'General Reviewer',
      description: 'Reviews a PR diff for bugs, correctness, and clarity.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: GENERAL_REVIEWER_PROMPT,
      enabled: true,
      version: 1,
      createdBy: userId,
    },
    {
      workspaceId,
      name: 'Security Reviewer',
      description: 'Flags secrets, injection, SSRF and the lethal trifecta before merge.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: SECURITY_REVIEWER_PROMPT,
      enabled: true,
      version: 1,
      createdBy: userId,
    },
    {
      workspaceId,
      name: 'Performance Reviewer',
      description: 'Catches N+1 queries, missing indexes, and hot-path allocations.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: PERFORMANCE_REVIEWER_PROMPT,
      enabled: true,
      version: 1,
      createdBy: userId,
    },
    // Skills-era agents. Their prompts carry only the role and the output
    // conventions — the rules they review by are attached as skills below.
    {
      workspaceId,
      name: 'Test Quality Reviewer',
      description:
        'Judges what the tests actually verify: uncovered branches, missed edge cases, excessive mocking.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: TEST_QUALITY_REVIEWER_PROMPT,
      strategy: 'single-pass',
      enabled: true,
      version: 1,
      createdBy: userId,
    },
    {
      workspaceId,
      name: 'API Contract Reviewer',
      description: 'Catches route, schema and response changes that break an existing caller.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: API_CONTRACT_REVIEWER_PROMPT,
      strategy: 'single-pass',
      enabled: true,
      version: 1,
      createdBy: userId,
    },
  ];
  for (const a of seedAgents) {
    const [existing] = await db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, a.name)));
    if (!existing) await db.insert(t.agents).values(a);
  }

  // ---- built-in skills + their agent links ----
  // Routed through the repository (not a raw insert) so each skill gets its v1
  // row in `skill_versions`, the same as one created through the editor.
  const skillsRepo = new SkillsRepository(db);
  for (const sk of SEED_SKILLS) {
    let row = await skillsRepo.getByName(workspaceId, sk.name);
    if (!row) {
      row = await skillsRepo.insert({
        workspaceId,
        name: sk.name,
        description: sk.description,
        type: sk.type,
        source: 'manual',
        body: sk.body,
        enabled: true,
      });
    }

    for (const agentName of sk.agents) {
      const [agent] = await db
        .select()
        .from(t.agents)
        .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, agentName)));
      if (!agent) continue;
      // order = the skill's index within that agent's list, keeping the seeded
      // order stable across re-runs.
      const order = SEED_SKILLS.filter((s) => s.agents.includes(agentName)).findIndex(
        (s) => s.name === sk.name,
      );
      await db
        .insert(t.agentSkills)
        .values({ agentId: agent.id, skillId: row.id, order, enabled: true })
        .onConflictDoNothing();
    }
  }

  // ---- control-experiment fixture PRs ----
  for (const fx of FIXTURE_PRS) {
    const [existing] = await db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.repoId, repoId), eq(t.pullRequests.number, fx.number)));
    if (existing) continue;

    const [row] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: fx.number,
        title: fx.title,
        author: fx.author,
        branch: fx.branch,
        base: 'main',
        headSha: fx.headSha,
        additions: fx.files.reduce((n, f) => n + f.additions, 0),
        deletions: fx.files.reduce((n, f) => n + f.deletions, 0),
        filesCount: fx.files.length,
        status: 'needs_review',
        body: fx.body,
      })
      .returning();

    await db.insert(t.prFiles).values(
      fx.files.map((file) => ({
        prId: row!.id,
        path: file.path,
        additions: file.additions,
        deletions: file.deletions,
        patch: file.patch,
      })),
    );

    await db.insert(t.prCommits).values({
      prId: row!.id,
      sha: fx.headSha,
      message: fx.commitMessage,
      author: fx.author,
    });
  }

  return { workspaceId, userId };
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  const handle = createDb(url);
  seed(handle.db)
    .then(async (r) => {
      console.log('✓ seeded', r);
      await handle.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('✗ seed failed:', err);
      await handle.close();
      process.exit(1);
    });
}
