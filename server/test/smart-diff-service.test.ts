import { describe, it, expect } from 'vitest';
import { SmartDiffService } from '../src/modules/smart-diff/service.js';
import type { SmartDiffStore } from '../src/modules/smart-diff/types.js';
import type { Container } from '../src/platform/container.js';
import { MockRepoIntel } from '../src/adapters/mocks.js';
import { NotFoundError } from '../src/platform/errors.js';

const PULL = { id: 'pr1', repoId: 'repo1' } as never;

function store(over: Partial<SmartDiffStore> = {}): SmartDiffStore {
  return {
    getPull: async () => PULL,
    listFiles: async () => [],
    listOpenFindingAnchors: async () => [],
    ...over,
  };
}
const container = (repoIntel: unknown) => ({ repoIntel }) as unknown as Container;

describe('SmartDiffService.get', () => {
  it('throws NotFoundError (404) when the PR is missing, scoped by workspace', async () => {
    const seen: string[] = [];
    const svc = new SmartDiffService(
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

  it('orders core files by repo-intel rank percentile', async () => {
    const svc = new SmartDiffService(
      container(
        new MockRepoIntel({
          fileRanks: [
            { path: 'src/low.ts', percentile: 0.1 },
            { path: 'src/high.ts', percentile: 0.95 },
          ],
        }),
      ),
      store({
        listFiles: async () => [
          { path: 'src/low.ts', additions: 100, deletions: 0 },
          { path: 'src/high.ts', additions: 1, deletions: 0 },
        ],
      }),
    );
    const res = await svc.get('ws', 'pr1');
    expect(res.groups[0]!.files.map((x) => x.path)).toEqual(['src/high.ts', 'src/low.ts']);
  });

  it('falls back to changed-lines ordering when getFileRank throws', async () => {
    const failing = {
      getFileRank: async () => {
        throw new Error('index corrupt');
      },
    };
    const svc = new SmartDiffService(
      container(failing),
      store({
        listFiles: async () => [
          { path: 'src/small.ts', additions: 1, deletions: 0 },
          { path: 'src/big.ts', additions: 20, deletions: 0 },
        ],
      }),
    );
    const res = await svc.get('ws', 'pr1');
    expect(res.groups[0]!.files.map((x) => x.path)).toEqual(['src/big.ts', 'src/small.ts']);
  });

  it('queries ranks with the PR repo id and file paths', async () => {
    let args: unknown[] = [];
    const svc = new SmartDiffService(
      container({
        getFileRank: async (...a: unknown[]) => {
          args = a;
          return [];
        },
      }),
      store({ listFiles: async () => [{ path: 'src/a.ts', additions: 1, deletions: 0 }] }),
    );
    await svc.get('ws', 'pr1');
    expect(args).toEqual(['repo1', ['src/a.ts']]);
  });

  it('passes open finding anchors through to finding_lines', async () => {
    const svc = new SmartDiffService(
      container(new MockRepoIntel()),
      store({
        listFiles: async () => [{ path: 'src/a.ts', additions: 1, deletions: 0 }],
        listOpenFindingAnchors: async () => [{ file: 'src/a.ts', endLine: 7 }],
      }),
    );
    const res = await svc.get('ws', 'pr1');
    expect(res.groups[0]!.files[0]!.finding_lines).toEqual([7]);
  });
});
