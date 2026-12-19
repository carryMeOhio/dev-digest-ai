// Covers: S6 — AC-50/AC-52 failure mapping, AC-51 (schema-validated values only), AC-58 (partial
// refresh keeps earlier runs), AC-60 (artifact agent ignored). Refresh orchestration uses a mocked
// repository + MockGitHubClient.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { toIngestRecord } from '../src/modules/ci/ingest.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import type { RunArtifactResult, WorkflowRunSummary } from '@devdigest/shared';

const run = (id: number, prNumber: number | null = 7): WorkflowRunSummary => ({
  id,
  url: `https://github.com/o/r/actions/runs/${id}`,
  conclusion: 'success',
  ranAt: `2026-01-0${id}T00:00:00Z`,
  prNumber,
});
const ok = (o: Record<string, unknown> = {}): RunArtifactResult => ({
  kind: 'ok',
  text: JSON.stringify({ findings_count: 2, cost_usd: 0.05, agent: 'evil', duration_ms: 1500, ...o }),
});

describe('toIngestRecord', () => {
  it('maps a valid artifact; status succeeded with findings, no_findings with zero', () => {
    const r = toIngestRecord(run(1), ok({ verdict: 'comment', blockers: 0 }));
    expect(r).toMatchObject({ kind: 'ok', status: 'succeeded', findingsCount: 2, costUsd: 0.05, durationMs: 1500, verdict: 'comment', prNumber: 7 });
    expect(toIngestRecord(run(1), ok({ findings_count: 0 })).status).toBe('no_findings');
  });

  it('ignores the artifact `agent` field (AC-60)', () => {
    // Attribution comes from the installation; the record has no agent at all.
    expect(Object.keys(toIngestRecord(run(1), ok()))).not.toContain('agent');
  });

  it('rejects string-typed counts as artifact_invalid (AC-51)', () => {
    expect(toIngestRecord(run(1), ok({ findings_count: '7' }))).toMatchObject({ kind: 'failed', reason: 'artifact_invalid', findingsCount: null, costUsd: null });
  });

  it.each([
    ['missing', { kind: 'missing' } as RunArtifactResult, 'artifact_missing'],
    ['too_large', { kind: 'too_large' } as RunArtifactResult, 'artifact_too_large'],
    ['bad json', { kind: 'ok', text: '{nope' } as RunArtifactResult, 'artifact_invalid'],
    ['schema-invalid', { kind: 'ok', text: '{"x":1}' } as RunArtifactResult, 'artifact_invalid'],
  ])('failure case %s yields a failed record (AC-52)', (_n, art, reason) => {
    const r = toIngestRecord(run(1), art);
    expect(r).toMatchObject({ kind: 'failed', status: 'failed', reason });
    // PR number from the run is still kept for the list.
    expect(r.prNumber).toBe(7);
  });
});

// ---- service.refresh with a mocked repository ----
const repoMock = {
  listGhaInstallations: vi.fn(),
  existingRunIds: vi.fn(),
  ingestRun: vi.fn(),
};
vi.mock('../src/modules/ci/repository.js', () => ({
  CiRepository: class {
    listGhaInstallations = repoMock.listGhaInstallations;
    existingRunIds = repoMock.existingRunIds;
    ingestRun = repoMock.ingestRun;
  },
}));

const { CiService } = await import('../src/modules/ci/service.js');

const inst = (id: string, repo: string) => ({ id, agentId: 'a', workspaceId: 'w', repo, workflowFile: 'wf.yml' });
const svc = (gh: MockGitHubClient) => new CiService({ db: {}, github: async () => gh } as never, () => 'bundle');

describe('CiService.refresh', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    repoMock.ingestRun.mockResolvedValue(true);
  });

  it('fetches artifacts only for runs not already stored, oldest first (AC-50)', async () => {
    repoMock.listGhaInstallations.mockResolvedValue([inst('i1', 'o/r')]);
    repoMock.existingRunIds.mockResolvedValue(new Set(['2']));
    const gh = new MockGitHubClient({ workflowRuns: [run(3), run(2), run(1)] });
    const res = await svc(gh).refresh('w');
    // 3 completed runs, 1 stored -> 2 artifact fetches, oldest first.
    expect(gh.artifactFetches.map((f) => f.runId)).toEqual([1, 3]);
    expect(res).toEqual({ ingested: 2 });
  });

  it('a failing artifact does not block a later valid run (AC-52)', async () => {
    repoMock.listGhaInstallations.mockResolvedValue([inst('i1', 'o/r')]);
    repoMock.existingRunIds.mockResolvedValue(new Set());
    const gh = new MockGitHubClient({ workflowRuns: [run(1), run(2)], artifacts: { 2: ok() } });
    await svc(gh).refresh('w');
    const kinds = repoMock.ingestRun.mock.calls.map((c) => c[0].record.kind);
    expect(kinds).toEqual(['failed', 'ok']);
  });

  it('a GitHub error on the 2nd installation keeps the 1st one\'s runs and maps to github_error (AC-58)', async () => {
    repoMock.listGhaInstallations.mockResolvedValue([inst('i1', 'o/one'), inst('i2', 'o/two')]);
    repoMock.existingRunIds.mockResolvedValue(new Set());
    const gh = new MockGitHubClient({ workflowRuns: [run(1)] });
    const orig = gh.listWorkflowRuns.bind(gh);
    gh.listWorkflowRuns = async (r, f) => {
      if (r.name === 'two') throw new Error('boom');
      return orig(r, f);
    };
    await expect(svc(gh).refresh('w')).rejects.toMatchObject({ code: 'github_error', statusCode: 502 });
    // The first installation's run was already ingested before the error.
    expect(repoMock.ingestRun).toHaveBeenCalledTimes(1);
  });
});
