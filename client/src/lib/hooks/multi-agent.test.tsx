// Covers: multiRunActiveId (409 multi_run_active gives the id; 429 gives null), useMultiAgentRun retry:false (AC-89).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock("../api", async (orig) => ({ ...(await orig<typeof import("../api")>()), api }));

import { ApiError } from "../api";
import { multiRunActiveId, useMultiAgentRun } from "./multi-agent";

// Default QueryClient (retry: 3) so only the hook's own `retry: false` can stop retries.
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => {
  api.get.mockReset();
});

describe("multiRunActiveId", () => {
  it("returns the active run id from a 409 multi_run_active", () => {
    // would fail if the id were not read from details.multi_agent_run_id
    const err = new ApiError("busy", 409, "multi_run_active", { multi_agent_run_id: "m1" });
    expect(multiRunActiveId(err)).toBe("m1");
  });

  it("returns null for a 429 (concurrency cap) even with the same details", () => {
    // would fail if any non-409 error was treated as 'already running'
    const err = new ApiError("too many", 429, "multi_run_active", { multi_agent_run_id: "m1" });
    expect(multiRunActiveId(err)).toBeNull();
  });

  it("returns null for a 409 with another code, missing details, or a non-string id", () => {
    expect(multiRunActiveId(new ApiError("x", 409, "other", { multi_agent_run_id: "m1" }))).toBeNull();
    expect(multiRunActiveId(new ApiError("x", 409, "multi_run_active"))).toBeNull();
    expect(multiRunActiveId(new ApiError("x", 409, "multi_run_active", { multi_agent_run_id: 5 }))).toBeNull();
  });

  it("returns null for non-ApiError values", () => {
    expect(multiRunActiveId(new Error("boom"))).toBeNull();
    expect(multiRunActiveId(null)).toBeNull();
  });
});

describe("useMultiAgentRun", () => {
  it("does not retry a failed fetch, so a 404 surfaces immediately (AC-89)", async () => {
    // would fail if the default retry (3 with backoff) were left on
    api.get.mockRejectedValue(new ApiError("nf", 404, "not_found"));
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith("/multi-agent-runs/m1");
  });

  it("does not fetch without an id", () => {
    renderHook(() => useMultiAgentRun(null), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});
