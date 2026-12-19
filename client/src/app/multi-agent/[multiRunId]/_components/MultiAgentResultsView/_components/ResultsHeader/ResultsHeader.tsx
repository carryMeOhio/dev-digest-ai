"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { MultiAgentRun } from "@devdigest/shared";
import { formatCost, formatEstimateSeconds } from "@/lib/format";
import { VIEWS } from "../../constants";
import { s } from "../../styles";

export function ResultsHeader({
  run,
  view,
  onView,
}: {
  run: MultiAgentRun;
  view: string;
  onView: (v: string) => void;
}) {
  const t = useTranslations("runs");
  return (
    <div style={s.header}>
      <Link href={`/multi-agent?pr=${run.pr_id}`} style={s.backLink}>
        {t("page.configureRun")}
      </Link>
      <div style={s.headerTop}>
        <h1 style={s.h1}>{t("page.title")}</h1>
        <div style={s.viewSwitch}>
          {VIEWS.map((v) => (
            <Button
              key={v}
              kind="secondary"
              size="sm"
              active={view === v}
              aria-pressed={view === v}
              onClick={() => onView(v)}
            >
              {t(`page.viewMode.${v}`)}
            </Button>
          ))}
        </div>
      </div>
      <div style={s.sub}>{t("page.selectedAgents", { count: run.agent_count })}</div>
      {run.pr_number != null && (
        <div style={s.sub}>
          {t("page.prItem", { number: run.pr_number, title: run.pr_title ?? "" })}
        </div>
      )}
      <div style={s.meta}>
        {t("page.meta", {
          count: run.agent_count,
          duration: formatEstimateSeconds(run.total_duration_ms),
          cost: formatCost(run.total_cost_usd),
        })}
      </div>
    </div>
  );
}
