"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { SectionLabel, Button, SEV } from "@devdigest/ui";
import { DiffViewer, type DiffAnnotations, type DiffCommentApi } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment } from "@/lib/hooks/reviews";
import { useSetSearchParam } from "@/lib/search-params";
import { notify } from "@/lib/toast";
import type { FindingRecord, PrFile } from "@devdigest/shared";
import { ORDER_PARAM, ORIGINAL_ORDER } from "./constants";
import {
  fileHasOpenFindings,
  isOpenFinding,
  lineSeverity,
  parseOrder,
  resolveDeepLink,
} from "./helpers";
import type { DiffOrder } from "./types";
import { useDiffTabData } from "./useDiffTabData";
import { FileFindings } from "./_components/FileFindings";
import { FindingsDot } from "./_components/FindingsDot";
import { InlineFindings } from "./_components/InlineFindings";
import { OrderToggle } from "./_components/OrderToggle";
import { SeverityPill } from "./_components/SeverityPill";
import { SmartDiffGroups } from "./_components/SmartDiffGroups";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  additions: number;
  deletions: number;
  /** Every finding across the PR's runs (dismissed ones still render inline). */
  findings: FindingRecord[];
  repoFullName?: string | null;
  headSha?: string | null;
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
}

export function DiffTab({
  prId,
  filesCount,
  files,
  additions,
  deletions,
  findings,
  repoFullName,
  headSha,
  canComment,
}: DiffTabProps) {
  const t = useTranslations("prReview");
  const tb = useTranslations("brief");
  const search = useSearchParams();
  const setParam = useSetSearchParam();
  const order = parseOrder(search.get(ORDER_PARAM));
  const setOrder = (next: DiffOrder) =>
    setParam(ORDER_PARAM, next === "original" ? ORIGINAL_ORDER : null);

  const fileParam = search.get("file");
  const { target: focus, missing } = React.useMemo(
    () => resolveDeepLink(files, fileParam, search.get("line")),
    [files, fileParam, search],
  );
  const [dismissedFile, setDismissedFile] = React.useState<string | null>(null);
  const showNotice = missing && dismissedFile !== fileParam;

  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const data = useDiffTabData(prId, files, findings);
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);

  // Findings are shown by default — toggle to declutter the diff.
  const [showFindings, setShowFindings] = React.useState(true);

  const commentCount = comments?.length ?? 0;
  const openFindingCount = React.useMemo(() => findings.filter(isOpenFinding).length, [findings]);

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };

  const { byFile, anchors, smartByPath } = data;
  const annotations = React.useMemo<DiffAnnotations>(
    () => ({
      fileHeaderAdornment: (path) => {
        if (!showFindings) return null;
        const fs = byFile.get(path);
        if (!fileHasOpenFindings(fs)) return null;
        const open = fs!.filter(isOpenFinding).length;
        return <FindingsDot count={open} label={t("smartDiff.fileHasFindings", { count: open })} />;
      },
      fileTop: (path) => (
        <FileFindings
          summary={smartByPath.get(path)?.pseudocode_summary}
          unanchored={showFindings ? (anchors.get(path)?.unanchored ?? []) : []}
          prId={prId}
          repoFullName={repoFullName}
          headSha={headSha}
        />
      ),
      lineDecoration: (path, ln) => {
        if (!showFindings) return null;
        if (ln.kind === "del" || ln.newNo == null) return null;
        const sev = lineSeverity(anchors.get(path)?.byLine.get(ln.newNo) ?? []);
        return sev ? { accent: SEV[sev].c, trailing: <SeverityPill severity={sev} /> } : null;
      },
      lineAnnotations: (path, ln) => {
        if (!showFindings) return null;
        if (ln.kind === "del" || ln.newNo == null) return null;
        const here = anchors.get(path)?.byLine.get(ln.newNo);
        return here && here.length > 0 ? (
          <InlineFindings
            findings={here}
            prId={prId}
            repoFullName={repoFullName}
            headSha={headSha}
          />
        ) : null;
      },
    }),
    [byFile, anchors, smartByPath, prId, repoFullName, headSha, t, showFindings],
  );

  const showSmart = order === "smart" && data.smartReady;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={s.actions}>
            <OrderToggle
              order={order}
              onChange={setOrder}
              disabled={data.smartPending || data.smartError}
            />
            {openFindingCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showFindings ? "EyeOff" : "Eye"}
                aria-pressed={!showFindings}
                onClick={() => setShowFindings((v) => !v)}
              >
                {showFindings ? t("smartDiff.hideFindings") : t("smartDiff.showFindings")} (
                {openFindingCount})
              </Button>
            )}
            {commentCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {showComments ? "Hide comments" : "Show comments"} ({commentCount})
              </Button>
            )}
          </div>
        }
      >
        {t("smartDiff.reviewerOrderedDiff")} ·{" "}
        {t("smartDiff.summary", { files: filesCount, additions, deletions })}
      </SectionLabel>
      {showNotice && (
        <div role="status" style={s.notice}>
          <span>{tb("deepLink.notInPr")}</span>
          <Button kind="ghost" size="sm" onClick={() => setDismissedFile(fileParam)}>
            {tb("deepLink.dismiss")}
          </Button>
        </div>
      )}
      {showSmart ? (
        <SmartDiffGroups
          groups={data.groups}
          byFile={byFile}
          annotations={annotations}
          commenting={commenting}
          showFindings={showFindings}
          focus={focus}
        />
      ) : (
        <DiffViewer files={files} commenting={commenting} annotations={annotations} focus={focus} />
      )}
    </section>
  );
}
