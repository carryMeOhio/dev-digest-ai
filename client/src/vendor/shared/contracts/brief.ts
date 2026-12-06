import { z } from 'zod';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff, plus the generated brief (BriefDerivation, PrBriefRecord).
 * PrBrief is the stored pr_brief.json document.
 */

// ---- Intent ----
export const Intent = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
});
export type Intent = z.infer<typeof Intent>;

export const IntentRiskKind = z.enum(['auth', 'dependency', 'perf', 'data', 'security', 'other']);
export type IntentRiskKind = z.infer<typeof IntentRiskKind>;

export const IntentRiskArea = z.object({
  label: z.string().max(80),
  kind: IntentRiskKind.nullish(),
});
export type IntentRiskArea = z.infer<typeof IntentRiskArea>;

export const IntentConfidence = z.enum(['high', 'medium', 'low']);
export type IntentConfidence = z.infer<typeof IntentConfidence>;

export const IntentSourceKind = z.enum([
  'description',
  'title',
  'issue',
  'doc',
  'commits',
  'branch',
  'files',
  'jira',
  'linear',
]);
export type IntentSourceKind = z.infer<typeof IntentSourceKind>;

export const IntentSource = z.object({
  kind: IntentSourceKind,
  ref: z.string(),
  fetched: z.boolean(),
});
export type IntentSource = z.infer<typeof IntentSource>;

export const IntentStatus = z.enum(['ready', 'failed']);
export type IntentStatus = z.infer<typeof IntentStatus>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;

export const BlastRadiusStats = z.object({
  symbols: z.number().int(),
  callers: z.number().int(),
  endpoints: z.number().int(),
  crons: z.number().int(),
});
export type BlastRadiusStats = z.infer<typeof BlastRadiusStats>;

/** `GET /pulls/:id/blast-radius` response: the mapped blast plus counts and index flags. */
export const BlastRadiusResponse = z.object({
  blast: BlastRadius,
  stats: BlastRadiusStats,
  /** Impacted endpoints the facade could not attribute to any changed symbol. */
  unattributed_endpoints: z.array(z.string()),
  degraded: z.boolean(),
  reason: z.string().nullable(),
  /** True when the facade capped the caller list. */
  truncated: z.boolean(),
  caller_cap: z.number().int(),
});
export type BlastRadiusResponse = z.infer<typeof BlastRadiusResponse>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: RiskSeverity,
  file_refs: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR Brief (generated) ----
export const BriefRiskArea = z.object({
  title: z.string().max(80),
  explanation: z.string(),
  severity: RiskSeverity,
  kind: IntentRiskKind,
  file: z.string(),
  line: z.number().int().positive().nullable(),
});
export type BriefRiskArea = z.infer<typeof BriefRiskArea>;

export const BriefFocusItem = z.object({
  file: z.string(),
  line: z.number().int().positive().nullable(),
  reason: z.string().max(200),
});
export type BriefFocusItem = z.infer<typeof BriefFocusItem>;

/** LLM output schema. No length/count limits: oversized output is clamped by grounding, not rejected. */
export const BriefDerivation = z.object({
  summary: z.string(),
  risk_areas: z.array(
    z.object({
      title: z.string(),
      explanation: z.string(),
      severity: RiskSeverity,
      kind: IntentRiskKind,
      file: z.string(),
      line: z.number().int().nullable(),
    }),
  ),
  review_focus: z.array(
    z.object({
      file: z.string(),
      line: z.number().int().nullable(),
      reason: z.string(),
    }),
  ),
});
export type BriefDerivation = z.infer<typeof BriefDerivation>;

export const PrBriefStatus = z.enum(['ready', 'failed']);
export type PrBriefStatus = z.infer<typeof PrBriefStatus>;

export const PrBriefRecord = z.object({
  pr_id: z.string(),
  status: PrBriefStatus,
  error: z.string().nullable(),
  summary: z.string().max(400),
  risk_areas: z.array(BriefRiskArea).max(6),
  review_focus: z.array(BriefFocusItem).max(8),
  model: z.string().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  head_sha: z.string(),
  generated_at: z.string(),
  stale: z.boolean(),
});
export type PrBriefRecord = z.infer<typeof PrBriefRecord>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- Stored PR Brief document (pr_brief.json) ----
export const PrBrief = z.object({
  summary: z.string(),
  risk_areas: z.array(BriefRiskArea),
  review_focus: z.array(BriefFocusItem),
});
export type PrBrief = z.infer<typeof PrBrief>;
