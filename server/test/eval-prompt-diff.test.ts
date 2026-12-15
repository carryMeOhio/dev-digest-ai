// Covers: AC-57 (prompt_diff +/- markers), prompt-diff size cap fallback
import { describe, it, expect } from 'vitest';
import { lineDiff } from '../src/modules/eval/prompt-diff.js';
import { PROMPT_DIFF_MAX_LINES } from '../src/modules/eval/constants.js';

describe('lineDiff', () => {
  it('marks identical text as all context lines', () => {
    expect(lineDiff('a\nb', 'a\nb')).toEqual([
      { op: ' ', text: 'a' },
      { op: ' ', text: 'b' },
    ]);
  });
  // Would fail if: added/removed lines were marked wrongly.
  it('marks added with + and removed with -', () => {
    expect(lineDiff('a\nb\nc', 'a\nx\nc')).toEqual([
      { op: ' ', text: 'a' },
      { op: '-', text: 'b' },
      { op: '+', text: 'x' },
      { op: ' ', text: 'c' },
    ]);
  });
  it('handles pure additions and pure removals', () => {
    expect(lineDiff('a', 'a\nb').map((l) => l.op)).toEqual([' ', '+']);
    expect(lineDiff('a\nb', 'a').map((l) => l.op)).toEqual([' ', '-']);
  });
  // Would fail if: reconstructing either side from the diff did not give the input.
  it('reconstructs both sides', () => {
    const a = 'one\ntwo\nthree\nfour';
    const b = 'one\nthree\nfive\nfour';
    const d = lineDiff(a, b);
    expect(d.filter((l) => l.op !== '+').map((l) => l.text).join('\n')).toBe(a);
    expect(d.filter((l) => l.op !== '-').map((l) => l.text).join('\n')).toBe(b);
  });
  it('beyond the line cap falls back to all removals then all additions', () => {
    const big = Array.from({ length: PROMPT_DIFF_MAX_LINES + 1 }, (_, i) => `l${i}`).join('\n');
    const d = lineDiff(big, 'x');
    expect(d.filter((l) => l.op === ' ')).toHaveLength(0);
    expect(d[d.length - 1]).toEqual({ op: '+', text: 'x' });
    expect(d.filter((l) => l.op === '-')).toHaveLength(PROMPT_DIFF_MAX_LINES + 1);
  });
});
