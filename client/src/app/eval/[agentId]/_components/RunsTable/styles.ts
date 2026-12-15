import type { CSSProperties } from "react";

/** Co-located styles for RunsTable. */
export const s = {
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "8px 10px",
    color: "var(--text-muted)",
    fontWeight: 600,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  td: { padding: "8px 10px", borderBottom: "1px solid var(--border)", verticalAlign: "top" } satisfies CSSProperties,
  row: { cursor: "pointer" } satisfies CSSProperties,
  expandBtn: {
    background: "transparent",
    border: "none",
    color: "var(--text-secondary)",
    cursor: "pointer",
    fontSize: 13,
    padding: 2,
  } satisfies CSSProperties,
  extra: { fontSize: 12, color: "var(--text-secondary)", display: "flex", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  hidden: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;
