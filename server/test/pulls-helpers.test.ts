import { describe, it, expect } from 'vitest';
import { toPullLookup } from '../src/modules/pulls/helpers.js';
import type { PullRow } from '../src/db/rows.js';

describe('toPullLookup', () => {
  const row = {
    id: 'pr-uuid',
    repoId: 'repo-uuid',
    number: 482,
    title: 'Add rate limiting',
    headSha: 'a1b2c3d4',
    status: 'needs_review',
  } as PullRow;

  it('maps a pull_requests row to the lookup DTO', () => {
    expect(toPullLookup(row, 'acme/payments-api', true)).toEqual({
      pr_id: 'pr-uuid',
      repo_id: 'repo-uuid',
      repo: 'acme/payments-api',
      number: 482,
      title: 'Add rate limiting',
      status: 'needs_review',
      head_sha: 'a1b2c3d4',
      refreshed: true,
    });
  });

  it('carries the refreshed flag through', () => {
    expect(toPullLookup(row, 'acme/x', false).refreshed).toBe(false);
  });
});
