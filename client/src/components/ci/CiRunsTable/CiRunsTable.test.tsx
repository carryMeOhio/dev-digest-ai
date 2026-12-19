// Covers: S10 — AC-61 (rows in given order with all columns), AC-66 ("—" and "Deleted agent"),
// NFR-3 (non-https github_url renders no anchor; markup in agent name renders literally), showAgent=false drops the column.
import React from "react";
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CiRun } from "@devdigest/shared";
import messages from "../../../../messages/en/ci.json";
import { CiRunsTable } from "./CiRunsTable";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const run = (over: Partial<CiRun>): CiRun => ({
  id: "r",
  ci_installation_id: "i",
  pr_number: 12,
  ran_at: "2026-01-10T09:00:00Z",
  status: "succeeded",
  findings_count: 3,
  cost_usd: 0.0123,
  github_url: "https://github.com/acme/app/actions/runs/1",
  source: "ci",
  agent: "Security Reviewer",
  duration_s: 75,
  verdict: "request_changes",
  repo: "acme/app",
  ...over,
});

const renderTable = (runs: CiRun[], showAgent = true) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
      <CiRunsTable runs={runs} showAgent={showAgent} />
    </NextIntlClientProvider>,
  );

describe("CiRunsTable", () => {
  it("renders rows in the given order with all columns (AC-61)", () => {
    renderTable([run({ id: "a", pr_number: 12 }), run({ id: "b", pr_number: 11, agent: "Other", findings_count: 0 })]);
    const rows = screen.getAllByRole("row").slice(1);
    // Order is preserved (API sends newest first).
    expect(within(rows[0]!).getByText("#12")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("#11")).toBeInTheDocument();
    for (const h of ["Timestamp", "Pull request", "Repository", "Agent", "Verdict", "Findings", "Cost", "Duration"]) {
      expect(screen.getByRole("columnheader", { name: h })).toBeInTheDocument();
    }
    // PR links to GitHub; View link points at the run; duration 75s -> 1m 15s.
    expect(within(rows[0]!).getByRole("link", { name: "#12" })).toHaveAttribute("href", "https://github.com/acme/app/pull/12");
    expect(within(rows[0]!).getByRole("link", { name: "View" })).toHaveAttribute("href", "https://github.com/acme/app/actions/runs/1");
    expect(within(rows[0]!).getByText("1m 15s")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("request_changes")).toBeInTheDocument();
  });

  it("shows em dashes for missing values and 'Deleted agent' for a null agent (AC-66)", () => {
    renderTable([
      run({ agent: null, pr_number: null, verdict: null, findings_count: null, cost_usd: null, duration_s: null, repo: null, github_url: null, status: null }),
    ]);
    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("Deleted agent")).toBeInTheDocument();
    // PR, repo, verdict, findings, duration and View all fall back to "—"; no links at all.
    expect(within(row).getAllByText("—").length).toBeGreaterThanOrEqual(5);
    expect(within(row).queryAllByRole("link")).toHaveLength(0);
  });

  it("renders a javascript: URL as plain text and agent markup literally (NFR-3)", () => {
    renderTable([run({ github_url: "javascript:alert(1)", agent: "<img src=x onerror=alert(1)>", repo: "a/b c" })]);
    // Unsafe scheme -> no View anchor.
    expect(screen.queryByRole("link", { name: "View" })).not.toBeInTheDocument();
    // Agent name is text, not an element. A repo that is not plain owner/name gets no PR link either.
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link", { name: "#12" })).not.toBeInTheDocument();
  });

  it("omits the Agent column when showAgent is false", () => {
    renderTable([run({})], false);
    expect(screen.queryByRole("columnheader", { name: "Agent" })).not.toBeInTheDocument();
    expect(screen.queryByText("Security Reviewer")).not.toBeInTheDocument();
  });
});
