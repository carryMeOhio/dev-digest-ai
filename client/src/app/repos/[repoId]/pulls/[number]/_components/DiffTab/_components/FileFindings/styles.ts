import type { CSSProperties } from "react";

export const s = {
  wrap: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: "0 14px 10px",
  } satisfies CSSProperties,
  summary: { fontSize: 13, color: "var(--text-secondary)", lineHeight: "19px" } satisfies CSSProperties,
  summaryLabel: { fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  title: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
} as const;
