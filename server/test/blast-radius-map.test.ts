import { describe, it, expect } from 'vitest';
import { BlastRadiusResponse } from '@devdigest/shared';
import { toBlastRadiusResponse } from '../src/platform/blast-radius-map.js';
import type { BlastResult } from '../src/modules/repo-intel/types.js';

const base: BlastResult = {
  changedSymbols: [
    { file: 'src/a.ts', name: 'alpha', kind: 'function' },
    { file: 'src/b.ts', name: 'beta', kind: 'class' },
    { file: 'src/c.ts', name: 'gamma', kind: 'function' },
  ],
  callers: [
    { file: 'src/r1.ts', symbol: 'routeOne', viaSymbol: 'alpha', line: 10, rank: 5 },
    { file: 'src/r2.ts', symbol: 'routeTwo', viaSymbol: 'alpha', line: 20, rank: 4 },
    { file: 'src/r2.ts', symbol: 'routeTwo', viaSymbol: 'alpha', line: 20, rank: 4 }, // duplicate
    { file: 'src/j.ts', symbol: 'job', viaSymbol: 'beta', line: 3, rank: 3 },
  ],
  impactedEndpoints: ['GET /one', 'POST /two', 'GET /orphan'],
  factsByFile: {
    'src/r1.ts': { endpoints: ['GET /one'], crons: [] },
    'src/r2.ts': { endpoints: ['POST /two', 'GET /one'], crons: ['nightly'] },
    'src/j.ts': { endpoints: [], crons: ['hourly'] },
  },
  degraded: false,
};

