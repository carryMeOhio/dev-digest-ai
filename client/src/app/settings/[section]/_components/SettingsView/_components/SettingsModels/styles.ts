import type { CSSProperties } from "react";

/** Co-located styles for SettingsModels (per-feature model picker). */
export const s = {
  wrap: { maxWidth: 640 } satisfies CSSProperties,
  row: { marginBottom: 18 } satisfies CSSProperties,
  defaultTag: {
    marginLeft: 8,
    fontSize: 12,
    fontWeight: 500,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  toggleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 18,
    cursor: "pointer",
  } satisfies CSSProperties,
  toggleTitle: { display: "block", fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  toggleHint: {
    display: "block",
    marginTop: 2,
    fontSize: 12,
    color: "var(--text-muted)",
    lineHeight: 1.45,
  } satisfies CSSProperties,
  numberInput: {
    width: 140,
    padding: "7px 10px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 13,
  } satisfies CSSProperties,
  inlineError: { marginTop: 6, fontSize: 12, color: "var(--danger, #e5484d)" } satisfies CSSProperties,
  note: {
    display: "flex",
    gap: 10,
    marginTop: 8,
    padding: "12px 16px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 13,
    color: "var(--text-muted)",
    lineHeight: 1.5,
  } satisfies CSSProperties,
  noteIcon: { flexShrink: 0, marginTop: 1 } satisfies CSSProperties,
} as const;
