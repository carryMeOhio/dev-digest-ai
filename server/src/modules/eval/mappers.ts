import type {
  EvalCase,
  EvalCaseLatest,
  EvalCaseMeta,
  EvalCaseResult,
  EvalExpectation,
  EvalRunDetail,
  EvalRunSummary,
  Provider,
} from '@devdigest/shared';
import type {
  EvalCaseRow,
  EvalResultRow,
  EvalRunRow,
  LatestResultRow,
  StoredResult,
} from './repository.js';
import type { CaseSnapshot } from './types.js';

/** Row -> contract mappers (ISO strings, null-safe). */

export function toEvalCase(row: EvalCaseRow, latest: LatestResultRow | null): EvalCase {
  return {
    id: row.id,
    owner_kind: 'agent',
    owner_id: row.ownerId,
    name: row.name,
    kind: row.kind,
    status: row.status,
    version: row.version,
    input_diff: row.inputDiff ?? '',
    input_files: (row.inputFiles as string[] | null) ?? [],
    input_meta: (row.inputMeta as EvalCaseMeta | null) ?? null,
    expectations: (row.expectedOutput as EvalExpectation[] | null) ?? [],
    notes: row.notes ?? null,
    source_finding_id: row.sourceFindingId ?? null,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    latest_result: latest ? toLatest(latest) : null,
  };
}

function toLatest(l: LatestResultRow): EvalCaseLatest {
  return {
    run_id: l.runId,
    ran_at: l.ranAt.toISOString(),
    pass: l.pass === true,
    error: l.error,
    expected_count: l.result?.expected_count ?? 0,
    got_count: l.result?.got_count ?? 0,
    first_failure: l.result?.first_failure ?? null,
  };
}

export function toRunSummary(
  row: EvalRunRow,
  agentName: string | null,
  casesDone: number,
): EvalRunSummary {
  return {
    id: row.id,
    agent_id: row.agentId,
    agent_name: agentName,
    status: row.status,
    scope: row.scope,
    provider: row.provider as Provider,
    model: row.model,
    agent_version: row.agentVersion,
    prompt_hash: row.promptHash,
    dataset_version: row.datasetVersion,
    case_count: row.caseCount,
    cases_done: casesDone,
    recall: row.recall ?? null,
    precision: row.precision ?? null,
    citation_accuracy: row.citationAccuracy ?? null,
    invalid_citations: row.invalidCitations,
    passed: row.passed,
    total: row.caseCount,
    cost_usd: row.costUsd ?? null,
    duration_ms: row.durationMs ?? null,
    started_at: row.startedAt.toISOString(),
    finished_at: row.finishedAt ? row.finishedAt.toISOString() : null,
    error: row.error ?? null,
  };
}

export function toCaseResult(row: EvalResultRow): EvalCaseResult {
  const snap = row.caseSnapshot as CaseSnapshot;
  const r = (row.result as StoredResult | null) ?? null;
  const expectations = snap.expectations ?? [];
  return {
    case_id: row.caseId,
    case_version: row.caseVersion,
    case_name: snap.name,
    kind: snap.kind,
    status: row.status,
    pass: row.pass ?? null,
    error: row.error ?? null,
    expected_count: r?.expected_count ?? expectations.length,
    got_count: r?.got_count ?? 0,
    matched: r?.matched ?? [],
    missed: r?.missed ?? [],
    flagged: r?.flagged ?? [],
    false_positives: r?.false_positives ?? [],
    findings: r?.findings ?? [],
    kept: r?.kept ?? 0,
    invalid_citations: r?.invalid_citations ?? 0,
    tp: r?.tp ?? 0,
    fp: r?.fp ?? 0,
    must_find_total: r?.must_find_total ?? 0,
    duration_ms: row.durationMs ?? null,
    cost_usd: row.costUsd ?? null,
  };
}

export function toRunDetail(
  run: EvalRunRow,
  agentName: string | null,
  results: EvalResultRow[],
): EvalRunDetail {
  const casesDone = results.filter((r) => r.status !== 'pending').length;
  return {
    ...toRunSummary(run, agentName, casesDone),
    config: run.configSnapshot,
    results: results.map(toCaseResult),
  };
}
