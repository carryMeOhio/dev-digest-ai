"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, IconBtn, SectionLabel, Skeleton } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { usePrIntent, useRefreshIntent } from "@/lib/hooks/intent";
import { confidenceTone, sourceLabel } from "./helpers";
import { s } from "./styles";

function ScopeList({ items, kind }: { items: string[]; kind: "in" | "out" }) {
  const Mark = kind === "in" ? Icon.Check : Icon.X;
  return (
    <ul style={s.list}>
      {items.map((it) => (
        <li key={it} style={s.item}>
          <Mark size={13} style={kind === "in" ? s.itemIn : s.itemOut} />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

function IntentBody({ rec, hideRiskChips = false }: { rec: PrIntentRecord; hideRiskChips?: boolean }) {
  const t = useTranslations("brief.intent");
  const hasScope = rec.in_scope.length > 0 || rec.out_of_scope.length > 0;
  return (
    <>
      <p style={s.sentence}>&ldquo;{rec.intent}&rdquo;</p>

      {hasScope && (
        <div style={s.columns}>
          <div>
            <div style={s.colTitle}>{t("inScope")}</div>
            <ScopeList items={rec.in_scope} kind="in" />
          </div>
          <div>
            <div style={s.colTitle}>{t("outOfScope")}</div>
            <ScopeList items={rec.out_of_scope} kind="out" />
          </div>
        </div>
      )}

      {!hideRiskChips && rec.risk_areas.length > 0 && (
        <div>
          <div style={s.colTitle}>{t("riskAreas")}</div>
          <div style={s.chips}>
            {rec.risk_areas.map((r) => (
              <span key={r.label} style={s.chip}>
                {r.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {rec.sources.length > 0 && (
        <div style={s.sources}>
          <span>{t("sources")}:</span>
          {rec.sources.map((src, i) => (
            <React.Fragment key={`${src.kind}:${src.ref}`}>
              {i > 0 && <span aria-hidden>·</span>}
              <span
                style={src.fetched ? undefined : s.sourceUnfetched}
                title={src.fetched ? undefined : t("unfetched")}
              >
                {sourceLabel(src)}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}

      {rec.confidence === "low" && <div style={s.hint}>{t("lowHint")}</div>}
    </>
  );
}

/** The PR Overview "Intent" card: derived intent, scope, risks, sources, confidence. */
export function IntentCard({
  prId,
  hideRiskChips = false,
}: {
  prId: string | null | undefined;
  hideRiskChips?: boolean;
}) {
  const t = useTranslations("brief.intent");
  const { data: rec, isLoading } = usePrIntent(prId);
  const refresh = useRefreshIntent(prId);
  const onRefresh = () => refresh.mutate();

  const ready = rec && rec.status === "ready" && rec.intent.trim() !== "";
  const failed = rec?.status === "failed";
  const tone = rec ? confidenceTone(rec.confidence) : null;

  const right = (
    <div style={s.headerRight}>
      {ready && rec && tone && (
        <Badge color={tone.color} bg={tone.bg} dot>
          {t(`confidence.${rec.confidence}`)}
        </Badge>
      )}
      <IconBtn icon="RefreshCw" label={t("refresh")} onClick={onRefresh} disabled={refresh.isPending} />
    </div>
  );

  return (
    <section aria-label={t("title")}>
      <SectionLabel icon="Sparkles" right={right}>
        {t("title")}
      </SectionLabel>
      <div style={s.card}>
        {isLoading || refresh.isPending ? (
          <>
            <Skeleton height={20} width="80%" />
            <Skeleton height={60} />
          </>
        ) : failed ? (
          <div style={s.failedRow}>
            <p style={s.error}>{t("failed")}{rec?.error ? `: ${rec.error}` : ""}</p>
            <Button onClick={onRefresh} loading={refresh.isPending}>{t("retry")}</Button>
          </div>
        ) : ready && rec ? (
          <IntentBody rec={rec} hideRiskChips={hideRiskChips} />
        ) : (
          <p style={s.muted}>{t("empty")}</p>
        )}
        {refresh.isError && <p style={s.error}>{refresh.error.message}</p>}
      </div>
    </section>
  );
}
