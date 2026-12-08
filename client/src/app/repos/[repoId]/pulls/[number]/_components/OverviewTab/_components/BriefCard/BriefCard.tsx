"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, IconBtn, SectionLabel, Skeleton } from "@devdigest/ui";
import { useGenerateBrief, usePrBrief } from "@/lib/hooks/brief";
import { usePrIntent } from "@/lib/hooks/intent";
import { usePrReviews } from "@/lib/hooks/reviews";
import { useSetSearchParams } from "@/lib/search-params";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { IntentCard } from "../IntentCard";
import { BriefHeader } from "./_components/BriefHeader";
import { ReviewFocusList } from "./_components/ReviewFocusList";
import { RiskAreaList } from "./_components/RiskAreaRow";
import { focusUpdates, latestCompletedReview } from "./helpers";
import { s } from "./styles";

interface BriefCardProps {
  prId: string | null | undefined;
  repoId: string | null | undefined;
  repoFullName: string | null | undefined;
  headSha: string | null | undefined;
}

/** The PR Overview "PR Brief": on-demand summary, intent, risk areas, blast radius, review focus. */
export function BriefCard({ prId, repoId, repoFullName, headSha }: BriefCardProps) {
  const t = useTranslations("brief");
  const brief = usePrBrief(prId);
  const generate = useGenerateBrief(prId);
  const { data: reviews } = usePrReviews(prId);
  const { data: intent } = usePrIntent(prId);
  const setParams = useSetSearchParams();
  const search = useSearchParams().toString();

  const rec = brief.data ?? null;
  const pending = generate.isPending;
  const failure =
    generate.data?.status === "failed"
      ? (generate.data.error ?? t("card.failed"))
      : generate.isError
        ? generate.error.message
        : null;
  const showIntent = intent?.status === "ready" && intent.intent.trim() !== "";
  const review = latestCompletedReview(reviews);

  const onGenerate = () => generate.mutate();
  const onOpen = (file: string, line: number | null) => setParams(focusUpdates(file, line));

  const right = (
    <div style={s.headerRight}>
      {rec?.stale && <span style={s.stale}>{t("card.outdated")}</span>}
      {rec && <IconBtn icon="RefreshCw" label={pending ? t("card.generating") : t("card.refresh")} onClick={onGenerate} disabled={pending} />}
    </div>
  );

  let body: React.ReactNode;
  if (brief.isLoading) {
    body = (
      <div data-testid="brief-skeleton">
        <Skeleton height={20} width="80%" />
        <Skeleton height={60} />
      </div>
    );
  } else if (brief.isError && !rec) {
    body = (
      <div style={s.row}>
        <p style={s.error}>{t("card.loadFailed")}</p>
        <Button onClick={() => brief.refetch()}>{t("card.reload")}</Button>
      </div>
    );
  } else if (!rec) {
    body = (
      <>
        {failure && <p style={s.error}>{`${t("card.failed")}: ${failure}`}</p>}
        <div style={s.row}>
          {!failure && <p style={s.muted}>{t("card.emptyHint")}</p>}
          <Button
            kind="primary"
            onClick={onGenerate}
            disabled={pending}
            loading={pending}
            aria-busy={pending || undefined}
          >
            {pending ? t("card.generating") : failure ? t("card.retry") : t("card.generate")}
          </Button>
        </div>
      </>
    );
  } else {
    body = (
      <div style={s.body(pending)}>
        {pending && (
          <span role="status" aria-busy="true">
            {t("card.generating")}
          </span>
        )}
        {failure && (
          <div style={s.row}>
            <p style={s.error}>{`${t("card.failed")}: ${failure}`}</p>
            <Button onClick={onGenerate} disabled={pending}>
              {t("card.retry")}
            </Button>
          </div>
        )}
        <BriefHeader brief={rec} review={review} />
        {showIntent && <IntentCard prId={prId} hideRiskChips />}
        <section style={s.section} aria-label={t("risks.title")}>
          <SectionLabel icon="AlertTriangle">{t("risks.title")}</SectionLabel>
          <RiskAreaList risks={rec.risk_areas} search={search} onOpen={onOpen} />
        </section>
        <BlastRadiusCard prId={prId} repoId={repoId} repoFullName={repoFullName} headSha={headSha} />
        <section style={s.section} aria-label={t("focus.title")}>
          <SectionLabel icon="Eye" right={<Badge>{rec.review_focus.length}</Badge>}>
            {t("focus.title")}
          </SectionLabel>
          <ReviewFocusList items={rec.review_focus} search={search} onOpen={onOpen} />
        </section>
      </div>
    );
  }

  return (
    <section aria-label={t("card.title")}>
      <SectionLabel icon="Sparkles" right={right}>
        {t("card.title")}
      </SectionLabel>
      <div style={s.card}>{body}</div>
    </section>
  );
}
