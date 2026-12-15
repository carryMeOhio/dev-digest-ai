import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { EvalConfigSnapshot } from '@devdigest/shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { findings } from './reviews';
import { agents } from './agents';

// ============================================================ Eval / Conformance / Compose

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    name: text('name').notNull(),
    inputDiff: text('input_diff'),
    inputFiles: jsonb('input_files'),
    inputMeta: jsonb('input_meta'),
    expectedOutput: jsonb('expected_output'),
    notes: text('notes'),
    kind: text('expectation_kind', { enum: ['must_find', 'must_not_flag'] })
      .notNull()
      .default('must_find'),
    status: text('status', { enum: ['draft', 'confirmed'] })
      .notNull()
      .default('confirmed'),
    version: integer('version').notNull().default(1),
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('eval_cases_source_finding_owner_uq').on(t.sourceFindingId, t.ownerId),
    index('eval_cases_owner_idx').on(t.workspaceId, t.ownerKind, t.ownerId),
  ],
);

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['running', 'completed', 'failed'] })
      .notNull()
      .default('running'),
    scope: text('scope', { enum: ['full', 'subset'] }).notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    agentVersion: integer('agent_version').notNull(),
    promptHash: text('prompt_hash').notNull(),
    datasetVersion: text('dataset_version').notNull(),
    configSnapshot: jsonb('config_snapshot').$type<EvalConfigSnapshot>().notNull(),
    caseCount: integer('case_count').notNull(),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    citationAccuracy: doublePrecision('citation_accuracy'),
    invalidCitations: integer('invalid_citations').notNull().default(0),
    passed: integer('passed').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
    durationMs: integer('duration_ms'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    error: text('error'),
  },
  (t) => [
    index('eval_runs_agent_started_idx').on(t.agentId, t.startedAt),
    index('eval_runs_ws_started_idx').on(t.workspaceId, t.startedAt),
    uniqueIndex('eval_runs_one_running_per_agent')
      .on(t.agentId)
      .where(sql`status = 'running'`),
  ],
);

export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    // No FK: results survive deletion of the case (AC-21).
    caseId: uuid('case_id').notNull(),
    caseVersion: integer('case_version').notNull(),
    ord: integer('ord').notNull(),
    caseSnapshot: jsonb('case_snapshot').notNull(),
    status: text('status', { enum: ['pending', 'done', 'error'] })
      .notNull()
      .default('pending'),
    pass: boolean('pass'),
    error: text('error'),
    result: jsonb('result'),
    durationMs: integer('duration_ms'),
    costUsd: doublePrecision('cost_usd'),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('eval_run_results_run_idx').on(t.runId, t.ord),
    index('eval_run_results_case_idx').on(t.caseId),
  ],
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
