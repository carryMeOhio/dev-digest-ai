import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MockGitClient } from '../src/adapters/mocks.js';
import { ContextScanCache } from '../src/modules/context/scan-cache.js';
import { renderProjectContextDoc, PROJECT_CONTEXT_HEADING } from '../src/platform/prompt.js';

// Stub the persistence layer only; the service under test is real.
const repoState = {
  stored: [] as string[],
  setting: undefined as unknown,
  replaced: [] as string[][],
  repoFound: true,
  agentFound: true,
};
vi.mock('../src/modules/context/repository.js', () => ({
  ContextRepository: class {
    async repoInWorkspace(_ws: string, id: string) {
      return repoState.repoFound ? { id, owner: 'acme', name: 'api' } : undefined;
    }
    async agentInWorkspace() {
      return repoState.agentFound ? { id: 'a1' } : undefined;
    }
    async skillInWorkspace() {
      return { id: 's1' };
    }
    async usedByCounts() {
      return new Map<string, number>();
    }
    async agentDocs() {
      return repoState.stored;
    }
    async skillDocs() {
      return repoState.stored;
    }
    async inheritedForAgent() {
      return [];
    }
    async replaceAgentDocs(_a: string, _r: string, paths: string[]) {
      repoState.replaced.push(paths);
      repoState.stored = paths;
    }
    async replaceSkillDocs() {}
    async directAttachers() {
      return { agentIds: [], skillIds: [] };
    }
    async budgetSetting() {
      return repoState.setting;
    }
  },
}));

const { ProjectContextService } = await import('../src/modules/context/service.js');

const tokenizer = { count: (t: string) => Math.ceil(t.length / 4) };

function makeContainer(git: MockGitClient) {
  const llmTouched = vi.fn();
  const c: any = {
    db: {},
    git,
    tokenizer,
    contextScanCache: new ContextScanCache(),
    get llm() {
      llmTouched();
      throw new Error('LLM must not be used');
    },
  };
  return { c, llmTouched };
}

beforeEach(() => {
  repoState.stored = [];
  repoState.setting = undefined;
  repoState.replaced = [];
  repoState.repoFound = true;
  repoState.agentFound = true;
});

