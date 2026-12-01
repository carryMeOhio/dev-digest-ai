import { and, eq } from 'drizzle-orm';
import type { PrMeta } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { PullRow } from '../../db/rows.js';

/** Minimal repo fields the lookup needs (read-only; avoids importing the repos module's internals). */
export type RepoRef = Pick<typeof t.repos.$inferSelect, 'id' | 'owner' | 'name' | 'fullName'>;

/**
 * Pulls data-access layer (lookup + GitHub upsert). The ONLY place in the
 * pulls module that builds new queries against `pull_requests`.
 * Every query is scoped by `workspaceId` (tenancy guard).
 *
 * Note: `GET /repos/:id/pulls` still carries its own inline Drizzle (pre-existing);
 * this repository intentionally covers only what the lookup route needs.
 */
export class PullsRepository {
  constructor(private db: Db) {}

  /** Resolve a workspace's repo by `owner/name`. Read-only reference lookup. */
  async findRepoByFullName(workspaceId: string, fullName: string): Promise<RepoRef | undefined> {
    const [row] = await this.db
      .select({
        id: t.repos.id,
        owner: t.repos.owner,
        name: t.repos.name,
        fullName: t.repos.fullName,
      })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, fullName)));
    return row;
  }

  async findByRepoAndNumber(
    workspaceId: string,
    repoId: string,
    number: number,
  ): Promise<PullRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(
        and(
          eq(t.pullRequests.workspaceId, workspaceId),
          eq(t.pullRequests.repoId, repoId),
          eq(t.pullRequests.number, number),
        ),
      );
    return row;
  }

  /** Insert-or-refresh one PR from GitHub metadata (unique on repo_id + number). */
  async upsertFromGitHub(workspaceId: string, repoId: string, pr: PrMeta): Promise<PullRow> {
    const [row] = await this.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: pr.number,
        title: pr.title,
        author: pr.author,
        branch: pr.branch,
        base: pr.base,
        headSha: pr.head_sha,
        additions: pr.additions,
        deletions: pr.deletions,
        filesCount: pr.files_count,
        status: pr.status,
        openedAt: pr.opened_at ? new Date(pr.opened_at) : null,
        updatedAt: pr.updated_at ? new Date(pr.updated_at) : null,
      })
      .onConflictDoUpdate({
        target: [t.pullRequests.repoId, t.pullRequests.number],
        set: {
          title: pr.title,
          headSha: pr.head_sha,
          status: pr.status,
          updatedAt: pr.updated_at ? new Date(pr.updated_at) : null,
        },
      })
      .returning();
    return row!;
  }
}
