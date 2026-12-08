import type { CSSProperties } from "react";

export const s = {
  list: { margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent-text)", textDecoration: "none" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
} as const;
