// Covers: AC-12 (state label, "expected N finding(s), got M", first expectation severity · category, "empty []"), AC-77 (inline first-failure reason; none when passed),
// NFR-4 (hostile case name renders as text), AC-39 (buttons disabled while a run is active; drafts cannot run)
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderEval, mkCase, latest } from "@/test/eval-fixtures";
import { CaseRow } from "./CaseRow";

afterEach(cleanup);
const noop = () => {};
const show = (c = mkCase(), disabled = false) =>
  renderEval(<CaseRow c={c} disabled={disabled} onRun={noop} onEdit={noop} onDelete={noop} />);

describe("CaseRow states (AC-12)", () => {
  it.each([
    ["draft", mkCase({ status: "draft" }), "draft"],
    ["never run", mkCase(), "never run"],
    ["passed", mkCase({ latest_result: latest() }), "passed"],
    ["failed", mkCase({ latest_result: latest({ pass: false, first_failure: { kind: "missed", file: "src/a.ts", start_line: 2 } }) }), "failed"],
  ])("%s", (_n, c, label) => {
    // Would fail if: the state label were derived wrongly.
    show(c);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows 'expected 1 finding, got 0' and the first expectation's severity · category", () => {
    // Would fail if: counts or the badge came from the wrong source. Spec wording is singular for 1.
    show(mkCase({ latest_result: latest({ pass: false, expected_count: 1, got_count: 0 }) }));
    expect(screen.getByText(/expected 1 finding, got 0/)).toBeInTheDocument();
    expect(screen.getByText(/CRITICAL · security/)).toBeInTheDocument();
  });

  it("shows 'empty []' when there are no expectations", () => {
    // Would fail if: an empty case rendered a blank/undefined badge.
    show(mkCase({ expectations: [] }));
    expect(screen.getByText("empty []")).toBeInTheDocument();
  });
});

describe("CaseRow failure reason (AC-77)", () => {
  it.each([
    [{ kind: "missed", file: "src/a.ts", start_line: 52 }, /missed.*src\/a\.ts:52/i],
    [{ kind: "flagged", file: "src/b.ts", start_line: 12 }, /flagged.*src\/b\.ts:12/i],
    [{ kind: "error", code: "llm_timeout" }, /llm_timeout/],
  ] as const)("%j", (ff, re) => {
    // Would fail if: the reason text were missing or lacked file:line / code.
    show(mkCase({ latest_result: latest({ pass: false, first_failure: ff as never }) }));
    expect(screen.getByText(re)).toBeInTheDocument();
  });
  it("shows no reason for a passed case", () => {
    // Would fail if: stale failure text rendered on passing cases.
    show(mkCase({ latest_result: latest({ pass: true }) }));
    expect(screen.queryByText(/missed|flagged|run error/i)).not.toBeInTheDocument();
  });
});

describe("CaseRow safety and gating", () => {
  it("NFR-4: an <img onerror> name is rendered literally, no element created", () => {
    // Would fail if: names were injected as HTML.
    show(mkCase({ name: '<img src=x onerror="alert(1)">' }));
    expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
  it("AC-39: all action buttons disabled while a run is active", () => {
    // Would fail if: per-case runs could start during another run.
    show(mkCase(), true);
    for (const n of ["Run", "Edit", "Delete"]) expect(screen.getByRole("button", { name: n })).toBeDisabled();
  });
  it("a draft case cannot be run", () => {
    // Would fail if: drafts were runnable.
    show(mkCase({ status: "draft" }));
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });
  it("buttons call their handlers", () => {
    // Would fail if: handlers were crossed.
    const [r, e, d] = [vi.fn(), vi.fn(), vi.fn()];
    renderEval(<CaseRow c={mkCase()} onRun={r} onEdit={e} onDelete={d} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect([r, e, d].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });
});
