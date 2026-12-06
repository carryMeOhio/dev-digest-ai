import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ContextDocList } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/context.json";

const h = vi.hoisted(() => ({
  docsState: {} as { data?: unknown; isLoading?: boolean; isError?: boolean },
  refetch: vi.fn(),
  rescanMutate: vi.fn(),
  rescanPending: false,
  toggleMutate: vi.fn(),
  content: { attached_agent_ids: ["a1"], attached_skill_ids: [] as string[] },
}));

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/repo-not-found", () => ({ RepoNotFound: () => <div>nf</div> }));
vi.mock("@/lib/toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { full_name: "acme/api" }, repoId: "r1" }),
  useRepoNotFound: () => false,
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [{ id: "a1", name: "Agent A" }, { id: "a2", name: "Agent B" }] }),
}));
vi.mock("@/lib/hooks/skills", () => ({ useSkills: () => ({ data: [{ id: "s1", name: "Skill S" }] }) }));
vi.mock("@/lib/hooks/context", () => ({
  useContextDocs: () => ({ ...h.docsState, refetch: h.refetch }),
  useRescanContext: () => ({ mutate: h.rescanMutate, isPending: h.rescanPending }),
  useContextDocContent: (_r: string, p: string | null) => ({
    data: p ? { path: p, content: "# Doc heading\nbody", ...h.content } : undefined,
    isLoading: false,
    isError: false,
  }),
  useAttachToggle: () => ({ mutate: h.toggleMutate }),
}));

import { ProjectContextView } from "./ProjectContextView";

afterEach(cleanup);
beforeEach(() => {
  h.rescanPending = false;
  h.refetch.mockReset();
  h.rescanMutate.mockReset();
  h.toggleMutate.mockReset();
});

const base = { size: 10, used_by: 0 };
const LIST: ContextDocList = {
  status: "ok",
  truncated: false,
  scanned_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  heading_tokens: 5,
  cap: 2000,
  docs: [
    { ...base, path: "docs/a.md", name: "a.md", dir: "docs", category: "docs", status: "ok", tokens: 40, used_by: 2 },
    { ...base, path: "specs/b.md", name: "b.md", dir: "specs", category: "specs", status: "ok", tokens: 60 },
    { ...base, path: "big.md", name: "big.md", dir: "", category: "other", status: "too_large", tokens: null },
    { ...base, path: "bad.md", name: "bad.md", dir: "", category: "other", status: "unreadable", tokens: null },
  ],
};

function setup(data: unknown = LIST, extra: Record<string, unknown> = {}) {
  h.docsState = { data, isLoading: false, isError: false, ...extra };
  return render(
    <NextIntlClientProvider locale="en" messages={{ context: messages }}>
      <ProjectContextView repoId="r1" />
    </NextIntlClientProvider>,
  );
}

describe("ProjectContextView", () => {
  it("lists rows with category chips (AC-1)", () => {
    setup();
    const list = screen.getByRole("group", { name: "Documents" });
    expect(list).toHaveTextContent("a.md");
    expect(list).toHaveTextContent("specs");
    expect(list).toHaveTextContent("≈ 40 tokens");
  });

  it("selecting a row renders the heading and 'Used by 2 agents' (AC-4)", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /a\.md/ }));
    expect(screen.getByRole("heading", { name: "Doc heading" })).toBeInTheDocument();
    expect(screen.getByText("Used by 2 agents")).toBeInTheDocument();
  });

  it("Refresh triggers a rescan; busy label while pending (AC-6)", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    expect(h.rescanMutate).toHaveBeenCalled();
    cleanup();
    h.rescanPending = true;
    setup();
    expect(screen.getByRole("button", { name: /Refreshing…/ })).toBeDisabled();
  });

  it("footer shows count and relative time (AC-7)", () => {
    setup();
    expect(screen.getByText(/4 docs · scanned/)).toHaveTextContent(/5/);
  });

  it("empty state names .md files, not only .devdigest/specs (AC-9)", () => {
    setup({ ...LIST, docs: [] });
    const body = screen.getByText(/Every tracked \.md file/);
    expect(body.textContent).toMatch(/node_modules/);
    expect(body.textContent).not.toMatch(/\.devdigest\/specs/);
  });

  it("error state offers retry (AC-10)", () => {
    setup(undefined, { isError: true });
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it("is read-only: no edit/upload/coverage controls (AC-16)", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /a\.md/ }));
    expect(screen.queryByRole("button", { name: /edit|upload|new file|new folder|coverage/i })).toBeNull();
  });

  it("Attach to… shows current attachments and toggling attaches (AC-17, AC-57)", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /a\.md/ }));
    fireEvent.click(screen.getByRole("button", { name: "Attach to…" }));
    expect(screen.getByRole("checkbox", { name: "Agent A" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "Agent B" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("checkbox", { name: "Agent B" }));
    expect(h.toggleMutate.mock.calls[0]![0]).toEqual({
      kind: "agent", ownerId: "a2", repoId: "r1", path: "docs/a.md", attach: true,
    });
  });

  it("Escape closes the Attach menu", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /a\.md/ }));
    fireEvent.click(screen.getByRole("button", { name: "Attach to…" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("not_cloned notice (AC-54)", () => {
    setup({ ...LIST, status: "not_cloned", docs: [] });
    expect(screen.getByText("Repository not cloned")).toBeInTheDocument();
  });

  it("truncation notice contains the cap (AC-55)", () => {
    setup({ ...LIST, truncated: true });
    expect(screen.getByText(/first 2000 docs/)).toBeInTheDocument();
  });

  it("too_large / unreadable show badges and a notice without Attach (AC-56)", () => {
    setup();
    expect(screen.getByText("too large")).toBeInTheDocument();
    expect(screen.getByText("unreadable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /big\.md/ }));
    expect(screen.getByText(/too large to be used as project context/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Attach to…" })).toBeNull();
  });
});
