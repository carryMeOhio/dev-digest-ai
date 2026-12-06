import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/settings.json";

const h = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, mutate: vi.fn() }));
vi.mock("@/lib/hooks/settings", () => ({
  useSettings: () => ({ data: h.settings }),
  useUpdateSettings: () => ({ mutate: h.mutate }),
}));
vi.mock("@/lib/hooks/agents", () => ({ useProviderModels: () => ({ data: [] }) }));

import { SettingsModels } from "./SettingsModels";

afterEach(cleanup);
beforeEach(() => {
  h.settings = {};
  h.mutate.mockReset();
});

const view = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ settings: messages }}>
      <SettingsModels />
    </NextIntlClientProvider>,
  );
const field = () => screen.getByRole("spinbutton", { name: "Project-context token budget" }) as HTMLInputElement;

describe("SettingsModels project-context budget", () => {
  it("shows 8000 when the key is absent (AC-59)", () => {
    view();
    expect(field().value).toBe("8000");
  });

  it("shows the stored value", () => {
    h.settings = { project_context_budget: 12000 };
    view();
    expect(field().value).toBe("12000");
  });

  it("saving 4000 sends { project_context_budget: 4000 } (AC-60)", () => {
    view();
    fireEvent.change(field(), { target: { value: "4000" } });
    fireEvent.blur(field());
    expect(h.mutate).toHaveBeenCalledWith({ project_context_budget: 4000 }, expect.anything());
  });

  it.each(["0", "1.5", "200001", ""])("rejects %j client-side without sending", (v) => {
    view();
    fireEvent.change(field(), { target: { value: v } });
    fireEvent.blur(field());
    expect(h.mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 200000.");
  });

  it("shows an inline error when the server rejects", () => {
    h.mutate.mockImplementation((_p, opts) => opts.onError());
    view();
    fireEvent.change(field(), { target: { value: "5000" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("The server rejected this value.");
  });
});
