import type { CSSProperties } from "react";

export const s = {
  wrap: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    fontSize: 12,
    fontWeight: 600,
    color: "var(--crit)",
    flexShrink: 0,
  } satisfies CSSProperties,
} as const;
