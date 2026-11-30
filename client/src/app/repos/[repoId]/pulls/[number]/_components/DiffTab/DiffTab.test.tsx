import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SmartDiff } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { mkFile, mkFinding } from "./fixtures.test-data";

const mutate = vi.fn();
const replace = vi.fn();
let searchString = "";
let smartState: { data?: SmartDiff; isLoading: boolean; isError: boolean } = {
  isLoading: false,
  isError: false,
};

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchString),
  useRouter: () => ({ replace }),
  usePathname: () => "/repos/r1/pulls/482",
}));
vi.mock("@/lib/hooks/pulls", () => ({ useSmartDiff: () => smartState }));
vi.mock("@/lib/hooks/reviews", () => ({
  usePrComments: () => ({ data: [] }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useFindingAction: () => ({ mutate, isPending: false }),
}));

import { DiffTab } from "./DiffTab";

const smartOf = (summary: string | null = null): SmartDiff => ({
  groups: [
    {
      role: "core",
      files: [{ path: "src/api.ts", pseudocode_summary: summary, additions: 2, deletions: 1, finding_lines: [12] }],
    },
    {
      role: "wiring",
      files: [{ path: "src/config.ts", pseudocode_summary: null, additions: 2, deletions: 1, finding_lines: [] }],
    },
  ],
  split_suggestion: { too_big: false, total_lines: 6, proposed_splits: [] },
});

const FILES = [mkFile("src/config.ts"), mkFile("src/api.ts")];
const OPEN = mkFinding({ id: "f1", file: "src/config.ts", severity: "CRITICAL", title: "Hardcoded secret" });

function renderTab(findings = [OPEN], files = FILES) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <DiffTab
        prId="pr1"
        filesCount={2}
        files={files}
        additions={4}
        deletions={2}
        findings={findings}
        repoFullName="acme/payments-api"
        headSha="abc123"
      />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  searchString = "";
  smartState = { data: smartOf(), isLoading: false, isError: false };
});
afterEach(() => {
  cleanup();
  mutate.mockReset();
  replace.mockReset();
});

describe("DiffTab smart order", () => {
  it("renders the title, summary line and collapsed role groups", () => {
    renderTab();
    expect(screen.getByText(/Reviewer-ordered diff/)).toHaveTextContent("2 files · +4 −2");
    expect(screen.getByRole("button", { name: /Core logic/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /Wiring/ })).toBeInTheDocument();
    expect(screen.queryByText("src/config.ts")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "true");
  });

  it("flags the group whose file has an open finding", () => {
    renderTab();
    const wiring = screen.getByRole("button", { name: /Wiring/ });
    expect(within(wiring).getByLabelText("1 file with open findings")).toBeInTheDocument();
    const core = screen.getByRole("button", { name: /Core logic/ });
    expect(within(core).queryByLabelText(/with open findings/)).not.toBeInTheDocument();
  });

  it("writes order=original to the URL when switching", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(replace).toHaveBeenCalledWith("/repos/r1/pulls/482?order=original");
  });
});

describe("DiffTab original order", () => {
  beforeEach(() => {
    searchString = "order=original";
  });

  it("renders the flat list in GitHub order with no group headers", () => {
    renderTab();
    expect(screen.queryByRole("button", { name: /Core logic/ })).not.toBeInTheDocument();
    const paths = screen.getAllByText(/^src\/.*\.ts$/).map((n) => n.textContent);
    expect(paths).toEqual(["src/config.ts", "src/api.ts"]);
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
  });

  it("clears the param when switching back to smart", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(replace).toHaveBeenCalledWith("/repos/r1/pulls/482");
  });

  it("shows the file dot, the inline card under line 12 and the severity pill", () => {
    renderTab();
    expect(screen.getByLabelText("1 open finding")).toBeInTheDocument();
    expect(screen.getByLabelText("critical finding on this line")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
    // the card renders directly under the row of new line 12 ("added twelve")
    const row = screen.getAllByText("added twelve")[0]!.closest("div")!;
    expect(row.parentElement).toContainElement(screen.getByText("Hardcoded secret"));
    // not under a different line
    const other = screen.getAllByText("ctx ten")[0]!.closest("div")!;
    expect(other.parentElement).not.toContainElement(screen.getByText("Hardcoded secret"));
  });

  it("a dismissed finding still renders but gets no file dot", () => {
    renderTab([{ ...OPEN, dismissed_at: "2026-01-01T00:00:00Z" }]);
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
    expect(screen.queryByLabelText(/open finding/)).not.toBeInTheDocument();
  });

  it("Dismiss and Accept call the mutation with the finding id, action and prId", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: /Dismiss/ }));
    expect(mutate).toHaveBeenCalledWith({ findingId: "f1", action: "dismiss", prId: "pr1" });
    fireEvent.click(screen.getByRole("button", { name: /Accept/ }));
    expect(mutate).toHaveBeenLastCalledWith({ findingId: "f1", action: "accept", prId: "pr1" });
  });

  it("renders findings off the changed lines in the file-level block", () => {
    renderTab([mkFinding({ id: "off", file: "src/config.ts", start_line: 99, end_line: 99, title: "Off-patch issue" })]);
    expect(screen.getByText("Findings outside the changed lines")).toBeInTheDocument();
    expect(screen.getByText("Off-patch issue")).toBeInTheDocument();
  });

  it("omits the file-level block when everything is anchored", () => {
    renderTab();
    expect(screen.queryByText("Findings outside the changed lines")).not.toBeInTheDocument();
  });

  it("shows 'What this does' only when the summary is non-null", () => {
    smartState = { data: smartOf("Adds the public API."), isLoading: false, isError: false };
    renderTab();
    expect(screen.getByText("What this does:")).toBeInTheDocument();
    expect(screen.getByText(/Adds the public API\./)).toBeInTheDocument();
    cleanup();
    smartState = { data: smartOf(null), isLoading: false, isError: false };
    renderTab();
    expect(screen.queryByText("What this does:")).not.toBeInTheDocument();
  });
});

describe("DiffTab fallbacks", () => {
  it("while loading: flat list and a disabled toggle", () => {
    smartState = { isLoading: true, isError: false };
    renderTab();
    expect(screen.queryByRole("button", { name: /Core logic/ })).not.toBeInTheDocument();
    expect(screen.getByText("src/config.ts")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Smart order" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Original order" })).toBeDisabled();
  });

  it("on error: flat list and a disabled toggle", () => {
    smartState = { isLoading: false, isError: true };
    renderTab();
    expect(screen.queryByRole("button", { name: /Core logic/ })).not.toBeInTheDocument();
    expect(screen.getByText("src/api.ts")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Original order" })).toBeDisabled();
  });

  it("when the server returns no groups: every file still shows, grouped under Wiring", () => {
    smartState = {
      data: { groups: [], split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] } },
      isLoading: false,
      isError: false,
    };
    renderTab();
    const wiring = screen.getByRole("button", { name: /Wiring/ });
    expect(wiring).toHaveTextContent("2 files");
    fireEvent.click(wiring);
    expect(screen.getByText("src/config.ts")).toBeInTheDocument();
    expect(screen.getByText("src/api.ts")).toBeInTheDocument();
  });
});
