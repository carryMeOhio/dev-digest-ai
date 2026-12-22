// Covers: AC-54 (estimate line time/cost rule), AC-55 (agents without estimate), EC-16 (cap lower than agent count),
// sortPullsNewestFirst, resolveSelectedPr (?pr param), relativeAgo.
import { describe, it, expect } from "vitest";
import type { AgentRunEstimate } from "@devdigest/shared";
import type { PrMeta } from "@/lib/types";
import { estimateLine, sortPullsNewestFirst, resolveSelectedPr, relativeAgo } from "./helpers";

const est = (id: string, ms: number | null, cost: number | null, n = 3): AgentRunEstimate => ({
  agent_id: id, agent_name: id, enabled: true, provider: null, model: null,
  sample_size: n, mean_duration_ms: ms, mean_cost_usd: cost, last_summary: null,
});
const pr = (id: string, number: number, opened_at?: string | null) =>
  ({ id, number, opened_at }) as unknown as PrMeta;

describe("estimateLine", () => {
  it("returns null when nothing is checked", () => {
    // would fail if an empty selection rendered a zero estimate
    expect(estimateLine([], 3)).toBeNull();
  });

  it("time is the longest mean when it dominates sum/cap; cost is summed (AC-54)", () => {
    // would fail if time were the plain sum or cost were averaged
    const r = estimateLine([est("a", 10_000, 0.1), est("b", 2_000, 0.2)], 3);
    expect(r).toEqual({ timeMs: 10_000, cost: expect.closeTo(0.3, 6), withoutEstimate: 0 });
  });

  it("time is sum/cap when that exceeds the longest (cap lower than agents, EC-16)", () => {
    // would fail if the cap were ignored
    const r = estimateLine([est("a", 4_000, 0), est("b", 4_000, 0), est("c", 4_000, 0), est("d", 4_000, 0)], 2);
    expect(r?.timeMs).toBe(8_000);
  });

  it("excludes agents without an estimate and counts them (AC-55)", () => {
    // would fail if sample_size 0 agents were counted as 0 ms or not reported
    const r = estimateLine([est("a", 6_000, 0.5), est("b", null, null, 0)], 3);
    expect(r).toMatchObject({ timeMs: 6_000, cost: 0.5, withoutEstimate: 1 });
  });

  it("when none has an estimate, all are counted as without estimate (AC-55)", () => {
    // would fail if the UI could not detect the 'No estimate yet' case
    const r = estimateLine([est("a", null, null, 0), est("b", null, null, 0)], 3);
    expect(r).toMatchObject({ timeMs: 0, cost: 0, withoutEstimate: 2 });
  });

  it("treats a cap below 1 as 1 (no division blow-up)", () => {
    // would fail if cap 0 produced Infinity
    expect(estimateLine([est("a", 1_000, 0), est("b", 1_000, 0)], 0)?.timeMs).toBe(2_000);
  });
});

describe("sortPullsNewestFirst", () => {
  it("orders by opened_at descending", () => {
    // would fail if the order were by number or ascending
    const out = sortPullsNewestFirst([
      pr("a", 9, "2026-01-01T00:00:00Z"),
      pr("b", 1, "2026-03-01T00:00:00Z"),
      pr("c", 5, "2026-02-01T00:00:00Z"),
    ]);
    expect(out.map((p) => p.id)).toEqual(["b", "c", "a"]);
  });

  it("falls back to PR number when opened_at is missing, and does not mutate input", () => {
    // would fail if missing dates broke the comparator or the input array were sorted in place
    const input = [pr("a", 1), pr("b", 7), pr("c", 3, null)];
    const out = sortPullsNewestFirst(input);
    expect(out.map((p) => p.id)).toEqual(["b", "c", "a"]);
    expect(input.map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});

describe("resolveSelectedPr", () => {
  const pulls = [pr("p1", 1), pr("p2", 2)];
  it("returns the PR whose id matches", () => {
    expect(resolveSelectedPr(pulls, "p2")?.id).toBe("p2");
  });
  it("returns null for null, empty or unknown param", () => {
    // would fail if a stale ?pr from another repo selected something
    expect(resolveSelectedPr(pulls, null)).toBeNull();
    expect(resolveSelectedPr(pulls, "")).toBeNull();
    expect(resolveSelectedPr(pulls, "zzz")).toBeNull();
  });
});

describe("relativeAgo", () => {
  const now = Date.parse("2026-06-01T12:00:00Z");
  it.each([
    ["2026-06-01T11:59:40Z", "now"],
    ["2026-06-01T11:55:00Z", "5m"],
    ["2026-06-01T09:00:00Z", "3h"],
    ["2026-05-30T12:00:00Z", "2d"],
  ])("formats %s as %s", (iso, expected) => {
    expect(relativeAgo(iso, now)).toBe(expected);
  });
  it("returns an em dash for missing or invalid input", () => {
    expect(relativeAgo(null, now)).toBe("—");
    expect(relativeAgo(undefined, now)).toBe("—");
    expect(relativeAgo("not-a-date", now)).toBe("—");
  });
  it("clamps future timestamps to now", () => {
    expect(relativeAgo("2026-06-02T00:00:00Z", now)).toBe("now");
  });
});
