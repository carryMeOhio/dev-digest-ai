import { describe, it, expect } from 'vitest';
import { buildSmartDiff } from '../src/modules/smart-diff/build.js';
import { SPLIT_SUGGESTION_MAX_LINES } from '../src/modules/smart-diff/constants.js';

const f = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });
const build = (
  files: ReturnType<typeof f>[],
  anchors: Array<{ file: string; endLine: number }> = [],
  percentiles: Record<string, number> = {},
) => buildSmartDiff({ files, anchors, percentiles: new Map(Object.entries(percentiles)) });

describe('buildSmartDiff', () => {
  it('orders groups core -> tests -> wiring -> docs -> boilerplate and omits empty ones', () => {
    const out = build([
      f('pnpm-lock.yaml'),
      f('README.md'),
      f('tsconfig.json'),
      f('src/a.test.ts'),
      f('src/a.ts'),
    ]);
    expect(out.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const noWiring = build([f('pnpm-lock.yaml'), f('src/a.ts')]);
    expect(noWiring.groups.map((g) => g.role)).toEqual(['core', 'boilerplate']);
    expect(build([]).groups).toEqual([]);
  });

  it('orders core by percentile desc, then changed lines desc, then path', () => {
    const out = build(
      [f('src/z.ts', 1), f('src/b.ts', 5), f('src/a.ts', 5), f('src/ranked.ts', 1), f('src/big.ts', 50)],
      [],
      { 'src/ranked.ts': 0.9 },
    );
    expect(out.groups[0]!.files.map((x) => x.path)).toEqual([
      'src/ranked.ts', // highest percentile
      'src/big.ts', // then most changed lines
      'src/a.ts', // tie on lines -> path
      'src/b.ts',
      'src/z.ts',
    ]);
  });

  it('counts additions + deletions as changed lines for ordering', () => {
    const out = build([f('src/a.ts', 1, 9), f('src/b.ts', 6, 0)]);
    expect(out.groups[0]!.files.map((x) => x.path)).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('orders non-core groups by path (ignores rank and size)', () => {
    const out = build(
      [f('b.md', 99), f('a.md', 1), f('yarn.lock', 99), f('poetry.lock', 1)],
      [],
      { 'b.md': 1, 'yarn.lock': 1 },
    );
    expect(out.groups.find((g) => g.role === 'docs')!.files.map((x) => x.path)).toEqual(['a.md', 'b.md']);
    expect(out.groups.find((g) => g.role === 'boilerplate')!.files.map((x) => x.path)).toEqual([
      'poetry.lock',
      'yarn.lock',
    ]);
  });

  it('finding_lines are sorted, unique end_lines per file; null summary', () => {
    const out = build(
      [f('src/a.ts'), f('src/b.ts')],
      [
        { file: 'src/a.ts', endLine: 30 },
        { file: 'src/a.ts', endLine: 5 },
        { file: 'src/a.ts', endLine: 30 },
        { file: 'other.ts', endLine: 1 },
      ],
    );
    const files = out.groups[0]!.files;
    expect(files.find((x) => x.path === 'src/a.ts')!.finding_lines).toEqual([5, 30]);
    expect(files.find((x) => x.path === 'src/b.ts')!.finding_lines).toEqual([]);
    for (const x of files) expect(x.pseudocode_summary).toBeNull();
  });

  it('too_big flips at 401 changed lines, not 400', () => {
    expect(SPLIT_SUGGESTION_MAX_LINES).toBe(400);
    const at = build([f('src/a.ts', 300, 100)]);
    expect(at.split_suggestion.total_lines).toBe(400);
    expect(at.split_suggestion.too_big).toBe(false);
    expect(at.split_suggestion.proposed_splits).toEqual([]);

    const over = build([f('src/a.ts', 300, 101)]);
    expect(over.split_suggestion.total_lines).toBe(401);
    expect(over.split_suggestion.too_big).toBe(true);
  });

  it('proposes one split per group with that group file paths when too big', () => {
    const out = build([f('src/a.ts', 400), f('README.md', 1), f('yarn.lock', 1)]);
    const splits = out.split_suggestion.proposed_splits;
    expect(splits).toHaveLength(3);
    expect(splits.map((s) => s.files)).toEqual([['src/a.ts'], ['README.md'], ['yarn.lock']]);
    expect(new Set(splits.map((s) => s.name)).size).toBe(3);
  });
});
