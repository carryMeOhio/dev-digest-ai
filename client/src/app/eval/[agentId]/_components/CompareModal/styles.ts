import type { CSSProperties } from "react";

/** Co-located styles for CompareModal. */
export const s = {
  body: { padding: 24, display: "flex", flexDirection: "column", gap: 14 } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 8 } satisfies CSSProperties,
  warn: { padding: "8px 12px", borderRadius: 8, border: "1px solid var(--crit)", color: "var(--crit)", fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  td: { padding: "6px 8px", borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  h3: { fontSize: 14, fontWeight: 700 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  diff: { fontFamily: "var(--font-mono, monospace)", fontSize: 12, whiteSpace: "pre-wrap", maxHeight: 260, overflow: "auto", border: "1px solid var(--border)", borderRadius: 8, padding: 8 } satisfies CSSProperties,
  line: (op: "+" | "-" | " "): CSSProperties => ({
    color: op === "+" ? "var(--ok)" : op === "-" ? "var(--crit)" : "var(--text-secondary)",
  }),
} as const;
