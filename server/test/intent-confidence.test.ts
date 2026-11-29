import { describe, it, expect } from 'vitest';
import { scoreConfidence } from '../src/modules/intent/confidence.js';

const base = {
  issuesWithBody: [] as number[],
  docsFetched: 0,
  bodyLength: 0,
  anyLinkReferenced: false,
  selfConfidence: 'high' as const,
};

describe('scoreConfidence', () => {
  it('high for a fetched issue with a body', () => {
    const r = scoreConfidence({ ...base, issuesWithBody: [471], bodyLength: 10 });
    expect(r.confidence).toBe('high');
    expect(r.reasons).toContain('Linked issue #471 has a body');
  });

  it('high for a fetched doc', () => {
    expect(scoreConfidence({ ...base, docsFetched: 1 }).confidence).toBe('high');
  });

  it('medium for a 200+ char description', () => {
    expect(scoreConfidence({ ...base, bodyLength: 200 }).confidence).toBe('medium');
  });

  it('low otherwise, with reasons for the no-description path', () => {
    const r = scoreConfidence({ ...base, bodyLength: 0 });
    expect(r.confidence).toBe('low');
    expect(r.reasons).toContain('No PR description');
    expect(r.reasons).toContain('No linked issue or doc');
  });

  it('the model can only lower confidence', () => {
    expect(scoreConfidence({ ...base, issuesWithBody: [1], selfConfidence: 'medium' }).confidence).toBe('medium');
    expect(scoreConfidence({ ...base, issuesWithBody: [1], selfConfidence: 'low' }).confidence).toBe('low');
    expect(scoreConfidence({ ...base, bodyLength: 5, selfConfidence: 'high' }).confidence).toBe('low');
  });
});
