// Covers: S11 — AC-69 (Active in N repos), AC-70 (active/pending row text + status icon), AC-73 (empty state),
// AC-74 (20 rows max, no agent column), AC-75 (error + "Try again"), AC-76..79 (Fail CI on radiogroup, request body,
// "Any" only when stored, revert on failure), AC-82/AC-87 (disabled states), wizard opens from "Add to CI".
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, CiInstallation, CiRun } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/ci.json";

const h = vi.hoisted(() => ({
  tab: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  repo: { activeRepo: { full_name: "acme/app" } as { full_name: string } | null },
  update: { mutate: vi.fn() },
}));
vi.mock("@/lib/hooks/ci", () => ({
  useCiTab: () => h.tab,
  usePreviewCi: () => ({ mutate: vi.fn(), isPending: false }),
  useInstallCi: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));
vi.mock("@/lib/hooks/agents", () => ({ useUpdateAgent: () => h.update }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => h.repo }));

import { CiTab } from "./CiTab";

const AGENT: Agent = {
  id: "ag1",
  name: "Rev",
  description: "",
  provider: "openrouter",
  model: "m",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

const inst = (over: Partial<CiInstallation>): CiInstallation => ({
  id: "i",
  agent_id: "ag1",
  repo: "acme/app",
  target_type: "gha",
  installed_at: "2026-01-01T00:00:00Z",
  status: "active",
  agent_version: 2,
  triggers: ["opened"],
  post_as: "github_review",
  last_run_status: "succeeded",
  last_run_at: "2026-01-14T12:00:00Z",
  ...over,
});
const runN = (n: number): CiRun => ({
  id: `r${n}`, ci_installation_id: "i", pr_number: n, ran_at: "2026-01-10T09:00:00Z", status: "succeeded",
  findings_count: 1, cost_usd: 0.1, github_url: null, source: "ci", agent: "Rev", duration_s: 3, verdict: "comment", repo: "acme/app",
});

const setData = (installations: CiInstallation[], runs: CiRun[] = []) => {
  h.tab = { data: { installations, runs }, isLoading: false, isError: false, refetch: vi.fn() };
};

const renderTab = (agent: Agent = AGENT) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
      <CiTab agent={agent} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
  h.repo = { activeRepo: { full_name: "acme/app" } };
  h.update = { mutate: vi.fn() };
  setData([]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("CiTab", () => {
  it("shows the empty state with no badge and 'Update CI config' disabled (AC-73)", () => {
    renderTab();
    expect(screen.getByText("Not deployed to CI yet")).toBeInTheDocument();
    expect(screen.queryByText(/Active in/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update CI config" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add to CI" })).toBeEnabled();
  });

  it("counts only active installations in the badge and renders row text (AC-69, AC-70)", () => {
    setData([
      inst({ id: "1", repo: "acme/a" }),
      inst({ id: "2", repo: "acme/b", last_run_status: "failed" }),
      inst({ id: "3", repo: "acme/c", status: "pending", last_run_status: null, last_run_at: null, agent_version: 1 }),
    ]);
    renderTab();
    // 2 active + 1 pending -> "Active in 2 repos".
    expect(screen.getByText("Active in 2 repos")).toBeInTheDocument();
    expect(screen.getByText(/Active · Last run: succeeded · yesterday/)).toBeInTheDocument();
    expect(screen.getByText(/Active · Last run: failed/)).toBeInTheDocument();
    expect(screen.getByText(/Pending — no runs yet/)).toBeInTheDocument();
    // Stored agent version per row: two rows at v2, the pending one at v1.
    expect(screen.getAllByText("v2")).toHaveLength(2);
    expect(screen.getAllByText("v1")).toHaveLength(1);
    expect(screen.getAllByText("GitHub Actions")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "+ Add repository" })).toBeInTheDocument();
  });

  it("singularises the badge for one active repo", () => {
    setData([inst({})]);
    renderTab();
    expect(screen.getByText("Active in 1 repo")).toBeInTheDocument();
  });

  it("caps the run list at 20 rows and hides the agent column (AC-74)", () => {
    setData([inst({})], Array.from({ length: 25 }, (_, i) => runN(i + 1)));
    renderTab();
    // 1 header row + 20 data rows.
    expect(screen.getAllByRole("row")).toHaveLength(21);
    expect(screen.queryByRole("columnheader", { name: "Agent" })).not.toBeInTheDocument();
  });

  it("shows an error state with 'Try again' that refetches (AC-75)", () => {
    h.tab = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() };
    renderTab();
    expect(screen.getByText("Couldn't load CI deployment data.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.tab.refetch).toHaveBeenCalledTimes(1);
  });

  it("Fail CI on radiogroup saves { ci_fail_on } and reverts on failure (AC-76, AC-77, AC-79)", () => {
    renderTab();
    const group = screen.getByRole("radiogroup", { name: "Fail CI on" });
    const radios = within(group).getAllByRole("radio");
    // Critical, Warning +, Never only: "Any" is hidden unless stored (AC-78).
    expect(radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(["Critical", "Warning +", "Never"]);
    expect(screen.getByRole("radio", { name: "Critical" })).toBeChecked();
    expect(screen.getByText(/Exit non-zero when a finding at or above this severity lands/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Warning +" }));
    expect(h.update.mutate).toHaveBeenCalledWith({ id: "ag1", patch: { ci_fail_on: "warning" } }, expect.any(Object));
    // Optimistic selection while saving.
    expect(screen.getByRole("radio", { name: "Warning +" })).toBeChecked();

    // Failure: previous value restored and the API message is shown.
    const opts = h.update.mutate.mock.calls[0]![1] as { onError: (e: Error) => void };
    React.act(() => opts.onError(new Error("save failed")));
    expect(screen.getByRole("radio", { name: "Critical" })).toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the setting: save failed");
  });

  it("offers a fourth 'Any' option only when the stored value is any (AC-78)", () => {
    renderTab({ ...AGENT, ci_fail_on: "any" });
    expect(screen.getByRole("radio", { name: "Any" })).toBeChecked();
  });

  it("disables 'Add to CI' with a hint when no repository is connected (AC-82/87)", () => {
    h.repo = { activeRepo: null };
    renderTab();
    expect(screen.getByRole("button", { name: "Add to CI" })).toBeDisabled();
    expect(screen.getByText("Connect a repository first")).toBeInTheDocument();
  });

  it("opens the export wizard from 'Add to CI'", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to CI" }));
    expect(screen.getByRole("dialog", { name: "Export to CI" })).toBeInTheDocument();
  });
});
