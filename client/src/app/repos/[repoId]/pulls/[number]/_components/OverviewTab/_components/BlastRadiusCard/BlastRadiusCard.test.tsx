import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { BlastRadiusResponse } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/blast.json";
import { BlastRadiusCard } from "./BlastRadiusCard";

const refetch = vi.fn();
let blastState: { data: BlastRadiusResponse | undefined; isLoading: boolean; isError: boolean; isFetching: boolean } = {
  data: undefined,
  isLoading: false,
  isError: false,
  isFetching: false,
};
let indexState: { status: string; degradedReason?: string } | undefined;

vi.mock("@/lib/hooks/blast-radius", () => ({
  useBlastRadius: () => ({ ...blastState, refetch }),
}));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useRepoIntelStatus: () => ({ data: indexState }),
}));
vi.mock("@/components/mermaid-diagram", () => ({
  MermaidDiagram: ({ chart }: { chart: string }) => <pre data-testid="mermaid">{chart}</pre>,
}));

afterEach(() => {
  cleanup();
  refetch.mockReset();
  indexState = undefined;
});

const DATA: BlastRadiusResponse = {
  blast: {
    changed_symbols: [
      { name: "rateLimit", file: "src/middleware/ratelimit.ts", kind: "function" },
      { name: "unused", file: "src/unused.ts", kind: "function" },
    ],
    downstream: [
      {
        symbol: "rateLimit",
        callers: [
          { name: "usersRoute", file: "src/api/users.ts", line: 52 },
          { name: "hooksRoute", file: "src/api/hooks.ts", line: 9 },
        ],
        endpoints_affected: ["GET /users"],
        crons_affected: ["nightly-sync"],
      },
      {
        symbol: "other",
        callers: [{ name: "jobRunner", file: "src/job.ts", line: 3 }],
        endpoints_affected: [],
        crons_affected: [],
      },
    ],
    summary: "s",
  },
  stats: { symbols: 2, callers: 3, endpoints: 1, crons: 1 },
  unattributed_endpoints: [],
  degraded: false,
  reason: null,
  truncated: false,
  caller_cap: 20,
};

function ready(over: Partial<BlastRadiusResponse> = {}) {
  blastState = { data: { ...DATA, ...over }, isLoading: false, isError: false, isFetching: false };
}

function renderCard(props: { repoFullName?: string | null; headSha?: string | null } = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
      <BlastRadiusCard
        prId="pr1"
        repoId="repo1"
        repoFullName={props.repoFullName === undefined ? "acme/payments-api" : props.repoFullName}
        headSha={props.headSha === undefined ? "abc123" : props.headSha}
      />
    </NextIntlClientProvider>,
  );
}

