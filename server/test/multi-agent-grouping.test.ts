// Covers: AC-29 (match rule), AC-30 (transitive), AC-31 (one take per column), AC-32 (non-done takes),
// AC-33 (conflict), AC-34 (labels), AC-35 (triage state, determinism), AC-102 (ordering), EC-12, NFR-2
import { describe, it, expect } from 'vitest';
import type { AgentColumn, FindingRecord } from '@devdigest/shared';
import { buildGroups, findingsMatch } from '../src/modules/multi-agent/grouping.js';

let n = 0;
const f = (o: Partial<FindingRecord> & { file?: string }): FindingRecord => ({
  id: o.id ?? `f${String(++n).padStart(4, '0')}`,
  severity: 'WARNING',
  category: 'bug',
  title: 'Some title',
  file: 'a.ts',
  start_line: 10,
  end_line: 10,
  rationale: 'r',
  confidence: 0.5,
  review_id: 'rv',
  accepted_at: null,
  dismissed_at: null,
  ...o,
});
const col = (name: string, findings: FindingRecord[], status: AgentColumn['status'] = 'done'): AgentColumn => ({
  run_id: `run-${name}`,
  agent_id: `ag-${name}`,
  agent_name: name,
  provider: null,
  model: null,
  status,
  verdict: null,
  score: null,
  summary: null,
  duration_ms: null,
  cost_usd: null,
  error: null,
  started_at: null,
  findings,
});

describe('AC-29 findingsMatch', () => {
  // Would fail if: any row of the matching rule is decided differently.
  it.each([
    ['same file, overlapping, same category', f({}), f({ start_line: 10, end_line: 12, title: 'zzz' }), true],
    ['touching at boundary (inclusive)', f({ start_line: 5, end_line: 7 }), f({ start_line: 7, end_line: 9, title: 'x' }), true],
    ['one line past', f({ start_line: 5, end_line: 7 }), f({ start_line: 8, end_line: 9 }), false],
    ['different file', f({}), f({ file: 'b.ts' }), false],
    ['different category, unrelated titles', f({ category: 'bug', title: 'alpha beta' }), f({ category: 'style', title: 'gamma delta' }), false],
    [
      'different category, similar titles (Jaccard >= 0.5)',
      f({ category: 'bug', title: 'Retry-After header omitted on 429' }),
      f({ category: 'security', title: '429 omits Retry-After header' }),
      true,
    ],
  ])('%s', (_n, a, b, want) => {
    // Match requires same file + overlapping range + (same category or similar title).
    expect(findingsMatch(a, b)).toBe(want);
  });
});

describe('AC-30 transitivity', () => {
  // Would fail if: grouping were pairwise instead of transitive.
  it('A~B, B~C, A≁C form one group', () => {
    const a = f({ id: 'a', start_line: 1, end_line: 3 });
    const b = f({ id: 'b', start_line: 3, end_line: 6 });
    const c = f({ id: 'c', start_line: 6, end_line: 9 });
    const groups = buildGroups([col('A', [a]), col('B', [b]), col('C', [c])]);
    // One group containing all three agents' findings.
    expect(groups).toHaveLength(1);
    expect(groups[0]!.takes.flatMap((t) => t.findings.map((x) => x.id)).sort()).toEqual(['a', 'b', 'c']);
    expect(groups[0]!.start_line).toBe(1);
    expect(groups[0]!.end_line).toBe(9);
  });
});

describe('AC-31/32 takes', () => {
  // Would fail if: a column is missing a take, or non-done columns get a verdict.
  it('every selected column has exactly one take in request order', () => {
    const g = buildGroups([col('A', [f({})]), col('B', []), col('C', [], 'failed')]);
    // 3 takes in column order; B did not flag; C carries its status with null verdict/title.
    expect(g[0]!.takes.map((t) => t.agent_name)).toEqual(['A', 'B', 'C']);
    expect(g[0]!.takes[1]!.verdict).toBe('did_not_flag');
    expect(g[0]!.takes[2]).toMatchObject({ column_status: 'failed', verdict: null, title: null });
  });
});

