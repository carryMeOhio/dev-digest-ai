import { z } from 'zod';

/**
 * Lenient response schemas for the DevDigest API. This package deliberately does
 * NOT import @devdigest/shared (zod 3 vs zod 4, and rootDir). Each schema lists
 * only the fields the tools read and tolerates extra/missing optional fields.
 */

/** Mirrors ApiErrorBody (server/src/vendor/shared/contracts/platform.ts). */
export const ApiErrorBody = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/** Mirrors Agent (contracts/knowledge.ts). system_prompt/output_schema intentionally omitted. */
export const Agent = z.looseObject({
  id: z.string(),
  name: z.string(),
  model: z.string(),
  enabled: z.boolean(),
});
export type Agent = z.infer<typeof Agent>;
export const AgentList = z.array(Agent);

/** Mirrors Repo (contracts/platform.ts). */
export const Repo = z.looseObject({ id: z.string(), full_name: z.string() });
export type Repo = z.infer<typeof Repo>;
export const RepoList = z.array(Repo);

/** Mirrors PullLookup (contracts/platform.ts) - response of GET /pulls/lookup. */
export const PullLookup = z.looseObject({
  pr_id: z.string(),
  repo_id: z.string(),
  repo: z.string(),
  number: z.number(),
  title: z.string(),
  status: z.string(),
  head_sha: z.string().nullish(),
  refreshed: z.boolean().nullish(),
});
export type PullLookup = z.infer<typeof PullLookup>;

/** Body of GET /pulls/:id is not read; the call only makes the server persist pr_files. */
export const AnyJson = z.unknown();

/** Mirrors ReviewRunResponse (contracts/review-api.ts); only pr_id and runs are read. */
export const ReviewRunResponse = z.looseObject({
  pr_id: z.string(),
  runs: z.array(
    z.looseObject({ run_id: z.string(), agent_id: z.string(), agent_name: z.string() }),
  ),
});
export type ReviewRunResponse = z.infer<typeof ReviewRunResponse>;

/** Mirrors RunSummary (contracts/trace.ts). */
export const RunSummary = z.looseObject({
  run_id: z.string(),
  agent_name: z.string().nullish(),
  model: z.string().nullish(),
  status: z.string().nullish(),
  error: z.string().nullish(),
  findings_count: z.number().nullish(),
  score: z.number().nullish(),
});
export type RunSummary = z.infer<typeof RunSummary>;

/** Mirrors FindingRecord (contracts/review-api.ts). */
export const FindingRecord = z.looseObject({
  id: z.string(),
  severity: z.string(),
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number(),
  end_line: z.number(),
  rationale: z.string().nullish(),
  suggestion: z.string().nullish(),
  dismissed_at: z.string().nullish(),
});
export type FindingRecord = z.infer<typeof FindingRecord>;

/** Mirrors ReviewRecord (contracts/review-api.ts). */
export const ReviewRecord = z.looseObject({
  verdict: z.string().nullish(),
  score: z.number().nullish(),
  summary: z.string().nullish(),
  findings: z.array(FindingRecord),
});
export type ReviewRecord = z.infer<typeof ReviewRecord>;

/** Mirrors RunFindings (contracts/review-api.ts) - response of GET /runs/:id/findings. */
export const RunFindings = z.looseObject({
  run: RunSummary,
  pr_id: z.string().nullish(),
  review: ReviewRecord.nullable(),
});
export type RunFindings = z.infer<typeof RunFindings>;

/** Mirrors ConventionCandidate (contracts/knowledge.ts). */
export const ConventionCandidate = z.looseObject({
  id: z.string(),
  rule: z.string(),
  evidence_path: z.string().nullish(),
  confidence: z.number().nullish(),
  accepted: z.boolean(),
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;
export const ConventionList = z.array(ConventionCandidate);

/** Mirrors BlastRadiusResponse (contracts/brief.ts) - response of GET /pulls/:id/blast-radius. */
export const BlastRadiusResponse = z.looseObject({
  blast: z.looseObject({
    changed_symbols: z.array(z.looseObject({ name: z.string(), file: z.string(), kind: z.string() })),
    downstream: z.array(
      z.looseObject({
        symbol: z.string(),
        callers: z.array(z.looseObject({ name: z.string(), file: z.string(), line: z.number() })),
        endpoints_affected: z.array(z.string()),
        crons_affected: z.array(z.string()),
      }),
    ),
  }),
  stats: z.looseObject({
    symbols: z.number(),
    callers: z.number(),
    endpoints: z.number(),
    crons: z.number(),
  }),
  unattributed_endpoints: z.array(z.string()).default([]),
  degraded: z.boolean(),
  reason: z.string().nullish(),
  truncated: z.boolean().default(false),
  caller_cap: z.number().nullish(),
});
export type BlastRadiusResponse = z.infer<typeof BlastRadiusResponse>;

/** Mirrors IndexState (server repo-intel/types.ts) - response of GET /repos/:id/index-state. */
export const IndexState = z.looseObject({
  status: z.string(),
  degraded: z.boolean().nullish(),
  degradedReason: z.string().nullish(),
});
export type IndexState = z.infer<typeof IndexState>;
