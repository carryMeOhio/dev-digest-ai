import type { PullLookup } from '@devdigest/shared';
import type { PullRow } from '../../db/rows.js';

/** Map a `pull_requests` row to the lookup DTO. `status` is a plain text column, validated by the response schema. */
export function toPullLookup(row: PullRow, repoFullName: string, refreshed: boolean): PullLookup {
  return {
    pr_id: row.id,
    repo_id: row.repoId,
    repo: repoFullName,
    number: row.number,
    title: row.title,
    status: row.status as PullLookup['status'],
    head_sha: row.headSha,
    refreshed,
  };
}
