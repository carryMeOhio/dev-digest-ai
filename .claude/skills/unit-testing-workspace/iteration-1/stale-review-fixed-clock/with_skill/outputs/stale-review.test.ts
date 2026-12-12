import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isReviewStale, STALE_AFTER_DAYS, type Review } from "./stale-review";

const NOW = "2026-01-15T12:00:00Z";
const DAY_MS = 24 * 60 * 60 * 1000;

function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    id: "review-1",
    createdAt: new Date("2026-01-01T12:00:00Z"),
    status: "open",
    ...overrides,
  };
}

describe("isReviewStale", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("treats an open review created exactly 7 days ago as stale", () => {
    const review = makeReview({ createdAt: new Date("2026-01-08T12:00:00Z") });
    // The threshold is inclusive: age of exactly 7 days counts as stale.
    expect(isReviewStale(review)).toBe(true);
  });

  it("treats an open review created 1 ms short of 7 days ago as not stale", () => {
    const review = makeReview({ createdAt: new Date("2026-01-08T12:00:00.001Z") });
    // Anything younger than 7 days is not stale.
    expect(isReviewStale(review)).toBe(false);
  });

  it("treats an open review older than 7 days as stale", () => {
    const review = makeReview({ createdAt: new Date("2026-01-01T12:00:00Z") });
    // A 14-day-old open review is well past the threshold.
    expect(isReviewStale(review)).toBe(true);
  });

  it("treats a freshly created open review as not stale", () => {
    const review = makeReview({ createdAt: new Date(NOW) });
    // A review created right now has age 0 and cannot be stale.
    expect(isReviewStale(review)).toBe(false);
  });

  it("never treats a merged review as stale, however old", () => {
    const review = makeReview({ status: "merged", createdAt: new Date("2025-01-01T00:00:00Z") });
    // Only open reviews can be stale.
    expect(isReviewStale(review)).toBe(false);
  });

  it("never treats a dismissed review as stale, however old", () => {
    const review = makeReview({ status: "dismissed", createdAt: new Date("2025-01-01T00:00:00Z") });
    // Only open reviews can be stale.
    expect(isReviewStale(review)).toBe(false);
  });

  it("becomes stale once the clock advances across the threshold", () => {
    const review = makeReview({ createdAt: new Date("2026-01-15T12:00:00Z") });
    // Not stale at creation time.
    expect(isReviewStale(review)).toBe(false);

    vi.advanceTimersByTime(STALE_AFTER_DAYS * DAY_MS - 1);
    // One ms before the 7-day mark it is still fresh.
    expect(isReviewStale(review)).toBe(false);

    vi.advanceTimersByTime(1);
    // At exactly 7 days it flips to stale.
    expect(isReviewStale(review)).toBe(true);
  });

  it("uses a 7 day staleness threshold", () => {
    // The documented contract is 7 days.
    expect(STALE_AFTER_DAYS).toBe(7);
  });
});
