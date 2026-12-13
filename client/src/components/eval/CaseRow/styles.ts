import type { CSSProperties } from "react";
import type { CaseState } from "../helpers";

const STATE_COLOR: Record<CaseState, string> = {
  draft: "var(--text-muted)",
  never_run: "var(--text-muted)",
  passed: "var(--ok)",
  failed: "var(--crit)",
};

export const s = {
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 14px",
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  main: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  name: { fontSize: 14, fontWeight: 600, wordBreak: "break-word" } satisfies CSSProperties,
  kind: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  state: (st: CaseState): CSSProperties => ({ fontSize: 12, fontWeight: 600, color: STATE_COLOR[st] }),
  meta: { fontSize: 12, color: "var(--text-secondary)", marginTop: 4 } satisfies CSSProperties,
  failure: { fontSize: 12, color: "var(--crit)", marginTop: 4, wordBreak: "break-word" } satisfies CSSProperties,
  actions: { display: "flex", gap: 6, flexShrink: 0 } satisfies CSSProperties,
} as const;
