import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock("../api", () => ({ api }));

import { useContextDocs, useAttachToggle } from "./context";

// Default QueryClient (retry: 3) so only the hook's own `retry: false` can stop retries.
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => {
  api.get.mockReset();
  api.put.mockReset();
  api.post.mockReset();
});

describe("context hooks", () => {
  it("does not retry a failed doc list (AC-10)", async () => {
    api.get.mockRejectedValue(new Error("scan failed"));
    const { result } = renderHook(() => useContextDocs("r1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("attach toggle PUTs the current list with the new path last (AC-57)", async () => {
    api.get.mockResolvedValue({ repo_id: "r1", paths: ["x.md", "y.md"], inherited: [] });
    api.put.mockResolvedValue({ repo_id: "r1", paths: ["x.md", "y.md", "z.md"], inherited: [] });
    const { result } = renderHook(() => useAttachToggle(), { wrapper });
    await result.current.mutateAsync({ kind: "agent", ownerId: "a1", repoId: "r1", path: "z.md", attach: true });
    expect(api.put).toHaveBeenCalledWith("/agents/a1/context/r1", { paths: ["x.md", "y.md", "z.md"] });
  });

  it("attach toggle detach removes only that path", async () => {
    api.get.mockResolvedValue({ repo_id: "r1", paths: ["x.md", "y.md"], inherited: [] });
    api.put.mockResolvedValue({ repo_id: "r1", paths: ["y.md"], inherited: [] });
    const { result } = renderHook(() => useAttachToggle(), { wrapper });
    await result.current.mutateAsync({ kind: "skill", ownerId: "s1", repoId: "r1", path: "x.md", attach: false });
    expect(api.put).toHaveBeenCalledWith("/skills/s1/context/r1", { paths: ["y.md"] });
  });
});
