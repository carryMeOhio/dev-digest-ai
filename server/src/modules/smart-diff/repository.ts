import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { PullRow } from '../../db/rows.js';
import type { FindingAnchor, SmartDiffFileInput, SmartDiffStore } from './types.js';

/** Smart-diff data access: reads `pr_files` and open findings for a PR. */
export class SmartDiffRepository implements SmartDiffStore {
  constructor(private db: Db) {}

  async getPull(workspaceId: string, prId: string): Promise<PullRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row;
  }

  async listFiles(prId: string): Promise<SmartDiffFileInput[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
  }

  async listOpenFindingAnchors(prId: string): Promise<FindingAnchor[]> {
    return this.db
      .select({ file: t.findings.file, endLine: t.findings.endLine })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .where(and(eq(t.reviews.prId, prId), isNull(t.findings.dismissedAt)));
  }
}
