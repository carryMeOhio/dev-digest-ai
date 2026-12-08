import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MockGitClient } from '../src/adapters/mocks.js';
import { ContextScanCache } from '../src/modules/context/scan-cache.js';

const st = {
  agentDocs: [] as string[],
  skillDocs: {} as Record<string, string[]>,
  budget: 8000 as unknown,
  usedBy: new Map<string, number>(),
  throwOnAgentDocs: false,
};
vi.mock('../src/modules/context/repository.js', () => ({
  ContextRepository: class {
    async agentDocs() {
      if (st.throwOnAgentDocs) throw new Error('db down');
      return st.agentDocs;
    }
    async skillDocs(id: string) {
      return st.skillDocs[id] ?? [];
    }
    async usedByCounts() {
      return st.usedBy;
    }
    async budgetSetting() {
      return st.budget;
    }
  },
}));

const { resolveProjectContext, resolveRepoProjectContext } = await import('../src/modules/context/run-context.js');

// 1 token per char keeps arithmetic obvious.
const tokenizer = { count: (t: string) => t.length };

function setup(git: MockGitClient, links: any[] = []) {
  const lines: string[] = [];
  const runLog: any = {
    info: (m: string) => lines.push(m),
    step: () => {
      throw new Error('step must not be used');
    },
  };
  const container: any = {
    db: {},
    git,
    tokenizer,
    contextScanCache: new ContextScanCache(),
    agentsRepo: { linkedSkills: async () => links },
  };
  const run = () =>
    resolveProjectContext(container, {
      workspaceId: 'ws',
      repo: { id: 'r1', owner: 'acme', name: 'api' },
      agent: { id: 'a1' },
      runLog,
    });
  return { run, lines };
}

const link = (id: string, name: string, enabled = true, skillEnabled = true) => ({
  enabled,
  skill: { id, name, enabled: skillEnabled },
});

beforeEach(() => {
  st.agentDocs = [];
  st.skillDocs = {};
  st.budget = 8000;
  st.throwOnAgentDocs = false;
  st.usedBy = new Map();
});

// body length so that block tokens = wrapper overhead + body; measure overhead.
const overhead = '<untrusted source="x.md">\n\n</untrusted>'.length - 'x.md'.length + 'x.md'.length;

