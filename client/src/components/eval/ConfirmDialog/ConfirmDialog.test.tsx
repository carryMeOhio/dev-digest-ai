// Covers: AC-80 (dialog names the case, Cancel does not confirm, Confirm calls once), NFR-10 (Escape closes and focus returns to the trigger)
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderEval } from "@/test/eval-fixtures";
import { ConfirmDialog } from "./ConfirmDialog";

afterEach(cleanup);

describe("ConfirmDialog", () => {
  const props = { title: "Delete eval case", body: 'Delete "stripe-key-leak"? Past run results are kept.', confirmLabel: "Delete" };

  it("shows the case name and calls onConfirm exactly once on Confirm, never on Cancel", () => {
    // Would fail if: Cancel confirmed, or Confirm fired twice / not at all.
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderEval(<ConfirmDialog {...props} onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByText(/stripe-key-leak/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("disables the confirm button while busy", () => {
    // Would fail if: double submits were possible during the request.
    renderEval(<ConfirmDialog {...props} busy onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("Escape closes the dialog and focus returns to the trigger", () => {
    // Would fail if: Escape did nothing or focus was lost (NFR-10).
    function Host() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>trigger</button>
          {open && <ConfirmDialog {...props} onConfirm={() => {}} onCancel={() => setOpen(false)} />}
        </>
      );
    }
    renderEval(<Host />);
    const trigger = screen.getByRole("button", { name: "trigger" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByText(/stripe-key-leak/)).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText(/stripe-key-leak/)).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});
