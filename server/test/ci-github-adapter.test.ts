// Covers: S3 — AC-23 (resetToBase parents on base head), NFR-8 (no ref write if createCommit fails),
// AC-52 (artifact missing / too_large / ok / no entry), listWorkflowRuns mapping.
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';

const repo = { owner: 'o', name: 'r' };

function client(fake: unknown) {
  const c = new OctokitGitHubClient('tok');
  (c as unknown as { octokit: unknown }).octokit = fake;
  return c;
}

function gitFake(opts: { branchExists: boolean; createCommitFails?: boolean }) {
  const g = {
    getRef: vi.fn(async ({ ref }: { ref: string }) => {
      if (ref === 'heads/devdigest/ci') {
        if (!opts.branchExists) throw Object.assign(new Error('nf'), { status: 404 });
        return { data: { object: { sha: 'BRANCH_SHA' } } };
      }
      return { data: { object: { sha: 'BASE_SHA' } } };
    }),
    getCommit: vi.fn(async ({ commit_sha }: { commit_sha: string }) => ({ data: { tree: { sha: `tree-of-${commit_sha}` } } })),
    createTree: vi.fn(async () => ({ data: { sha: 'T' } })),
    createCommit: vi.fn(async () => {
      if (opts.createCommitFails) throw Object.assign(new Error('nope'), { status: 422 });
      return { data: { sha: 'NEW' } };
    }),
    updateRef: vi.fn(async () => ({})),
    createRef: vi.fn(async () => ({})),
  };
  return { rest: { git: g }, g };
}

const payload = { branch: 'devdigest/ci', base: 'main', message: 'm', files: [{ path: 'a', contents: 'b' }] };

describe('commitFiles', () => {
  it('resetToBase parents the commit on the base head even if the branch exists, then force-updates (AC-23)', async () => {
    const f = gitFake({ branchExists: true });
    await client(f).commitFiles(repo, { ...payload, resetToBase: true });
    expect(f.g.createCommit).toHaveBeenCalledWith(expect.objectContaining({ parents: ['BASE_SHA'] }));
    expect(f.g.updateRef).toHaveBeenCalledWith(expect.objectContaining({ sha: 'NEW', force: true }));
  });

  it('without resetToBase an existing branch is the parent', async () => {
    const f = gitFake({ branchExists: true });
    await client(f).commitFiles(repo, payload);
    expect(f.g.createCommit).toHaveBeenCalledWith(expect.objectContaining({ parents: ['BRANCH_SHA'] }));
  });

  it('a new branch is created from base', async () => {
    const f = gitFake({ branchExists: false });
    await client(f).commitFiles(repo, payload);
    expect(f.g.createRef).toHaveBeenCalledWith(expect.objectContaining({ ref: 'refs/heads/devdigest/ci', sha: 'NEW' }));
  });

  it('writes no ref when createCommit fails (NFR-8)', async () => {
    const f = gitFake({ branchExists: true, createCommitFails: true });
    await expect(client(f).commitFiles(repo, { ...payload, resetToBase: true })).rejects.toThrow('nope');
    expect(f.g.updateRef).not.toHaveBeenCalled();
    expect(f.g.createRef).not.toHaveBeenCalled();
  });
});

function actionsFake(artifacts: unknown[], zip?: Uint8Array) {
  const a = {
    listWorkflowRunArtifacts: vi.fn(async () => ({ data: { artifacts } })),
    downloadArtifact: vi.fn(async () => ({ data: zip ? zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) : new ArrayBuffer(0) })),
    listWorkflowRuns: vi.fn(async () => ({
      data: {
        workflow_runs: [
          { id: 1, html_url: 'u1', conclusion: 'success', run_started_at: '2026-01-02T00:00:00Z', created_at: '2026-01-01T00:00:00Z', pull_requests: [{ number: 5 }] },
          { id: 2, html_url: 'u2', conclusion: null, run_started_at: null, created_at: '2026-01-03T00:00:00Z', pull_requests: [] },
        ],
      },
    })),
  };
  return { rest: { actions: a }, a };
}

describe('getRunArtifact', () => {
  const art = { id: 9, name: 'devdigest-result', expired: false, size_in_bytes: 100 };

  it('missing or expired artifact -> missing, no download (AC-52)', async () => {
    const none = actionsFake([]);
    expect(await client(none).getRunArtifact(repo, 1, 'devdigest-result', { maxBytes: 1000 })).toEqual({ kind: 'missing' });
    const exp = actionsFake([{ ...art, expired: true }]);
    expect(await client(exp).getRunArtifact(repo, 1, 'devdigest-result', { maxBytes: 1000 })).toEqual({ kind: 'missing' });
    expect(exp.a.downloadArtifact).not.toHaveBeenCalled();
  });

  it('oversize artifact -> too_large without downloading (AC-52)', async () => {
    const f = actionsFake([{ ...art, size_in_bytes: 2_000_000 }]);
    expect(await client(f).getRunArtifact(repo, 1, 'devdigest-result', { maxBytes: 1_048_576 })).toEqual({ kind: 'too_large' });
    expect(f.a.downloadArtifact).not.toHaveBeenCalled();
  });

  it('unzips and returns devdigest-result.json text (AC-52)', async () => {
    const zip = zipSync({ 'devdigest-result.json': strToU8('{"findings_count":1}') });
    const f = actionsFake([art], zip);
    expect(await client(f).getRunArtifact(repo, 1, 'devdigest-result', { maxBytes: 1000 })).toEqual({ kind: 'ok', text: '{"findings_count":1}' });
  });

  it('zip without the expected entry -> missing', async () => {
    const f = actionsFake([art], zipSync({ 'other.txt': strToU8('x') }));
    expect(await client(f).getRunArtifact(repo, 1, 'devdigest-result', { maxBytes: 1000 })).toEqual({ kind: 'missing' });
  });
});

describe('listWorkflowRuns', () => {
  it('queries completed runs (30 max) and maps fields', async () => {
    const f = actionsFake([]);
    const res = await client(f).listWorkflowRuns(repo, 'wf.yml');
    expect(f.a.listWorkflowRuns).toHaveBeenCalledWith(expect.objectContaining({ workflow_id: 'wf.yml', status: 'completed', per_page: 30 }));
    // ranAt prefers run_started_at, falls back to created_at; prNumber null when no PR attached.
    expect(res).toEqual([
      { id: 1, url: 'u1', conclusion: 'success', ranAt: '2026-01-02T00:00:00Z', prNumber: 5 },
      { id: 2, url: 'u2', conclusion: null, ranAt: '2026-01-03T00:00:00Z', prNumber: null },
    ]);
  });
});
