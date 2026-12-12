import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isReviewStale, STALE_AFTER_DAYS, type Review } from "./stale-review";

const NOW = new Date("2025-01-15T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    id: "r1",
    createdAt: new Date(NOW.getTime() - 10 * DAY_MS),
    status: "open",
    ...overrides,
  };
}

describe("isReviewStale", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns false for a freshly created open review", () => {
    expect(isReviewStale(makeReview({ createdAt: NOW }))).toBe(false);
  });

  it("returns false for an open review just under the threshold", () => {
    const createdAt = new Date(NOW.getTime() - STALE_AFTER_DAYS * DAY_MS + 1);
    expect(isReviewStale(makeReview({ createdAt }))).toBe(false);
  });

  it("returns true for an open review exactly at the threshold", () => {
    const createdAt = new Date(NOW.getTime() - STALE_AFTER_DAYS * DAY_MS);
    expect(isReviewStale(makeReview({ createdAt }))).toBe(true);
  });

  it("returns true for an open review well past the threshold", () => {
    expect(isReviewStale(makeReview())).toBe(true);
  });

  it("returns false for merged reviews even when old", () => {
    expect(isReviewStale(makeReview({ status: "merged" }))).toBe(false);
  });

  it("returns false for dismissed reviews even when old", () => {
    expect(isReviewStale(makeReview({ status: "dismissed" }))).toBe(false);
  });

  it("returns false for an open review created in the future", () => {
    const createdAt = new Date(NOW.getTime() + DAY_MS);
    expect(isReviewStale(makeReview({ createdAt }))).toBe(false);
  });

  it("becomes stale as the clock advances past the threshold", () => {
    const review = makeReview({ createdAt: NOW });
    expect(isReviewStale(review)).toBe(false);
    vi.setSystemTime(new Date(NOW.getTime() + STALE_AFTER_DAYS * DAY_MS));
    expect(isReviewStale(review)).toBe(true);
  });
});
