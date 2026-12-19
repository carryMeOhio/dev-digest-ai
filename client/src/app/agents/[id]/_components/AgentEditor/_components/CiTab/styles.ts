import type { CSSProperties } from "react";

/** Co-located styles for the agent editor's CI tab. */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 16, maxWidth: 960 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 17, fontWeight: 700, letterSpacing: "-0.01em" } satisfies CSSProperties,
  h3: { fontSize: 14, fontWeight: 700 } satisfies CSSProperties,
  sub: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 14px",
    border: "1px solid var(--border)",
    borderRadius: 10,
    flexWrap: "wrap",
  } satisfies CSSProperties,
  repo: { fontWeight: 600, fontSize: 13.5 } satisfies CSSProperties,
  status: { fontSize: 13, color: "var(--text-secondary)", flex: 1 } satisfies CSSProperties,
  version: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  addRow: {
    padding: "10px 14px",
    border: "1px dashed var(--border-strong)",
    borderRadius: 10,
    background: "transparent",
    color: "var(--text-secondary)",
    fontSize: 13,
    cursor: "pointer",
    textAlign: "left",
  } satisfies CSSProperties,
  radios: { display: "flex", gap: 16, flexWrap: "wrap", border: "none", padding: 0, margin: 0 } satisfies CSSProperties,
  radio: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
