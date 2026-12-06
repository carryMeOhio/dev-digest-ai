import type { CSSProperties } from "react";

export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 20,
  } satisfies CSSProperties,
  headerRight: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  stale: { fontSize: 12, color: "var(--warn)" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)", margin: 0 } satisfies CSSProperties,
  row: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  body: (busy: boolean): CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    gap: 20,
    opacity: busy ? 0.55 : 1,
  }),
  section: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 420px), 1fr))",
    gap: 20,
    alignItems: "start",
  } satisfies CSSProperties,
} as const;