describe('ProjectContextService', () => {
  it('not cloned -> not_cloned with empty list (AC-8)', async () => {
    const { c } = makeContainer(new MockGitClient({ notCloned: true }));
    const out = await new ProjectContextService(c).list('ws', 'r1');
    expect(out.status).toBe('not_cloned');
    expect(out.docs).toEqual([]);
    expect(out.scanned_at).toBeNull();
  });

  it('truncates at 2000 docs, flags only when over (AC-11)', async () => {
    const mk = (n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`docs/d${String(i).padStart(4, '0')}.md`, 'x']));
    const over = makeContainer(new MockGitClient({ files: mk(2005) }));
    const a = await new ProjectContextService(over.c).list('ws', 'r1');
    expect(a.docs).toHaveLength(2000);
    expect(a.truncated).toBe(true);
    expect(a.cap).toBe(2000);
    const exact = makeContainer(new MockGitClient({ files: mk(2000) }));
    const b = await new ProjectContextService(exact.c).list('ws', 'r1');
    expect(b.docs).toHaveLength(2000);
    expect(b.truncated).toBe(false);
  });

  it('too_large / unreadable / escape have no tokens; only listed eligible files (AC-12, AC-15, AC-1)', async () => {
    const big = 'x'.repeat(300 * 1024);
    const git = new MockGitClient({
      files: { 'docs/big.md': big, 'docs/ok.md': 'hello', 'docs/esc.md': 'e', 'src/a.ts': 'x', 'node_modules/p/r.md': 'x' },
      fileBytes: { 'docs/bad.md': new Uint8Array([0xff, 0xfe, 0x00]) },
      trackedFiles: [
        { path: 'docs/big.md', size: big.length },
        { path: 'docs/ok.md', size: 5 },
        { path: 'docs/bad.md', size: 3 },
        { path: 'docs/esc.md', size: 1 },
        { path: 'src/a.ts', size: 1 },
        { path: 'node_modules/p/r.md', size: 1 },
      ],
      escapePaths: ['docs/esc.md'],
    });
    const { c } = makeContainer(git);
    const out = await new ProjectContextService(c).list('ws', 'r1');
    const by = Object.fromEntries(out.docs.map((d) => [d.path, d]));
    expect(Object.keys(by).sort()).toEqual(['docs/bad.md', 'docs/big.md', 'docs/esc.md', 'docs/ok.md']);
    expect(by['docs/big.md']).toMatchObject({ status: 'too_large', tokens: null });
    expect(by['docs/bad.md']).toMatchObject({ status: 'unreadable', tokens: null });
    expect(by['docs/esc.md']).toMatchObject({ status: 'unreadable', tokens: null });
    expect(by['docs/ok.md']!.status).toBe('ok');
  });

  it('token count is that of the wrapped block (AC-3)', async () => {
    const { c } = makeContainer(new MockGitClient({ files: { 'docs/a.md': '# Title\nbody' } }));
    const out = await new ProjectContextService(c).list('ws', 'r1');
    expect(out.docs[0]!.tokens).toBe(
      tokenizer.count(renderProjectContextDoc({ path: 'docs/a.md', content: '# Title\nbody' })),
    );
    expect(out.heading_tokens).toBe(tokenizer.count(PROJECT_CONTEXT_HEADING));
  });

  it('content for a non-listed path -> doc_not_found (AC-13)', async () => {
    const { c } = makeContainer(new MockGitClient({ files: { 'docs/a.md': 'x', 'src/i.ts': 'y' } }));
    const svc = new ProjectContextService(c);
    await expect(svc.content('ws', 'r1', 'src/i.ts')).rejects.toMatchObject({ statusCode: 404, code: 'doc_not_found' });
    await expect(svc.content('ws', 'r1', 'docs/gone.md')).rejects.toMatchObject({ statusCode: 404 });
    expect((await svc.content('ws', 'r1', 'docs/a.md')).content).toBe('x');
  });

  it('foreign repo -> 404 repo_not_found (AC-19)', async () => {
    repoState.repoFound = false;
    const { c } = makeContainer(new MockGitClient({ files: {} }));
    await expect(new ProjectContextService(c).list('ws', 'r1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('PUT: stored-but-missing path ok, unknown path 404 (Q1a), no write on failure', async () => {
    repoState.stored = ['docs/removed.md'];
    const { c } = makeContainer(new MockGitClient({ files: { 'docs/a.md': 'x' } }));
    const svc = new ProjectContextService(c);
    await svc.setAgentAttachments('ws', 'a1', 'r1', ['docs/a.md', 'docs/removed.md']);
    expect(repoState.replaced).toEqual([['docs/a.md', 'docs/removed.md']]);
    await expect(svc.setAgentAttachments('ws', 'a1', 'r1', ['nope.md'])).rejects.toMatchObject({
      statusCode: 404,
      code: 'doc_not_found',
    });
    expect(repoState.replaced).toHaveLength(1);
  });

  it('PUT on uncloned repo -> 409 repo_not_cloned', async () => {
    const { c } = makeContainer(new MockGitClient({ notCloned: true }));
    await expect(new ProjectContextService(c).setAgentAttachments('ws', 'a1', 'r1', [])).rejects.toMatchObject({
      statusCode: 409,
      code: 'repo_not_cloned',
    });
  });

  it.each([undefined, 0, -5, 1.5, 'abc', 200001])('budget falls back to 8000 for %j (AC-59)', async (v) => {
    repoState.setting = v;
    const { c } = makeContainer(new MockGitClient({ files: {} }));
    expect(await new ProjectContextService(c).getBudget('ws')).toBe(8000);
  });

  it('budget uses a valid stored value', async () => {
    repoState.setting = 4000;
    const { c } = makeContainer(new MockGitClient({ files: {} }));
    expect(await new ProjectContextService(c).getBudget('ws')).toBe(4000);
  });

  it('never touches the LLM (NFR-9)', async () => {
    const { c, llmTouched } = makeContainer(new MockGitClient({ files: { 'docs/a.md': 'x' } }));
    const svc = new ProjectContextService(c);
    await svc.list('ws', 'r1');
    await svc.rescan('ws', 'r1');
    await svc.content('ws', 'r1', 'docs/a.md');
    await svc.setAgentAttachments('ws', 'a1', 'r1', ['docs/a.md']);
    expect(llmTouched).not.toHaveBeenCalled();
  });
});
