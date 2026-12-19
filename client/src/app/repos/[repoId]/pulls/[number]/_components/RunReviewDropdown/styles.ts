import type { CSSProperties } from "react";

/** Co-located styles for RunReviewDropdown. */
export const s = {
  root: { position: "relative", display: "inline-block" } satisfies CSSProperties,
  popover: {
    position: "absolute",
    top: "calc(100% + 6px)",
    right: 0,
    zIndex: 50,
    padding: 10,
    borderRadius: 10,
    background: "var(--bg-elevated, var(--bg-surface))",
    border: "1px solid var(--border-strong)",
    boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  } satisfies CSSProperties,
  warning: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  headerRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 260, overflowY: "auto" } satisfies CSSProperties,
  footer: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--danger, #e5484d)" } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)" } satisfies CSSProperties,
} satisfies Record<string, CSSProperties>;
