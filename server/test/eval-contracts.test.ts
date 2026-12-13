// Covers: AC-15 (EvalCaseInput 422 shapes), NFR-6 (limits: reject limit+1, accept at limit), AC-18 shape, AC-54 days query
import { describe, it, expect } from 'vitest';
import { EvalCaseInput, EvalExpectation, EvalRunsQuery, CreateEvalRunInput, EVAL_LIMITS } from '@devdigest/shared';

const exp = (o: Record<string, unknown> = {}) => ({ file: 'src/a.ts', start_line: 3, ...o });
const input = (o: Record<string, unknown> = {}) => ({
  name: 'case',
  kind: 'must_find',
  input_diff: 'diff --git a b',
  expectations: [exp()],
  ...o,
});

describe('EvalCaseInput (AC-15, NFR-6)', () => {
  it('accepts a minimal valid case', () => {
    expect(EvalCaseInput.safeParse(input()).success).toBe(true);
  });

  it('accepts an empty expectation list ("expect no findings")', () => {
    expect(EvalCaseInput.safeParse(input({ expectations: [] })).success).toBe(true);
  });

  // Would fail if: any listed invalid shape were accepted.
  it.each<[string, Record<string, unknown>]>([
    ['expectations not an array', { expectations: 'x' }],
    ['missing file', { expectations: [{ start_line: 1 }] }],
    ['missing start_line', { expectations: [{ file: 'a' }] }],
    ['start_line < 1', { expectations: [exp({ start_line: 0 })] }],
    ['end_line < start_line', { expectations: [exp({ start_line: 5, end_line: 4 })] }],
    ['unknown kind', { kind: 'nope' }],
    ['unknown severity', { expectations: [exp({ severity: 'huge' })] }],
    ['unknown category', { expectations: [exp({ category: 'vibes' })] }],
    ['empty name', { name: '' }],
    ['whitespace name', { name: '   ' }],
    ['empty diff', { input_diff: '' }],
  ])('rejects: %s', (_n, over) => {
    expect(EvalCaseInput.safeParse(input(over)).success).toBe(false);
  });

  it('accepts end_line equal to start_line and a missing end_line', () => {
    expect(EvalExpectation.safeParse(exp({ end_line: 3 })).success).toBe(true);
    expect(EvalExpectation.safeParse(exp()).success).toBe(true);
  });

  it('name: 120 ok, 121 rejected', () => {
    expect(EvalCaseInput.safeParse(input({ name: 'a'.repeat(EVAL_LIMITS.name) })).success).toBe(true);
    expect(EvalCaseInput.safeParse(input({ name: 'a'.repeat(EVAL_LIMITS.name + 1) })).success).toBe(false);
  });

  it('input_diff: 1,000,000 ok, +1 rejected', () => {
    expect(EvalCaseInput.safeParse(input({ input_diff: 'x'.repeat(1_000_000) })).success).toBe(true);
    expect(EvalCaseInput.safeParse(input({ input_diff: 'x'.repeat(1_000_001) })).success).toBe(false);
  });

  it('expectations: 50 ok, 51 rejected', () => {
    expect(EvalCaseInput.safeParse(input({ expectations: Array.from({ length: 50 }, () => exp()) })).success).toBe(true);
    expect(EvalCaseInput.safeParse(input({ expectations: Array.from({ length: 51 }, () => exp()) })).success).toBe(false);
  });

  it('expectation title: 300 ok, 301 rejected', () => {
    expect(EvalCaseInput.safeParse(input({ expectations: [exp({ title: 't'.repeat(300) })] })).success).toBe(true);
    expect(EvalCaseInput.safeParse(input({ expectations: [exp({ title: 't'.repeat(301) })] })).success).toBe(false);
  });
});

describe('run request schemas', () => {
  it('case_ids: max 50 uuids, min 1 when present', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(CreateEvalRunInput.safeParse({}).success).toBe(true);
    expect(CreateEvalRunInput.safeParse({ case_ids: [] }).success).toBe(false);
    expect(CreateEvalRunInput.safeParse({ case_ids: Array(50).fill(id) }).success).toBe(true);
    expect(CreateEvalRunInput.safeParse({ case_ids: Array(51).fill(id) }).success).toBe(false);
    expect(CreateEvalRunInput.safeParse({ case_ids: ['nope'] }).success).toBe(false);
  });

  it('days: defaults to 30, accepts 7/30/90 (coerced), rejects others (AC-54)', () => {
    expect(EvalRunsQuery.parse({}).days).toBe(30);
    expect(EvalRunsQuery.parse({ days: '7' }).days).toBe(7);
    expect(EvalRunsQuery.parse({ days: '90' }).days).toBe(90);
    expect(EvalRunsQuery.safeParse({ days: '15' }).success).toBe(false);
  });
});
