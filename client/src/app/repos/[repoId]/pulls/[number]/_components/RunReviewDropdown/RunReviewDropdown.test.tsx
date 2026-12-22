// Covers: AC-36 (agent list, pre-checked enabled, disabled label, estimate hint), AC-37 (Clear),
// AC-38 (run disabled at 0), AC-39 (single -> useRunReview), AC-40 (multi -> multi-run + results link),
// AC-42 (Configure agents navigation), AC-43 (no agents), AC-44 (merged warning, run allowed),
// AC-45 (409 multi_run_active), AC-46 (other errors keep selection), NFR-9 (checkbox accessible names).
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ApiError } from "@/lib/api";
import messages from "../../../../../../../../messages/en/prReview.json";
import runsMessages from "../../../../../../../../messages/en/runs.json";

const h = vi.hoisted(() => ({
  agents: [] as { id: string; name: string; model: string; enabled: boolean }[],
  estimates: undefined as undefined | { estimates: { agent_id: string; mean_duration_ms: number | null }[] },
  push: vi.fn(),
  single: vi.fn(),
  multi: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn() }),
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: h.agents }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunReview: () => ({ mutateAsync: h.single, isPending: false }),
}));
vi.mock("@/lib/hooks/multi-agent", async () => {
  const { ApiError: AE } = await import("@/lib/api");
  return {
    useAgentEstimates: () => ({ data: h.estimates }),
    useStartMultiAgentRun: () => ({ mutateAsync: h.multi, isPending: false }),
    multiRunActiveId: (err: unknown) =>
      err instanceof AE && err.status === 409 && err.code === "multi_run_active"
        ? ((err.details as { multi_agent_run_id?: string })?.multi_agent_run_id ?? null)
        : null,
  };
});

import { RunReviewDropdown } from "./RunReviewDropdown";

const SEC = { id: "a1", name: "Security", model: "m", enabled: true };
const PERF = { id: "a2", name: "Perf", model: "m", enabled: true };
const OFF = { id: "a3", name: "Style", model: "m", enabled: false };

beforeEach(() => {
  h.agents = [SEC, PERF, OFF];
  h.estimates = { estimates: [{ agent_id: "a1", mean_duration_ms: 8200 }] };
  h.push.mockReset();
  h.single.mockReset().mockResolvedValue({ runs: [{ run_id: "r1" }] });
  h.multi.mockReset().mockResolvedValue({ id: "m1", columns: [{ run_id: "c1" }, { run_id: "c2" }] });
});
afterEach(cleanup);

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages, runs: runsMessages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

function open(props: Partial<React.ComponentProps<typeof RunReviewDropdown>> = {}) {
  renderWithIntl(<RunReviewDropdown prId="pr1" {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /Run Review/ }));
}

// The trigger and the 1-agent run button share the label "Run Review"; the popover one comes last.
const popoverRunBtn = () => {
  const all = screen.getAllByRole("button", { name: /^Run (Review|multi-agent review)/ });
  return all[all.length - 1]!;
};

describe("RunReviewDropdown (smoke)", () => {
  it("renders the trigger label", () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    expect(screen.getByText("Run Review")).toBeInTheDocument();
  });

  it("keeps the popover closed until the trigger is clicked", () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    // would fail if the picker rendered eagerly
    expect(screen.queryByText("Pick agents to run")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Run Review/ }));
    expect(screen.getByText("Pick agents to run")).toBeInTheDocument();
  });
});

