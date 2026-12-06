import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, ContextDocList } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/context.json";

const h = vi.hoisted(() => ({
  repoId: "r1" as string | null,
  docs: undefined as unknown,
  att: undefined as unknown,
  budget: undefined as number | undefined,
  save: vi.fn(),
}));

vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: h.repoId }) }));
vi.mock("@/lib/hooks/settings", () => ({
  useSettings: () => ({ data: h.budget === undefined ? {} : { project_context_budget: h.budget } }),
}));
vi.mock("@/lib/hooks/context", () => ({
  useContextDocs: () => ({ data: h.docs, isError: false }),
  useAgentContext: () => ({ data: h.att, isError: false }),
  useSetAgentContext: () => ({ mutateAsync: h.save }),
  useContextDocContent: () => ({ data: undefined, isLoading: true, isError: false }),
}));

import { ContextTab } from "./ContextTab";

afterEach(cleanup);
beforeEach(() => {
  h.repoId = "r1";
  h.budget = undefined;
  h.save = vi.fn().mockResolvedValue(undefined);
});

const AGENT = { id: "ag1", name: "A" } as Agent;
const mkDoc = (path: string, tokens = 100) => ({
  path, name: path, dir: "", category: "docs" as const, size: 1, status: "ok" as const, tokens, used_by: 0,
});
const LIST = (paths: string[], status: "ok" | "not_cloned" = "ok"): ContextDocList => ({
  status,
  docs: status === "ok" ? paths.map((p) => mkDoc(p)) : [],
  truncated: false, scanned_at: null, heading_tokens: 10, cap: 2000,
});

function setup() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ context: messages }}>
        <ContextTab agent={AGENT} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("Agent ContextTab", () => {
  it("orders 2 attached before 5 unattached (AC-20) and shows the note (AC-31)", () => {
    h.docs = LIST(["a.md", "b.md", "c.md", "d.md", "e.md", "f.md", "g.md"]);
    h.att = { repo_id: "r1", paths: ["f.md", "c.md"], inherited: [] };
    setup();
    const order = screen
      .getAllByTestId(/^doc-row-/)
      .map((r) => r.getAttribute("data-testid")!.replace("doc-row-", ""));
    expect(order).toEqual(["f.md", "c.md", "a.md", "b.md", "d.md", "e.md", "g.md"]);
    expect(screen.getByText("2 of 7 attached")).toBeInTheDocument();
    expect(
      screen.getByText("Injected as an untrusted block (## Project context) into every run."),
    ).toBeInTheDocument();
  });

  it("inherited doc shows under 'via skill', and a doc attached both ways appears once (AC-27)", () => {
    h.docs = LIST(["specs/a.md", "docs/b.md"]);
    h.att = {
      repo_id: "r1",
      paths: ["specs/a.md"],
      inherited: [
        { path: "docs/b.md", skill_id: "s", skill_name: "Sec" },
        { path: "specs/a.md", skill_id: "s", skill_name: "Sec" },
      ],
    };
    setup();
    const inh = screen.getByTestId("inherited-row-docs/b.md");
    expect(within(inh).getByText("via Sec")).toBeInTheDocument();
    expect(screen.queryByTestId("inherited-row-specs/a.md")).toBeNull();
  });

  it("warns with both numbers when over the budget (AC-28)", () => {
    h.docs = LIST(["a.md", "b.md"]);
    h.att = { repo_id: "r1", paths: ["a.md", "b.md"], inherited: [] };
    h.budget = 150;
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("≈ 210 tokens exceeds the 150 token budget");
  });

  it("uses the 8000 default budget when settings lack the key (AC-59)", () => {
    h.docs = LIST(["a.md"]);
    h.att = { repo_id: "r1", paths: ["a.md"], inherited: [] };
    setup();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("not_cloned shows a notice and no PUT is possible (AC-32)", () => {
    h.docs = LIST([], "not_cloned");
    h.att = { repo_id: "r1", paths: [], inherited: [] };
    setup();
    expect(screen.getByText(/isn’t cloned yet/)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(h.save).not.toHaveBeenCalled();
  });

  it("no active repo shows a notice", () => {
    h.repoId = null;
    h.docs = LIST([]);
    h.att = { repo_id: "r1", paths: [], inherited: [] };
    setup();
    expect(screen.getByText("Select a repository to attach project context.")).toBeInTheDocument();
  });

  it("checking a doc saves via the agent mutation with owner and repo", () => {
    h.docs = LIST(["a.md"]);
    h.att = { repo_id: "r1", paths: [], inherited: [] };
    setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "a.md" }));
    expect(h.save).toHaveBeenCalledWith({ ownerId: "ag1", repoId: "r1", paths: ["a.md"] });
  });
});
