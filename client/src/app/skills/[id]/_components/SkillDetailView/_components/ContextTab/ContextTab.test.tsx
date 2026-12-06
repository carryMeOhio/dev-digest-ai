import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill, ContextDocList } from "@devdigest/shared";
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
  useSkillContext: () => ({ data: h.att, isError: false }),
  useSetSkillContext: () => ({ mutateAsync: h.save }),
  useContextDocContent: () => ({ data: undefined, isLoading: true, isError: false }),
}));

import { ContextTab } from "./ContextTab";

afterEach(cleanup);
beforeEach(() => {
  h.repoId = "r1";
  h.budget = undefined;
  h.save = vi.fn().mockResolvedValue(undefined);
});

const SKILL = { id: "sk1", name: "S" } as Skill;
const LIST = (paths: string[], status: "ok" | "not_cloned" = "ok"): ContextDocList => ({
  status,
  docs:
    status === "ok"
      ? paths.map((path) => ({
          path, name: path, dir: "", category: "docs" as const, size: 1,
          status: "ok" as const, tokens: 100, used_by: 0,
        }))
      : [],
  truncated: false, scanned_at: null, heading_tokens: 10, cap: 2000,
});

function setup() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ context: messages }}>
        <ContextTab skill={SKILL} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("Skill ContextTab", () => {
  it("title, 'N attached' and inheritance note (AC-34)", () => {
    h.docs = LIST(["a.md", "b.md"]);
    h.att = { repo_id: "r1", paths: ["a.md"], inherited: [] };
    setup();
    expect(screen.getByText("Project context to use")).toBeInTheDocument();
    expect(screen.getByText("1 attached")).toBeInTheDocument();
    expect(screen.getByText("Any agent using this skill inherits these documents.")).toBeInTheDocument();
  });

  it("checking saves through the skill mutation (AC-34)", () => {
    h.docs = LIST(["a.md", "b.md"]);
    h.att = { repo_id: "r1", paths: ["a.md"], inherited: [] };
    setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "b.md" }));
    expect(h.save).toHaveBeenCalledWith({ ownerId: "sk1", repoId: "r1", paths: ["a.md", "b.md"] });
  });

  it("'Serializes as' lists heading and attached paths in order (AC-35)", () => {
    h.docs = LIST(["a.md", "b.md"]);
    h.att = { repo_id: "r1", paths: ["b.md", "a.md"], inherited: [] };
    const { container } = setup();
    expect(screen.getByText("Serializes as")).toBeInTheDocument();
    expect(container.querySelector("pre")!.textContent).toBe("## Project context\nb.md\na.md");
  });

  it("skill-only total updates locally with no fetch (AC-36)", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    h.docs = LIST(["a.md", "b.md"]);
    h.att = { repo_id: "r1", paths: ["a.md"], inherited: [] };
    setup();
    expect(screen.getByText("≈ 110 tokens")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "b.md" }));
    expect(screen.getByText("≈ 210 tokens")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("warns when the skill's own docs exceed the budget (AC-58)", () => {
    h.docs = LIST(["a.md", "b.md"]);
    h.att = { repo_id: "r1", paths: ["a.md", "b.md"], inherited: [] };
    h.budget = 150;
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("exceeds the 150 token budget");
  });

  it("not_cloned shows a notice, no editor", () => {
    h.docs = LIST([], "not_cloned");
    h.att = { repo_id: "r1", paths: [], inherited: [] };
    setup();
    expect(screen.getByText(/isn’t cloned yet/)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });
});
