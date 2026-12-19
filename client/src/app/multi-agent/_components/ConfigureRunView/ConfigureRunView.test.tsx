// Covers (SPEC-04, Configure run page):
// R1  AC-45  409 multi_run_active -> "already running" message + link to the active multi-run
// R2  AC-46  any other start error -> API message shown, selection kept
// R3  AC-47  no ?pr -> "Pick a pull request first" placeholder, run button disabled
// R4  AC-48  ?pr=<id> of the active repo preselects it; unknown id selects nothing
// R5  AC-49  PR picker lists "#n · title", newest first, merged/closed marked
// R6  AC-50  no PRs -> "No pull requests yet" + link to the PR list
// R7  AC-51  one card per agent, enabled pre-checked, estimate + last summary shown
// R8  AC-52  no history -> "No past runs — no estimate"; null summary -> no summary line
// R9  AC-53  "Select all" checks every card
// R10 AC-54  estimate line (max(longest, sum / cap), summed cost)
// R11 AC-55  partial estimates -> "+ n without estimate"; none -> "No estimate yet"
// R12 AC-56  fewer than 2 checked -> run button disabled "Pick at least 2 agents"
// R13 AC-57  run starts the multi-run with the checked ids, then navigates to /multi-agent/<id>
// R14 AC-58  "View latest multi-agent review" link with relative start time
// R15 AC-59  no agents -> "Enable agents to run reviews" + "Go to Agents"
// R16 AC-60  estimates error -> cards stay, Retry refetches, run button stays usable
// R17 LLM-written text (last_summary) renders as plain text, never as HTML
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import runs from "../../../../../messages/en/runs.json";
import prReview from "../../../../../messages/en/prReview.json";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({
  search: "",
  push: vi.fn(),
  replace: vi.fn(),
  startMock: vi.fn(),
  refetchEstimates: vi.fn(),
  state: {} as Record<string, any>,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.search),
  useRouter: () => ({ push: h.push, replace: h.replace }),
  usePathname: () => "/multi-agent",
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: "r1" }) }));
vi.mock("@/lib/hooks/pulls", () => ({
  usePulls: () => h.state.pulls,
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => h.state.agents,
}));
vi.mock("@/lib/hooks/multi-agent", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/multi-agent")>(
    "@/lib/hooks/multi-agent",
  );
  return {
    multiRunActiveId: actual.multiRunActiveId,
    useAgentEstimates: () => h.state.estimates,
    useLatestMultiAgentRun: () => h.state.latest,
    useStartMultiAgentRun: () => ({ isPending: false, mutateAsync: h.startMock }),
  };
});

import { ConfigureRunView } from "./ConfigureRunView";

const NOW = new Date("2026-06-01T12:00:00.000Z");

const pr = (id: string, number: number, title: string, opened_at: string, status = "open") => ({
  id,
  number,
  title,
  opened_at,
  status,
});
const PULLS = [
  pr("p1", 10, "Old change", "2026-05-01T00:00:00Z"),
  pr("p2", 12, "Newest change", "2026-05-20T00:00:00Z"),
  pr("p3", 11, "Merged change", "2026-05-10T00:00:00Z", "merged"),
];

const agent = (id: string, name: string, enabled = true) => ({ id, name, enabled });
const est = (
  id: string,
  name: string,
  ms: number | null,
  cost: number | null,
  last_summary: string | null = null,
  sample_size = ms == null ? 0 : 5,
) => ({
  agent_id: id,
  agent_name: name,
  enabled: true,
  provider: null,
  model: null,
  sample_size,
  mean_duration_ms: ms,
  mean_cost_usd: cost,
  last_summary,
});

function setup(
  opts: {
    search?: string;
    pulls?: unknown[];
    agents?: unknown[];
    agentsError?: boolean;
    estimates?: unknown[];
    estimatesError?: boolean;
    concurrency?: number;
    latest?: unknown;
  } = {},
) {
  h.search = opts.search ?? "pr=p2";
  h.state.pulls = { data: opts.pulls ?? PULLS, isLoading: false };
  h.state.agents = {
    data: opts.agents ?? [agent("a1", "Alpha"), agent("a2", "Beta")],
    isLoading: false,
    isError: !!opts.agentsError,
    refetch: vi.fn(),
  };
  h.state.estimates = {
    data: opts.estimatesError
      ? undefined
      : { pr_id: "p2", concurrency: opts.concurrency ?? 4, estimates: opts.estimates ?? [] },
    isError: !!opts.estimatesError,
    refetch: h.refetchEstimates,
  };
  h.state.latest = { data: opts.latest ?? null };
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs, prReview }}>
      <ConfigureRunView />
    </NextIntlClientProvider>,
  );
}

