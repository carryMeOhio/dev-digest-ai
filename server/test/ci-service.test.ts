// Covers: S5 — AC-12 (runner_bundle_missing), AC-23 (resetToBase), AC-25 (branch), AC-27 (invalid
// workflow -> 422, no GitHub call), AC-31 (github_token_missing, no value leak), AC-32 (github_error,
// no row), AC-90 (provider guard), NFR-9 (no LLM calls).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { ConfigError } from '../src/platform/errors.js';

const repoMock = {
  findRepoByFullName: vi.fn(),
  upsertInstallation: vi.fn(),
  listInstallations: vi.fn(),
};
vi.mock('../src/modules/ci/repository.js', () => ({
  CiRepository: class {
    findRepoByFullName = repoMock.findRepoByFullName;
    upsertInstallation = repoMock.upsertInstallation;
    listInstallations = repoMock.listInstallations;
  },
}));

const { CiService } = await import('../src/modules/ci/service.js');

const agent = (over: Record<string, unknown> = {}) => ({
  id: 'a1', name: 'Rev', provider: 'openrouter', model: 'm', systemPrompt: 'p',
  strategy: 'auto', ciFailOn: 'critical', version: 4, ...over,
});
const input = (over: Record<string, unknown> = {}) =>
  ({ repo: 'o/r', target: 'gha', post_as: 'github_review', triggers: ['opened', 'synchronize'], ...over }) as never;

function make(opts: { gh?: MockGitHubClient; agentOver?: Record<string, unknown>; bundle?: () => string; githubThrows?: unknown } = {}) {
  const gh = opts.gh ?? new MockGitHubClient();
  const llm = new MockLLMProvider('openrouter');
  const container = {
    db: {},
    agentsRepo: { getById: vi.fn(async () => agent(opts.agentOver)), linkedSkills: vi.fn(async () => []) },
    github: vi.fn(async () => { if (opts.githubThrows) throw opts.githubThrows; return gh; }),
    llm,
  };
  const svc = new CiService(container as never, opts.bundle ?? (() => 'bundle'));
  return { svc, gh, llm, container };
}

beforeEach(() => {
  vi.resetAllMocks();
  repoMock.findRepoByFullName.mockResolvedValue({ owner: 'o', name: 'r', defaultBranch: 'develop' });
  repoMock.upsertInstallation.mockImplementation(async (v) => ({
    id: 'i1', agentId: v.agentId, repo: v.repo, targetType: 'gha', installedAt: new Date('2026-01-01T00:00:00Z'),
    status: 'pending', agentVersion: v.agentVersion, triggers: v.triggers, postAs: v.postAs,
  }));
  repoMock.listInstallations.mockResolvedValue([]);
});

describe('CiService', () => {
  it('missing runner bundle gives runner_bundle_missing naming the build command (AC-12)', async () => {
    const { svc } = make({ bundle: () => { throw new Error('ENOENT'); } });
    await expect(svc.preview('w', 'a1', input())).rejects.toMatchObject({
      code: 'runner_bundle_missing',
      message: expect.stringContaining('cd agent-runner && pnpm build'),
    });
  });

  it('non-openrouter agent is rejected before any GitHub call (AC-90)', async () => {
    const { svc, container } = make({ agentOver: { provider: 'openai' } });
    await expect(svc.install('w', 'a1', input())).rejects.toMatchObject({ code: 'provider_not_supported', statusCode: 422 });
    expect(container.github).not.toHaveBeenCalled();
  });

  it('new PR: resetToBase true, commit to devdigest/ci on the repo default branch, PR opened (AC-22/23/25)', async () => {
    const { svc, gh } = make();
    const res = await svc.install('w', 'a1', input());
    expect(gh.committed).toHaveLength(1);
    // No open PR -> parent the commit on base even if the branch exists.
    expect(gh.committed[0]).toMatchObject({ branch: 'devdigest/ci', base: 'develop', resetToBase: true });
    expect(gh.openedPrs[0]).toMatchObject({ head: 'devdigest/ci', base: 'develop' });
    expect(res.pr_url).toBe('https://github.com/mock/mock/pull/1');
    expect(repoMock.upsertInstallation).toHaveBeenCalledWith(expect.objectContaining({ agentVersion: 4 }));
  });

  it('existing open PR is reused: resetToBase false, no second PR (AC-24)', async () => {
    const { svc, gh } = make({ gh: new MockGitHubClient({ openPr: { url: 'https://github.com/o/r/pull/9' } }) });
    const res = await svc.install('w', 'a1', input());
    expect(gh.committed[0]!.resetToBase).toBe(false);
    expect(gh.openedPrs).toHaveLength(0);
    expect(res.pr_url).toBe('https://github.com/o/r/pull/9');
  });

  it('edited workflow replaces only the workflow file (AC-26)', async () => {
    const { svc, gh } = make();
    await svc.install('w', 'a1', input({ workflow: 'name: edited\n' }));
    const files = gh.committed[0]!.files;
    expect(files.filter((f) => f.contents === 'name: edited\n').map((f) => f.path)).toEqual([
      '.github/workflows/devdigest-review-rev.yml',
    ]);
  });

  it.each([
    ['invalid YAML', 'a: [unclosed'],
    ['oversized', 'x'.repeat(65537)],
  ])('%s workflow -> 422 and no GitHub call, no row (AC-27)', async (_n, workflow) => {
    const { svc, container } = make();
    await expect(svc.install('w', 'a1', input({ workflow }))).rejects.toMatchObject({ code: 'invalid_workflow', statusCode: 422 });
    expect(container.github).not.toHaveBeenCalled();
    expect(repoMock.upsertInstallation).not.toHaveBeenCalled();
  });

  it('missing token names GITHUB_TOKEN and leaks no value (AC-31)', async () => {
    process.env.GITHUB_TOKEN = 'ghp_SECRETVALUE';
    try {
      const { svc } = make({ githubThrows: new ConfigError('GITHUB_TOKEN missing') });
      const err = await svc.install('w', 'a1', input()).catch((e) => e);
      expect(err).toMatchObject({ code: 'github_token_missing', statusCode: 400 });
      expect(err.message).toContain('GITHUB_TOKEN');
      expect(err.message).not.toContain('ghp_SECRETVALUE');
    } finally {
      delete process.env.GITHUB_TOKEN;
    }
  });

  it.each([
    ['commitError', { commitError: new Error('commit failed') }, 'commit failed'],
    ['prError', { prError: new Error('pr failed') }, 'pr failed'],
  ])('%s -> github_error 502 and no installation row (AC-32)', async (_n, opts, msg) => {
    const { svc } = make({ gh: new MockGitHubClient(opts) });
    await expect(svc.install('w', 'a1', input())).rejects.toMatchObject({ code: 'github_error', statusCode: 502, message: msg });
    expect(repoMock.upsertInstallation).not.toHaveBeenCalled();
  });

  it('preview and install make zero LLM calls (NFR-9)', async () => {
    const { svc, llm } = make();
    await svc.preview('w', 'a1', input());
    await svc.install('w', 'a1', input());
    expect(llm.calls).toHaveLength(0);
  });
});
