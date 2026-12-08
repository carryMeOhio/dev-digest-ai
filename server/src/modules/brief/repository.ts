import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { PullRow } from '../../db/rows.js';
import type { BriefFileRow, BriefRow, BriefStore, BriefValues, RepoRow } from './types.js';

/** Brief data-access. Owns `pr_brief`; reads PR rows workspace-scoped. */
export class BriefRepository implements BriefStore {
  constructor(private db: Db) {}

  async getPull(workspaceId: string, prId: string): Promise<PullRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row;
  }

  async getRepo(repoId: string): Promise<RepoRow | undefined> {
    const [row] = await this.db.select().from(t.repos).where(eq(t.repos.id, repoId));
    return row;
  }

  async listFiles(prId: string): Promise<BriefFileRow[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
        patch: t.prFiles.patch,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
  }

  async get(prId: string): Promise<BriefRow | undefined> {
    const [row] = await this.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId));
    return row;
  }

  async upsert(prId: string, values: BriefValues): Promise<BriefRow> {
    const [row] = await this.db
      .insert(t.prBrief)
      .values({ prId, ...values })
      .onConflictDoUpdate({ target: t.prBrief.prId, set: values })
      .returning();
    return row!;
  }
}
