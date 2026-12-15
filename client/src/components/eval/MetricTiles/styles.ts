import type { CSSProperties } from "react";

export const s = {
  row: { display: "flex", gap: 14, flexWrap: "wrap" } satisfies CSSProperties,
  tile: { flex: 1, minWidth: 160, display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  delta: (points: number): CSSProperties => ({
    fontSize: 12,
    fontWeight: 600,
    color: points > 0 ? "var(--ok)" : points < 0 ? "var(--crit)" : "var(--text-muted)",
  }),
} as const;
