import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

vi.mock("../api", () => ({
  API_BASE: "http://x",
  api: { post: vi.fn(async () => ({ finding: {} })), get: vi.fn() },
}));
vi.mock("../toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));

import { useFindingAction, useInvalidatePrRuns } from "./reviews";
import { pullKeys } from "./keys";

afterEach(() => vi.clearAllMocks());

function setup() {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const keys = () => spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
  return { wrapper, keys };
}

describe("smart-diff query invalidation", () => {
  it("pullKeys.smartDiff is the pr-smart-diff key", () => {
    expect(pullKeys.smartDiff("p1")).toEqual(["pr-smart-diff", "p1"]);
  });

  it("useFindingAction invalidates smartDiff for the PR on success", async () => {
    const { wrapper, keys } = setup();
    const { result } = renderHook(() => useFindingAction(), { wrapper });
    await act(async () => {
      result.current.mutate({ findingId: "f1", action: "dismiss", prId: "p1" });
    });
    await waitFor(() => expect(keys()).toContain(JSON.stringify(pullKeys.smartDiff("p1"))));
    expect(keys()).toContain(JSON.stringify(pullKeys.reviews("p1")));
  });

  it("useFindingAction without prId does not invalidate smartDiff", async () => {
    const { wrapper, keys } = setup();
    const { result } = renderHook(() => useFindingAction(), { wrapper });
    await act(async () => {
      result.current.mutate({ findingId: "f1", action: "accept" });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys().some((k) => k.includes("pr-smart-diff"))).toBe(false);
  });

  it("useInvalidatePrRuns invalidates smartDiff only with history:true", () => {
    const { wrapper, keys } = setup();
    const { result } = renderHook(() => useInvalidatePrRuns("p1"), { wrapper });
    act(() => result.current());
    expect(keys().some((k) => k.includes("pr-smart-diff"))).toBe(false);
    act(() => result.current({ history: true }));
    expect(keys()).toContain(JSON.stringify(pullKeys.smartDiff("p1")));
  });
});
