import type { PullRow } from '../../db/rows.js';

/** Blast-radius data access port: the PR row and its changed file paths. */
export interface BlastStore {
  getPull(workspaceId: string, prId: string): Promise<PullRow | undefined>;
  /** Paths from `pr_files` (populated by `GET /pulls/:id`), sorted. */
  listChangedPaths(prId: string): Promise<string[]>;
}
