// Covers: AC-44 (match rule), AC-45 (order independence, one-to-one), AC-46 (recall), AC-47 (precision/FP),
// AC-48 (citation accuracy), AC-49 (pass rule), AC-50 (purity import check), AC-51 (aggregation), AC-77 (first failure), NFR-8 (re-score)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { EvalExpectation, EvalResultFinding } from '@devdigest/shared';
import { scoreCase, aggregateRun, overlaps } from '../src/modules/eval/scoring.js';

const ex = (file: string, start: number, end?: number): EvalExpectation => ({
  file,
  start_line: start,
  ...(end === undefined ? {} : { end_line: end }),
});
const fd = (file: string, start: number, end = start, title = 't'): EvalResultFinding => ({
  file,
  start_line: start,
  end_line: end,
  severity: 'high',
  title,
});
const run = (o: Partial<Parameters<typeof scoreCase>[0]>) =>
  scoreCase({ kind: 'must_find', expectations: [], findings: [], dropped: 0, error: null, ...o });

describe('AC-44 match rule', () => {
  // Would fail if: any row of the table were decided differently.
  it.each([
    ['same file, same line', ex('a.ts', 5), fd('a.ts', 5), true],
    ['same file, finding range covers expectation', ex('a.ts', 5), fd('a.ts', 3, 8), true],
    ['range touching at boundary (closed)', ex('a.ts', 5, 7), fd('a.ts', 7, 9), true],
    ['one line past the end', ex('a.ts', 5, 7), fd('a.ts', 8, 9), false],
    ['one line before the start', ex('a.ts', 5, 7), fd('a.ts', 2, 4), false],
    ['missing end_line equals start_line (hit)', ex('a.ts', 5), fd('a.ts', 4, 5), true],
    ['missing end_line equals start_line (miss)', ex('a.ts', 5), fd('a.ts', 6, 9), false],
    ['different file', ex('a.ts', 5), fd('b.ts', 5), false],
    ['rename-only path difference is not a match (EC-14)', ex('src/a.ts', 5), fd('lib/a.ts', 5), false],
    ['path is case sensitive', ex('A.ts', 5), fd('a.ts', 5), false],
  ])('%s', (_n, e, f, expected) => {
    expect(overlaps(e, f)).toBe(expected);
  });
});

describe('AC-45 one-to-one, deterministic', () => {
  // Would fail if: one finding could satisfy two expectations, or multiple findings counted as multiple TPs.
  it('one finding overlapping two expectations pairs with only one (EC-12)', () => {
    const r = run({ expectations: [ex('a.ts', 5), ex('a.ts', 6)], findings: [fd('a.ts', 4, 7)] });
    expect(r.tp).toBe(1);
    expect(r.matched).toHaveLength(1);
    expect(r.missed).toHaveLength(1);
    expect(r.pass).toBe(false);
  });
  it('several findings overlapping one expectation give one TP (EC-11)', () => {
    const r = run({ expectations: [ex('a.ts', 5)], findings: [fd('a.ts', 5), fd('a.ts', 5, 6, 'x')] });
    expect(r.tp).toBe(1);
    expect(r.fp).toBe(0);
    expect(r.pass).toBe(true);
  });
  it('result is independent of finding order (20 shuffles)', () => {
    const exps = [ex('a.ts', 5), ex('a.ts', 6), ex('b.ts', 1, 3)];
    const fs = [fd('a.ts', 4, 7, 'p'), fd('a.ts', 6, 6, 'q'), fd('b.ts', 2, 2, 'r'), fd('c.ts', 9, 9, 's')];
    const base = JSON.stringify(run({ expectations: exps, findings: fs }));
    let seed = 42;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let i = 0; i < 20; i++) {
      const shuffled = [...fs].sort(() => rnd() - 0.5);
      expect(JSON.stringify(run({ expectations: exps, findings: shuffled }))).toBe(base);
    }
  });
});

