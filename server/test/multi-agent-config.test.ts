// Covers: AC-9 (MULTI_AGENT_CONCURRENCY valid values/default), AC-10 (invalid -> 4 + one warning)
import { describe, it, expect } from 'vitest';
import { parseMultiAgentConcurrency, loadConfig } from '../src/platform/config.js';

describe('AC-9 valid concurrency', () => {
  // Would fail if: default isn't 4 or valid bounds are rejected.
  it.each([
    [undefined, 4],
    ['', 4],
    ['2', 2],
    ['1', 1],
    ['8', 8],
  ])('%s -> %s', (raw, want) => {
    // Unset/empty give default 4 and valid 1..8 pass through, with no warning.
    expect(parseMultiAgentConcurrency(raw as string | undefined)).toEqual({ value: want, warning: null });
  });
  it('loadConfig({}) defaults to 4', () => {
    // Config exposes the default cap.
    expect(loadConfig({}).multiAgentConcurrency).toBe(4);
  });
});

describe('AC-10 invalid concurrency', () => {
  // Would fail if: out-of-range or non-integer values were accepted or no warning named the variable.
  it.each(['0', '9', 'abc', '2.5', '-1'])('%s falls back to 4 with a warning', (raw) => {
    const r = parseMultiAgentConcurrency(raw);
    // Falls back to 4 and the warning names the variable.
    expect(r.value).toBe(4);
    expect(r.warning).toContain('MULTI_AGENT_CONCURRENCY');
  });
  it('loadConfig yields exactly one warning', () => {
    // One invalid value produces exactly one config warning.
    expect(loadConfig({ MULTI_AGENT_CONCURRENCY: 'abc' }).configWarnings).toHaveLength(1);
  });
});
