"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";

export type RunStatusValue = "running" | "completed" | "failed" | "pass" | "fail" | "error";

const ICON = {
  running: Icon.RefreshCw,
  completed: Icon.CheckCircle,
  pass: Icon.CheckCircle,
  failed: Icon.XCircle,
  fail: Icon.XCircle,
  error: Icon.AlertTriangle,
} as const;

const COLOR = {
  running: "var(--text-muted)",
  completed: "var(--ok)",
  pass: "var(--ok)",
  failed: "var(--crit)",
  fail: "var(--crit)",
  error: "var(--crit)",
} as const;

/** Icon plus text label, so state is never conveyed by color alone. */
export function RunStatus({ status }: { status: RunStatusValue }) {
  const t = useTranslations("eval");
  const I = ICON[status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: COLOR[status], fontSize: 13, fontWeight: 600 }}>
      <I size={14} aria-hidden />
      {t(`status.${status}`)}
    </span>
  );
}
