import type { PullRow } from '../../db/rows.js';
import type * as t from '../../db/schema.js';

export type BriefRow = typeof t.prBrief.$inferSelect;
export type BriefValues = Omit<typeof t.prBrief.$inferInsert, 'prId'>;
export type RepoRow = typeof t.repos.$inferSelect;

export interface BriefFileRow {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** Port: everything the brief service reads and writes. */
export interface BriefStore {
  getPull(workspaceId: string, prId: string): Promise<PullRow | undefined>;
  getRepo(repoId: string): Promise<RepoRow | undefined>;
  listFiles(prId: string): Promise<BriefFileRow[]>;
  get(prId: string): Promise<BriefRow | undefined>;
  upsert(prId: string, values: BriefValues): Promise<BriefRow>;
}
