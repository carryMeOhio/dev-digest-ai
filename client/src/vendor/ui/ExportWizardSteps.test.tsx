// Covers: S9 — AC-2 (current step exposes aria-current="step"; completed steps get a hidden "completed" label).
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ExportWizardSteps } from "./ExportWizardSteps";

afterEach(cleanup);

describe("ExportWizardSteps", () => {
  it("marks only the current step and labels earlier steps completed", () => {
    render(<ExportWizardSteps step={2} labels={["Target", "Preview", "Configure", "Install"]} />);
    // Screen readers must learn which step is current: exactly one element, the third.
    const current = document.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Configure");
    // Two earlier steps are announced as completed; later ones are not.
    expect(screen.getAllByText("(completed)")).toHaveLength(2);
  });
});