describe('AC-46 recall inputs / AC-49 pass', () => {
  it('passes when every must_find is matched', () => {
    const r = run({ expectations: [ex('a.ts', 5)], findings: [fd('a.ts', 5)] });
    expect(r.pass).toBe(true);
    expect(r.must_find_total).toBe(1);
    expect(r.first_failure).toBeNull();
  });
  it('fails with a missed reason (AC-77) naming file:line', () => {
    const r = run({ expectations: [ex('a.ts', 52)], findings: [] });
    expect(r.pass).toBe(false);
    expect(r.first_failure).toEqual({ kind: 'missed', file: 'a.ts', start_line: 52 });
    expect(r.expected_count).toBe(1);
    expect(r.got_count).toBe(0);
  });
  it('unlabeled extra findings in a must_find case do not fail it or count as FP (AC-47)', () => {
    const r = run({ expectations: [ex('a.ts', 5)], findings: [fd('a.ts', 5), fd('z.ts', 1)] });
    expect(r.pass).toBe(true);
    expect(r.fp).toBe(0);
  });
  it('must_not_flag: a hit is an FP, flags the case and reports "flagged" (AC-47/49/77)', () => {
    const r = run({ kind: 'must_not_flag', expectations: [ex('a.ts', 12)], findings: [fd('a.ts', 12)] });
    expect(r.pass).toBe(false);
    expect(r.fp).toBe(1);
    expect(r.must_find_total).toBe(0);
    expect(r.first_failure).toEqual({ kind: 'flagged', file: 'a.ts', start_line: 12 });
  });
  it('must_not_flag: findings elsewhere are unlabeled and the case passes', () => {
    const r = run({ kind: 'must_not_flag', expectations: [ex('a.ts', 12)], findings: [fd('a.ts', 40)] });
    expect(r.pass).toBe(true);
    expect(r.fp).toBe(0);
  });
  it('"expect no findings": any grounded finding is an FP and fails the case (EC-22)', () => {
    const r = run({ expectations: [], findings: [fd('a.ts', 1), fd('b.ts', 2)] });
    expect(r.pass).toBe(false);
    expect(r.fp).toBe(2);
    expect(r.first_failure?.kind).toBe('flagged');
  });
  it('"expect no findings" with zero findings passes and has no must_find total', () => {
    const r = run({ expectations: [], findings: [] });
    expect(r.pass).toBe(true);
    expect(r.must_find_total).toBe(0);
  });
  it('an errored must_find case fails with no findings counted; AC-77 order reports missed before error', () => {
    // Expected: missed → flagged → error, so the unmatched must_find wins over the error code.
    const r = run({ expectations: [ex('a.ts', 5)], findings: [fd('a.ts', 5)], error: 'llm_timeout' });
    expect(r.pass).toBe(false);
    expect(r.got_count).toBe(0);
    expect(r.first_failure).toMatchObject({ kind: 'missed', file: 'a.ts', start_line: 5 });
  });
  it('a case error with nothing missed or flagged reports the error reason (AC-77)', () => {
    // Expected: error is the last fallback in the AC-77 order.
    const r = run({ kind: 'must_not_flag', expectations: [ex('a.ts', 5)], error: 'llm_timeout' });
    expect(r.first_failure).toMatchObject({ kind: 'error', code: 'llm_timeout' });
  });
  it('a must_not_flag case with an error does not pass', () => {
    const r = run({ kind: 'must_not_flag', expectations: [ex('a.ts', 5)], error: 'review_failed' });
    expect(r.pass).toBe(false);
  });
});

describe('AC-48 citation accuracy inputs', () => {
  it('records kept and invalid_citations (dropped)', () => {
    const r = run({ expectations: [ex('a.ts', 5)], findings: [fd('a.ts', 5)], dropped: 3 });
    expect(r.kept).toBe(1);
    expect(r.invalid_citations).toBe(3);
  });
});

