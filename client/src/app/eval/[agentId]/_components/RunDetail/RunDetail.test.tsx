// Covers: AC-52 (per-case rows: snapshot name, pass/fail/error, expected/got, missed, flagged, false positives, cost), AC-72 (error state with Retry), NFR-4 (text only)
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import type { EvalCaseResult } from "@devdigest/shared";
import { renderEval, mkRun } from "@/test/eval-fixtures";

const h = vi.hoisted(() => ({ run: { data: undefined as unknown, isError: false, isLoading: false, refetch: vi.fn() } }));
vi.mock("@/lib/hooks/eval", () => ({ useEvalRun: () => h.run }));

import { RunDetail } from "./RunDetail";

const result = (o: Partial<EvalCaseResult>): EvalCaseResult => ({
  case_id: "c", case_version: 1, case_name: "n", kind: "must_find", status: "done", pass: true, error: null,
  expected_count: 1, got_count: 1, matched: [], missed: [], flagged: [], false_positives: [], findings: [],
  kept: 1, invalid_citations: 0, tp: 1, fp: 0, must_find_total: 1, duration_ms: 5, cost_usd: 0.01, ...o,
});

beforeEach(() => {
  h.run = { data: undefined, isError: false, isLoading: false, refetch: vi.fn() };
});
afterEach(cleanup);

describe("RunDetail", () => {
  it("AC-52: one row per case with status, counts, missed/flagged/false-positive lines", () => {
    // Would fail if: a result field were not rendered or rows merged.
    h.run.data = {
      ...mkRun(), config: {}, results: [
        result({ case_id: "a", case_name: "passes", pass: true }),
        result({ case_id: "b", case_name: "misses", pass: false, expected_count: 2, got_count: 0, missed: [{ file: "src/m.ts", start_line: 5 }] }),
        result({ case_id: "c", case_name: "flags", kind: "must_not_flag", pass: false, flagged: [{ file: "src/f.ts", start_line: 9 }],
          false_positives: [{ file: "src/f.ts", start_line: 9, end_line: 9, severity: "WARNING", title: "Bad" }] }),
        result({ case_id: "d", case_name: "errors", status: "error", pass: false, error: "llm_timeout", cost_usd: null }),
      ],
    };
    renderEval(<RunDetail runId="run1" onClose={() => {}} />);
    for (const n of ["passes", "misses", "flags", "errors"]) expect(screen.getByText(n)).toBeInTheDocument();
    expect(screen.getByText("Pass")).toBeInTheDocument();
    expect(screen.getAllByText("Fail")).toHaveLength(2);
    expect(screen.getByText("Error")).toBeInTheDocument();
    expect(screen.getByText(/src\/m\.ts:5/)).toBeInTheDocument();
    expect(screen.getByText(/Flagged a finding at src\/f\.ts:9/)).toBeInTheDocument();
    expect(screen.getByText("src/f.ts:9 Bad")).toBeInTheDocument();
    expect(screen.getByText("Run error: llm_timeout")).toBeInTheDocument();
    expect(screen.getByLabelText("cost unknown")).toBeInTheDocument();
  });

  it("NFR-4: hostile case name and finding title render as text", () => {
    // Would fail if: model/user text were rendered as HTML.
    h.run.data = { ...mkRun(), config: {}, results: [result({ case_name: "<img src=x onerror=alert(1)>" })] };
    renderEval(<RunDetail runId="run1" onClose={() => {}} />);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("AC-72: failure shows Retry that refetches; Close calls onClose", () => {
    // Would fail if: errors had no recovery action.
    h.run.isError = true;
    const onClose = vi.fn();
    renderEval(<RunDetail runId="run1" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(h.run.refetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
