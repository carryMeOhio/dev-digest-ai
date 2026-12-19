import { z } from 'zod';
import { Severity } from './findings.js';
import { FindingRecord } from './review-api.js';

/**
 * A5 — Observability / Multi-agent contracts (L07, SPEC-04).
 *
 *   - MultiAgentRunRequest  body of POST /pulls/:id/multi-agent-run
 *   - MultiAgentRun         response of POST /pulls/:id/multi-agent-run,
 *                           GET /multi-agent-runs/:id, GET /pulls/:id/multi-agent
 *   - AgentColumn           one agent's column in the multi-agent view
 *   - FindingGroup / GroupTake  where agents agree or disagree on a location
 *   - AgentEstimates        response of GET /pulls/:id/agent-estimates
 *   - AgentStats            per-agent quality aggregates (GET /agents/:id/stats)
 *   - CuratorResult         the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

export const MultiAgentColumnStatus = z.enum(['queued', 'running', 'done', 'failed', 'cancelled']);
export type MultiAgentColumnStatus = z.infer<typeof MultiAgentColumnStatus>;

export const MultiAgentRunStatus = z.enum(['running', 'done', 'partial', 'failed', 'cancelled']);
export type MultiAgentRunStatus = z.infer<typeof MultiAgentRunStatus>;

export const TriageState = z.enum(['pending', 'accepted', 'dismissed']);
export type TriageState = z.infer<typeof TriageState>;

export const MULTI_AGENT_LIMITS = {
  minAgents: 2,
  maxAgents: 10,
  maxConcurrency: 8,
  defaultConcurrency: 4,
} as const;

/** Body of POST /pulls/:id/multi-agent-run: 2-10 unique agent ids. */
export const MultiAgentRunRequest = z
  .object({ agent_ids: z.array(z.string().uuid()).min(2).max(10) })
  .refine((v) => new Set(v.agent_ids).size === v.agent_ids.length, {
    path: ['agent_ids'],
    message: 'duplicate agent ids',
  });
export type MultiAgentRunRequest = z.infer<typeof MultiAgentRunRequest>;

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: MultiAgentColumnStatus,
  verdict: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  error: z.string().nullable(),
  started_at: z.string().nullable(),
  findings: z.array(FindingRecord),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** A finding as referenced from a group take. */
export const GroupTakeFinding = z.object({
  id: z.string(),
  severity: Severity,
  title: z.string(),
  triage: TriageState,
});
export type GroupTakeFinding = z.infer<typeof GroupTakeFinding>;

/** One agent's stance on a group. verdict/title are null unless the column is done. */
export const GroupTake = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  column_status: MultiAgentColumnStatus,
  verdict: z.union([Severity, z.literal('did_not_flag')]).nullable(),
  title: z.string().nullable(),
  findings: z.array(GroupTakeFinding),
});
export type GroupTake = z.infer<typeof GroupTake>;

/** A cluster of matching findings across agents at one file location. */
export const FindingGroup = z.object({
  id: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  conflict: z.boolean(),
  takes: z.array(GroupTake),
});
export type FindingGroup = z.infer<typeof FindingGroup>;

/** Response of POST /pulls/:id/multi-agent-run and GET /pulls/:id/multi-agent. */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullable(),
  pr_title: z.string().nullable(),
  ran_at: z.string(),
  status: MultiAgentRunStatus,
  agent_count: z.number().int(),
  concurrency: z.number().int(),
  total_duration_ms: z.number().int().nullable(),
  total_cost_usd: z.number().nullable(),
  columns: z.array(AgentColumn),
  groups: z.array(FindingGroup),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

/** `details` of the 409 `multi_run_active` error. */
export const MultiRunActiveDetails = z.object({ multi_agent_run_id: z.string() });
export type MultiRunActiveDetails = z.infer<typeof MultiRunActiveDetails>;

/** Per-agent time/cost estimate from its recent done runs. */
export const AgentRunEstimate = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  enabled: z.boolean(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  sample_size: z.number().int(),
  mean_duration_ms: z.number().nullable(),
  mean_cost_usd: z.number().nullable(),
  last_summary: z.string().nullable(),
});
export type AgentRunEstimate = z.infer<typeof AgentRunEstimate>;

/** Response of GET /pulls/:id/agent-estimates. */
export const AgentEstimates = z.object({
  pr_id: z.string(),
  concurrency: z.number().int(),
  estimates: z.array(AgentRunEstimate),
});
export type AgentEstimates = z.infer<typeof AgentEstimates>;


// ---------------------------------------------------------------------------
// Per-agent Stats (GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** A single (date, value) point for a sparkline/trend. */
export const StatPoint = z.object({ label: z.string(), value: z.number() });
export type StatPoint = z.infer<typeof StatPoint>;

export const AgentStats = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  runs: z.number().int(),
  findings_total: z.number().int(),
  /** accept-rate is the headline quality signal. 0..1 over acted findings. */
  accepted: z.number().int(),
  dismissed: z.number().int(),
  pending: z.number().int(),
  accept_rate: z.number().nullable(),
  dismiss_rate: z.number().nullable(),
  avg_findings_per_run: z.number().nullable(),
  total_cost_usd: z.number().nullable(),
  avg_cost_usd: z.number().nullable(),
  avg_latency_ms: z.number().nullable(),
  findings_by_severity: z.object({
    CRITICAL: z.number().int(),
    WARNING: z.number().int(),
    SUGGESTION: z.number().int(),
  }),
  /** recent runs for a small trend chart (oldest→newest). */
  trend: z.array(StatPoint),
});
export type AgentStats = z.infer<typeof AgentStats>;

// ---------------------------------------------------------------------------
// Cross-session memory curator
// ---------------------------------------------------------------------------

/** A merge the curator performed (or would perform in dry-run). */
export const CuratorMerge = z.object({
  kept_id: z.string(),
  merged_ids: z.array(z.string()),
  content: z.string(),
  similarity: z.number(),
});
export type CuratorMerge = z.infer<typeof CuratorMerge>;

export const CuratorResult = z.object({
  scanned: z.number().int(),
  merges: z.array(CuratorMerge),
  removed: z.number().int(),
  dry_run: z.boolean(),
});
export type CuratorResult = z.infer<typeof CuratorResult>;