describe("RunReviewDropdown picker", () => {
  it("AC-36/NFR-9: one named checkbox per agent, enabled pre-checked, disabled labelled, estimate hint or dash", () => {
    open();
    // would fail if disabled agents were pre-checked or the estimate hint were missing
    const sec = screen.getByRole("checkbox", { name: "Security · ~8.2s" });
    const perf = screen.getByRole("checkbox", { name: "Perf · —" });
    const off = screen.getByRole("checkbox", { name: "Style · — · disabled" });
    expect(sec).toHaveAttribute("aria-checked", "true");
    expect(perf).toHaveAttribute("aria-checked", "true");
    expect(off).toHaveAttribute("aria-checked", "false");
  });

  it("AC-37/AC-38: Clear unchecks all and disables the run button", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    for (const cb of screen.getAllByRole("checkbox")) expect(cb).toHaveAttribute("aria-checked", "false");
    // would fail if run stayed enabled with nothing selected
    expect(popoverRunBtn()).toBeDisabled();
  });

  it("AC-39: exactly one checked agent runs the single-run path with its id and not the multi path", async () => {
    const onRunStart = vi.fn();
    const onRunsStarted = vi.fn();
    const onRunSettled = vi.fn();
    open({ onRunStart, onRunsStarted, onRunSettled });
    fireEvent.click(screen.getByRole("checkbox", { name: "Perf · —" })); // uncheck, leaving Security
    fireEvent.click(popoverRunBtn());
    await waitFor(() => expect(onRunSettled).toHaveBeenCalled());
    expect(h.single).toHaveBeenCalledWith({ prId: "pr1", agentId: "a1" });
    expect(h.multi).not.toHaveBeenCalled();
    expect(onRunStart).toHaveBeenCalled();
    expect(onRunsStarted).toHaveBeenCalledWith(["r1"]);
  });

  it("AC-40: two or more checked agents start a multi-run with their ids and show a results link", async () => {
    const onRunsStarted = vi.fn();
    open({ onRunsStarted });
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));
    const link = await screen.findByRole("link", { name: "Open results" });
    expect(h.multi).toHaveBeenCalledWith(["a1", "a2"]);
    expect(h.single).not.toHaveBeenCalled();
    expect(link).toHaveAttribute("href", "/multi-agent/m1");
    expect(onRunsStarted).toHaveBeenCalledWith(["c1", "c2"]);
  });

  it("AC-42: Configure agents navigates to /multi-agent?pr=<prId>", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Configure agents/ }));
    expect(h.push).toHaveBeenCalledWith("/multi-agent?pr=pr1");
  });

  it("AC-43: no agents shows a create link to /agents and no checkboxes", () => {
    h.agents = [];
    open();
    const link = screen.getByRole("link", { name: "No agents yet — create one" });
    expect(link).toHaveAttribute("href", "/agents");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("AC-44: merged PR shows the warning in the popover and still allows running", async () => {
    const onRunSettled = vi.fn();
    open({ warnMerged: true, onRunSettled });
    expect(screen.getByText("Already merged — review is informational")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));
    await waitFor(() => expect(onRunSettled).toHaveBeenCalled());
    expect(h.multi).toHaveBeenCalled();
  });

  it("AC-44: no merged warning for an open PR", () => {
    open();
    expect(screen.queryByText("Already merged — review is informational")).not.toBeInTheDocument();
  });

  it("AC-45: 409 multi_run_active shows the already-running message with a link to the active run", async () => {
    h.multi.mockRejectedValue(
      new ApiError("conflict", 409, "multi_run_active", { multi_agent_run_id: "active-9" }),
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (2)" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("A multi-agent review is already running for this PR");
    expect(screen.getByRole("link", { name: "View it" })).toHaveAttribute("href", "/multi-agent/active-9");
  });

  it("AC-46: other errors show the API message, no active-run link, and keep the selection", async () => {
    h.multi.mockRejectedValue(new ApiError("Rate limit exceeded", 429, "rate_limited"));
    const onRunSettled = vi.fn();
    open({ onRunSettled });
    fireEvent.click(screen.getByRole("checkbox", { name: "Style · — · disabled" })); // add a third
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (3)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Rate limit exceeded");
    expect(screen.queryByRole("link", { name: "View it" })).not.toBeInTheDocument();
    // would fail if the selection were reset after the error
    expect(screen.getByRole("checkbox", { name: "Style · — · disabled" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Run multi-agent review (3)" })).toBeInTheDocument();
    expect(onRunSettled).toHaveBeenCalled();
  });
});
