/* Orchestration for the Files changed tab: load the smart-diff grouping and
   derive (memoised) the per-file findings, anchors and role groups. */
"use client";

import React from "react";
import type { FindingRecord, PrFile } from "@devdigest/shared";
import { useSmartDiff } from "@/lib/hooks/pulls";
import { anchorFindings, findingsByFile, groupFiles, smartFileByPath } from "./helpers";

export function useDiffTabData(
  prId: string | null,
  files: PrFile[],
  findings: FindingRecord[],
) {
  const smart = useSmartDiff(prId);

  const byFile = React.useMemo(() => findingsByFile(findings), [findings]);
  const anchors = React.useMemo(
    () =>
      new Map(files.map((f) => [f.path, anchorFindings(f.patch, byFile.get(f.path) ?? [])] as const)),
    [files, byFile],
  );
  const smartByPath = React.useMemo(() => smartFileByPath(smart.data), [smart.data]);
  const groups = React.useMemo(
    () => (smart.data ? groupFiles(smart.data, files) : null),
    [smart.data, files],
  );

  return {
    /** Smart grouping is usable (loaded, non-empty). */
    smartReady: groups != null && groups.length > 0,
    smartPending: smart.isLoading,
    smartError: smart.isError,
    groups: groups ?? [],
    byFile,
    anchors,
    smartByPath,
  };
}