describe('resolveProjectContext', () => {
  it('effective list: agent first, enabled skills after, dedupe, other-repo ignored (AC-37)', async () => {
    st.agentDocs = ['a.md', 'b.md'];
    st.skillDocs = { s1: ['b.md', 'c.md'], s2: ['d.md'] };
    const git = new MockGitClient({ files: { 'a.md': 'A', 'b.md': 'B', 'c.md': 'C', 'd.md': 'D', 'e.md': 'E' } });
    const { run } = setup(git, [link('s1', 'S1'), link('s2', 'S2', true, false)]);
    const out = await run();
    expect(out.applied.map((a) => [a.path, a.source, a.skill_name ?? null])).toEqual([
      ['a.md', 'agent', null],
      ['b.md', 'agent', null],
      ['c.md', 'skill', 'S1'],
    ]);
    expect(out.docs.map((d) => d.path)).toEqual(['a.md', 'b.md', 'c.md']);
  });

  it('a disabled skill link is excluded too', async () => {
    st.skillDocs = { s1: ['c.md'] };
    const { run } = setup(new MockGitClient({ files: { 'c.md': 'C' } }), [link('s1', 'S1', false, true)]);
    expect((await run()).docs).toEqual([]);
  });

  it('reads current working-tree text (AC-38)', async () => {
    st.agentDocs = ['a.md'];
    const { run } = setup(new MockGitClient({ files: { 'a.md': 'NEW TEXT' } }));
    expect((await run()).docs[0]!.content).toBe('NEW TEXT');
  });

  it('budget: first included, overflow and later skipped, later not read (AC-39, NFR-9)', async () => {
    st.agentDocs = ['a.md', 'b.md', 'c.md'];
    const bodies = { 'a.md': 'a'.repeat(200 - overhead - 0), 'b.md': 'b'.repeat(150), 'c.md': 'c'.repeat(50) };
    const git = new MockGitClient({ files: bodies });
    const spy = vi.spyOn(git, 'readFileBytes');
    const { run } = setup(git);
    const first = bodies['a.md'].length + '<untrusted source="a.md">\n\n</untrusted>'.length;
    st.budget = first + 10; // fits a, not b; c (small) would fit alone but must still be skipped
    const out = await run();
    expect(out.applied.map((a) => [a.path, a.status, a.reason ?? null])).toEqual([
      ['a.md', 'included', null],
      ['b.md', 'skipped', 'budget'],
      ['c.md', 'skipped', 'budget'],
    ]);
    expect(out.applied[2]!.tokens).toBeNull();
    expect(spy.mock.calls.map((c) => c[1])).toEqual(['a.md', 'b.md']);
  });

  it('missing doc is skipped, neighbours still included (AC-40)', async () => {
    st.agentDocs = ['a.md', 'gone.md', 'c.md'];
    const { run } = setup(new MockGitClient({ files: { 'a.md': 'A', 'c.md': 'C' } }));
    const out = await run();
    expect(out.applied.map((a) => [a.path, a.status, a.reason ?? null])).toEqual([
      ['a.md', 'included', null],
      ['gone.md', 'skipped', 'missing'],
      ['c.md', 'included', null],
    ]);
  });

  it('escape -> outside_clone; invalid bytes -> unreadable; oversized -> too_large', async () => {
    st.agentDocs = ['esc.md', 'bad.md', 'big.md'];
    const git = new MockGitClient({
      files: { 'esc.md': 'x' },
      fileBytes: { 'bad.md': new Uint8Array([0xff, 0xfe]) },
      trackedFiles: [
        { path: 'esc.md', size: 1 },
        { path: 'bad.md', size: 2 },
        { path: 'big.md', size: 300 * 1024 },
      ],
      escapePaths: ['esc.md'],
    });
    const out = await setup(git).run();
    expect(out.applied.map((a) => a.reason)).toEqual(['outside_clone', 'unreadable', 'too_large']);
  });

  it('not cloned -> every entry repo_unavailable (AC-41)', async () => {
    st.agentDocs = ['a.md', 'b.md'];
    const out = await setup(new MockGitClient({ notCloned: true })).run();
    expect(out.docs).toEqual([]);
    expect(out.applied.map((a) => a.reason)).toEqual(['repo_unavailable', 'repo_unavailable']);
  });

  it('three docs -> three entry lines plus a summary, via info only (NFR-10)', async () => {
    st.agentDocs = ['a.md', 'b.md', 'c.md'];
    const { run, lines } = setup(new MockGitClient({ files: { 'a.md': 'A', 'b.md': 'B', 'c.md': 'C' } }));
    await run();
    expect(lines).toHaveLength(4);
    expect(lines[3]).toMatch(/3 included/);
  });

  it('nothing attached -> empty result and one info line', async () => {
    const { run, lines } = setup(new MockGitClient({ files: {} }));
    const out = await run();
    expect(out).toMatchObject({ docs: [], applied: [] });
    expect(lines).toHaveLength(1);
  });

  it('repository failure propagates so the executor can degrade (AC-42 contract)', async () => {
    st.throwOnAgentDocs = true;
    await expect(setup(new MockGitClient({ files: {} })).run()).rejects.toThrow('db down');
  });

  it('20 x 256KiB resolves quickly (NFR-4, soft)', async () => {
    const files: Record<string, string> = {};
    st.agentDocs = [];
    for (let i = 0; i < 20; i++) {
      files[`d${i}.md`] = 'x'.repeat(256 * 1024);
      st.agentDocs.push(`d${i}.md`);
    }
    st.budget = 200_000;
    const { run } = setup(new MockGitClient({ files }));
    const t = Date.now();
    await run();
    const ms = Date.now() - t;
    console.info(`NFR-4 resolve ms=${ms}`);
    expect(ms).toBeLessThan(5000);
  });
});

describe('resolveRepoProjectContext (AC-11)', () => {
  const run = (git: MockGitClient) =>
    resolveRepoProjectContext(
      { db: {}, git, tokenizer, contextScanCache: new ContextScanCache() } as any,
      { workspaceId: 'ws', repo: { id: 'r1', owner: 'acme', name: 'api' }, log: { info: () => undefined } },
    );
  const files = { 'a.md': 'A', 'b.md': 'B', 'c.md': 'C' };

  it('returns attached docs in path order, once each; docs absent from usedByCounts are excluded', async () => {
    st.usedBy = new Map([['b.md', 1], ['a.md', 2]]);
    const out = await run(new MockGitClient({ files }));
    expect(out.docs.map((d) => d.path)).toEqual(['a.md', 'b.md']);
  });

  it('a budget below the second doc keeps only the first and skips the rest', async () => {
    st.usedBy = new Map([['a.md', 1], ['b.md', 1]]);
    st.budget = 45;
    const out = await run(new MockGitClient({ files }));
    expect(out.docs.map((d) => d.path)).toEqual(['a.md']);
    expect(out.applied.find((a) => a.path === 'b.md')).toMatchObject({ status: 'skipped', reason: 'budget' });
  });

  it('no attachments gives an empty result', async () => {
    const out = await run(new MockGitClient({ files }));
    expect(out.docs).toEqual([]);
    expect(out.applied).toEqual([]);
  });
});
