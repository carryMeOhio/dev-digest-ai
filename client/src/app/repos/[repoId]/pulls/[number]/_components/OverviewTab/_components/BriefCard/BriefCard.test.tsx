import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBriefRecord, PrIntentRecord, ReviewRecord } from "@devdigest/shared";
import brief from "../../../../../../../../../../messages/en/brief.json";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import blast from "../../../../../../../../../../messages/en/blast.json";
import { ApiError } from "@/lib/api";
import { useInvalidatePrRuns } from "@/lib/hooks/reviews";
import { BriefCard } from "./BriefCard";

const replace = vi.fn();
let searchString = "tab=overview";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchString),
  useRouter: () => ({ replace }),
  usePathname: () => "/repos/r1/pulls/482",
}));

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));

const REC: PrBriefRecord = {
  pr_id: "pr1",
  status: "ready",
  error: null,
  summary: "Adds rate limiting to public endpoints.",
  risk_areas: [
    { title: "Auth surface touched", explanation: "Middleware order matters.", severity: "high", kind: "auth", file: "src/config.ts", line: 12 },
    { title: "New dependency", explanation: "ioredis added.", severity: "low", kind: "dependency", file: "package.json", line: null },
  ],
  review_focus: [
    { file: "src/config.ts", line: 12, reason: "check limits" },
    { file: "src/a b#c.ts", line: null, reason: "<img src=x onerror=alert(1)>" },
  ],
  model: "gpt-4.1",
  tokens_in: 8200,
  tokens_out: 1300,
  cost_usd: 0.014,
  head_sha: "abc",
  generated_at: "2026-01-01T00:00:00Z",
  stale: false,
};

const INTENT: PrIntentRecord = {
  pr_id: "pr1",
  intent: "Add rate limiting.",
  in_scope: ["limiter"],
  out_of_scope: [],
  risk_areas: [{ label: "CHIP_LABEL_SHOULD_NOT_SHOW", kind: "perf" }],
  confidence: "high",
  confidence_reasons: [],
  sources: [],
  generated_at: "2026-01-01T00:00:00Z",
  status: "ready",
} as PrIntentRecord;

const REVIEW = {
  id: "rv1",
  kind: "review",
  verdict: "request_changes",
  score: 61,
  summary: "x",
  created_at: "2026-02-01T00:00:00Z",
  findings: [
    { severity: "CRITICAL", dismissed_at: null },
    { severity: "CRITICAL", dismissed_at: null },
    { severity: "MAJOR", dismissed_at: null },
  ],
} as unknown as ReviewRecord;

interface World {
  brief: PrBriefRecord | null | "error" | "pending";
  intent: PrIntentRecord | null;
  reviews: ReviewRecord[];
}
let world: World;
const never = () => new Promise(() => undefined);

