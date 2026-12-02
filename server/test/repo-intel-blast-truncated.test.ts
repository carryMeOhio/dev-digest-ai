import { describe, it, expect } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';

/**
 * `truncated` flag on the persistent blast path: true only when the caller
 * list was capped at MAX_CALLERS_PER_SYMBOL. No Postgres — the repository is stubbed.
 */
function buildService(callerCount: number): RepoIntelService {
  const container = { config: { repoIntelEnabled: true }, db: {} as never } as never;
  const svc = new RepoIntelService(container);
  const callerRows = Array.from({ length: callerCount }, (_, i) => ({
    fromPath: `src/c${i}.ts`,
    toSymbol: 'foo',
    line: i + 1,
    rank: callerCount - i,
  }));
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    tryGetIndexState: async () => ({ status: 'full' }),
    getSymbolRows: async (_r: string, files: string[]) =>
      files.includes('src/a.ts') ? [{ path: 'src/a.ts', name: 'foo', kind: 'function', startLine: 1, endLine: 5 }] : [],
    getResolvedCallers: async () => callerRows,
    getFileFacts: async () => [],
  };
  return svc;
}

describe('RepoIntel persistent blast — truncated flag', () => {
  it('is false when callers fit under the cap', async () => {
    const blast = await buildService(MAX_CALLERS_PER_SYMBOL).getBlastRadius('r1', ['src/a.ts']);
    expect(blast.callers).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(blast.truncated).toBe(false);
  });

  it('is true when callers exceed the cap, and the list is still capped', async () => {
    const blast = await buildService(MAX_CALLERS_PER_SYMBOL + 5).getBlastRadius('r1', ['src/a.ts']);
    expect(blast.callers).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(blast.truncated).toBe(true);
  });
});
