// Covers (SPEC-04, client slice C):
//  R1  AC-61 header; AC-73 cost rule            R2  AC-62 Columns/Tabs switch + ?view, NFR-9 aria-pressed
//  R3  AC-63..68 column order/states            R4  AC-65 elapsed timer, AC-69 refetch on SSE completion, AC-86 live subscribe
//  R5  AC-71 cancel                             R6  AC-72 jump to Tabs with finding expanded + focused
//  R7  AC-74..79 Tabs, Learn disabled, no Reply R8  AC-80..84 "Where agents disagree"
//  R9  AC-87..89 loading / 404 / error+retry    R10 AC-70/90/95..99 trace drawer via ?trace, focus return (NFR-9)
//  R11 NFR-8 XSS fixture (columns, tabs, groups) R12 NFR-9 live region, arrow-key tabs, NFR-11 reuse
// NOT COVERED here: AC-77 (pulls invalidation lives in useFindingAction, mocked), AC-91..94 (drawer internals, mocked).
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentColumn, FindingGroup, FindingRecord, MultiAgentRun } from "@devdigest/shared";
import runsMessages from "../../../../../../messages/en/runs.json";
import prReviewMessages from "../../../../../../messages/en/prReview.json";
import evalMessages from "../../../../../../messages/en/eval.json";

const h = vi.hoisted(() => {
  const state = {
    qs: "",
    listeners: new Set<() => void>(),
    query: {} as Record<string, unknown>,
    events: [] as unknown[],
    streaming: false,
    runEventsArgs: [] as string[][],
    invalidate: undefined as unknown as ReturnType<typeof import("vitest").vi.fn>,
    cancel: undefined as unknown as ReturnType<typeof import("vitest").vi.fn>,
    action: undefined as unknown as ReturnType<typeof import("vitest").vi.fn>,
  };
  return state;
});

vi.mock("next/navigation", async () => {
  const R = await import("react");
  const subscribe = (cb: () => void) => {
    h.listeners.add(cb);
    return () => h.listeners.delete(cb);
  };
  return {
    useSearchParams: () => {
      const qs = R.useSyncExternalStore(subscribe, () => h.qs, () => h.qs);
      return new URLSearchParams(qs);
    },
    usePathname: () => "/multi-agent/m1",
    useRouter: () => ({
      replace: (url: string) => {
        h.qs = url.includes("?") ? url.split("?")[1]! : "";
        h.listeners.forEach((l) => l());
      },
      push: vi.fn(),
    }),
  };
});
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/hooks/multi-agent", () => ({
  useMultiAgentRun: () => h.query,
  useInvalidateMultiAgentRun: () => h.invalidate,
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunEvents: (ids: string[]) => {
    h.runEventsArgs.push(ids);
    return { events: h.events, running: h.streaming };
  },
  useCancelRun: () => ({ mutate: h.cancel }),
  useFindingAction: () => ({ mutate: h.action, isPending: false }),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useCreateEvalCaseFromFinding: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, isError: false }),
  conflictDetails: () => null,
}));
// The shared drawer is covered by its own tests; here it is a probe of what the page asks it to show.
vi.mock("@/components/run-trace/RunTraceDrawer", () => ({
  default: ({ runId, agentName, onClose }: { runId: string; agentName?: string; onClose: () => void }) => (
    <div role="dialog" aria-label={`Trace ${agentName}`} data-run-id={runId}>
      <button onClick={onClose}>Close</button>
    </div>
  ),
}));

import { ApiError } from "@/lib/api";
import { MultiAgentResultsView } from "./MultiAgentResultsView";

const NOW = new Date("2026-03-01T10:00:30Z");

