import type { CSSProperties } from "react";

/** Co-located styles for ConfigureRunView. */
export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 900, margin: "0 auto" } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", marginTop: 4, marginBottom: 20 } satisfies CSSProperties,
  step: { marginBottom: 22 } satisfies CSSProperties,
  stepLabel: {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-muted)",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    marginBottom: 8,
  } satisfies CSSProperties,
  select: {
    width: "100%",
    padding: "8px 10px",
    fontSize: 13.5,
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  placeholder: { fontSize: 13.5, color: "var(--text-muted)" } satisfies CSSProperties,
  agentsHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" } satisfies CSSProperties,
  estimate: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--danger, #d33)", marginTop: 10 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent, #5b8def)", textDecoration: "underline" } satisfies CSSProperties,
  latest: { marginTop: 14 } satisfies CSSProperties,
  estimatesError: { display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--text-muted)", marginBottom: 8 } satisfies CSSProperties,
} as const;
