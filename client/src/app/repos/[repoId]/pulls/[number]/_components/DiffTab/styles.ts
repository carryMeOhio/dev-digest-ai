import type { CSSProperties } from "react";

export const s = {
  actions: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
} as const;
