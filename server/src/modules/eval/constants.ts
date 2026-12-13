/** Eval-module constants (no user-facing copy; the client owns that). */

/** POST /agents/:id/eval-runs: per workspace (AC-40). */
export const EVAL_RUN_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;

/** A frozen case diff over this many tokens fails with `diff_too_large` (AC-36). */
export const EVAL_MAX_DIFF_TOKENS = 100_000;

export const RECENT_RUNS_LIMIT = 20;
export const SPARKLINE_RUNS = 10;

/** Recall drop between consecutive runs treated as a regression (AC-43). */
export const REGRESSION_THRESHOLD = 0.01;

export const EVAL_CASE_ERROR_CODES = [
  'llm_timeout',
  'structured_output_invalid',
  'diff_too_large',
  'review_failed',
] as const;
export type EvalCaseErrorCode = (typeof EVAL_CASE_ERROR_CODES)[number];

/** lineDiff caps each side at this many lines, then falls back to all-minus/all-plus. */
export const PROMPT_DIFF_MAX_LINES = 2_000;