describe('AC-33 conflict', () => {
  // Would fail if: conflict flag is computed wrongly for any case.
  it('all same severity -> no conflict', () => {
    const g = buildGroups([col('A', [f({})]), col('B', [f({})])]);
    // Agreement on severity is not a conflict.
    expect(g[0]!.conflict).toBe(false);
  });
  it('different severities -> conflict', () => {
    const g = buildGroups([col('A', [f({ severity: 'CRITICAL' })]), col('B', [f({ severity: 'SUGGESTION' })])]);
    // Severity disagreement is a conflict.
    expect(g[0]!.conflict).toBe(true);
  });
  it('a done agent did not flag -> conflict', () => {
    const g = buildGroups([col('A', [f({})]), col('B', [])]);
    // Flagged by one, not by another done agent.
    expect(g[0]!.conflict).toBe(true);
  });
  it('failed column does not count as disagreement', () => {
    const g = buildGroups([col('A', [f({})]), col('B', [], 'failed')]);
    // Only done takes are considered.
    expect(g[0]!.conflict).toBe(false);
  });
});

describe('AC-34/102 labels and ordering', () => {
  // Would fail if: label isn't highest severity (ties earliest column) or sort order differs.
  it('label uses highest severity finding; ties go to earliest column', () => {
    const g = buildGroups([
      col('A', [f({ id: 'a', severity: 'WARNING', title: 'first warn' })]),
      col('B', [f({ id: 'b', severity: 'CRITICAL', title: 'crit one' })]),
      col('C', [f({ id: 'c', severity: 'CRITICAL', title: 'crit two' })]),
    ]);
    // Highest severity is CRITICAL; B is earlier than C.
    expect(g[0]!.title).toBe('crit one');
  });
  it('groups sort by file then start_line', () => {
    const g = buildGroups([
      col('A', [
        f({ file: 'b.ts', start_line: 1, end_line: 1 }),
        f({ file: 'a.ts', start_line: 50, end_line: 50 }),
        f({ file: 'a.ts', start_line: 5, end_line: 5 }),
      ]),
    ]);
    // File asc, then line asc.
    expect(g.map((x) => `${x.file}:${x.start_line}`)).toEqual(['a.ts:5', 'a.ts:50', 'b.ts:1']);
  });
});

describe('AC-35 triage and determinism', () => {
  // Would fail if: dismissed/accepted findings are excluded or triage not mapped.
  it('includes accepted and dismissed findings with their triage state, deterministically', () => {
    const cols = [
      col('A', [f({ id: 'a', accepted_at: '2026-01-15T12:00:00Z' })]),
      col('B', [f({ id: 'b', dismissed_at: '2026-01-15T12:00:00Z' })]),
    ];
    const g1 = buildGroups(cols);
    // Triage state surfaces in takes; the same input yields equal output.
    expect(g1[0]!.takes[0]!.findings[0]!.triage).toBe('accepted');
    expect(g1[0]!.takes[1]!.findings[0]!.triage).toBe('dismissed');
    expect(buildGroups(cols)).toEqual(g1);
  });
});

describe('EC-12 same agent, two findings in one group', () => {
  // Would fail if: only one of the agent's findings is kept or verdict isn't the highest severity.
  it('verdict is highest severity and both ids appear', () => {
    const g = buildGroups([
      col('A', [f({ id: 'a1', severity: 'SUGGESTION' }), f({ id: 'a2', severity: 'CRITICAL', start_line: 10 })]),
      col('B', [f({ id: 'b1' })]),
    ]);
    // A appears once with CRITICAL and both findings.
    const take = g[0]!.takes[0]!;
    expect(take.verdict).toBe('CRITICAL');
    expect(take.findings.map((x) => x.id).sort()).toEqual(['a1', 'a2']);
  });
});

describe('NFR-2 performance', () => {
  // Would fail if: grouping 500 findings is pathologically slow (soft bound, generous).
  it('groups 500 findings quickly', () => {
    const cols = Array.from({ length: 10 }, (_, c) =>
      col(
        `A${c}`,
        Array.from({ length: 50 }, (_, i) => f({ file: `f${i % 10}.ts`, start_line: i * 3, end_line: i * 3, title: `t${c}x${i}` })),
      ),
    );
    const t = Date.now();
    const g = buildGroups(cols);
    const ms = Date.now() - t;
    console.info(`buildGroups(500 findings) took ${ms}ms`);
    // Soft: well under a second even on slow CI (spec target 50ms logged above).
    expect(ms).toBeLessThan(1000);
    expect(g.length).toBeGreaterThan(0);
  });
});
