import { describe, it, expect } from 'vitest';
import { BlastRadiusService } from '../src/modules/blast-radius/service.js';
import type { BlastStore } from '../src/modules/blast-radius/types.js';
import type { Container } from '../src/platform/container.js';
import { MockRepoIntel } from '../src/adapters/mocks.js';
import { NotFoundError } from '../src/platform/errors.js';

const PULL = { id: 'pr1', repoId: 'repo1' } as never;

function store(over: Partial<BlastStore> = {}): BlastStore {
  return { getPull: async () => PULL, listChangedPaths: async () => [], ...over };
}
const container = (repoIntel: unknown) => ({ repoIntel }) as unknown as Container;

describe('BlastRadiusService.get', () => {
  it('throws NotFoundError (404) when the PR is missing, scoped by workspace', async () => {
    const seen: string[] = [];
    const svc = new BlastRadiusService(
      container(new MockRepoIntel()),
      store({
        getPull: async (ws, id) => {
          seen.push(ws, id);
          return undefined;
        },
      }),
    );
    const err = await svc.get('ws1', 'nope').catch((e) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err.statusCode).toBe(404);
    expect(seen).toEqual(['ws1', 'nope']);
  });

  it('passes the PR repo id and changed paths to the facade and maps the result', async () => {
    const intel = new MockRepoIntel({
      blast: {
        changedSymbols: [{ file: 'src/a.ts', name: 'alpha', kind: 'function' }],
        callers: [{ file: 'src/r.ts', symbol: 'route', viaSymbol: 'alpha', line: 4, rank: 1 }],
        impactedEndpoints: [],
        degraded: false,
        truncated: true,
      },
    });
    const svc = new BlastRadiusService(
      container(intel),
      store({ listChangedPaths: async () => ['src/a.ts', 'src/b.ts'] }),
    );
    const res = await svc.get('ws', 'pr1');
    expect(intel.blastCalls).toEqual([{ repoId: 'repo1', changedFiles: ['src/a.ts', 'src/b.ts'] }]);
    expect(res.blast.downstream[0]!.callers[0]).toEqual({ name: 'route', file: 'src/r.ts', line: 4 });
    expect(res.truncated).toBe(true);
    expect(res.caller_cap).toBe(20);
  });

  it('returns the degraded shape when the facade has no data', async () => {
    const svc = new BlastRadiusService(container(new MockRepoIntel()), store());
    const res = await svc.get('ws', 'pr1');
    expect(res.degraded).toBe(true);
    expect(res.reason).toBe('no_data');
    expect(res.stats.symbols).toBe(0);
  });
});