describe("BlastRadiusCard", () => {
  it("shows a loading skeleton, not the data", () => {
    blastState = { data: undefined, isLoading: true, isError: false, isFetching: true };
    renderCard();
    expect(screen.getByText("Blast radius")).toBeInTheDocument();
    expect(screen.queryByText("callers")).not.toBeInTheDocument();
  });

  it("shows an error with a working retry", () => {
    blastState = { data: undefined, isLoading: false, isError: true, isFetching: false };
    renderCard();
    expect(screen.getByText(/Couldn't load the blast radius/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("renders the stats row from the response", () => {
    ready();
    renderCard();
    expect(screen.getByText("symbols").previousSibling).toHaveTextContent("2");
    expect(screen.getByText("callers").previousSibling).toHaveTextContent("3");
    expect(screen.getByText("endpoints").previousSibling).toHaveTextContent("1");
    expect(screen.getByText("cron/jobs").previousSibling).toHaveTextContent("1");
  });

  it("opens the first symbol only, and toggles rows", () => {
    ready();
    renderCard();
    const first = screen.getByRole("button", { name: "Collapse rateLimit" });
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("src/api/users.ts:52")).toBeInTheDocument();
    const second = screen.getByRole("button", { name: "Expand other" });
    expect(second).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("src/job.ts:3")).not.toBeInTheDocument();

    fireEvent.click(second);
    expect(screen.getByText("src/job.ts:3")).toBeInTheDocument();
    fireEvent.click(first);
    expect(screen.queryByText("src/api/users.ts:52")).not.toBeInTheDocument();
  });

  it("lists only symbols that have callers, with endpoint and cron chips", () => {
    ready();
    renderCard();
    expect(screen.queryByText("unused")).not.toBeInTheDocument();
    expect(screen.getByText("GET /users")).toBeInTheDocument();
    expect(screen.getByText("nightly-sync")).toBeInTheDocument();
  });

  it("links callers to the pinned GitHub line", () => {
    ready();
    renderCard();
    expect(screen.getByText("src/api/users.ts:52").closest("a")).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/blob/abc123/src/api/users.ts#L52",
    );
  });

  it("renders plain text when the head sha or repo is missing", () => {
    ready();
    renderCard({ headSha: null });
    const el = screen.getByText("src/api/users.ts:52");
    expect(el.closest("a")).toBeNull();
  });

  it("switches to the graph view and back", () => {
    ready();
    renderCard();
    const tree = screen.getByRole("button", { name: "tree" });
    const graph = screen.getByRole("button", { name: "graph" });
    expect(tree).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("mermaid")).not.toBeInTheDocument();

    fireEvent.click(graph);
    expect(graph).toHaveAttribute("aria-pressed", "true");
    expect(tree).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("mermaid").textContent).toMatch(/^flowchart LR/);
    expect(screen.queryByText("src/api/users.ts:52")).not.toBeInTheDocument();

    fireEvent.click(tree);
    expect(screen.queryByTestId("mermaid")).not.toBeInTheDocument();
  });

  it("renders plain text when the repo name is missing", () => {
    ready();
    renderCard({ repoFullName: null });
    expect(screen.getByText("src/api/users.ts:52").closest("a")).toBeNull();
  });

  it("links callers of every symbol, not just the first", () => {
    ready();
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Expand other" }));
    expect(screen.getByText("src/job.ts:3").closest("a")).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/blob/abc123/src/job.ts#L3",
    );
  });

  it("does not offer the view toggle while loading or on error", () => {
    blastState = { data: undefined, isLoading: true, isError: false, isFetching: true };
    renderCard();
    expect(screen.queryByRole("group", { name: "Blast radius view" })).not.toBeInTheDocument();
    cleanup();
    blastState = { data: undefined, isLoading: false, isError: true, isFetching: false };
    renderCard();
    expect(screen.queryByRole("button", { name: "graph" })).not.toBeInTheDocument();
  });

  it("graph view includes symbols, callers, endpoints and crons", () => {
    ready();
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "graph" }));
    const src = screen.getByTestId("mermaid").textContent ?? "";
    for (const part of ["rateLimit", "usersRoute", "GET /users", "nightly-sync", "jobRunner"]) {
      expect(src).toContain(part);
    }
  });

  it("keeps the toggle and notice visible with unattributed endpoints and truncation together", () => {
    ready({ truncated: true, unattributed_endpoints: ["GET /orphan"] });
    indexState = { status: "partial" };
    renderCard();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText(/top 20 callers/)).toBeInTheDocument();
    expect(screen.getByText("GET /orphan")).toBeInTheDocument();
  });

  it("shows the no-symbols state", () => {
    ready({
      blast: { changed_symbols: [], downstream: [], summary: "" },
      stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
    });
    renderCard();
    expect(screen.getByText(/No changed symbols found/)).toBeInTheDocument();
  });

  it("shows the no-downstream state", () => {
    ready({
      blast: { ...DATA.blast, downstream: [] },
      stats: { symbols: 2, callers: 0, endpoints: 0, crons: 0 },
    });
    renderCard();
    expect(screen.getByText("2 changed symbol(s), no downstream callers found.")).toBeInTheDocument();
  });

  it("shows the truncated note with the cap", () => {
    ready({ truncated: true, caller_cap: 20 });
    renderCard();
    expect(screen.getByText(/top 20 callers/)).toBeInTheDocument();
  });

  it("shows unattributed endpoints", () => {
    ready({ unattributed_endpoints: ["GET /orphan"] });
    renderCard();
    expect(screen.getByText("Endpoints not tied to a symbol")).toBeInTheDocument();
    expect(screen.getByText("GET /orphan")).toBeInTheDocument();
  });

  it("shows no index notice for a full index", () => {
    ready();
    indexState = { status: "full" };
    renderCard();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it.each([
    [{ status: "partial" }, false, null, /index is partial/],
    [{ status: "failed" }, true, "no_data", /Indexing failed/],
    [{ status: "degraded", degradedReason: "no_data" }, true, "no_data", /isn't indexed yet/],
    [{ status: "full" }, true, "index_partial", /best-effort scan/],
    [{ status: "degraded", degradedReason: "flag_off" }, true, "no_data", /turned off/],
  ])("shows an index notice alongside the data (%j)", (state, degraded, reason, text) => {
    ready({ degraded, reason });
    indexState = state;
    renderCard();
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(screen.getByText("GET /users")).toBeInTheDocument();
  });
});
