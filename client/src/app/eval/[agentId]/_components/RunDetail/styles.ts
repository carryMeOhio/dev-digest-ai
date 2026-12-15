import type { CSSProperties } from "react";

/** Co-located styles for RunDetail. */
export const s = {
  wrap: { border: "1px solid var(--border)", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, flex: 1 } satisfies CSSProperties,
  item: { display: "flex", flexDirection: "column", gap: 4, padding: "8px 0", borderTop: "1px solid var(--border)", fontSize: 13 } satisfies CSSProperties,
  line: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  name: { fontWeight: 600 } satisfies CSSProperties,
  muted: { color: "var(--text-secondary)", fontSize: 12 } satisfies CSSProperties,
} as const;
