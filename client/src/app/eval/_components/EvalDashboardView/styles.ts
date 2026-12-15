import type { CSSProperties } from "react";

/** Co-located styles for EvalDashboardView. */
export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 1100, margin: "0 auto" } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", marginTop: 4, marginBottom: 20 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: "24px 0 10px" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "grid",
    gridTemplateColumns: "minmax(140px, 1.4fr) 1fr 1.4fr 100px 1.6fr",
    alignItems: "center",
    gap: 14,
    width: "100%",
    textAlign: "left",
    padding: "12px 14px",
    border: "1px solid var(--border)",
    borderRadius: 10,
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    cursor: "pointer",
    fontSize: 13,
  } satisfies CSSProperties,
  name: { fontWeight: 600, fontSize: 14 } satisfies CSSProperties,
  muted: { color: "var(--text-secondary)", fontSize: 12 } satisfies CSSProperties,
  spark: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "8px 10px",
    color: "var(--text-muted)",
    fontWeight: 600,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  td: { padding: "8px 10px", borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
} as const;
