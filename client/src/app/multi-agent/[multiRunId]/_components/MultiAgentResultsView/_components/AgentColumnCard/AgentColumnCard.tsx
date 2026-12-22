/* One agent column: header (name, status, score, duration, cost), findings
   (severity-sorted), footer (trace + count). All LLM text is plain text. */
"use client";

import { useTranslations } from "next-intl";
import { Button, Icon, SeverityBadge, type Severity } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { formatCost, formatEstimateSeconds, formatFindingLocation } from "@/lib/format";
import { elapsedSeconds, isActiveStatus, sortColumnFindings } from "../../helpers";
import { s } from "../../styles";

const STATUS_ICON = {
  queued: Icon.Clock,
  running: Icon.RefreshCw,
  failed: Icon.XCircle,
  cancelled: Icon.X,
  done: Icon.Check,
} as const;

export function AgentColumnCard({
  col,
  liveMessage,
  now,
  onOpenFinding,
  onOpenTrace,
  onCancel,
}: {
  col: AgentColumn;
  liveMessage?: string;
  now: number;
  onOpenFinding: (col: AgentColumn, findingId: string) => void;
  onOpenTrace: (runId: string, opener: HTMLElement | null) => void;
  onCancel: (runId: string) => void;
}) {
  const t = useTranslations("runs");
  const StatusIcon = STATUS_ICON[col.status];
  const findings = sortColumnFindings(col.findings);
  const active = isActiveStatus(col.status);
  const statusText = col.status === "done" ? (col.score != null ? String(col.score) : "") : t(`page.column.${col.status}`);

  return (
    <section style={s.column} aria-label={col.agent_name}>
      <div style={s.columnHead}>
        <div style={s.columnName}>{col.agent_name}</div>
        <div style={s.statusRow}>
          <StatusIcon size={14} />
          <span>{statusText}</span>
          {col.status === "running" && <span className="tnum">{elapsedSeconds(col.started_at, now)}s</span>}
        </div>
        {col.status === "done" && (
          <div style={s.statsRow}>
            <span>{formatEstimateSeconds(col.duration_ms)}</span>
            <span>{formatCost(col.cost_usd)}</span>
          </div>
        )}
        {col.status === "running" && liveMessage && <div style={s.liveMsg}>{liveMessage}</div>}
        {col.status === "failed" && col.error && <div style={s.errorText}>{col.error}</div>}
      </div>

      {col.status === "done" && findings.length === 0 && (
        <div style={s.muted}>{t("page.column.noFindings")}</div>
      )}
      {findings.length > 0 && (
        <div style={s.findingList}>
          {findings.map((f) => (
            <button key={f.id} type="button" style={s.findingBtn} onClick={() => onOpenFinding(col, f.id)}>
              <SeverityBadge severity={f.severity as Severity} compact />
              <span style={s.findingTitle}>{f.title}</span>
              <span style={s.findingLoc}>{formatFindingLocation(f)}</span>
            </button>
          ))}
        </div>
      )}

      <div style={s.columnFoot}>
        <Button
          kind="ghost"
          size="sm"
          onClick={(e) => onOpenTrace(col.run_id, e.currentTarget)}
        >
          {t("page.column.viewTrace", { agent: col.agent_name })}
        </Button>
        {active && (
          <Button kind="ghost" size="sm" onClick={() => onCancel(col.run_id)}>
            {t("page.column.cancel")}
          </Button>
        )}
        <span style={s.count}>{t("page.column.findingsCount", { count: col.findings.length })}</span>
      </div>
    </section>
  );
}
