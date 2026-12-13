import type { CSSProperties } from "react";

/** Co-located styles for AgentEvalView. */
export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 1100, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  picker: { width: 240 } satisfies CSSProperties,
  windowSel: { width: 130 } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" } satisfies CSSProperties,
  banner: {
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--crit)",
    color: "var(--crit)",
    fontSize: 13,
    fontWeight: 600,
  } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  legend: { display: "flex", gap: 14, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
