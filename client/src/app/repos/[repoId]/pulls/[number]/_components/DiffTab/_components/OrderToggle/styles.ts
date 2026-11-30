import type { CSSProperties } from "react";

export const s = {
  group: { display: "inline-flex", alignItems: "center", gap: 4 } satisfies CSSProperties,
} as const;
