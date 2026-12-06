import type { CSSProperties } from "react";

/** Co-located styles for the agent editor's Context tab. */
export const s = {
  notice: {
    maxWidth: 860,
    padding: "14px 16px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 13,
    color: "var(--text-secondary)",
    lineHeight: 1.5,
  } satisfies CSSProperties,
} as const;