const runButton = () =>
  screen.getByRole("button", { name: /Run multi-agent review|Pick at least 2 agents/ });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.push.mockReset();
  h.replace.mockReset();
  h.startMock.mockReset();
  h.refetchEstimates.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ConfigureRunView", () => {
  it("AC-47: without ?pr shows the placeholder and a disabled run button", () => {
    // would fail if the run button were enabled with no PR, or step 2 showed cards
    setup({ search: "" });
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(runButton()).toBeDisabled();
  });

  it("AC-48: ?pr=<id> preselects that PR; an id outside the repo's list selects nothing", () => {
    // would fail if the preselect ignored the param or accepted foreign ids
    setup({ search: "pr=p3" });
    expect(screen.getByRole("combobox", { name: /Pick a pull request/ })).toHaveValue("p3");
    cleanup();
    setup({ search: "pr=foreign-pr" });
    expect(screen.getByRole("combobox", { name: /Pick a pull request/ })).toHaveValue("");
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
  });

  it("AC-49: lists PRs newest first as '#n · title' and marks merged ones", () => {
    // would fail if order followed input order or the merged marker were missing
    setup({ search: "" });
    const opts = within(screen.getByRole("combobox", { name: /Pick a pull request/ }))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(opts).toEqual([
      "Select PR",
      "#12 · Newest change",
      "#11 · Merged change (Merged)",
      "#10 · Old change",
    ]);
  });

  it("AC-50: no imported PRs shows the empty text and a link to the PR list", () => {
    // would fail if an empty select were rendered instead
    setup({ search: "", pulls: [] });
    expect(screen.getByText(/No pull requests yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pull Requests" })).toHaveAttribute(
      "href",
      "/repos/r1/pulls",
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("AC-51/52: one card per agent, enabled pre-checked, estimate and summary; no history text", () => {
    // would fail if disabled agents were pre-checked, or the no-history text/summary were wrong
    setup({
      agents: [agent("a1", "Alpha"), agent("a2", "Beta"), agent("a3", "Gamma", false)],
      estimates: [
        est("a1", "Alpha", 8000, 0.1, "Found two risky queries"),
        est("a2", "Beta", null, null, null, 0),
        est("a3", "Gamma", 4000, 0.05, null),
      ],
    });
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    const alpha = screen.getByRole("checkbox", { name: /^Alpha/ });
    expect(alpha).toBeChecked();
    expect(alpha).toHaveAccessibleName("Alpha · 8.0s · $0.1");
    expect(screen.getByRole("checkbox", { name: /^Beta/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Gamma/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Beta/ })).toHaveAccessibleName(
      "Beta · No past runs — no estimate",
    );
    expect(screen.getByText("Found two risky queries")).toBeInTheDocument();
    // estimate text is rendered in the label and in the card body
    expect(screen.getAllByText("No past runs — no estimate").length).toBeGreaterThanOrEqual(1);
  });

  it("AC-53: Select all checks every agent card", () => {
    // would fail if Select all only kept enabled agents
    setup({ agents: [agent("a1", "Alpha"), agent("a2", "Beta"), agent("a3", "Gamma", false)] });
    expect(screen.getByRole("checkbox", { name: /^Gamma/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    for (const cb of screen.getAllByRole("checkbox")) expect(cb).toBeChecked();
  });

  it("AC-54: estimate line uses the longest mean when it dominates, summed cost", () => {
    // would fail if time were a plain sum or cost were averaged
    setup({
      estimates: [est("a1", "Alpha", 8000, 0.1), est("a2", "Beta", 4000, 0.05)],
      concurrency: 4,
    });
    expect(screen.getByText("≈ 8.0s · $0.15 · parallel fan-out")).toBeInTheDocument();
  });

  it("AC-54: estimate line uses sum / cap when it exceeds the longest mean", () => {
    // would fail if the concurrency cap were ignored (would show 6.0s)
    const names = ["Alpha", "Beta", "Gamma", "Delta"];
    setup({
      agents: names.map((n, i) => agent(`a${i}`, n)),
      estimates: names.map((n, i) => est(`a${i}`, n, 6000, 0.05)),
      concurrency: 2,
    });
    expect(screen.getByText("≈ 12.0s · $0.2 · parallel fan-out")).toBeInTheDocument();
  });

  it("AC-55: agents without an estimate are counted, not summed", () => {
    // would fail if the missing agent were treated as 0 s with no marker
    setup({ estimates: [est("a1", "Alpha", 8000, 0.1), est("a2", "Beta", null, null, null, 0)] });
    expect(screen.getByText("≈ 8.0s · $0.1 · parallel fan-out")).toBeInTheDocument();
    expect(screen.getByText("+ 1 without estimate")).toBeInTheDocument();
  });

  it("AC-55: no estimate at all shows 'No estimate yet' and no time line", () => {
    // would fail if a '≈ 0.0s' line were shown
    setup({
      estimates: [est("a1", "Alpha", null, null, null, 0), est("a2", "Beta", null, null, null, 0)],
    });
    expect(screen.getByText("No estimate yet")).toBeInTheDocument();
    expect(screen.queryByText(/≈/)).not.toBeInTheDocument();
  });

  it("AC-56: fewer than two checked agents disables the run button", () => {
    // would fail if one agent could start a multi-run
    setup({ agents: [agent("a1", "Alpha"), agent("a2", "Beta", false)] });
    const btn = screen.getByRole("button", { name: "Pick at least 2 agents" });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(h.startMock).not.toHaveBeenCalled();
    // checking the second agent enables the run
    fireEvent.click(screen.getByRole("checkbox", { name: /^Beta/ }));
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("AC-57: Run starts the multi-run with the checked ids and navigates to its page", async () => {
    // would fail if unchecked agents were sent or navigation went elsewhere
    h.startMock.mockResolvedValue({ id: "mr1" });
    setup({ agents: [agent("a1", "Alpha"), agent("a2", "Beta"), agent("a3", "Gamma", false)] });
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/multi-agent/mr1"));
    expect(h.startMock).toHaveBeenCalledWith(["a1", "a2"]);
  });

  it("AC-45: a 409 multi_run_active shows the running message and a link to that run", async () => {
    // would fail if the 409 were shown as a generic error or the link missed the run id
    h.startMock.mockRejectedValue(
      new ApiError("conflict", 409, "multi_run_active", { multi_agent_run_id: "mr7" }),
    );
    setup();
    fireEvent.click(runButton());
    expect(
      await screen.findByText(/A multi-agent review is already running for this PR/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View it" })).toHaveAttribute(
      "href",
      "/multi-agent/mr7",
    );
    expect(h.push).not.toHaveBeenCalled();
  });

  it("AC-46: any other error shows the API message and keeps the selection", async () => {
    // would fail if the message were swallowed or checkboxes were reset
    h.startMock.mockRejectedValue(new ApiError("Rate limit exceeded", 429, "rate_limited"));
    setup();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Beta/ })); // uncheck
    fireEvent.click(screen.getByRole("checkbox", { name: /^Beta/ })); // re-check
    fireEvent.click(runButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Rate limit exceeded");
    expect(screen.getByRole("checkbox", { name: /^Alpha/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Beta/ })).toBeChecked();
    expect(screen.getByRole("combobox", { name: /Pick a pull request/ })).toHaveValue("p2");
    expect(h.push).not.toHaveBeenCalled();
  });

  it("AC-58: shows a link to the latest multi-run with its relative start time", () => {
    // would fail if the link pointed to the wrong id or no time were shown
    setup({ latest: { id: "mr9", ran_at: "2026-06-01T11:55:00.000Z" } });
    const link = screen.getByRole("link", { name: "View latest multi-agent review" });
    expect(link).toHaveAttribute("href", "/multi-agent/mr9");
    expect(link.parentElement).toHaveTextContent("· 5m");
  });

  it("AC-58: no link when the PR has no earlier multi-run", () => {
    // would fail if the link were always rendered
    setup({ latest: null });
    expect(
      screen.queryByRole("link", { name: "View latest multi-agent review" }),
    ).not.toBeInTheDocument();
  });

  it("AC-59: no agents shows the empty state with a Go to Agents action", () => {
    // would fail if the cards area were blank or the CTA went elsewhere
    setup({ agents: [] });
    expect(screen.getByText("Enable agents to run reviews")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Agents" }));
    expect(h.push).toHaveBeenCalledWith("/agents");
  });

  it("AC-60: failed estimates keep the cards, offer Retry, and leave the run button usable", () => {
    // would fail if the cards were hidden or the run button blocked on the estimate error
    setup({ estimatesError: true });
    expect(screen.getByText("Estimates unavailable")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(h.refetchEstimates).toHaveBeenCalledTimes(1);
  });

  it("renders LLM-written last_summary as plain text, not HTML", () => {
    // would fail if the summary were injected via dangerouslySetInnerHTML
    const evil = '<img src=x onerror="alert(1)"> <b>bold</b> **md**';
    const { container } = setup({ estimates: [est("a1", "Alpha", 8000, 0.1, evil)] });
    expect(screen.getByText(evil)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });
});
