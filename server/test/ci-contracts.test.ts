// Covers: S1 — AC-27 (target/workflow size rejected), AC-26 (unknown keys stripped),
// AC-49 / NFR-11 (artifact v1 and verdict+blockers parse), AC-14 (default triggers).
import { describe, it, expect } from 'vitest';
import { CiExportInput, CiResultArtifact } from '@devdigest/shared';

describe('CiExportInput', () => {
  it('rejects a non-gha target and an over-64KB workflow (AC-27)', () => {
    // Only the GitHub Actions target exists in v1.
    expect(CiExportInput.safeParse({ repo: 'a/b', target: 'circle' }).success).toBe(false);
    // 64 KB cap on the editable workflow text.
    expect(CiExportInput.safeParse({ repo: 'a/b', workflow: 'x'.repeat(65537) }).success).toBe(false);
    expect(CiExportInput.safeParse({ repo: 'a/b', workflow: 'x'.repeat(65536) }).success).toBe(true);
  });

  it('strips unknown keys instead of passing them through (AC-26)', () => {
    const r = CiExportInput.parse({ repo: 'a/b', action: 'x', base: 'main', files: [1] });
    // Caller-supplied file lists / extra keys must never reach the service.
    expect(Object.keys(r).sort()).toEqual(['post_as', 'repo', 'target', 'triggers']);
  });

  it('defaults triggers to opened+synchronize, post_as to github_review (AC-14)', () => {
    const r = CiExportInput.parse({ repo: 'a/b' });
    expect(r.triggers).toEqual(['opened', 'synchronize']);
    expect(r.post_as).toBe('github_review');
    expect(r.target).toBe('gha');
  });

  it('rejects empty triggers and empty repo (AC-15 server side)', () => {
    expect(CiExportInput.safeParse({ repo: 'a/b', triggers: [] }).success).toBe(false);
    expect(CiExportInput.safeParse({ repo: '' }).success).toBe(false);
  });
});

describe('CiResultArtifact', () => {
  const v1 = { findings_count: 2, cost_usd: 0.01, agent: 'x', version: '1' };

  it('parses a version-1 artifact without verdict/blockers (AC-49)', () => {
    expect(CiResultArtifact.safeParse(v1).success).toBe(true);
  });

  it('parses an artifact carrying verdict and blockers (NFR-11)', () => {
    const r = CiResultArtifact.parse({ ...v1, verdict: 'request_changes', blockers: 1 });
    expect(r.verdict).toBe('request_changes');
    expect(r.blockers).toBe(1);
  });

  it('rejects string counts (AC-51)', () => {
    expect(CiResultArtifact.safeParse({ ...v1, findings_count: '7' }).success).toBe(false);
  });
});
