/* FileFindings — top-of-file block: the optional "What this does" summary and
   findings that don't land on a changed line of the patch. */
import React from "react";
import { useTranslations } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import { InlineFindings } from "../InlineFindings";
import { s } from "./styles";

export function FileFindings({
  summary,
  unanchored,
  prId,
  repoFullName,
  headSha,
}: {
  summary?: string | null;
  unanchored: FindingRecord[];
  prId: string | null;
  repoFullName?: string | null;
  headSha?: string | null;
}) {
  const t = useTranslations("prReview");
  if (!summary && unanchored.length === 0) return null;
  return (
    <div style={s.wrap}>
      {summary && (
        <div style={s.summary}>
          <span style={s.summaryLabel}>{t("smartDiff.whatThisDoes")}</span> {summary}
        </div>
      )}
      {unanchored.length > 0 && (
        <>
          <div style={s.title}>{t("smartDiff.fileLevelFindings")}</div>
          <InlineFindings
            findings={unanchored}
            prId={prId}
            repoFullName={repoFullName}
            headSha={headSha}
          />
        </>
      )}
    </div>
  );
}
