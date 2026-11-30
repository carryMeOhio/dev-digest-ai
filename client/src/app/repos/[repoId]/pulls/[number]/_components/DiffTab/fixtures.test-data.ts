import type { FindingRecord, PrFile, Severity } from "@devdigest/shared";

export function mkFinding(over: Partial<FindingRecord> & { id: string }): FindingRecord {
  return {
    severity: "WARNING" as Severity,
    category: "bug",
    title: `Finding ${over.id}`,
    file: "src/a.ts",
    start_line: 12,
    end_line: 12,
    rationale: "Rationale.",
    suggestion: null,
    confidence: 0.9,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

/** New-side lines: 10,11 ctx · 12,13 add · (old 12 del) · 14 ctx. */
export const PATCH = [
  "@@ -10,4 +10,5 @@",
  " ctx ten",
  " ctx eleven",
  "-removed twelve",
  "+added twelve",
  "+added thirteen",
  " ctx fourteen",
].join("\n");

export const mkFile = (path: string, patch: string | null = PATCH): PrFile => ({
  path,
  additions: 2,
  deletions: 1,
  patch,
});
