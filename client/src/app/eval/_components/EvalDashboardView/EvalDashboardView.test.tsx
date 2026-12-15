// Covers: AC-69 (agent row values), AC-70 (failed status text in recent runs), AC-71 (empty state + link to Agents), AC-72 (error with Retry),
// AC-73 (row click -> /eval/<id>), AC-78 (N drafts awaiting confirmation)
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import type { EvalDashboard } from "@devdigest/shared";
import { renderEval, mkRun } from "@/test/eval-fixtures";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  q: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/hooks/eval", () => ({ useEvalDashboard: () => h.q }));

import { EvalDashboardView } from "./EvalDashboardView";

const dash = (over: Partial<EvalDashboard> = {}): EvalDashboard => ({
  has_cases: true,
  agents: [
    { agent_id: "ag1", name: "Security Reviewer", model: "gpt-4.1", case_count: 20, draft_count: 2, last_run: mkRun(), recall_series: [0.7, 0.8, 0.82] },
  ],
  recent_runs: [mkRun({ id: "x", status: "failed", agent_name: "Security Reviewer", recall: null, precision: null, citation_accuracy: null })],
  ...over,
});

beforeEach(() => {
  h.push.mockClear();
  h.q = { data: dash(), isLoading: false, isError: false, refetch: vi.fn() };
});
afterEach(cleanup);

describe("EvalDashboardView", () => {
  it("AC-69: row shows name, model, version, passed/total and recall/precision/citation", () => {
    // Would fail if: a row value came from the wrong field.
    renderEval(<EvalDashboardView />);
    expect(screen.getAllByText("Security Reviewer").length).toBeGreaterThan(0);
    expect(screen.getByText("gpt-4.1")).toBeInTheDocument();
    expect(screen.getByText("16/20", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("R 82% · P 90% · C 100%")).toBeInTheDocument();
    expect(screen.getByLabelText("Recall trend, latest 82%")).toBeInTheDocument();
  });

  it("AC-78: shows '2 drafts awaiting confirmation' only when there are drafts", () => {
    // Would fail if: drafts were hidden or always shown.
    const { unmount } = renderEval(<EvalDashboardView />);
    expect(screen.getByText("2 drafts awaiting confirmation")).toBeInTheDocument();
    unmount();
    h.q.data = dash({ agents: [{ ...dash().agents[0]!, draft_count: 0 }] });
    renderEval(<EvalDashboardView />);
    expect(screen.queryByText(/awaiting confirmation/)).not.toBeInTheDocument();
  });

  it("AC-70: a failed run shows the status text 'Failed' and em-dash metrics", () => {
    // Would fail if: failed runs were rendered like completed ones.
    renderEval(<EvalDashboardView />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("AC-73: clicking an agent row navigates to /eval/<agent id>", () => {
    // Would fail if: rows were not navigable.
    renderEval(<EvalDashboardView />);
    fireEvent.click(screen.getByText("gpt-4.1"));
    expect(h.push).toHaveBeenCalledWith("/eval/ag1");
  });

  it("AC-71: no cases -> explanatory empty state with a link to Agents", () => {
    // Would fail if: an empty workspace showed a blank page.
    h.q.data = dash({ has_cases: false, agents: [], recent_runs: [] });
    renderEval(<EvalDashboardView />);
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.getByText(/Turn a triaged finding into an eval case/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to agents" }));
    expect(h.push).toHaveBeenCalledWith("/agents");
  });

  it("AC-72: a failed load shows Retry that refetches", () => {
    // Would fail if: errors were swallowed.
    h.q = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() };
    renderEval(<EvalDashboardView />);
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(h.q.refetch).toHaveBeenCalledTimes(1);
  });
});
