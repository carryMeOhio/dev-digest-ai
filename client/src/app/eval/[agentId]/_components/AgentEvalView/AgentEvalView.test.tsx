// Covers: AC-54 (window default 30 / switch passes days to the query), AC-55 (chart series chronological, full completed only), AC-56 (Compare enabled only at exactly two),
// AC-79 (latest two full runs preselected), AC-61 (regression banner), AC-62 (agent picker navigates), AC-38/39 (running progress, Run eval disabled), AC-72 (Retry)
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderEval, mkRun } from "@/test/eval-fixtures";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  runsArgs: [] as Array<[string, number]>,
  runs: { data: undefined as unknown, isError: false, isLoading: false, refetch: vi.fn() },
  cases: { data: { cases: [], confirmed_count: 4, draft_count: 0 } },
  start: { mutate: vi.fn(), isPending: false, error: null as Error | null },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@devdigest/ui", async (orig) => ({
  ...(await orig<typeof import("@devdigest/ui")>()),
  LineChart: (p: { series: unknown }) => <div data-testid="chart" data-series={JSON.stringify(p.series)} />,
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [{ id: "ag1", name: "Sec" }, { id: "ag2", name: "Perf" }] }),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalRuns: (id: string, days: number) => {
    h.runsArgs.push([id, days]);
    return h.runs;
  },
  useEvalCases: () => h.cases,
  useStartEvalRun: () => h.start,
  useEvalRun: () => ({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() }),
  useEvalCompare: () => ({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() }),
}));

import { AgentEvalView } from "./AgentEvalView";

const full = (id: string, day: number, over = {}) => mkRun({ id, started_at: `2026-06-${String(day).padStart(2, "0")}T10:00:00Z`, ...over });
const set = (runs: unknown[]) => { h.runs = { data: { runs }, isError: false, isLoading: false, refetch: vi.fn() }; };
const compareBtn = () => screen.getByRole("button", { name: "Compare" });

beforeEach(() => {
  h.push.mockClear();
  h.runsArgs.length = 0;
  h.start = { mutate: vi.fn(), isPending: false, error: null };
  set([]);
});
afterEach(cleanup);

describe("AgentEvalView", () => {
  it("AC-54: queries the 30-day window by default and passes 90 after switching", () => {
    // Would fail if: the window were not forwarded to the server query.
    renderEval(<AgentEvalView agentId="ag1" />);
    expect(h.runsArgs.at(-1)).toEqual(["ag1", 30]);
    const [, windowSel] = screen.getAllByRole("combobox");
    fireEvent.change(windowSel!, { target: { value: "90" } });
    expect(h.runsArgs.at(-1)).toEqual(["ag1", 90]);
  });

  it("AC-79/56: preselects the two newest FULL runs (ignoring a newer subset) and enables Compare; 1 full run -> disabled", () => {
    // Would fail if: subset runs were preselected or Compare mis-enabled.
    set([full("r1", 1), full("r2", 2), full("r3", 3), full("sub", 4, { scope: "subset" })]);
    const { unmount } = renderEval(<AgentEvalView agentId="ag1" />);
    const checked = screen.getAllByRole("checkbox").filter((b) => b.getAttribute("aria-checked") === "true");
    expect(checked).toHaveLength(2);
    expect(compareBtn()).toBeEnabled();
    fireEvent.click(checked[0]!); // now 1 selected
    expect(compareBtn()).toBeDisabled();
    fireEvent.click(screen.getAllByRole("checkbox").find((b) => b.getAttribute("aria-checked") === "false")!);
    expect(compareBtn()).toBeEnabled();
    fireEvent.click(screen.getAllByRole("checkbox").find((b) => b.getAttribute("aria-checked") === "false")!); // 3 selected
    expect(compareBtn()).toBeDisabled();
    unmount();
    set([full("only", 1)]);
    renderEval(<AgentEvalView agentId="ag1" />);
    expect(screen.getAllByRole("checkbox").filter((b) => b.getAttribute("aria-checked") === "true")).toHaveLength(0);
    expect(compareBtn()).toBeDisabled();
  });

  it("AC-55: chart series use full completed runs in chronological order", () => {
    // Would fail if: order were newest-first or subset runs plotted.
    set([full("b", 2, { recall: 0.6 }), full("a", 1, { recall: 0.5 }), full("s", 3, { scope: "subset", recall: 0.1 })]);
    renderEval(<AgentEvalView agentId="ag1" />);
    const series = JSON.parse(screen.getByTestId("chart").getAttribute("data-series")!);
    expect(series[0].data).toEqual([0.5, 0.6]);
    expect(series).toHaveLength(3);
  });

  it("AC-61: precision dipping 2 points shows 'Precision dipped 2pts on v7'; a dataset change hides it", () => {
    // Would fail if: the regression banner were missing or ignored dataset changes.
    set([full("old", 1, { precision: 0.93 }), full("new", 2, { precision: 0.91 })]);
    const { unmount } = renderEval(<AgentEvalView agentId="ag1" />);
    expect(screen.getByText("Precision dipped 2pts on v7")).toBeInTheDocument();
    unmount();
    set([full("old", 1, { precision: 0.93 }), full("new", 2, { precision: 0.91, dataset_version: "different" })]);
    renderEval(<AgentEvalView agentId="ag1" />);
    expect(screen.queryByText(/dipped/)).not.toBeInTheDocument();
  });

  it("AC-62: picking another agent navigates to its eval page", () => {
    // Would fail if: the picker did not navigate.
    renderEval(<AgentEvalView agentId="ag1" />);
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "ag2" } });
    expect(h.push).toHaveBeenCalledWith("/eval/ag2");
  });

  it("AC-38/39: a running run shows '3 / 20' and disables Run eval", () => {
    // Would fail if: a second run could be started.
    set([full("run", 5, { status: "running", cases_done: 3, case_count: 20 })]);
    renderEval(<AgentEvalView agentId="ag1" />);
    expect(screen.getAllByText("3 / 20").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Running…" })).toBeDisabled();
  });

  it("Run eval starts a full run when idle", () => {
    // Would fail if: the button did nothing or sent case ids.
    renderEval(<AgentEvalView agentId="ag1" />);
    fireEvent.click(screen.getByRole("button", { name: "Run eval (4)" }));
    expect(h.start.mutate).toHaveBeenCalledWith({});
  });

  it("AC-72: a failed load shows Retry that refetches", () => {
    // Would fail if: load failures had no recovery.
    h.runs = { data: undefined, isError: true, isLoading: false, refetch: vi.fn() };
    renderEval(<AgentEvalView agentId="ag1" />);
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(h.runs.refetch).toHaveBeenCalledTimes(1);
  });

  it("opens the Compare modal for the two selected runs", () => {
    // Would fail if: Compare did not open the modal.
    set([full("r1", 1), full("r2", 2)]);
    renderEval(<AgentEvalView agentId="ag1" />);
    fireEvent.click(compareBtn());
    expect(screen.getByText("Compare runs")).toBeInTheDocument();
  });
});