function finding(over: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id: "f1", severity: "WARNING", category: "bug", title: "Null deref", file: "src/a.ts",
    start_line: 10, end_line: 10, rationale: "Can be null.", suggestion: "Guard it.", confidence: 0.8,
    kind: "finding", trifecta_components: null, evidence: null, review_id: "r1",
    accepted_at: null, dismissed_at: null, ...over,
  } as FindingRecord;
}
function col(over: Partial<AgentColumn> = {}): AgentColumn {
  return {
    run_id: "run-sec", agent_id: "a1", agent_name: "Security", provider: "openai", model: "gpt-4.1",
    status: "done", verdict: null, score: 88, summary: "Looks fine.", duration_ms: 8200, cost_usd: 0.0123,
    error: null, started_at: "2026-03-01T10:00:00Z", findings: [], ...over,
  };
}
function run(columns: AgentColumn[], groups: FindingGroup[] = [], over: Partial<MultiAgentRun> = {}): MultiAgentRun {
  return {
    id: "m1", pr_id: "pr1", pr_number: 42, pr_title: "Add login", ran_at: "2026-03-01T10:00:00Z",
    status: "done", agent_count: columns.length, concurrency: 4, total_duration_ms: 12300, total_cost_usd: 0.05,
    columns, groups, ...over,
  } as MultiAgentRun;
}
function group(over: Partial<FindingGroup> = {}): FindingGroup {
  return {
    id: "g1", file: "src/a.ts", start_line: 10, end_line: 10, title: "Null deref", conflict: true,
    takes: [
      { run_id: "run-sec", agent_id: "a1", agent_name: "Security", column_status: "done", verdict: "CRITICAL", title: "Null deref", findings: [] },
      { run_id: "run-perf", agent_id: "a2", agent_name: "Performance", column_status: "done", verdict: "did_not_flag", title: null, findings: [] },
    ],
    ...over,
  } as FindingGroup;
}
function setRun(r: MultiAgentRun) {
  h.query = { isPending: false, isError: false, error: null, data: r, refetch: vi.fn() };
}
function ui() {
  return (
    <NextIntlClientProvider locale="en" messages={{ runs: runsMessages, prReview: prReviewMessages, eval: evalMessages }}>
      <MultiAgentResultsView multiRunId="m1" />
    </NextIntlClientProvider>
  );
}
const renderView = () => render(ui());
const setUrl = (qs: string) => { h.qs = qs; };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  h.qs = ""; h.events = []; h.streaming = false; h.runEventsArgs = [];
  h.invalidate = vi.fn(); h.cancel = vi.fn(); h.action = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const TWO = () => [
  col({ findings: [finding({ id: "f1", severity: "SUGGESTION", title: "Nit", file: "b.ts", start_line: 1 }),
    finding({ id: "f2", severity: "CRITICAL", title: "Crash", file: "z.ts", start_line: 5 }),
    finding({ id: "f3", severity: "CRITICAL", title: "Leak", file: "a.ts", start_line: 9, end_line: 9 })] }),
  col({ run_id: "run-perf", agent_id: "a2", agent_name: "Performance", score: 70, cost_usd: null }),
];

