// Covers: S10 — AC-62 (empty state), AC-63 (refreshing button), AC-64 (load error + "Try again"),
// AC-65 (refresh error message), AC-61 (table rendered when data exists).
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/ci.json";

const h = vi.hoisted(() => ({
  runs: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  refresh: { mutate: vi.fn(), isPending: false, isError: false, error: null as Error | null },
}));
vi.mock("@/lib/hooks/ci", () => ({
  useCiRuns: () => h.runs,
  useRefreshCiRuns: () => h.refresh,
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { CiRunsView } from "./CiRunsView";

const renderView = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
      <CiRunsView />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  h.runs = { data: [], isLoading: false, isError: false, refetch: vi.fn() };
  h.refresh = { mutate: vi.fn(), isPending: false, isError: false, error: null };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CiRunsView", () => {
  it("shows the empty state and triggers a refresh from the button (AC-62)", () => {
    renderView();
    expect(screen.getByText("No CI runs yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(h.refresh.mutate).toHaveBeenCalledTimes(1);
  });

  it("disables the button and says Refreshing… while pending (AC-63)", () => {
    h.refresh.isPending = true;
    renderView();
    // A second click during an in-flight refresh would double-ingest.
    expect(screen.getByRole("button", { name: "Refreshing…" })).toBeDisabled();
  });

  it("shows the refresh error message (AC-65)", () => {
    h.refresh.isError = true;
    h.refresh.error = new Error("GITHUB_TOKEN is not configured");
    renderView();
    expect(screen.getByRole("alert")).toHaveTextContent("Refresh failed: GITHUB_TOKEN is not configured");
  });

  it("shows a load error with a 'Try again' button that refetches (AC-64)", () => {
    h.runs = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() };
    renderView();
    expect(screen.getByText("Couldn't load CI runs.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.runs.refetch).toHaveBeenCalledTimes(1);
  });

  it("renders the table (with agent column) when runs exist (AC-61)", () => {
    h.runs = {
      data: [{ id: "1", ci_installation_id: null, pr_number: 5, ran_at: "2026-01-10T09:00:00Z", status: "succeeded", findings_count: 1, cost_usd: 0.1, github_url: null, source: "ci", agent: "Rev", duration_s: 3, verdict: "comment", repo: "a/b" }],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    renderView();
    expect(screen.queryByText("No CI runs yet")).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Agent" })).toBeInTheDocument();
    expect(screen.getByText("Rev")).toBeInTheDocument();
  });
});
