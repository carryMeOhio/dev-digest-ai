import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import shell from "../../../../messages/en/shell.json";
import { FileCard } from "./FileCard";

const PATCH = [
  "@@ -10,4 +10,5 @@",
  " ctx ten",
  " ctx eleven",
  "-removed twelve",
  "+added twelve",
  "+added thirteen",
  " ctx fourteen",
].join("\n");

const big = { path: "src/big.ts", additions: 300, deletions: 0, patch: PATCH };
const small = { path: "src/small.ts", additions: 2, deletions: 1, patch: PATCH };

function renderCard(file = big, target?: { path: string; line: number | null; nonce?: string } | null) {
  const ui = (tg: typeof target) => (
    <NextIntlClientProvider locale="en" messages={{ shell }}>
      <FileCard file={file} target={tg} />
    </NextIntlClientProvider>
  );
  const r = render(ui(target));
  return { ...r, rerenderWith: (tg: typeof target) => r.rerender(ui(tg)) };
}

let scrollSpy: ReturnType<typeof vi.fn>;
const setMatchMedia = (reduce: boolean | undefined) => {
  if (reduce === undefined) {
    // @ts-expect-error jsdom default: absent
    delete window.matchMedia;
  } else {
    window.matchMedia = ((q: string) => ({ matches: reduce, media: q })) as unknown as typeof window.matchMedia;
  }
};

beforeEach(() => {
  scrollSpy = vi.fn();
  Element.prototype.scrollIntoView = scrollSpy as unknown as typeof Element.prototype.scrollIntoView;
});
afterEach(() => {
  cleanup();
  // @ts-expect-error restore jsdom default
  delete Element.prototype.scrollIntoView;
  setMatchMedia(undefined);
});

describe("FileCard deep-link target", () => {
  it("without a target a large file stays collapsed and nothing scrolls", () => {
    renderCard();
    expect(screen.queryByText("added twelve")).not.toBeInTheDocument();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it("a target on a large collapsed file expands it, scrolls the header into view and focuses it (AC-47)", () => {
    renderCard(big, { path: "src/big.ts", line: null });
    expect(screen.getByText("added twelve")).toBeInTheDocument();
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("src/big.ts").closest("div")).toHaveFocus();
  });

  it("a later target change on an already-mounted card re-opens a card the user collapsed", () => {
    const { rerenderWith } = renderCard(small, null);
    expect(screen.getByText("added twelve")).toBeInTheDocument();
    fireEvent.click(screen.getByText("src/small.ts"));
    expect(screen.queryByText("added twelve")).not.toBeInTheDocument();
    rerenderWith({ path: "src/small.ts", line: 12 });
    expect(screen.getByText("added twelve")).toBeInTheDocument();
  });

  it("highlights exactly the new-side line; an unrendered line highlights nothing and the card stays open (AC-59)", () => {
    const { rerenderWith } = renderCard(big, { path: "src/big.ts", line: 12 });
    const marked = document.querySelectorAll('[aria-current="location"]');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent("added twelve");
    expect(marked[0]).toHaveAttribute("data-highlighted", "true");
    rerenderWith({ path: "src/big.ts", line: 999 });
    expect(document.querySelector('[aria-current="location"]')).toBeNull();
    expect(screen.getByText("added twelve")).toBeInTheDocument();
  });

  it("a deleted line's old number is never highlighted", () => {
    // old-side line 12 is the removed row; new-side 12 is "added twelve"
    renderCard(small, { path: "src/small.ts", line: 12 });
    expect(document.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
    expect(screen.getByText("removed twelve").closest("[aria-current]")).toBeNull();
  });

  it("smooth scroll unless reduced motion; missing matchMedia counts as reduced (NFR-6)", () => {
    setMatchMedia(false);
    renderCard(big, { path: "src/big.ts", line: null });
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
    cleanup();
    scrollSpy.mockClear();

    setMatchMedia(true);
    renderCard(big, { path: "src/big.ts", line: null });
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy.mock.calls[0]![0]).not.toHaveProperty("behavior");
    cleanup();
    scrollSpy.mockClear();

    setMatchMedia(undefined);
    renderCard(big, { path: "src/big.ts", line: null });
    expect(scrollSpy.mock.calls[0]![0]).not.toHaveProperty("behavior");
  });
});
