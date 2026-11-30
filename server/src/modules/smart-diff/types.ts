import type { PullRow } from '../../db/rows.js';

export interface SmartDiffFileInput {
  path: string;
  additions: number;
  deletions: number;
}

/** An open (non-dismissed) finding's anchor line within a file. */
export interface FindingAnchor {
  file: string;
  endLine: number;
}

export interface BuildSmartDiffInput {
  files: SmartDiffFileInput[];
  anchors: FindingAnchor[];
  /** path -> rank percentile (missing = 0). */
  percentiles: Map<string, number>;
}

export interface SmartDiffStore {
  getPull(workspaceId: string, prId: string): Promise<PullRow | undefined>;
  listFiles(prId: string): Promise<SmartDiffFileInput[]>;
  listOpenFindingAnchors(prId: string): Promise<FindingAnchor[]>;
}