beforeEach(() => {
  world = { brief: REC, intent: INTENT, reviews: [REVIEW] };
  searchString = "tab=overview";
  get.mockImplementation(async (url: string) => {
    if (url.endsWith("/brief")) {
      if (world.brief === "pending") return never();
      if (world.brief === "error") throw new ApiError("boom", 500);
      if (world.brief === null) throw new ApiError("nf", 404, "brief_not_found");
      return world.brief;
    }
    if (url.endsWith("/intent")) {
      if (world.intent) return world.intent;
      throw new ApiError("nf", 404);
    }
    if (url.endsWith("/reviews")) return world.reviews;
    return never(); // blast radius, index-state: stay loading
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderCard(extra?: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={{ brief, prReview, blast }}>
          <BriefCard prId="pr1" repoId="r1" repoFullName="acme/api" headSha="abc" />
          {extra}
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  };
}
const generateCalls = () => post.mock.calls.filter((c) => String(c[0]).endsWith("/brief/generate"));

describe("BriefCard empty / loading / error states", () => {
  it("shows a skeleton and no button while loading (AC-30)", () => {
    world.brief = "pending";
    renderCard();
    expect(screen.getByTestId("brief-skeleton")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("404 shows the explanation and Generate brief; clicking POSTs, then the brief replaces the empty state (AC-29, AC-31, AC-37)", async () => {
    world.brief = null;
    post.mockResolvedValue(REC);
    renderCard();
    expect(await screen.findByText(brief.card.emptyHint)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate brief" }));
    await waitFor(() => expect(screen.getByText(REC.summary)).toBeInTheDocument());
    expect(generateCalls()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Generate brief" })).not.toBeInTheDocument();
  });

  it("first generation failure shows the reason and Try again in place of Generate (AC-56)", async () => {
    world.brief = null;
    post.mockResolvedValue({ ...REC, status: "failed", error: "provider exploded", summary: "", risk_areas: [], review_focus: [] });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));
    expect(await screen.findByText(/provider exploded/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate brief" })).not.toBeInTheDocument();
  });

  it("a non-404 load error shows Retry, does not auto-retry, and Retry refetches (AC-57)", async () => {
    world.brief = "error";
    renderCard();
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(screen.getByText(brief.card.loadFailed)).toBeInTheDocument();
    const briefGets = () => get.mock.calls.filter((c) => String(c[0]).endsWith("/brief")).length;
    expect(briefGets()).toBe(1);
    world.brief = REC;
    fireEvent.click(retry);
    expect(await screen.findByText(REC.summary)).toBeInTheDocument();
    expect(briefGets()).toBe(2);
  });
});

describe("BriefCard ready state", () => {
  it("renders stored brief without generating, in spec order, with meta and verdict header (AC-52, AC-33, AC-34, AC-36, AC-60)", async () => {
    renderCard();
    expect(await screen.findByText(REC.summary)).toBeInTheDocument();
    expect(generateCalls()).toHaveLength(0);
    expect(screen.getByText("$0.014 · 8.2K→1.3K")).toBeInTheDocument();
    // verdict banner from the latest review
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText("61")).toBeInTheDocument();
    expect(screen.getByText(/3 findings · 2 blockers/)).toBeInTheDocument();
    // intent shown, its own chips suppressed
    expect(await screen.findByText(/Add rate limiting\./, { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText("CHIP_LABEL_SHOULD_NOT_SHOW")).not.toBeInTheDocument();
    // order: Intent, Risk areas, Blast radius, Review focus
    const order = ["Intent", "Risk areas", "Blast radius", "Review focus"].map((n) => screen.getByRole("region", { name: n }));
    for (let i = 0; i < order.length - 1; i++) {
      expect(order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("no completed review: summary only, no verdict or score (AC-35); no ready intent: no Intent block (AC-21, AC-22)", async () => {
    world.reviews = [];
    world.intent = { ...INTENT, status: "failed" } as PrIntentRecord;
    renderCard();
    expect(await screen.findByText(REC.summary)).toBeInTheDocument();
    expect(screen.queryByText("Request changes")).not.toBeInTheDocument();
    expect(screen.queryByText("61")).not.toBeInTheDocument();
    await waitFor(() => expect(get).toHaveBeenCalledWith(expect.stringMatching(/\/intent$/)));
    expect(screen.queryByRole("region", { name: "Intent" })).not.toBeInTheDocument();
  });

  it("risk rows: title, icon hidden, severity text, path:line, expand toggles aria-expanded (AC-38..AC-40)", async () => {
    renderCard();
    const risks = within(await screen.findByRole("region", { name: "Risk areas" }));
    expect(risks.getByText("Auth surface touched")).toBeInTheDocument();
    expect(risks.getByText("High severity")).toBeInTheDocument();
    expect(risks.getByText("Low severity")).toBeInTheDocument();
    expect(risks.getByRole("link", { name: "src/config.ts:12" })).toBeInTheDocument();
    expect(risks.getByRole("link", { name: "package.json" })).toBeInTheDocument();
    const toggle = risks.getByRole("button", { name: "Show details: Auth surface touched" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(risks.queryByText("Middleware order matters.")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(risks.getByText("Middleware order matters.")).toBeVisible();
  });

  it("clicking a risk file or focus item sets tab/file/line in one replace (AC-41, AC-45, AC-46)", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("link", { name: "src/config.ts:12" }));
    expect(replace).toHaveBeenCalledTimes(1);
    const url = new URL(replace.mock.calls[0]![0] as string, "http://x");
    expect(url.pathname).toBe("/repos/r1/pulls/482");
    expect(url.searchParams.get("tab")).toBe("diff");
    expect(url.searchParams.get("file")).toBe("src/config.ts");
    expect(url.searchParams.get("line")).toBe("12");

    const focus = within(screen.getByRole("region", { name: "Review focus" }));
    fireEvent.click(focus.getByRole("link", { name: "src/config.ts:12 — check limits" }));
    const url2 = new URL(replace.mock.calls[1]![0] as string, "http://x");
    expect(url2.searchParams.get("line")).toBe("12");

    // no-line item: name has no colon-line, URL has no line param, special chars survive
    fireEvent.click(focus.getByRole("link", { name: /^src\/a b#c\.ts — / }));
    const raw = replace.mock.calls[2]![0] as string;
    const url3 = new URL(raw, "http://x");
    expect(url3.searchParams.get("file")).toBe("src/a b#c.ts");
    expect(url3.searchParams.has("line")).toBe(false);
  });

  it("focus block: count badge, stored order, and model text rendered literally (AC-43, NFR-3)", async () => {
    renderCard();
    const focus = within(await screen.findByRole("region", { name: "Review focus" }));
    expect(focus.getByText("2")).toBeInTheDocument();
    const links = focus.getAllByRole("link");
    expect(links[0]).toHaveAccessibleName("src/config.ts:12 — check limits");
    expect(links[1]!.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(document.querySelector("img[src='x']")).toBeNull();
  });

  it("empty risks and focus show their messages (AC-42, AC-44)", async () => {
    world.brief = { ...REC, risk_areas: [], review_focus: [] };
    renderCard();
    expect(await screen.findByText(brief.noRisks)).toBeInTheDocument();
    expect(screen.getByText("No focus points")).toBeInTheDocument();
  });

  it("stale shows the outdated notice; fresh does not (AC-53)", async () => {
    world.brief = { ...REC, stale: true };
    renderCard();
    expect(await screen.findByText(brief.card.outdated)).toBeInTheDocument();
    cleanup();
    world.brief = REC;
    renderCard();
    await screen.findByText(REC.summary);
    expect(screen.queryByText(brief.card.outdated)).not.toBeInTheDocument();
  });
});

describe("BriefCard regeneration", () => {
  it("while pending the refresh button is named Generating…, disabled, aria-busy; old brief stays rendered (AC-32, AC-54)", async () => {
    let resolve!: (v: PrBriefRecord) => void;
    post.mockReturnValue(new Promise<PrBriefRecord>((r) => (resolve = r)));
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Refresh brief" }));
    const busy = await screen.findByRole("button", { name: "Generating…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("button", { name: "Refresh brief" })).not.toBeInTheDocument();
    expect(screen.getByText(REC.summary)).toBeInTheDocument(); // still shown
    expect(generateCalls()).toHaveLength(1);
    await act(async () => resolve({ ...REC, summary: "Fresh summary" }));
    expect(await screen.findByText("Fresh summary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh brief" })).toBeEnabled();
  });

  it("first-time generate button is busy and disabled while pending (AC-32)", async () => {
    world.brief = null;
    post.mockReturnValue(new Promise(() => undefined));
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));
    const busy = await screen.findByRole("button", { name: /Generating/ });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
  });

  it("a failed regeneration keeps the previous brief and shows an inline error with Try again (AC-55)", async () => {
    post.mockResolvedValue({ ...REC, status: "failed", error: "timed out" });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Refresh brief" }));
    expect(await screen.findByText(/timed out/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByText(REC.summary)).toBeInTheDocument();
  });

  it("a review run settling refetches reviews but never generates the brief (AC-58)", async () => {
    function Trigger() {
      const invalidate = useInvalidatePrRuns("pr1");
      return <button onClick={() => invalidate({ history: true })}>settle</button>;
    }
    renderCard(<Trigger />);
    await screen.findByText("Request changes");
    const reviewGets = () => get.mock.calls.filter((c) => String(c[0]).endsWith("/reviews")).length;
    const before = reviewGets();
    world.reviews = [{ ...REVIEW, verdict: "approve" } as ReviewRecord];
    fireEvent.click(screen.getByRole("button", { name: "settle" }));
    await waitFor(() => expect(reviewGets()).toBeGreaterThan(before));
    expect(await screen.findByText("Approve")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});
