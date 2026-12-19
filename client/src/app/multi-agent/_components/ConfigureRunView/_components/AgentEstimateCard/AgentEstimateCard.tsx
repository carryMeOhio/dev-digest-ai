/* One selectable agent on the Configure run page: checkbox (name + estimate),
   estimate line and the agent's last summary on this PR (plain text). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@devdigest/ui";
import type { AgentRunEstimate } from "@devdigest/shared";
import { formatCost, formatEstimateSeconds } from "@/lib/format";

const card: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "10px 12px",
  background: "var(--bg-surface)",
};
const meta: React.CSSProperties = { fontSize: 12.5, color: "var(--text-muted)", marginTop: 6, marginLeft: 28 };
const summary: React.CSSProperties = { fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4, marginLeft: 28 };

export function AgentEstimateCard({
  name,
  checked,
  estimate,
  onChange,
}: {
  name: string;
  checked: boolean;
  estimate: AgentRunEstimate | undefined;
  onChange: (v: boolean) => void;
}) {
  const t = useTranslations("runs");
  const hasEstimate = !!estimate && estimate.sample_size > 0 && estimate.mean_duration_ms != null;
  const line = hasEstimate
    ? `${formatEstimateSeconds(estimate.mean_duration_ms)} · ${formatCost(estimate.mean_cost_usd)}`
    : t("page.noEstimate");
  return (
    <div style={card}>
      <Checkbox checked={checked} onChange={onChange} label={`${name} · ${line}`} />
      <div style={meta}>{line}</div>
      {estimate?.last_summary && <div style={summary}>{estimate.last_summary}</div>}
    </div>
  );
}
