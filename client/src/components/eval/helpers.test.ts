// Covers: AC-43 (only full completed runs), AC-53 (tile deltas in points), AC-61 (regression banner rule),
// AC-77 (failure text), AC-79 (compare preselect), case state
import { describe, it, expect } from "vitest";
import type { EvalRunSummary } from "@devdigest/shared";
import {
  fullCompleted,
  tileDeltas,
  regressions,
  failureText,
  preselectCompare,
  caseState,
  pct,
  short,
  withinWindow,
} from "./helpers";

const run = (o: Partial<EvalRunSummary>): EvalRunSummary => ({
  id: "r",
  agent_id: "a",
  agent_name: "A",
  status: "completed",
  scope: "full",
  provider: "openai",
  model: "m",
  agent_version: 1,
  prompt_hash: "p",
  dataset_version: "d1",
  case_count: 1,
  cases_done: 1,
  recall: 0.8,
  precision: 0.8,
  citation_accuracy: 0.8,
  invalid_citations: 0,
  passed: 1,
  total: 1,
  cost_usd: null,
  duration_ms: 1,
  started_at: "2026-01-01T00:00:00Z",
  finished_at: null,
  error: null,
  ...o,
});

describe("fullCompleted (AC-43)", () => {
  // Would fail if: subset, failed or running runs leaked into trends.
  it("keeps only completed+full runs, newest first", () => {
    const out = fullCompleted([
      run({ id: "old", started_at: "2026-01-01T00:00:00Z" }),
      run({ id: "sub", scope: "subset", started_at: "2026-01-05T00:00:00Z" }),
      run({ id: "fail", status: "failed", started_at: "2026-01-06T00:00:00Z" }),
      run({ id: "run", status: "running", started_at: "2026-01-07T00:00:00Z" }),
      run({ id: "new", started_at: "2026-01-03T00:00:00Z" }),
    ]);
    expect(out.map((r) => r.id)).toEqual(["new", "old"]);
  });
});

describe("tileDeltas (AC-53)", () => {
  it("0.78 -> 0.82 is +4 points", () => {
    const d = tileDeltas([
      run({ id: "1", recall: 0.78, started_at: "2026-01-01T00:00:00Z" }),
      run({ id: "2", recall: 0.82, started_at: "2026-01-02T00:00:00Z" }),
    ]);
    expect(d.recall).toBe(4);
  });
  it("is null with a single full run", () => {
    expect(tileDeltas([run({})])).toEqual({ recall: null, precision: null, citation_accuracy: null });
  });
  it("is null for a metric that is null on either side", () => {
    const d = tileDeltas([
      run({ precision: null, started_at: "2026-01-01T00:00:00Z" }),
      run({ precision: 0.5, started_at: "2026-01-02T00:00:00Z" }),
    ]);
    expect(d.precision).toBeNull();
  });
  it("ignores subset runs when picking the baseline", () => {
    const d = tileDeltas([
      run({ recall: 0.5, started_at: "2026-01-01T00:00:00Z" }),
      run({ recall: 0.1, scope: "subset", started_at: "2026-01-02T00:00:00Z" }),
      run({ recall: 0.6, started_at: "2026-01-03T00:00:00Z" }),
    ]);
    expect(d.recall).toBe(10);
  });
});

describe("regressions (AC-61)", () => {
  const pair = (prev: Partial<EvalRunSummary>, latest: Partial<EvalRunSummary>) => [
    run({ id: "p", started_at: "2026-01-01T00:00:00Z", ...prev }),
    run({ id: "l", started_at: "2026-01-02T00:00:00Z", agent_version: 7, ...latest }),
  ];

  it("0.93 -> 0.91 reports a 2 point drop with the latest agent version", () => {
    expect(regressions(pair({ precision: 0.93 }, { precision: 0.91 }))).toEqual([
      { metric: "precision", points: 2, agentVersion: 7 },
    ]);
  });
  // Would fail if: a dataset change still produced a banner.
  it("is empty when the dataset_version differs", () => {
    expect(regressions(pair({ recall: 0.9 }, { recall: 0.5, dataset_version: "d2" }))).toEqual([]);
  });
  it("is empty for a 0.005 drop (below 1 point)", () => {
    expect(regressions(pair({ recall: 0.8 }, { recall: 0.795 }))).toEqual([]);
  });
  it("is empty when metrics improve or only one run exists", () => {
    expect(regressions(pair({ recall: 0.5 }, { recall: 0.9 }))).toEqual([]);
    expect(regressions([run({})])).toEqual([]);
  });
  it("names each dropped metric", () => {
    const out = regressions(pair({ recall: 0.9, citation_accuracy: 0.9 }, { recall: 0.8, citation_accuracy: 0.8 }));
    expect(out.map((r) => r.metric).sort()).toEqual(["citation_accuracy", "recall"]);
  });
});

describe("preselectCompare (AC-79)", () => {
  it("returns [older, newer] of the latest two full completed runs", () => {
    expect(
      preselectCompare([
        run({ id: "a", started_at: "2026-01-01T00:00:00Z" }),
        run({ id: "b", started_at: "2026-01-02T00:00:00Z" }),
        run({ id: "c", started_at: "2026-01-03T00:00:00Z", scope: "subset" }),
      ]),
    ).toEqual(["a", "b"]);
  });
  it("returns [] with fewer than two", () => {
    expect(preselectCompare([run({})])).toEqual([]);
  });
});

describe("failureText (AC-77)", () => {
  it("maps missed / flagged / error to keys and params", () => {
    expect(failureText({ kind: "missed", file: "src/x.ts", start_line: 52 })).toEqual({
      key: "failure.missed",
      params: { file: "src/x.ts", line: 52 },
    });
    expect(failureText({ kind: "flagged", file: "a.ts", start_line: 12 })?.key).toBe("failure.flagged");
    expect(failureText({ kind: "error", code: "llm_timeout" })).toEqual({
      key: "failure.error",
      params: { code: "llm_timeout" },
    });
  });
  it("returns null for no reason", () => {
    expect(failureText(null)).toBeNull();
  });
});

describe("caseState / formatting", () => {
  it("derives state from status and latest result", () => {
    const latest = (pass: boolean) => ({ run_id: "r", ran_at: "x", pass, error: null, expected_count: 1, got_count: 1, first_failure: null });
    expect(caseState({ status: "draft", latest_result: null })).toBe("draft");
    expect(caseState({ status: "confirmed", latest_result: null })).toBe("never_run");
    expect(caseState({ status: "confirmed", latest_result: latest(true) })).toBe("passed");
    expect(caseState({ status: "confirmed", latest_result: latest(false) })).toBe("failed");
  });
  it("pct and short", () => {
    expect(pct(0.826)).toBe("83");
    expect(pct(null)).toBe("—");
    expect(short("abcdef0123")).toBe("abcdef0");
  });
  it("withinWindow filters by a fixed now", () => {
    const now = Date.parse("2026-01-31T00:00:00Z");
    const out = withinWindow(
      [run({ id: "in", started_at: "2026-01-28T00:00:00Z" }), run({ id: "out", started_at: "2026-01-01T00:00:00Z" })],
      7,
      now,
    );
    expect(out.map((r) => r.id)).toEqual(["in"]);
  });
});
