import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextDoc, ContextDocList } from "@devdigest/shared";
import messages from "../../../../messages/en/context.json";

vi.mock("@/lib/hooks/context", () => ({
  useContextDocContent: (_repo: string, path: string) => ({
    data: {
      path,
      content:
        path === "evil.md"
          ? '# Title\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n![r](https://evil.example/x.png)'
          : "# Public API heading\n\nbody",
      attached_agent_ids: [],
      attached_skill_ids: [],
    },
    isLoading: false,
    isError: false,
  }),
}));

import { ContextDocsEditor } from "./ContextDocsEditor";

afterEach(cleanup);

const doc = (path: string, tokens: number | null = 100): ContextDoc => ({
  path,
  name: path.split("/").pop()!,
  dir: path.split("/").slice(0, -1).join("/"),
  category: "specs",
  size: 10,
  status: "ok",
  tokens,
  used_by: 0,
});

const DOCS = ["specs/public-api.md", "docs/a.md", "docs/b.md", "docs/c.md", "docs/d.md", "docs/e.md", "evil.md"];
const list = (over: Partial<ContextDocList> = {}): ContextDocList => ({
  status: "ok",
  docs: DOCS.map((p) => doc(p, 100)),
  truncated: false,
  scanned_at: null,
  heading_tokens: 20,
  cap: 2000,
  ...over,
});

function setup(props: Partial<React.ComponentProps<typeof ContextDocsEditor>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ context: messages }}>
        <ContextDocsEditor
          repoId="r1"
          docs={list()}
          attached={[]}
          inherited={[]}
          budget={8000}
          onSave={onSave}
          variant="agent"
          {...props}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return onSave;
}

describe("ContextDocsEditor", () => {
  it("checkbox is named by path (NFR-8) and check appends the path (AC-21)", async () => {
    const onSave = setup({ attached: ["docs/a.md"] });
    fireEvent.click(screen.getByRole("checkbox", { name: "specs/public-api.md" }));
    expect(onSave).toHaveBeenCalledWith(["docs/a.md", "specs/public-api.md"]);
  });

  it("uncheck removes the path (AC-22)", () => {
    const onSave = setup({ attached: ["docs/a.md", "docs/b.md"] });
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/a.md" }));
    expect(onSave).toHaveBeenCalledWith(["docs/b.md"]);
  });

  it("move down swaps the attached order (AC-23)", () => {
    const onSave = setup({ attached: ["docs/a.md", "docs/b.md"] });
    fireEvent.click(screen.getByRole("button", { name: /Move down: docs\/a\.md/ }));
    expect(onSave).toHaveBeenCalledWith(["docs/b.md", "docs/a.md"]);
  });

  it("'2 of 7' holds under a filter (AC-24)", () => {
    setup({ attached: ["docs/a.md", "docs/b.md"] });
    expect(screen.getByText("2 of 7 attached")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter documents"), { target: { value: "public" } });
    expect(screen.getByText("2 of 7 attached")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "docs/a.md" })).toBeNull();
  });

  it("toggle updates the total before save resolves, with no extra fetch (AC-26, NFR-3)", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    let release!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => (release = r)));
    setup({ attached: ["docs/a.md"], onSave });
    expect(screen.getByText("≈ 120 tokens")).toBeInTheDocument(); // 100 + heading 20
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/b.md" }));
    expect(screen.getByText("≈ 220 tokens")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    release();
    fetchSpy.mockRestore();
  });

  it("failed save restores the checkbox and shows an error (AC-30)", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("boom"));
    setup({ onSave });
    const box = screen.getByRole("checkbox", { name: "docs/a.md" });
    fireEvent.click(box);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/previous list was restored/));
    expect(screen.getByRole("checkbox", { name: "docs/a.md" })).toHaveAttribute("aria-checked", "false");
  });

  it("over budget shows a warning with both numbers and marks skipped docs (AC-28)", () => {
    setup({ attached: ["docs/a.md", "docs/b.md", "docs/c.md"], budget: 250 });
    expect(screen.getByRole("status")).toHaveTextContent("≈ 320 tokens exceeds the 250 token budget");
    expect(screen.getAllByText("would be skipped")).toHaveLength(1);
  });

  it("missing attached path is shown with a missing badge and excluded from the total (AC-29)", () => {
    setup({ attached: ["docs/gone.md", "docs/a.md"] });
    expect(screen.getByText("missing")).toBeInTheDocument();
    expect(screen.getByText("≈ 120 tokens")).toBeInTheDocument();
  });

  it("inherited docs appear read-only under 'via skill' and once (AC-27)", () => {
    setup({
      attached: ["docs/a.md"],
      inherited: [
        { path: "docs/a.md", skill_id: "s", skill_name: "Sec" },
        { path: "docs/b.md", skill_id: "s", skill_name: "Sec" },
      ],
    });
    expect(screen.getAllByText("via Sec")).toHaveLength(1);
    expect(screen.getByTestId("inherited-row-docs/b.md")).toBeInTheDocument();
    expect(screen.queryByTestId("inherited-row-docs/a.md")).toBeNull();
  });

  it("preview renders the doc heading (AC-33)", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Preview specs/public-api.md" }));
    expect(screen.getByRole("heading", { name: "Public API heading" })).toBeInTheDocument();
  });

  it("preview never emits script, onerror img or remote image (NFR-7)", () => {
    const { container } = { container: document.body };
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Preview evil.md" }));
    expect(container.querySelector("script")).toBeNull();
    for (const img of Array.from(container.querySelectorAll("img"))) {
      expect(img.getAttribute("onerror")).toBeNull();
      expect(img.getAttribute("src") ?? "").not.toMatch(/^https?:/);
    }
  });
});
