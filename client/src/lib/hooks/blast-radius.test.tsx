import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const get = vi.fn();
vi.mock("../api", () => ({ API_BASE: "http://x", api: { get: (...a: unknown[]) => get(...a) } }));

import { useBlastRadius } from "./blast-radius";
import { pullKeys } from "./keys";

afterEach(() => vi.clearAllMocks());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useBlastRadius", () => {
  it("pullKeys.blastRadius is the pr-blast-radius key", () => {
    expect(pullKeys.blastRadius("p1")).toEqual(["pr-blast-radius", "p1"]);
  });

  it("fetches the PR-scoped route", async () => {
    get.mockResolvedValue({ stats: {} });
    const { result } = renderHook(() => useBlastRadius("p1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledWith("/pulls/p1/blast-radius");
  });

  it("does not fetch without a PR id", () => {
    renderHook(() => useBlastRadius(undefined), { wrapper });
    expect(get).not.toHaveBeenCalled();
  });

  it("surfaces a 404 as an error, not null", async () => {
    get.mockRejectedValue(Object.assign(new Error("Not found"), { status: 404 }));
    const { result } = renderHook(() => useBlastRadius("p1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
