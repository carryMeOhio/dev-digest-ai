// Covers: AC-54 (columns, pass/invalid values), AC-56 (completed rows selectable, running rows not), AC-66 (expand shows model, provider, 7-char hashes; keyboard reachable),
// AC-67 (null cost -> "cost unknown"), NFR-10 (named checkboxes, aria-expanded)
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderEval, mkRun } from "@/test/eval-fixtures";
import { RunsTable } from "./RunsTable";

afterEach(cleanup);

const runs = [
  mkRun({ id: "r1", started_at: "2026-06-10T10:00:00Z" }),
  mkRun({ id: "r2", started_at: "2026-06-09T10:00:00Z", cost_usd: null, invalid_citations: 3, passed: 5, total: 20 }),
  mkRun({ id: "r3", status: "running", cases_done: 3, case_count: 20, started_at: "2026-06-11T10:00:00Z" }),
];

describe("RunsTable", () => {
  it("has the spec columns", () => {
    // Would fail if: a required column were missing.
    renderEval(<RunsTable runs={runs} selected={[]} onToggle={() => {}} onOpen={() => {}} />);
    for (const c of ["Ran at", "Version", "Scope", "Status", "Recall", "Precision", "Citation", "Invalid citations", "Pass", "Cost"]) {
      expect(screen.getByRole("columnheader", { name: c })).toBeInTheDocument();
    }
  });

  it("AC-56: only completed rows get a named checkbox; toggling reports the run id", () => {
    // Would fail if: running rows could be compared or checkboxes lacked names.
    const onToggle = vi.fn();
    renderEval(<RunsTable runs={runs} selected={["r1"]} onToggle={onToggle} onOpen={() => {}} />);
    const boxes = screen.getAllByRole("checkbox", { name: /Select run from/ });
    expect(boxes).toHaveLength(2);
    expect(boxes.filter((b) => b.getAttribute("aria-checked") === "true")).toHaveLength(1);
    fireEvent.click(boxes[0]!);
    expect(onToggle).toHaveBeenCalledWith("r1");
  });

  it("running row shows progress '3 / 20'", () => {
    // Would fail if: progress were not visible in the history.
    renderEval(<RunsTable runs={runs} selected={[]} onToggle={() => {}} onOpen={() => {}} />);
    expect(screen.getByText("3 / 20")).toBeInTheDocument();
  });

  it("AC-66: expanding reveals model, provider, prompt and dataset hashes (7 chars); toggle is keyboard-focusable", () => {
    // Would fail if: provenance were not shown or the hash not truncated.
    renderEval(<RunsTable runs={[runs[0]!]} selected={[]} onToggle={() => {}} onOpen={() => {}} />);
    const btn = screen.getByRole("button", { name: /Toggle details/ });
    btn.focus();
    expect(document.activeElement).toBe(btn);
    expect(btn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    for (const t of ["Model: gpt-4.1", "Provider: openai", "Prompt: abcdef1", "Dataset: 1234567"]) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
  });

  it("AC-67: null cost renders '—' named 'cost unknown', never $0.00", () => {
    // Would fail if: unknown cost looked free.
    renderEval(<RunsTable runs={[runs[1]!]} selected={[]} onToggle={() => {}} onOpen={() => {}} />);
    expect(screen.getByLabelText("cost unknown")).toHaveTextContent("—");
    expect(document.body.textContent).not.toContain("$0.00");
  });

  it("shows invalid citations and pass as passed/total; clicking a row opens it", () => {
    // Would fail if: values were swapped or rows not clickable.
    const onOpen = vi.fn();
    renderEval(<RunsTable runs={[runs[1]!]} selected={[]} onToggle={() => {}} onOpen={onOpen} />);
    expect(screen.getByText("3")).toBeInTheDocument();
    const cell = screen.getByText("5/20");
    fireEvent.click(cell);
    expect(onOpen).toHaveBeenCalledWith("r2");
  });
});