describe('toBlastRadiusResponse', () => {
  it('groups callers by viaSymbol, renames symbol -> name, and dedupes', () => {
    const res = toBlastRadiusResponse(base, 20);
    const alpha = res.blast.downstream.find((d) => d.symbol === 'alpha')!;
    expect(alpha.callers).toEqual([
      { name: 'routeOne', file: 'src/r1.ts', line: 10 },
      { name: 'routeTwo', file: 'src/r2.ts', line: 20 },
    ]);
  });

  it('attributes the sorted union of caller-file endpoints and crons to each symbol', () => {
    const res = toBlastRadiusResponse(base, 20);
    const alpha = res.blast.downstream.find((d) => d.symbol === 'alpha')!;
    expect(alpha.endpoints_affected).toEqual(['GET /one', 'POST /two']);
    expect(alpha.crons_affected).toEqual(['nightly']);
    const beta = res.blast.downstream.find((d) => d.symbol === 'beta')!;
    expect(beta.endpoints_affected).toEqual([]);
    expect(beta.crons_affected).toEqual(['hourly']);
  });

  it('omits symbols with zero callers from downstream but keeps them in changed_symbols', () => {
    const res = toBlastRadiusResponse(base, 20);
    expect(res.blast.downstream.map((d) => d.symbol)).toEqual(['alpha', 'beta']);
    expect(res.blast.changed_symbols.map((s) => s.name)).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('orders downstream by caller count desc, then name', () => {
    const res = toBlastRadiusResponse(
      {
        ...base,
        changedSymbols: [],
        callers: [
          { file: 'a.ts', symbol: 'x', viaSymbol: 'zeta', line: 1, rank: 1 },
          { file: 'b.ts', symbol: 'y', viaSymbol: 'beta', line: 1, rank: 1 },
          { file: 'c.ts', symbol: 'z', viaSymbol: 'alpha', line: 1, rank: 1 },
          { file: 'c.ts', symbol: 'w', viaSymbol: 'zeta', line: 2, rank: 1 },
        ],
        factsByFile: {},
      },
      20,
    );
    expect(res.blast.downstream.map((d) => d.symbol)).toEqual(['zeta', 'alpha', 'beta']);
  });

  it('reports endpoints not attributed to any symbol', () => {
    const res = toBlastRadiusResponse(base, 20);
    expect(res.unattributed_endpoints).toEqual(['GET /orphan']);
  });

  it('computes stats server-side and a deterministic summary', () => {
    const res = toBlastRadiusResponse(base, 20);
    expect(res.stats).toEqual({ symbols: 3, callers: 3, endpoints: 3, crons: 2 });
    expect(res.blast.summary).toBe('3 changed symbols, 3 callers, 3 endpoints, 2 crons affected.');
    expect(toBlastRadiusResponse(base, 20)).toEqual(res);
  });

  it('fallback path (no factsByFile): endpoints are all unattributed, flags carried', () => {
    const res = toBlastRadiusResponse(
      {
        changedSymbols: [{ file: 'a.ts', name: 'alpha', kind: 'function' }],
        callers: [{ file: 'r.ts', symbol: 'r', viaSymbol: 'alpha', line: 1, rank: 0 }],
        impactedEndpoints: ['GET /x'],
        degraded: true,
        reason: 'no_data',
      },
      20,
    );
    expect(res.blast.downstream[0]!.endpoints_affected).toEqual([]);
    expect(res.unattributed_endpoints).toEqual(['GET /x']);
    expect(res.degraded).toBe(true);
    expect(res.reason).toBe('no_data');
    expect(res.stats.endpoints).toBe(1);
  });

  it('carries truncated and caller_cap; defaults flags when absent', () => {
    expect(toBlastRadiusResponse({ ...base, truncated: true }, 7)).toMatchObject({ truncated: true, caller_cap: 7 });
    expect(toBlastRadiusResponse(base, 20)).toMatchObject({ truncated: false, degraded: false, reason: null });
  });

  it('merges changed symbols that share a name into one downstream entry (documented limitation)', () => {
    const res = toBlastRadiusResponse(
      {
        changedSymbols: [
          { file: 'a.ts', name: 'dup', kind: 'function' },
          { file: 'b.ts', name: 'dup', kind: 'function' },
        ],
        callers: [
          { file: 'r1.ts', symbol: 'x', viaSymbol: 'dup', line: 1, rank: 1 },
          { file: 'r2.ts', symbol: 'y', viaSymbol: 'dup', line: 2, rank: 1 },
        ],
        impactedEndpoints: [],
      },
      20,
    );
    expect(res.blast.downstream).toHaveLength(1);
    expect(res.blast.downstream[0]!.callers).toHaveLength(2);
    expect(res.blast.changed_symbols).toHaveLength(2);
  });

  it('keeps same-name callers on different lines or files as distinct', () => {
    const res = toBlastRadiusResponse(
      {
        changedSymbols: [],
        callers: [
          { file: 'r.ts', symbol: 'x', viaSymbol: 's', line: 1, rank: 1 },
          { file: 'r.ts', symbol: 'x', viaSymbol: 's', line: 2, rank: 1 },
          { file: 'q.ts', symbol: 'x', viaSymbol: 's', line: 1, rank: 1 },
        ],
        impactedEndpoints: [],
      },
      20,
    );
    expect(res.blast.downstream[0]!.callers).toHaveLength(3);
  });

  it('tolerates callers whose file has no facts entry', () => {
    const res = toBlastRadiusResponse(
      {
        changedSymbols: [{ file: 'a.ts', name: 's', kind: 'function' }],
        callers: [{ file: 'nofacts.ts', symbol: 'x', viaSymbol: 's', line: 1, rank: 1 }],
        impactedEndpoints: [],
        factsByFile: { 'other.ts': { endpoints: ['GET /z'], crons: ['c'] } },
      },
      20,
    );
    expect(res.blast.downstream[0]).toMatchObject({ endpoints_affected: [], crons_affected: [] });
    expect(res.stats).toMatchObject({ endpoints: 0, crons: 0 });
  });

  it('counts an endpoint shared by two symbols once and dedupes/sorts unattributed endpoints', () => {
    const res = toBlastRadiusResponse(
      {
        changedSymbols: [],
        callers: [
          { file: 'r.ts', symbol: 'x', viaSymbol: 'a', line: 1, rank: 1 },
          { file: 'r.ts', symbol: 'x', viaSymbol: 'b', line: 1, rank: 1 },
        ],
        impactedEndpoints: ['POST /z', 'GET /shared', 'GET /a', 'GET /a'],
        factsByFile: { 'r.ts': { endpoints: ['GET /shared'], crons: ['c'] } },
      },
      20,
    );
    expect(res.stats.endpoints).toBe(3);
    expect(res.stats.crons).toBe(1);
    expect(res.unattributed_endpoints).toEqual(['GET /a', 'POST /z']);
  });

  it('does not mutate its input', () => {
    const copy = structuredClone(base);
    toBlastRadiusResponse(base, 20);
    expect(base).toEqual(copy);
  });

  it('handles an empty result and always satisfies the contract', () => {
    const res = toBlastRadiusResponse({ changedSymbols: [], callers: [], impactedEndpoints: [] }, 20);
    expect(res.blast.downstream).toEqual([]);
    expect(res.stats).toEqual({ symbols: 0, callers: 0, endpoints: 0, crons: 0 });
    expect(() => BlastRadiusResponse.parse(res)).not.toThrow();
    expect(() => BlastRadiusResponse.parse(toBlastRadiusResponse(base, 20))).not.toThrow();
  });
});
