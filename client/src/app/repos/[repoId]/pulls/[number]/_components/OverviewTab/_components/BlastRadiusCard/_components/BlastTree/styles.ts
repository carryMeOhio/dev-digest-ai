import type { CSSProperties } from "react";

export const s = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    border: "1px solid var(--border)",
    borderRadius: 6,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  rowHead: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    background: "none",
    border: "none",
    cursor: "pointer",
    textAlign: "left",
    color: "var(--text-primary)",
    fontSize: 13,
  } satisfies CSSProperties,
  symbol: { fontWeight: 600 } satisfies CSSProperties,
  file: { fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" } satisfies CSSProperties,
  count: { marginLeft: "auto", fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  body: { padding: "4px 12px 12px 32px", display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  callers: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  caller: { display: "flex", gap: 8, alignItems: "baseline", fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  callerName: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  chips: { display: "flex", flexWrap: "wrap", gap: 6 } satisfies CSSProperties,
} as const;

export const ENDPOINT_TONE = { color: "var(--accent-text)", bg: "var(--accent-bg)" } as const;
export const CRON_TONE = { color: "var(--warn)", bg: "var(--warn-bg)" } as const;
