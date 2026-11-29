import type { IntentConfidence, IntentSource } from "@devdigest/shared";

export interface ConfidenceTone {
  color: string;
  bg: string;
}

const TONES: Record<IntentConfidence, ConfidenceTone> = {
  high: { color: "var(--ok)", bg: "var(--ok-bg)" },
  medium: { color: "var(--warn)", bg: "var(--warn-bg)" },
  low: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
};

/** Badge colours per confidence level (green / amber / grey). */
export function confidenceTone(confidence: IntentConfidence): ConfidenceTone {
  return TONES[confidence];
}

/** Short display label for one source, e.g. `issue #471` or `docs/plans/x.md`. */
export function sourceLabel(source: IntentSource): string {
  switch (source.kind) {
    case "description":
      return "description";
    case "title":
      return "title";
    case "issue":
      return `issue ${source.ref}`;
    default:
      return source.ref;
  }
}
