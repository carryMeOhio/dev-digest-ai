import { describe, it, expect } from 'vitest';
import { PrBriefRecord, BriefDerivation } from '@devdigest/shared';

const risk = (over: Record<string, unknown> = {}) => ({
  title: 'Auth bypass',
  explanation: 'why',
  severity: 'high',
  kind: 'auth',
  file: 'src/a.ts',
  line: 3,
  ...over,
});

const record = (over: Record<string, unknown> = {}) => ({
  pr_id: '00000000-0000-4000-8000-000000000001',
  status: 'ready',
  error: null,
  summary: 'ok',
  risk_areas: [],
  review_focus: [],
  model: 'gpt-4.1',
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0.01,
  head_sha: 'abc',
  generated_at: new Date().toISOString(),
  stale: false,
  ...over,
});

describe('PrBriefRecord limits (S1)', () => {
  it('accepts a valid record', () => {
    expect(PrBriefRecord.safeParse(record()).success).toBe(true);
  });
  it('rejects 7 risks, a 401-char summary and an 81-char title', () => {
    expect(PrBriefRecord.safeParse(record({ risk_areas: Array.from({ length: 7 }, () => risk()) })).success).toBe(false);
    expect(PrBriefRecord.safeParse(record({ summary: 'x'.repeat(401) })).success).toBe(false);
    expect(PrBriefRecord.safeParse(record({ risk_areas: [risk({ title: 'x'.repeat(81) })] })).success).toBe(false);
  });
  it('rejects 9 focus items', () => {
    const f = { file: 'a', line: null, reason: 'r' };
    expect(PrBriefRecord.safeParse(record({ review_focus: Array.from({ length: 9 }, () => f) })).success).toBe(false);
  });
});

describe('BriefDerivation is unclamped so oversized model output is clamped later', () => {
  it('accepts a 120-char title, 12 focus items and a null line', () => {
    const d = {
      summary: 'x'.repeat(1000),
      risk_areas: [risk({ title: 'x'.repeat(120), line: null })],
      review_focus: Array.from({ length: 12 }, () => ({ file: 'a', line: null, reason: 'r'.repeat(500) })),
    };
    expect(BriefDerivation.safeParse(d).success).toBe(true);
  });
});