describe('AC-51 aggregateRun', () => {
  const c = (o: Partial<Parameters<typeof aggregateRun>[0][number]>) => ({
    pass: true,
    tp: 0,
    fp: 0,
    must_find_total: 0,
    kept: 0,
    invalid_citations: 0,
    duration_ms: 0,
    cost_usd: 0,
    ...o,
  });

  // Would fail if: metrics were macro-averaged (mean of per-case ratios) instead of micro.
  it('micro-averages recall, precision and citation accuracy over all cases', () => {
    const a = aggregateRun([
      c({ tp: 1, must_find_total: 1, kept: 1, duration_ms: 10, cost_usd: 0.01 }),
      c({ pass: false, tp: 1, fp: 3, must_find_total: 3, kept: 3, invalid_citations: 1, duration_ms: 5, cost_usd: 0.02 }),
    ]);
    expect(a.recall).toBeCloseTo(2 / 4);
    expect(a.precision).toBeCloseTo(2 / 5); // TP 2, FP 3
    expect(a.citation_accuracy).toBeCloseTo(4 / 5);
    expect(a.invalid_citations).toBe(1);
    expect(a.passed).toBe(1);
    expect(a.total).toBe(2);
    expect(a.duration_ms).toBe(15);
    expect(a.cost_usd).toBeCloseTo(0.03);
  });
  it('returns null metrics when denominators are zero (AC-46/47/48, EC-10)', () => {
    const a = aggregateRun([c({})]);
    expect(a.recall).toBeNull();
    expect(a.precision).toBeNull();
    expect(a.citation_accuracy).toBeNull();
  });
  it('all findings dropped gives citation accuracy 0 (EC-9)', () => {
    expect(aggregateRun([c({ kept: 0, invalid_citations: 4 })]).citation_accuracy).toBe(0);
  });
  it('cost is null when any case cost is unknown (EC-16)', () => {
    expect(aggregateRun([c({ cost_usd: 0.1 }), c({ cost_usd: null })]).cost_usd).toBeNull();
  });
  it('treats a null duration as zero', () => {
    expect(aggregateRun([c({ duration_ms: null }), c({ duration_ms: 7 })]).duration_ms).toBe(7);
  });
  it('an errored case counts in total but not passed', () => {
    const a = aggregateRun([c({ pass: null }), c({})]);
    expect(a.total).toBe(2);
    expect(a.passed).toBe(1);
  });
});

describe('NFR-8 re-scoring reproduces stored metrics', () => {
  it('re-aggregating persisted per-case numbers equals the original aggregate', () => {
    const cases = [
      run({ expectations: [ex('a.ts', 5), ex('b.ts', 2)], findings: [fd('a.ts', 5), fd('q.ts', 1)], dropped: 1 }),
      run({ kind: 'must_not_flag', expectations: [ex('a.ts', 9)], findings: [fd('a.ts', 9)] }),
      run({ expectations: [], findings: [] }),
    ];
    const toAgg = (s: (typeof cases)[number]) => ({ ...s, duration_ms: 1, cost_usd: 0.5 });
    const original = aggregateRun(cases.map(toAgg));
    // Stored form = JSON round trip of the persisted fields, then re-score expectations+findings from the snapshot.
    const stored = JSON.parse(JSON.stringify(cases)) as typeof cases;
    expect(aggregateRun(stored.map(toAgg))).toEqual(original);
    const rescored = [
      run({ expectations: cases[0]!.matched.concat(cases[0]!.missed), findings: stored[0]!.findings, dropped: 1 }),
    ];
    expect(rescored[0]!.tp).toBe(cases[0]!.tp);
    expect(rescored[0]!.pass).toBe(cases[0]!.pass);
  });
});

describe('AC-50 purity', () => {
  // Would fail if: scoring imported an adapter, container, drizzle or fastify.
  it('scoring.ts imports no adapter, container, drizzle, fastify or network module', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/modules/eval/scoring.ts'), 'utf8');
    const imports = src.split('\n').filter((l) => /^\s*import\s/.test(l)).join('\n');
    expect(imports).not.toMatch(/adapters|container|drizzle|fastify|node:|fetch|http/i);
  });
});
