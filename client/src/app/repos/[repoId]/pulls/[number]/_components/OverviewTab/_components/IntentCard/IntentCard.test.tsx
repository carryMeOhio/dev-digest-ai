import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrIntentRecord } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/brief.json";
import { IntentCard } from "./IntentCard";

const mutate = vi.fn();
let queryState: { data: PrIntentRecord | null | undefined; isLoading: boolean } = {
  data: undefined,
  isLoading: false,
};
let refreshState = { isPending: false, isError: false, error: null as Error | null };

vi.mock("@/lib/hooks/intent", () => ({
  usePrIntent: () => queryState,
  useRefreshIntent: () => ({ mutate, ...refreshState }),
}));

afterEach(() => {
  cleanup();
  mutate.mockReset();
  refreshState = { isPending: false, isError: false, error: null };
});

const REC: PrIntentRecord = {
  pr_id: "pr1",
  intent: "Add rate limiting to public API endpoints.",
  in_scope: ["Add middleware for rate limiting", "Return 429 with Retry-After header"],
  out_of_scope: ["Authentication changes"],
  risk_areas: [
    { label: "Auth surface touched", kind: "auth" },
    { label: "New dependency: ioredis", kind: "dependency" },
  ],
  confidence: "high",
  confidence_reasons: ["Linked issue #471 has a body"],
  sources: [
    { kind: "description", ref: "PR description", fetched: true },
    { kind: "issue", ref: "#471", fetched: true },
    { kind: "jira", ref: "ABC-12", fetched: false },
  ],
  generated_at: "2026-11-29T00:00:00.000Z",
  status: "ready",
};

function renderCard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ brief: messages }}>
        <IntentCard prId="pr1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("IntentCard", () => {
  it("renders the full ready state", () => {
    queryState = { data: REC, isLoading: false };
    renderCard();
    expect(screen.getByText(/Add rate limiting to public API endpoints/)).toBeInTheDocument();
    expect(screen.getByText("Add middleware for rate limiting")).toBeInTheDocument();
    expect(screen.getByText("Authentication changes")).toBeInTheDocument();
    expect(screen.getByText("New dependency: ioredis")).toBeInTheDocument();
    expect(screen.getByText("High confidence")).toBeInTheDocument();
    expect(screen.getByText("issue #471")).toBeInTheDocument();
    expect(screen.queryByText(/Derived from indirect signals/)).not.toBeInTheDocument();
  });

  it("dims unfetched sources", () => {
    queryState = { data: REC, isLoading: false };
    renderCard();
    expect(screen.getByText(/ABC-12/)).toHaveStyle({ opacity: "0.5" });
    expect(screen.getByText("issue #471")).not.toHaveStyle({ opacity: "0.5" });
  });

  it("shows the empty state when no intent exists", () => {
    queryState = { data: null, isLoading: false };
    renderCard();
    expect(screen.getByText(/No intent derived yet/)).toBeInTheDocument();
  });

  it("shows the failed state with the error", () => {
    queryState = {
      data: { ...REC, intent: "", status: "failed", error: "model timed out" },
      isLoading: false,
    };
    renderCard();
    expect(screen.getByText(/Couldn't derive the intent: model timed out/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("shows the low-confidence badge and hint", () => {
    queryState = { data: { ...REC, confidence: "low", out_of_scope: [] }, isLoading: false };
    renderCard();
    expect(screen.getByText("Low confidence")).toBeInTheDocument();
    expect(screen.getByText(/Derived from indirect signals/)).toBeInTheDocument();
  });

  it("refreshes when the refresh button is clicked", () => {
    queryState = { data: REC, isLoading: false };
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Refresh intent" }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("hideRiskChips removes the risk-area chips but keeps the rest; default shows them (AC-60)", () => {
    queryState = { data: REC, isLoading: false };
    const withProps = (hide?: boolean) => (
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ brief: messages }}>
          <IntentCard prId="pr1" hideRiskChips={hide} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(withProps());
    expect(screen.getByText("New dependency: ioredis")).toBeInTheDocument();
    rerender(withProps(true));
    expect(screen.queryByText("New dependency: ioredis")).not.toBeInTheDocument();
    expect(screen.queryByText("Auth surface touched")).not.toBeInTheDocument();
    expect(screen.getByText("Add middleware for rate limiting")).toBeInTheDocument();
    expect(screen.getByText("High confidence")).toBeInTheDocument();
  });

  it("renders skeletons while loading", () => {
    queryState = { data: undefined, isLoading: true };
    const { container } = renderCard();
    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(0);
  });
});
