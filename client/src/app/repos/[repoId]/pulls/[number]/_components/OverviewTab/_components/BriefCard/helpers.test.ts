import { describe, it, expect } from "vitest";
import type { ReviewRecord } from "@devdigest/shared";
import { fileRef, focusHref, formatBriefMeta, formatTokenCount, latestCompletedReview } from "./helpers";

const finding = (severity: string, dismissed_at: string | null = null) =>
  ({ severity, dismissed_at }) as unknown as ReviewRecord["findings"][number];

const review = (over: Partial<ReviewRecord>): ReviewRecord =>
  ({
    id: "r",
    kind: "review",
    verdict: "approve",
    score: 90,
    created_at: "2026-01-01T00:00:00Z",
    findings: [],
    ...over,
  }) as ReviewRecord;

describe("formatBriefMeta (AC-33)", () => {
  it("formats cost to 3 decimals and tokens with an uppercase K from 1,000", () => {
    expect(formatBriefMeta(0.014, 8200, 1300)).toBe("$0.014 · 8.2K→1.3K");
    expect(formatBriefMeta(0.5, 950, 120)).toBe("$0.500 · 950→120");
    expect(formatTokenCount(999)).toBe("999");
    expect(formatTokenCount(1000)).toBe("1.0K");
  });
  it("omits missing parts", () => {
    expect(formatBriefMeta(null, 8200, 1300)).toBe("8.2K→1.3K");
    expect(formatBriefMeta(0.014, null, null)).toBe("$0.014");
    expect(formatBriefMeta(null, null, null)).toBe("");
  });
});

describe("latestCompletedReview (AC-34, AC-35)", () => {
  it("is null with no reviews or only summaries / verdict-less rows", () => {
    expect(latestCompletedReview(undefined)).toBeNull();
    expect(latestCompletedReview([])).toBeNull();
    expect(latestCompletedReview([review({ kind: "summary" }), review({ verdict: null })])).toBeNull();
  });
  it("picks the newest by created_at and counts non-dismissed CRITICAL as blockers", () => {
    const out = latestCompletedReview([
      review({ id: "old", verdict: "approve", created_at: "2026-01-01T00:00:00Z" }),
      review({
        id: "new",
        verdict: "request_changes",
        score: 61,
        created_at: "2026-02-01T00:00:00Z",
        findings: [finding("CRITICAL"), finding("CRITICAL", "2026-02-02"), finding("MAJOR")],
      }),
      review({ id: "mid", created_at: "2026-01-15T00:00:00Z" }),
    ]);
    expect(out).toEqual({ verdict: "request_changes", score: 61, findingsCount: 3, blockers: 1 });
  });
});

describe("fileRef / focusHref (EC-12)", () => {
  it("formats path with and without line", () => {
    expect(fileRef("a.ts", 12)).toBe("a.ts:12");
    expect(fileRef("a.ts", null)).toBe("a.ts");
  });
  it("builds a tab=diff link, keeps other params and encodes special characters", () => {
    const href = focusHref("order=original", "src/a b#c?.ts", 7);
    const sp = new URLSearchParams(href.slice(1));
    expect(sp.get("tab")).toBe("diff");
    expect(sp.get("file")).toBe("src/a b#c?.ts");
    expect(sp.get("line")).toBe("7");
    expect(sp.get("order")).toBe("original");
    expect(href).not.toContain("#");
  });
  it("drops line when null", () => {
    expect(focusHref("line=3", "a.ts", null)).not.toContain("line=");
  });
});
