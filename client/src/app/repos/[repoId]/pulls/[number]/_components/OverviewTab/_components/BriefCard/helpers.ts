import type { ReviewRecord, Verdict } from "@devdigest/shared";
import { withSearchParams } from "@/lib/search-params";

export function formatTokenCount(n: number): string {
  return n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}K`;
}

/** "$0.014 · 8.2K→1.3K"; null cost drops the price, null tokens drop the token part. */
export function formatBriefMeta(
  cost: number | null,
  tokensIn: number | null,
  tokensOut: number | null,
): string {
  const parts: string[] = [];
  if (cost != null) parts.push(`$${cost.toFixed(3)}`);
  if (tokensIn != null && tokensOut != null) {
    parts.push(`${formatTokenCount(tokensIn)}→${formatTokenCount(tokensOut)}`);
  }
  return parts.join(" · ");
}

export interface LatestReview {
  verdict: Verdict;
  score: number | null;
  findingsCount: number;
  blockers: number;
}

/** Newest review (by created_at) of kind "review" that has a verdict. */
export function latestCompletedReview(reviews: ReviewRecord[] | null | undefined): LatestReview | null {
  const done = (reviews ?? []).filter((r) => r.kind === "review" && r.verdict != null);
  if (done.length === 0) return null;
  const latest = done.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
  return {
    verdict: latest.verdict as Verdict,
    score: latest.score,
    findingsCount: latest.findings.length,
    blockers: latest.findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length,
  };
}

/** "path:line" or "path" when there is no line. */
export function fileRef(file: string, line: number | null): string {
  return line != null ? `${file}:${line}` : file;
}

/** The query-string update that opens Files changed on a file (and line). */
export function focusUpdates(file: string, line: number | null): Record<string, string | null> {
  return { tab: "diff", file, line: line != null ? String(line) : null };
}

/** Href for a deep link to Files changed; the click handler replaces it with a soft navigation. */
export function focusHref(search: string, file: string, line: number | null): string {
  return `?${withSearchParams(search, focusUpdates(file, line))}`;
}
