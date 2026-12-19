/* Tabs-mode summary for one agent: score, summary, duration, cost, trace link. */
"use client";

import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { formatCost, formatEstimateSeconds } from "@/lib/format";
import { s } from "../../styles";

export function AgentSummaryCard({
  col,
  onOpenTrace,
}: {
  col: AgentColumn;
  onOpenTrace: (runId: string, opener: HTMLElement | null) => void;
}) {
  const t = useTranslations("runs");
  return (
    <div style={s.summaryCard}>
      <div style={s.statusRow}>
        <strong>{col.agent_name}</strong>
        {col.status === "done" ? (
          col.score != null && <span className="tnum">{col.score}</span>
        ) : (
          <span>{t(`page.column.${col.status}`)}</span>
        )}
      </div>
      {col.summary && <div style={s.summaryText}>{col.summary}</div>}
      {col.status === "failed" && col.error && <div style={s.errorText}>{col.error}</div>}
      <div style={s.statsRow}>
        <span>{formatEstimateSeconds(col.duration_ms)}</span>
        <span>{formatCost(col.cost_usd)}</span>
      </div>
      <div>
        <Button kind="ghost" size="sm" onClick={(e) => onOpenTrace(col.run_id, e.currentTarget)}>
          {t("page.column.viewTrace", { agent: col.agent_name })}
        </Button>
      </div>
    </div>
  );
}
