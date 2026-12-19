import { CiResultArtifact } from '@devdigest/shared';
import type { RunArtifactResult, WorkflowRunSummary, Verdict } from '@devdigest/shared';

/**
 * Pure mapping from one workflow run + its artifact fetch to a record to persist.
 * Only parsed (schema-validated) artifact values are used (AC-51); the artifact's
 * own `agent` field is ignored — attribution comes from the installation (AC-60).
 */

export type IngestFailReason = 'artifact_missing' | 'artifact_too_large' | 'artifact_invalid';

export type IngestRecord =
  | {
      kind: 'ok';
      status: 'succeeded' | 'no_findings';
      findingsCount: number;
      costUsd: number | null;
      durationMs: number | null;
      blockers: number | null;
      verdict: Verdict | null;
      prNumber: number | null;
    }
  | {
      kind: 'failed';
      status: 'failed';
      reason: IngestFailReason;
      findingsCount: null;
      costUsd: null;
      durationMs: null;
      blockers: null;
      verdict: null;
      prNumber: number | null;
    };

function failed(reason: IngestFailReason, prNumber: number | null): IngestRecord {
  return {
    kind: 'failed',
    status: 'failed',
    reason,
    findingsCount: null,
    costUsd: null,
    durationMs: null,
    blockers: null,
    verdict: null,
    prNumber,
  };
}

export function toIngestRecord(run: WorkflowRunSummary, artifact: RunArtifactResult): IngestRecord {
  if (artifact.kind === 'missing') return failed('artifact_missing', run.prNumber);
  if (artifact.kind === 'too_large') return failed('artifact_too_large', run.prNumber);

  let raw: unknown;
  try {
    raw = JSON.parse(artifact.text);
  } catch {
    return failed('artifact_invalid', run.prNumber);
  }
  const parsed = CiResultArtifact.safeParse(raw);
  if (!parsed.success) return failed('artifact_invalid', run.prNumber);

  const a = parsed.data;
  return {
    kind: 'ok',
    status: a.findings_count > 0 ? 'succeeded' : 'no_findings',
    findingsCount: a.findings_count,
    costUsd: a.cost_usd,
    durationMs: a.duration_ms ?? null,
    blockers: a.blockers ?? null,
    verdict: a.verdict ?? null,
    prNumber: run.prNumber ?? a.pr_number ?? null,
  };
}
