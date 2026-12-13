// Covers: AC-72 (failed eval queries surface isError, never auto-retry: retry:false), AC-38 (runs poll every 2s only while a run is running),
// conflictDetails (409 eval_case_exists payload parsing used by AC-11)
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } };
});

import { api, ApiError } from "@/lib/api";
import {
  conflictDetails,
  useEvalCases,
  useEvalCompare,
  useEvalDashboard,
  useEvalRun,
  useEvalRuns,
} from "./eval";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function wrap() {
  const qc = new QueryClient(); // default retry (3) on purpose: the hooks must override it
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, Wrapper };
}

describe("AC-72 no automatic retry", () => {
  const cases: Array<[string, () => unknown]> = [
    ["dashboard", () => useEvalDashboard()],
    ["cases", () => useEvalCases("ag1")],
    ["runs", () => useEvalRuns("ag1", 30)],
    ["run", () => useEvalRun("r1")],
    ["compare", () => useEvalCompare("a", "b")],
  ];
  it.each(cases)("%s: a rejection becomes isError after exactly one call", async (_n, useHook) => {
    // Would fail if: a hook kept the default retry (3x with backoff) so the error state never appeared / calls repeated.
    vi.mocked(api.get).mockRejectedValue(new ApiError("boom", 500));
    const { Wrapper, qc } = wrap();
    renderHook(() => useHook(), { wrapper: Wrapper });
    await waitFor(() => expect(qc.getQueryCache().getAll()[0]!.state.status).toBe("error"));
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

describe("AC-38 polling while running", () => {
  const interval = async (runs: Array<{ status: string }>) => {
    vi.mocked(api.get).mockResolvedValue({ runs });
    const { Wrapper, qc } = wrap();
    renderHook(() => useEvalRuns("ag1", 30), { wrapper: Wrapper });
    await waitFor(() => expect(qc.getQueryCache().getAll()[0]!.state.status).toBe("success"));
    const q = qc.getQueryCache().getAll()[0]!;
    const fn = (q.options as unknown as { refetchInterval: (q: unknown) => number | false }).refetchInterval;
    return fn(q);
  };
  it("polls every 2000ms when a run is running", async () => {
    // Would fail if: progress never refreshed.
    expect(await interval([{ status: "completed" }, { status: "running" }])).toBe(2000);
  });
  it("does not poll when nothing is running", async () => {
    // Would fail if: idle pages hammered the API.
    expect(await interval([{ status: "completed" }])).toBe(false);
  });
});

describe("conflictDetails", () => {
  it("returns case_id/agent_id from an ApiError with valid details", () => {
    // Would fail if: the existing case link could not be built (AC-11).
    const e = new ApiError("exists", 409, "eval_case_exists", { case_id: "c9", agent_id: "ag2" });
    expect(conflictDetails(e)).toEqual({ case_id: "c9", agent_id: "ag2" });
  });
  it("returns null for other errors or malformed details", () => {
    // Would fail if: any error were treated as a duplicate conflict.
    expect(conflictDetails(new Error("x"))).toBeNull();
    expect(conflictDetails(new ApiError("x", 409, "c", { nope: 1 }))).toBeNull();
  });
});
