import type { EvalExpectation, EvalFailureReason, EvalResultFinding } from '@devdigest/shared';
import type { AggregateCaseInput, CaseScore, RunAggregate, ScoreCaseInput } from './types.js';

/**
 * Pure, deterministic scoring (AC-44..AC-51). Pure functions only.
 */

const endOf = (e: { start_line: number; end_line?: number | null }): number =>
  e.end_line ?? e.start_line;

/** Same file (exact) and closed line ranges intersect (AC-44). */
export function overlaps(
  e: Pick<EvalExpectation, 'file' | 'start_line' | 'end_line'>,
  f: Pick<EvalResultFinding, 'file' | 'start_line' | 'end_line'>,
): boolean {
  if (e.file !== f.file) return false;
  return e.start_line <= f.end_line && f.start_line <= endOf(e);
}

const cmp = (a: string | number, b: string | number): number => (a < b ? -1 : a > b ? 1 : 0);

function sortFindings(findings: EvalResultFinding[]): EvalResultFinding[] {
  return [...findings].sort(
    (a, b) =>
      cmp(a.file, b.file) ||
      cmp(a.start_line, b.start_line) ||
      cmp(a.end_line, b.end_line) ||
      cmp(a.severity, b.severity) ||
      cmp(a.title, b.title),
  );
}

export function scoreCase(input: ScoreCaseInput): CaseScore {
  const { kind, expectations, dropped, error } = input;
  const findings = error ? [] : sortFindings(input.findings);
  const mustFind = kind === 'must_find' && expectations.length > 0;

  // Expectations in a stable order; ties keep the original index (AC-45).
  const ordered = expectations
    .map((e, i) => ({ e, i }))
    .sort(
      (a, b) =>
        cmp(a.e.file, b.e.file) ||
        cmp(a.e.start_line, b.e.start_line) ||
        cmp(endOf(a.e), endOf(b.e)) ||
        a.i - b.i,
    )
    .map((x) => x.e);

  const matched: EvalExpectation[] = [];
  const missed: EvalExpectation[] = [];
  const flagged: EvalExpectation[] = [];
  let falsePositives: EvalResultFinding[] = [];
  let tp = 0;
  let fp = 0;

  if (expectations.length === 0) {
    // "Expect no findings": every grounded finding is a false positive.
    falsePositives = findings;
    fp = findings.length;
  } else if (kind === 'must_find') {
    const used = new Set<number>();
    for (const e of ordered) {
      const idx = findings.findIndex((f, i) => !used.has(i) && overlaps(e, f));
      if (idx >= 0) {
        used.add(idx);
        matched.push(e);
        tp++;
      } else {
        missed.push(e);
      }
    }
  } else {
    // must_not_flag: each finding overlapping any expectation counts once.
    for (const f of findings) {
      if (ordered.some((e) => overlaps(e, f))) {
        falsePositives.push(f);
        fp++;
      }
    }
    for (const e of ordered) {
      if (findings.some((f) => overlaps(e, f))) flagged.push(e);
    }
  }

  if (error && kind === 'must_find') {
    // An errored must_find case misses everything (AC-36).
    missed.length = 0;
    missed.push(...ordered);
  }

  const emptyWithFindings = expectations.length === 0 && findings.length > 0;
  const pass =
    !error && missed.length === 0 && flagged.length === 0 && !emptyWithFindings;

  let firstFailure: EvalFailureReason | null = null;
  // AC-77 order: missed → flagged → error.
  if (missed.length > 0) {
    firstFailure = { kind: 'missed', file: missed[0]!.file, start_line: missed[0]!.start_line };
  } else if (flagged.length > 0) {
    firstFailure = { kind: 'flagged', file: flagged[0]!.file, start_line: flagged[0]!.start_line };
  } else if (emptyWithFindings) {
    firstFailure = { kind: 'flagged', file: findings[0]!.file, start_line: findings[0]!.start_line };
  } else if (error) {
    firstFailure = { kind: 'error', code: error };
  }

  return {
    pass,
    matched,
    missed,
    flagged,
    false_positives: falsePositives,
    findings,
    kept: findings.length,
    invalid_citations: dropped,
    tp,
    fp,
    must_find_total: mustFind ? expectations.length : 0,
    expected_count: expectations.length,
    got_count: findings.length,
    first_failure: firstFailure,
  };
}

const ratio = (num: number, den: number): number | null => (den > 0 ? num / den : null);

/** Run-level metrics from per-case numbers (AC-46..AC-48, AC-51). */
export function aggregateRun(cases: AggregateCaseInput[]): RunAggregate {
  let tp = 0;
  let fp = 0;
  let mustFind = 0;
  let kept = 0;
  let dropped = 0;
  let passed = 0;
  let duration = 0;
  let cost: number | null = 0;
  for (const c of cases) {
    tp += c.tp;
    fp += c.fp;
    mustFind += c.must_find_total;
    kept += c.kept;
    dropped += c.invalid_citations;
    if (c.pass) passed++;
    duration += c.duration_ms ?? 0;
    cost = cost === null || c.cost_usd === null ? null : cost + c.cost_usd;
  }
  return {
    recall: ratio(tp, mustFind),
    precision: ratio(tp, tp + fp),
    citation_accuracy: ratio(kept, kept + dropped),
    invalid_citations: dropped,
    passed,
    total: cases.length,
    duration_ms: duration,
    cost_usd: cost,
  };
}
