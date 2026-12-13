import { z } from 'zod';
import { Severity, FindingCategory } from './findings.js';
import { Provider, ReviewStrategy } from './knowledge.js';

/**
 * User evals (SPEC-03): frozen eval cases, snapshotted runs, deterministic
 * scoring, run comparison and the workspace Eval Dashboard.
 */

export const EvalCaseKind = z.enum(['must_find', 'must_not_flag']);
export type EvalCaseKind = z.infer<typeof EvalCaseKind>;

export const EvalCaseStatus = z.enum(['draft', 'confirmed']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EVAL_LIMITS = {
  name: 120,
  diff: 1_000_000,
  expectations: 50,
  title: 300,
  casesPerRun: 50,
} as const;

export const EvalExpectation = z
  .object({
    file: z.string().min(1),
    start_line: z.number().int().min(1),
    end_line: z.number().int().min(1).nullish(),
    severity: Severity.nullish(),
    category: FindingCategory.nullish(),
    title: z.string().max(EVAL_LIMITS.title).nullish(),
  })
  .refine((e) => e.end_line == null || e.end_line >= e.start_line, { path: ['end_line'] });
export type EvalExpectation = z.infer<typeof EvalExpectation>;

export const EvalCaseInput = z.object({
  name: z.string().trim().min(1).max(EVAL_LIMITS.name),
  kind: EvalCaseKind,
  input_diff: z.string().min(1).max(EVAL_LIMITS.diff),
  expectations: z.array(EvalExpectation).max(EVAL_LIMITS.expectations),
  notes: z.string().nullish(),
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;
/** Caller-facing input type. */
export type EvalCaseInputBody = z.input<typeof EvalCaseInput>;

export const EvalCaseMeta = z.object({
  repo: z.string(),
  pr_number: z.number().int(),
  title: z.string(),
  head_sha: z.string(),
});
export type EvalCaseMeta = z.infer<typeof EvalCaseMeta>;

export const EvalFailureReason = z.object({
  kind: z.enum(['missed', 'flagged', 'error']),
  file: z.string().nullish(),
  start_line: z.number().int().nullish(),
  code: z.string().nullish(),
});
export type EvalFailureReason = z.infer<typeof EvalFailureReason>;

export const EvalCaseLatest = z.object({
  run_id: z.string(),
  ran_at: z.string(),
  pass: z.boolean(),
  error: z.string().nullable(),
  expected_count: z.number().int(),
  got_count: z.number().int(),
  first_failure: EvalFailureReason.nullable(),
});
export type EvalCaseLatest = z.infer<typeof EvalCaseLatest>;

export const EvalCase = z.object({
  id: z.string(),
  owner_kind: z.literal('agent'),
  owner_id: z.string(),
  name: z.string(),
  kind: EvalCaseKind,
  status: EvalCaseStatus,
  version: z.number().int(),
  input_diff: z.string(),
  input_files: z.array(z.string()),
  input_meta: EvalCaseMeta.nullable(),
  expectations: z.array(EvalExpectation),
  notes: z.string().nullable(),
  source_finding_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  latest_result: EvalCaseLatest.nullable(),
});
export type EvalCase = z.infer<typeof EvalCase>;

export const EvalCaseList = z.object({
  cases: z.array(EvalCase),
  confirmed_count: z.number().int(),
  draft_count: z.number().int(),
});
export type EvalCaseList = z.infer<typeof EvalCaseList>;

export const CreateEvalRunInput = z.object({
  case_ids: z.array(z.string().uuid()).min(1).max(EVAL_LIMITS.casesPerRun).optional(),
});
export type CreateEvalRunInput = z.infer<typeof CreateEvalRunInput>;

export const EvalRunStatus = z.enum(['running', 'completed', 'failed']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalRunScope = z.enum(['full', 'subset']);
export type EvalRunScope = z.infer<typeof EvalRunScope>;

const Ratio = z.number().min(0).max(1).nullable();

export const EvalRunSummary = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string().nullable(),
  status: EvalRunStatus,
  scope: EvalRunScope,
  provider: Provider,
  model: z.string(),
  agent_version: z.number().int(),
  prompt_hash: z.string(),
  dataset_version: z.string(),
  case_count: z.number().int(),
  cases_done: z.number().int(),
  recall: Ratio,
  precision: Ratio,
  citation_accuracy: Ratio,
  invalid_citations: z.number().int(),
  passed: z.number().int(),
  total: z.number().int(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  error: z.string().nullable(),
});
export type EvalRunSummary = z.infer<typeof EvalRunSummary>;

export const EvalSkillSnapshot = z.object({
  id: z.string(),
  name: z.string(),
  body: z.string(),
});
export type EvalSkillSnapshot = z.infer<typeof EvalSkillSnapshot>;

export const EvalConfigSnapshot = z.object({
  provider: Provider,
  model: z.string(),
  agent_version: z.number().int(),
  system_prompt: z.string(),
  strategy: ReviewStrategy,
  skills: z.array(EvalSkillSnapshot),
});
export type EvalConfigSnapshot = z.infer<typeof EvalConfigSnapshot>;

export const EvalResultFinding = z.object({
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  severity: z.string(),
  title: z.string(),
});
export type EvalResultFinding = z.infer<typeof EvalResultFinding>;

export const EvalCaseResult = z.object({
  case_id: z.string(),
  case_version: z.number().int(),
  case_name: z.string(),
  kind: EvalCaseKind,
  status: z.enum(['pending', 'done', 'error']),
  pass: z.boolean().nullable(),
  error: z.string().nullable(),
  expected_count: z.number().int(),
  got_count: z.number().int(),
  matched: z.array(EvalExpectation),
  missed: z.array(EvalExpectation),
  flagged: z.array(EvalExpectation),
  false_positives: z.array(EvalResultFinding),
  findings: z.array(EvalResultFinding),
  kept: z.number().int(),
  invalid_citations: z.number().int(),
  tp: z.number().int(),
  fp: z.number().int(),
  must_find_total: z.number().int(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type EvalCaseResult = z.infer<typeof EvalCaseResult>;

export const EvalRunDetail = EvalRunSummary.extend({
  config: EvalConfigSnapshot,
  results: z.array(EvalCaseResult),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetail>;

export const EvalRunList = z.object({ runs: z.array(EvalRunSummary) });
export type EvalRunList = z.infer<typeof EvalRunList>;

export const EvalRunsQuery = z.object({
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(7), z.literal(30), z.literal(90)]))
    .default(30),
});
export type EvalRunsQuery = z.infer<typeof EvalRunsQuery>;

export const EvalCompareQuery = z.object({
  a: z.string().uuid(),
  b: z.string().uuid(),
});
export type EvalCompareQuery = z.infer<typeof EvalCompareQuery>;

export const EvalPromptDiffLine = z.object({
  op: z.enum(['+', '-', ' ']),
  text: z.string(),
});
export type EvalPromptDiffLine = z.infer<typeof EvalPromptDiffLine>;

const FromTo = z.object({ from: z.string(), to: z.string() });
const SkillRef = EvalSkillSnapshot.pick({ id: true, name: true });

export const EvalCompare = z.object({
  a: EvalRunSummary,
  b: EvalRunSummary,
  deltas: z.object({
    recall: z.number().nullable(),
    precision: z.number().nullable(),
    citation_accuracy: z.number().nullable(),
    invalid_citations: z.number().int(),
    pass_rate: z.number().nullable(),
    cost_usd: z.number().nullable(),
  }),
  prompt_diff: z.array(EvalPromptDiffLine),
  provider_change: FromTo.nullable(),
  model_change: FromTo.nullable(),
  skills: z.object({
    added: z.array(SkillRef),
    removed: z.array(SkillRef),
    changed: z.array(SkillRef),
  }),
  same_dataset: z.boolean(),
});
export type EvalCompare = z.infer<typeof EvalCompare>;

export const EvalDashboardAgent = z.object({
  agent_id: z.string(),
  name: z.string(),
  model: z.string(),
  case_count: z.number().int(),
  draft_count: z.number().int(),
  last_run: EvalRunSummary.nullable(),
  recall_series: z.array(z.number()),
});
export type EvalDashboardAgent = z.infer<typeof EvalDashboardAgent>;

export const EvalDashboard = z.object({
  agents: z.array(EvalDashboardAgent),
  recent_runs: z.array(EvalRunSummary).max(20),
  has_cases: z.boolean(),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

/** `details` of the 409 `eval_case_exists` / conversion conflict errors. */
export const EvalCaseConflictDetails = z.object({
  case_id: z.string(),
  agent_id: z.string(),
});
export type EvalCaseConflictDetails = z.infer<typeof EvalCaseConflictDetails>;
