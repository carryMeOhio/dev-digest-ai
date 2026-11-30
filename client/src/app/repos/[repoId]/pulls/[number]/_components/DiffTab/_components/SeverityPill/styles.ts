import type { CSSProperties } from "react";

export const s = {
  pill: (color: string, bg: string): CSSProperties => ({
    display: "inline-block",
    padding: "0 7px",
    borderRadius: 10,
    fontSize: 11,
    lineHeight: "16px",
    fontWeight: 600,
    color,
    background: bg,
    whiteSpace: "nowrap",
  }),
} as const;