describe("MultiAgentResultsView: page states", () => {
  it("shows placeholder columns while loading (AC-87)", () => {
    h.query = { isPending: true, isError: false, error: null, data: undefined, refetch: vi.fn() };
    const { container } = renderView();
    // Loading shows busy placeholders and none of the real content.
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByText("Where agents disagree")).not.toBeInTheDocument();
  });

  it("404 shows 'not found' with a Configure run link (AC-88)", () => {
    h.query = { isPending: false, isError: true, error: new ApiError("nope", 404), data: undefined, refetch: vi.fn() };
    renderView();
    // A 404 is not-found, not a generic error with retry.
    expect(screen.getByText("Multi-agent review not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configure run" })).toHaveAttribute("href", "/multi-agent");
  });

  it("other errors show a retry action that refetches once (AC-89)", () => {
    const refetch = vi.fn();
    h.query = { isPending: false, isError: true, error: new ApiError("boom", 500), data: undefined, refetch };
    renderView();
    // Generic error: no not-found copy; retry triggers exactly one refetch.
    expect(screen.queryByText("Multi-agent review not found")).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("MultiAgentResultsView: Columns mode", () => {
  it("shows header, switch state and cost rule (AC-61, AC-62, AC-73, NFR-9)", () => {
    setRun(run(TWO()));
    renderView();
    // AC-61 header pieces.
    expect(screen.getByRole("link", { name: "Configure run" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Multi-Agent Review" })).toBeInTheDocument();
    expect(screen.getByText("2 selected agents · parallel")).toBeInTheDocument();
    expect(screen.getByText("#42 · Add login")).toBeInTheDocument();
    expect(screen.getByText("2 agents · parallel fan-out · 12.3s total · $0.05")).toBeInTheDocument();
    // AC-73: null cost renders an em dash, not $0.
    const perf = screen.getByRole("region", { name: "Performance" });
    expect(within(perf).getByText("—")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Security" })).getByText("$0.0123")).toBeInTheDocument();
    // NFR-9: the switch exposes selected state.
    expect(screen.getByRole("button", { name: "Columns" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Tabs" })).toHaveAttribute("aria-pressed", "false");
  });

  it("switching to Tabs stores ?view=tabs and shows tabs (AC-62)", () => {
    setRun(run(TWO()));
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    // The mode lives in the URL and the tab list replaces the columns.
    expect(h.qs).toContain("view=tabs");
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tabs" })).toHaveAttribute("aria-pressed", "true");
  });

  it("orders columns by request order and findings by severity, file, line (AC-63)", () => {
    setRun(run(TWO()));
    renderView();
    const regions = screen.getAllByRole("region");
    // Request order preserved.
    expect(regions.slice(0, 2).map((r) => r.getAttribute("aria-label"))).toEqual(["Security", "Performance"]);
    const sec = within(regions[0]!);
    const titles = sec.getAllByRole("button").map((b) => b.textContent ?? "").filter((x) => /Leak|Crash|Nit/.test(x));
    // CRITICAL a.ts before CRITICAL z.ts before SUGGESTION.
    expect(titles[0]).toContain("Leak");
    expect(titles[1]).toContain("Crash");
    expect(titles[2]).toContain("Nit");
    expect(sec.getByText("a.ts:9")).toBeInTheDocument();
    expect(sec.getByText("3 findings")).toBeInTheDocument();
    expect(sec.getByRole("button", { name: "View trace — Security" })).toBeInTheDocument();
  });

  it("renders queued, running, failed, cancelled and zero-finding states (AC-64..68, AC-65)", () => {
    h.events = [{ runId: "run-r", seq: 1, kind: "log", msg: "Calling model", t: "x" }];
    setRun(run([
      col({ run_id: "run-q", agent_name: "Q", status: "queued", score: null, started_at: null }),
      col({ run_id: "run-r", agent_name: "R", status: "running", score: null, started_at: "2026-03-01T10:00:20Z" }),
      col({ run_id: "run-f", agent_name: "F", status: "failed", score: null, error: "Provider 500" }),
      col({ run_id: "run-c", agent_name: "C", status: "cancelled", score: null }),
      col({ run_id: "run-d", agent_name: "D", status: "done", score: 91 }),
    ]));
    renderView();
    const g = (n: string) => within(screen.getByRole("region", { name: n }));
    expect(g("Q").getByText("Queued")).toBeInTheDocument();
    expect(g("Q").queryByText("No findings")).not.toBeInTheDocument();
    // Running: status, elapsed (30s - 20s = 10s), latest live message.
    expect(g("R").getByText("Running")).toBeInTheDocument();
    expect(g("R").getByText("10s")).toBeInTheDocument();
    expect(g("R").getByText("Calling model")).toBeInTheDocument();
    // Elapsed advances once per second.
    act(() => { vi.advanceTimersByTime(2000); });
    expect(g("R").getByText("12s")).toBeInTheDocument();
    expect(g("F").getByText("Failed")).toBeInTheDocument();
    expect(g("F").getByText("Provider 500")).toBeInTheDocument();
    expect(g("C").getByText("Cancelled")).toBeInTheDocument();
    // Done with zero findings shows score and the empty copy.
    expect(g("D").getByText("91")).toBeInTheDocument();
    expect(g("D").getByText("No findings")).toBeInTheDocument();
  });

  it("subscribes to live events for queued/running columns only (AC-86)", () => {
    setRun(run([
      col({ run_id: "run-q", agent_name: "Q", status: "queued" }),
      col({ run_id: "run-r", agent_name: "R", status: "running" }),
      col({ run_id: "run-d", agent_name: "D", status: "done" }),
    ]));
    renderView();
    // Restored statuses come from the server; only in-flight runs are streamed.
    expect(h.runEventsArgs.at(-1)).toEqual(["run-q", "run-r"]);
  });

  it("refetches the multi-run when a column's stream reports completion (AC-69, NFR-4)", () => {
    setRun(run([col({ run_id: "run-r", agent_name: "R", status: "running" })]));
    h.events = [{ runId: "run-r", seq: 2, kind: "result", msg: "done", t: "x" }];
    renderView();
    // Completion triggers an immediate refetch, so the new status shows without waiting for the 3s poll.
    expect(h.invalidate).toHaveBeenCalledTimes(1);
  });

  it("Cancel on a running column cancels that run only (AC-71)", () => {
    setRun(run([
      col({ run_id: "run-r", agent_name: "R", status: "running" }),
      col({ run_id: "run-d", agent_name: "D", status: "done" }),
    ]));
    renderView();
    // Done columns offer no Cancel.
    expect(within(screen.getByRole("region", { name: "D" })).queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("region", { name: "R" })).getByRole("button", { name: "Cancel" }));
    expect(h.cancel).toHaveBeenCalledTimes(1);
    expect(h.cancel.mock.calls[0]![0]).toBe("run-r");
  });

  it("clicking a finding jumps to Tabs on that agent, expanded and focused (AC-72, NFR-9)", () => {
    setRun(run(TWO()));
    const { rerender } = renderView();
    fireEvent.click(within(screen.getByRole("region", { name: "Security" })).getByRole("button", { name: /Crash/ }));
    // Mode, agent and finding go to the URL.
    expect(h.qs).toContain("view=tabs");
    expect(h.qs).toContain("agent=run-sec");
    expect(h.qs).toContain("finding=f2");
    rerender(ui());
    // The finding is expanded (rationale visible) and focus is inside its wrapper.
    expect(screen.getAllByText("Can be null.").length).toBeGreaterThan(0);
    const active = document.activeElement as HTMLElement;
    expect(active.querySelector('[data-finding-id="f2"]')).not.toBeNull();
  });
});

describe("MultiAgentResultsView: Tabs mode", () => {
  it("shows tabs with score or status, summary card and findings (AC-74, AC-75, NFR-11)", () => {
    setUrl("view=tabs");
    setRun(run([
      ...TWO().slice(0, 1),
      col({ run_id: "run-perf", agent_name: "Performance", status: "failed", score: null, error: "x", findings: [] }),
    ]));
    renderView();
    const tabs = screen.getAllByRole("tab");
    // Label = name + score, or name + status when not done; first tab selected.
    expect(tabs[0]).toHaveTextContent("Security 88");
    expect(tabs[1]).toHaveTextContent("Performance · Failed");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-selected", "false");
    const panel = screen.getByRole("tabpanel");
    // Summary card: summary text, duration, cost, trace button named by agent.
    expect(within(panel).getByText("Looks fine.")).toBeInTheDocument();
    expect(within(panel).getByText("8.2s")).toBeInTheDocument();
    expect(within(panel).getByText("$0.0123")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "View trace — Security" })).toBeInTheDocument();
    // NFR-11: findings rendered through the shared FindingCard (data-finding-id).
    expect(panel.querySelectorAll("[data-finding-id]")).toHaveLength(3);
  });

  it("arrow keys move between tabs (NFR-9) and stale ?agent falls back to the first", () => {
    setUrl("view=tabs&agent=gone");
    setRun(run(TWO()));
    renderView();
    // Unknown agent id selects the first tab.
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getAllByRole("tab")[0]!, { key: "ArrowRight" });
    // Arrow key selects the next agent through the URL.
    expect(h.qs).toContain("agent=run-perf");
  });

  it("offers Accept, Dismiss, eval case and a disabled Learn, never Reply (AC-76, AC-78, AC-79)", () => {
    setUrl("view=tabs&finding=f2");
    setRun(run(TWO()));
    renderView();
    // Exactly one expanded card (f2) shows the three enabled actions.
    fireEvent.click(screen.getByRole("button", { name: /Accept/ }));
    expect(h.action).toHaveBeenCalledTimes(1);
    expect(h.action.mock.calls[0]![0]).toEqual({ findingId: "f2", action: "accept", prId: "pr1" });
    fireEvent.click(screen.getByRole("button", { name: /Dismiss/ }));
    expect(h.action.mock.calls[1]![0]).toMatchObject({ findingId: "f2", action: "dismiss" });
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeInTheDocument();
    // Learn is aria-disabled with the "Coming soon" tooltip and does nothing.
    const learn = screen.getAllByRole("button", { name: "Learn" })[0]!;
    expect(learn).toHaveAttribute("aria-disabled", "true");
    expect(learn).toHaveAttribute("title", "Coming soon");
    fireEvent.click(learn);
    expect(h.action).toHaveBeenCalledTimes(2);
    // No "Reply to author" anywhere (Q-10).
    expect(screen.queryByText(/reply/i)).not.toBeInTheDocument();
  });
});

describe("MultiAgentResultsView: Where agents disagree", () => {
  it("lists groups with did-not-flag cells and filters on the conflicts switch (AC-80..82, NFR-9)", () => {
    setRun(run(TWO(), [
      group(),
      group({ id: "g2", title: "Style nit", conflict: false, file: "src/b.ts", start_line: 3, end_line: 3,
        takes: [
          { run_id: "run-sec", agent_id: "a1", agent_name: "Security", column_status: "done", verdict: "WARNING", title: "Style nit", findings: [] },
          { run_id: "run-perf", agent_id: "a2", agent_name: "Performance", column_status: "done", verdict: "WARNING", title: "Style nit", findings: [] },
        ] }),
    ]));
    renderView();
    const sec = screen.getByRole("heading", { name: "Where agents disagree" }).closest("section")!;
    // Both groups with file:line, title, per-agent cells.
    expect(within(sec).getByText("src/a.ts:10")).toBeInTheDocument();
    expect(within(sec).getByText("src/b.ts:3")).toBeInTheDocument();
    expect(within(sec).getByText("did not flag")).toBeInTheDocument();
    const toggle = within(sec).getByRole("switch", { name: "Show only conflicts" });
    // Off by default.
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    // Only the conflict group remains.
    expect(within(sec).queryByText("src/b.ts:3")).not.toBeInTheDocument();
    expect(within(sec).getByText("src/a.ts:10")).toBeInTheDocument();
  });

  it("shows agree / no-findings / waiting messages (AC-82, AC-83, AC-84)", () => {
    setRun(run(TWO(), [group({ conflict: false })]));
    const first = renderView();
    fireEvent.click(screen.getByRole("switch", { name: "Show only conflicts" }));
    // Toggle on with no conflicts.
    expect(screen.getByText("Agents agree on every flagged location")).toBeInTheDocument();
    first.unmount();

    setRun(run([col({ status: "running", score: null }), col({ run_id: "run-q", agent_name: "Q", status: "queued" })], []));
    renderView();
    // No groups at all, and two agents still in flight.
    expect(screen.getByText("No findings to compare")).toBeInTheDocument();
    expect(screen.getByText("Waiting for 2 agent(s) — groups update as they finish")).toBeInTheDocument();
  });

  it("shows column status instead of a verdict for unfinished agents (AC-80)", () => {
    setRun(run([col(), col({ run_id: "run-perf", agent_name: "Performance", status: "running" })], [
      group({ takes: [
        { run_id: "run-sec", agent_id: "a1", agent_name: "Security", column_status: "done", verdict: "CRITICAL", title: "Null deref", findings: [] },
        { run_id: "run-perf", agent_id: "a2", agent_name: "Performance", column_status: "running", verdict: null, title: null, findings: [] },
      ] }),
    ]));
    renderView();
    const sec = screen.getByRole("heading", { name: "Where agents disagree" }).closest("section")!;
    // "Running" text (not colour alone) and no "did not flag" for the unfinished agent.
    expect(within(sec).getByText("Running")).toBeInTheDocument();
    expect(within(sec).queryByText("did not flag")).not.toBeInTheDocument();
  });
});

describe("MultiAgentResultsView: trace drawer", () => {
  it("opens one drawer per run via ?trace, replaces it, ignores foreign ids (AC-70, AC-96, AC-97)", () => {
    setRun(run(TWO()));
    const { rerender } = renderView();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View trace — Security" }));
    expect(h.qs).toContain("trace=run-sec");
    rerender(ui());
    expect(screen.getByRole("dialog", { name: "Trace Security" })).toHaveAttribute("data-run-id", "run-sec");
    // Another agent replaces the first; never two drawers.
    fireEvent.click(screen.getByRole("button", { name: "View trace — Performance" }));
    rerender(ui());
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Trace Performance" })).toHaveAttribute("data-run-id", "run-perf");
    expect(h.qs).toContain("trace=run-perf");
    // The drawer stays open when switching views (EC-28).
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    rerender(ui());
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(h.qs).toContain("trace=run-perf");
  });

  it("Tabs summary 'View trace' opens the drawer (AC-90)", () => {
    setUrl("view=tabs");
    setRun(run(TWO()));
    const { rerender } = renderView();
    fireEvent.click(within(screen.getByRole("tabpanel")).getByRole("button", { name: "View trace — Security" }));
    rerender(ui());
    expect(screen.getByRole("dialog", { name: "Trace Security" })).toBeInTheDocument();
  });

  it("opens from a deep link and ignores a run id outside this multi-run (AC-98, AC-99)", () => {
    setUrl("trace=run-perf");
    setRun(run(TWO()));
    const first = renderView();
    expect(screen.getByRole("dialog", { name: "Trace Performance" })).toBeInTheDocument();
    first.unmount();
    setUrl("trace=someone-elses-run");
    renderView();
    // A foreign id never opens a drawer.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Close removes ?trace and returns focus to the opening button (AC-95, NFR-9)", () => {
    setRun(run(TWO()));
    const { rerender } = renderView();
    const opener = screen.getByRole("button", { name: "View trace — Security" });
    opener.focus();
    fireEvent.click(opener);
    rerender(ui());
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    // Param removed, drawer gone.
    expect(h.qs).not.toContain("trace");
    rerender(ui());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(10); });
    // Focus is back on the control that opened it.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "View trace — Security" }));
  });
});

describe("MultiAgentResultsView: accessibility announcements and XSS", () => {
  it("announces column status changes politely, not log lines (NFR-9)", () => {
    h.events = [{ runId: "run-r", seq: 1, kind: "log", msg: "noisy log line", t: "x" }];
    setRun(run([col({ run_id: "run-r", agent_name: "Security", status: "running", score: null })]));
    const { rerender } = renderView();
    const live = screen.getByRole("status");
    expect(live).toHaveAttribute("aria-live", "polite");
    // No announcement on first render and none for log lines.
    expect(live).toHaveTextContent("");
    setRun(run([col({ run_id: "run-r", agent_name: "Security", status: "done", score: 88 })]));
    rerender(ui());
    // The status change is announced with the agent name.
    expect(screen.getByRole("status")).toHaveTextContent("Security: 88");
    expect(screen.getByRole("status")).not.toHaveTextContent("noisy log line");
  });

  const XSS = "<img src=x onerror=alert(1)>";
  it("renders LLM text and error messages as literal text in Columns and groups (NFR-8)", () => {
    setRun(run([
      col({ findings: [finding({ title: XSS })] }),
      col({ run_id: "run-f", agent_name: "Perf", status: "failed", score: null, error: `<script>alert(1)</script>${XSS}` }),
    ], [group({ title: XSS, takes: [
      { run_id: "run-sec", agent_id: "a1", agent_name: "Security", column_status: "done", verdict: "CRITICAL", title: XSS, findings: [] },
      { run_id: "run-f", agent_id: "a2", agent_name: "Perf", column_status: "done", verdict: "did_not_flag", title: null, findings: [] },
    ] })]));
    const { container } = renderView();
    // Markup is shown as text; no element is injected.
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getAllByText(XSS).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(`<script>alert(1)</script>${XSS}`)).toBeInTheDocument();
  });

  it("renders summary, title and rationale safely in Tabs (NFR-8)", () => {
    setUrl("view=tabs&finding=f1");
    setRun(run([col({
      summary: XSS,
      findings: [finding({ title: XSS, rationale: `${XSS}<script>alert(1)</script>`, suggestion: XSS })],
    })]));
    const { container } = renderView();
    // Summary and title are literal text; the sanitising Markdown strips active elements from rationale/fix.
    expect(screen.getAllByText(XSS).length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector("img[src='x']")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
  });
});
