import type { IconName } from "@devdigest/ui";
import type { IntentRiskKind, RiskSeverity } from "@devdigest/shared";

export const KIND_ICON: Record<IntentRiskKind, IconName> = {
  auth: "Lock",
  dependency: "Layers",
  perf: "Gauge",
  data: "Database",
  security: "Shield",
  other: "AlertTriangle",
};

export const SEVERITY_TONE: Record<RiskSeverity, { color: string; bg: string }> = {
  high: { color: "var(--crit)", bg: "var(--bg-hover)" },
  medium: { color: "var(--warn)", bg: "var(--bg-hover)" },
  low: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
};
