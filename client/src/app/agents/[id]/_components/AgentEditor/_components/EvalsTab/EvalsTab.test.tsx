// Covers: AC-12 (case list states, empty [] badge), AC-78 (N drafts awaiting confirmation), AC-38 (running progress "3 / 20"), AC-39 (run buttons disabled while running),
// AC-53 (tiles + delta), AC-72 (error state with Retry), AC-73 (View full dashboard -> /eval/<id>), AC-80 (delete confirmation dialog), draft confirm flow
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, cleanup, within } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { renderEval, mkCase, mkRun, latest } from "@/test/eval-fixtures";

const h = vi.hoisted(() => {
  const mut = () => ({ mutate: vi.fn(), isPending: false, error: null as Error | null });
  return {
    push: vi.fn(),
    cases: { data: undefined as unknown, isError: false, isLoading: false, refetch: vi.fn() },
    runs: { data: { runs: [] as unknown[] } },
    start: mut(), del: mut(), confirm: mut(),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/search-params", () => ({ useSetSearchParam: () => vi.fn() }));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCases: () => h.cases,
  useEvalRuns: () => h.runs,
  useStartEvalRun: () => h.start,
  useDeleteEvalCase: () => h.del,
  useConfirmEvalCase: () => h.confirm,
  useCreateEvalCase: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateEvalCase: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { EvalsTab } from "./EvalsTab";

const agent = { id: "ag1", name: "Sec" } as Agent;
const list = (cases = [mkCase()], draft = 0) => ({ cases, confirmed_count: cases.filter((c) => c.status === "confirmed").length, draft_count: draft });

beforeEach(() => {
  h.push.mockClear();
  h.cases = { data: list(), isError: false, isLoading: false, refetch: vi.fn() };
  h.runs = { data: { runs: [] } };
  for (const m of [h.start, h.del, h.confirm]) { m.mutate = vi.fn(); m.isPending = false; m.error = null; }
});
afterEach(cleanup);

describe("EvalsTab", () => {
  it("AC-12: one case per state with labels, 'empty []' badge and the result counts", () => {
    // Would fail if: a state were mislabeled or the empty badge missing.
    h.cases.data = list([
      mkCase({ id: "p", name: "n-pass", latest_result: latest() }),
      mkCase({ id: "f", name: "n-fail", latest_result: latest({ pass: false, expected_count: 1, got_count: 0, first_failure: { kind: "missed", file: "a.ts", start_line: 2 } }) }),
      mkCase({ id: "n", name: "n-never" }),
      mkCase({ id: "d", name: "n-draft", status: "draft", expectations: [] }),
    ], 1);
    renderEval(<EvalsTab agent={agent} />);
    for (const label of ["passed", "failed", "never run", "draft"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByText("empty []")).toBeInTheDocument();
    expect(screen.getByText(/expected 1 finding, got 0/)).toBeInTheDocument();
  });

  it("AC-78: 2 drafts -> '2 drafts awaiting confirmation'; 0 -> absent", () => {
    // Would fail if: draft count were not surfaced or shown when zero.
    h.cases.data = list([mkCase({ status: "draft" }), mkCase({ id: "c2", status: "draft" })], 2);
    const { unmount } = renderEval(<EvalsTab agent={agent} />);
    expect(screen.getByText("2 drafts awaiting confirmation")).toBeInTheDocument();
    unmount();
    h.cases.data = list([mkCase()], 0);
    renderEval(<EvalsTab agent={agent} />);
    expect(screen.queryByText(/awaiting confirmation/)).not.toBeInTheDocument();
  });

  it("AC-38/39: a running run shows '3 / 20' and disables Run all and per-case Run", () => {
    // Would fail if: progress hidden or a second run could be started.
    h.runs = { data: { runs: [mkRun({ status: "running", cases_done: 3, case_count: 20 })] } };
    renderEval(<EvalsTab agent={agent} />);
    expect(screen.getByText("3 / 20")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Running…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });

  it("Run all starts a full run when idle", () => {
    // Would fail if: Run all sent case_ids or did nothing.
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    expect(h.start.mutate).toHaveBeenCalledWith({});
  });

  it("per-case Run sends only that case id", () => {
    // Would fail if: a case run executed the whole set.
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(h.start.mutate).toHaveBeenCalledWith({ case_ids: ["c1"] });
  });

  it("AC-53: tiles show the latest full run with a delta against the previous", () => {
    // Would fail if: tiles used the wrong run or no delta.
    h.runs = { data: { runs: [
      mkRun({ id: "old", recall: 0.78, started_at: "2026-06-01T00:00:00Z" }),
      mkRun({ id: "new", recall: 0.82, started_at: "2026-06-02T00:00:00Z" }),
    ] } };
    renderEval(<EvalsTab agent={agent} />);
    expect(screen.getByText("▲ 4pt")).toBeInTheDocument();
    expect(screen.getByLabelText("RECALL 82%")).toBeInTheDocument();
  });

  it("AC-72: a load failure shows an error with Retry that refetches", () => {
    // Would fail if: errors were silent or Retry did nothing.
    h.cases = { data: undefined, isError: true, isLoading: false, refetch: vi.fn() };
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(h.cases.refetch).toHaveBeenCalledTimes(1);
  });

  it("AC-73: View full dashboard navigates to /eval/<agent id>", () => {
    // Would fail if: the link targeted another route.
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: "View full dashboard" }));
    expect(h.push).toHaveBeenCalledWith("/eval/ag1");
  });

  it("AC-80: Delete opens a dialog naming the case; Cancel does not delete; Confirm deletes once", () => {
    // Would fail if: deletion happened without confirmation.
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/Delete "stripe-key-leak"\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(h.del.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialogDelete = screen.getAllByRole("button", { name: "Delete" }).at(-1)!;
    fireEvent.click(dialogDelete);
    expect(h.del.mutate).toHaveBeenCalledTimes(1);
    expect(h.del.mutate.mock.calls[0]![0]).toBe("c1");
  });

  it("a draft case offers Confirm; confirming calls the confirm mutation", () => {
    // Would fail if: drafts could not be promoted.
    h.cases.data = list([mkCase({ status: "draft" })], 1);
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    const dialogBtns = screen.getAllByRole("button", { name: "Confirm" });
    fireEvent.click(dialogBtns.at(-1)!);
    expect(h.confirm.mutate.mock.calls[0]![0]).toBe("c1");
  });

  it("empty case list shows the empty state", () => {
    // Would fail if: a new agent saw a blank tab.
    h.cases.data = list([], 0);
    renderEval(<EvalsTab agent={agent} />);
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
  });

  it("New case opens the editor modal", () => {
    // Would fail if: manual creation were unreachable.
    renderEval(<EvalsTab agent={agent} />);
    fireEvent.click(screen.getByRole("button", { name: "New case" }));
    expect(within(document.body).getByText("New eval case")).toBeInTheDocument();
  });
});
