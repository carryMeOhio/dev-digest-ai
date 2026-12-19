// Covers: S9 — CI query hooks use retry:false (one call on failure), install invalidates the agent's tab key,
// refresh invalidates the whole ci key space.
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } };
});

import { api, ApiError } from "@/lib/api";
import { useCiTab, useCiRuns, useInstallCi, useRefreshCiRuns, usePreviewCi } from "./ci";
import { ciKeys } from "./keys";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function wrap() {
  const qc = new QueryClient(); // default retry on purpose: the hooks must override it
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, Wrapper };
}

describe("CI query hooks", () => {
  it.each([
    ["useCiTab", () => useCiTab("ag1"), "/agents/ag1/ci"],
    ["useCiRuns", () => useCiRuns(), "/ci/runs"],
  ])("%s: a failure becomes an error after exactly one call", async (_n, useHook, path) => {
    // Would fail if: the hook kept default retries, hiding the error state and repeating calls.
    vi.mocked(api.get).mockRejectedValue(new ApiError("boom", 500));
    const { Wrapper, qc } = wrap();
    renderHook(() => useHook(), { wrapper: Wrapper });
    await waitFor(() => expect(qc.getQueryCache().getAll()[0]!.state.status).toBe("error"));
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith(path);
  });

  it("useCiTab is disabled without an agent id", () => {
    const { Wrapper } = wrap();
    renderHook(() => useCiTab(undefined), { wrapper: Wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("CI mutations", () => {
  it("install posts the body and invalidates only that agent's tab key", async () => {
    vi.mocked(api.post).mockResolvedValue({ pr_url: null });
    const { Wrapper, qc } = wrap();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useInstallCi("ag1"), { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync({ repo: "a/b" });
    });
    expect(api.post).toHaveBeenCalledWith("/agents/ag1/export-ci", { repo: "a/b" });
    // Stale tab data would hide the new installation row.
    expect(spy).toHaveBeenCalledWith({ queryKey: ciKeys.tab("ag1") });
  });

  it("refresh posts and invalidates the whole ci key space", async () => {
    vi.mocked(api.post).mockResolvedValue({ ingested: 1 });
    const { Wrapper, qc } = wrap();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useRefreshCiRuns(), { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(api.post).toHaveBeenCalledWith("/ci/runs/refresh");
    expect(spy).toHaveBeenCalledWith({ queryKey: ciKeys.all });
  });

  it("preview posts to the preview endpoint and does not invalidate anything", async () => {
    vi.mocked(api.post).mockResolvedValue([]);
    const { Wrapper, qc } = wrap();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => usePreviewCi("ag1"), { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync({ repo: "a/b" });
    });
    expect(api.post).toHaveBeenCalledWith("/agents/ag1/export-ci/preview", { repo: "a/b" });
    expect(spy).not.toHaveBeenCalled();
  });
});
