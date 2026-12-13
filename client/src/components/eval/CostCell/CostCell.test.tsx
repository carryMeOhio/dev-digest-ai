// Covers: AC-67 (unknown cost renders em-dash with accessible name), NFR-14 (formatCost parity)
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../messages/en/eval.json";
import { formatCost } from "@/lib/format";
import { CostCell } from "./CostCell";

function renderCell(cost: number | null | undefined) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <CostCell cost={cost} />
    </NextIntlClientProvider>,
  );
}

describe("CostCell", () => {
  // Would fail if: null cost showed $0 or lacked the accessible name.
  it("null cost renders an em-dash named 'cost unknown'", () => {
    renderCell(null);
    const el = screen.getByLabelText("cost unknown");
    expect(el).toHaveTextContent("—");
  });
  it.each([0.0000001, 0.23, 1.234])("%s matches formatCost", (n) => {
    renderCell(n);
    expect(screen.getByText(formatCost(n))).toBeInTheDocument();
  });
  it("never renders a scientific-notation string", () => {
    renderCell(0.0000001);
    expect(document.body.textContent).not.toMatch(/e-/i);
  });
});
