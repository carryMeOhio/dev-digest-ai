import type { FindingRecord, PrFile, SmartDiffRole } from "@devdigest/shared";

export type DiffOrder = "smart" | "original";

/** Findings of one file split by whether they land on a rendered line. */
export interface AnchoredFindings {
  /** Keyed by new-side line number. */
  byLine: Map<number, FindingRecord[]>;
  /** Not on a changed/context line of the patch (or the file has no patch). */
  unanchored: FindingRecord[];
}

/** A role group resolved against the PR's real files. */
export interface FileGroup {
  role: SmartDiffRole;
  files: PrFile[];
}
