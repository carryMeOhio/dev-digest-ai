import { describe, it, expect } from 'vitest';
import type { BriefDerivation } from '@devdigest/shared';
import { groundBrief } from '../src/modules/brief/grounding.js';

const files = new Map<string, [number, number][]>([['src/a.ts', [[40, 52]]]]);
const risk = (over: Partial<BriefDerivation['risk_areas'][number]> = {}) => ({
  title: 'T',
  explanation: ' e ',
  severity: 'high' as const,
  kind: 'auth' as const,
  file: 'src/a.ts',
  line: 45 as number | null,
  ...over,
});
const focus = (over: Partial<BriefDerivation['review_focus'][number]> = {}) => ({
  file: 'src/a.ts',
  line: 45 as number | null,
  reason: 'r',
  ...over,
});
const d = (over: Partial<BriefDerivation> = {}): BriefDerivation => ({
  summary: 's',
  risk_areas: [],
  review_focus: [],
  ...over,
});

describe('groundBrief', () => {
  it('drops items citing files not in the PR (AC-15)', () => {
    const out = groundBrief(
      d({ risk_areas: [risk({ file: 'src/ghost.ts' }), risk()], review_focus: [focus({ file: 'src/ghost.ts' })] }),
      files,
    );
    expect(out.brief.risk_areas).toHaveLength(1);
    expect(out.brief.review_focus).toEqual([]);
    expect(out.dropped).toBe(2);
  });
  it('nulls a line outside every changed range, keeps one inside (AC-16)', () => {
    const out = groundBrief(
      d({ risk_areas: [risk({ line: 99 }), risk({ line: 45 })], review_focus: [focus({ line: 99 })] }),
      files,
    );
    expect(out.brief.risk_areas.map((r) => r.line)).toEqual([null, 45]);
    expect(out.brief.review_focus[0]!.line).toBeNull();
  });
  it('keeps first 6 risks and clamps title to 80 (AC-17)', () => {
    const out = groundBrief(
      d({ risk_areas: Array.from({ length: 9 }, (_, i) => risk({ title: `${i}`.repeat(120) })) }),
      files,
    );
    expect(out.brief.risk_areas).toHaveLength(6);
    expect(out.brief.risk_areas[0]!.title).toHaveLength(80);
    expect(out.brief.risk_areas.map((r) => r.title[0])).toEqual(['0', '1', '2', '3', '4', '5']);
  });
  it('keeps first 8 focus items in order and clips reason to 200 (AC-18)', () => {
    const out = groundBrief(
      d({ review_focus: Array.from({ length: 12 }, (_, i) => focus({ reason: `${i}`.padEnd(300, 'x') })) }),
      files,
    );
    expect(out.brief.review_focus).toHaveLength(8);
    expect(out.brief.review_focus.map((f) => f.reason.split('x')[0])).toEqual(['0', '1', '2', '3', '4', '5', '6', '7']);
    expect(out.brief.review_focus[0]!.reason).toHaveLength(200);
  });
  it('clips summary to 400 (AC-19) and allows empty lists when all items are unknown (AC-20)', () => {
    const out = groundBrief(
      d({ summary: 'y'.repeat(1000), risk_areas: [risk({ file: 'x' })], review_focus: [focus({ file: 'x' })] }),
      files,
    );
    expect(out.brief.summary).toHaveLength(400);
    expect(out.brief.risk_areas).toEqual([]);
    expect(out.brief.review_focus).toEqual([]);
  });
});
