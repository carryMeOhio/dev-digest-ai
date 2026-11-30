import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { OrderToggle } from "./OrderToggle";

afterEach(cleanup);

const renderToggle = (props: React.ComponentProps<typeof OrderToggle>) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <OrderToggle {...props} />
    </NextIntlClientProvider>,
  );

describe("OrderToggle", () => {
  it("exposes a labelled group with the active order pressed", () => {
    renderToggle({ order: "smart", onChange: vi.fn() });
    expect(screen.getByRole("group", { name: "Diff order" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reflects original order", () => {
    renderToggle({ order: "original", onChange: vi.fn() });
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onChange with the clicked order", () => {
    const onChange = vi.fn();
    renderToggle({ order: "smart", onChange });
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(onChange).toHaveBeenCalledWith("original");
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(onChange).toHaveBeenLastCalledWith("smart");
  });

  it("disables both buttons and does not fire when disabled", () => {
    const onChange = vi.fn();
    renderToggle({ order: "smart", onChange, disabled: true });
    const original = screen.getByRole("button", { name: "Original order" });
    expect(original).toBeDisabled();
    expect(screen.getByRole("button", { name: "Smart order" })).toBeDisabled();
    fireEvent.click(original);
    expect(onChange).not.toHaveBeenCalled();
  });
});
