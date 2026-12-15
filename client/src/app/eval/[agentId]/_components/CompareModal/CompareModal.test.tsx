// Covers: AC-58 (old -> new values, signed deltas, +/- markers), AC-59 (different dataset warning), AC-57 (model/provider/skill changes), AC-72 (Retry), NFR-10 (Escape closes)
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderEval, mkCompare } from "@/test/eval-fixtures";

const h = vi.hoisted(() => ({ cmp: { data: undefined as unknown, isError: false, isLoading: false, refetch: vi.fn() } }));
vi.mock("@/lib/hooks/eval", () => ({ useEvalCompare: () => h.cmp }));

import { CompareModal } from "./CompareModal";

beforeEach(() => {
  h.cmp = { data: mkCompare(), isError: false, isLoading: false, refetch: vi.fn() };
});
afterEach(cleanup);
const open = (onClose = vi.fn()) => {
  renderEval(<CompareModal a="a" b="b" onClose={onClose} />);
  return onClose;
};

describe("CompareModal", () => {
  it("AC-58: shows '78% → 82%' with '+4pt' and +/− line markers", () => {
    // Would fail if: values/deltas were wrong or diff lines were colour-only.
    open();
    expect(screen.getByText("78% → 82%")).toBeInTheDocument();
    expect(screen.getByText("+4pt")).toBeInTheDocument();
    expect(screen.getByText("+ new line")).toBeInTheDocument();
    expect(screen.getByText("− old line")).toBeInTheDocument();
  });

  it("AC-59: warns when the case sets differ, and not otherwise", () => {
    // Would fail if: unlike runs were compared without warning (or the warning always showed).
    h.cmp.data = mkCompare({ same_dataset: false });
    const { unmount } = (open(), { unmount: () => cleanup() });
    expect(screen.getByText("Different case sets: deltas are not like-for-like")).toBeInTheDocument();
    unmount();
    h.cmp.data = mkCompare();
    open();
    expect(screen.queryByText(/Different case sets/)).not.toBeInTheDocument();
  });

  it("AC-57: lists model, provider and skill changes", () => {
    // Would fail if: config differences were dropped.
    h.cmp.data = mkCompare({
      model_change: { from: "gpt-4.1", to: "gpt-5" },
      provider_change: { from: "openai", to: "anthropic" },
      skills: { added: [{ id: "1", name: "sec" }], removed: [{ id: "2", name: "perf" }], changed: [{ id: "3", name: "style" }] },
    });
    open();
    for (const t of ["Model: gpt-4.1 → gpt-5", "Provider: openai → anthropic", "Skills added: sec", "Skills removed: perf", "Skills changed: style"]) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
  });

  it("is read-only: no Promote action", () => {
    // Would fail if: NG-1 were violated.
    open();
    expect(screen.queryByRole("button", { name: /promote/i })).not.toBeInTheDocument();
  });

  it("Escape and Close both call onClose", () => {
    // Would fail if: the modal could not be dismissed by keyboard.
    const onClose = open();
    fireEvent.keyDown(document, { key: "Escape" });
    // header X and footer button are both named "Close" (kit Modal)
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("AC-72: error state offers Retry", () => {
    // Would fail if: compare failures were silent.
    h.cmp = { data: undefined, isError: true, isLoading: false, refetch: vi.fn() };
    open();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(h.cmp.refetch).toHaveBeenCalledTimes(1);
  });
});
