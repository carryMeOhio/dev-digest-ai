import type {
  EvalCaseKind,
  EvalExpectation,
  EvalFailureReason,
  EvalResultFinding,
  EvalCaseMeta,
} from '@devdigest/shared';

/** Frozen copy of a case, stored on each eval_run_results row (AC-27). */
export interface CaseSnapshot {
  name: string;
  kind: EvalCaseKind;
  input_diff: string;
  expectations: EvalExpectation[];
  input_meta: EvalCaseMeta | null;
}

export interface ScoreCaseInput {
  kind: EvalCaseKind;
  expectations: EvalExpectation[];
  /** Grounded findings that survived the grounding gate. */
  findings: EvalResultFinding[];
  /** Count of findings the grounding gate dropped. */
  dropped: number;
  /** Case error code, or null. */
  error: string | null;
}

export interface CaseScore {
  pass: boolean;
  matched: EvalExpectation[];
  missed: EvalExpectation[];
  flagged: EvalExpectation[];
  false_positives: EvalResultFinding[];
  findings: EvalResultFinding[];
  kept: number;
  invalid_citations: number;
  tp: number;
  fp: number;
  must_find_total: number;
  expected_count: number;
  got_count: number;
  first_failure: EvalFailureReason | null;
}

/** Per-case numbers the aggregator needs (a subset of EvalCaseResult). */
export interface AggregateCaseInput {
  pass: boolean | null;
  tp: number;
  fp: number;
  must_find_total: number;
  kept: number;
  invalid_citations: number;
  duration_ms: number | null;
  cost_usd: number | null;
}

export interface RunAggregate {
  recall: number | null;
  precision: number | null;
  citation_accuracy: number | null;
  invalid_citations: number;
  passed: number;
  total: number;
  duration_ms: number;
  cost_usd: number | null;
}
