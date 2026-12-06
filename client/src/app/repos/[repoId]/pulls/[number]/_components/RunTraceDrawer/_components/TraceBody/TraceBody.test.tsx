import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { TraceBody } from "./TraceBody";

afterEach(cleanup);

const SPECS_TEXT = '<untrusted source="docs/a.md">\nHELLO-SPEC\n</untrusted>';

const base = {
  config: { agent: "Sec", version: "1", provider: "openai", model: "gpt-4.1", pr: 1, source: "local" },
  stats: { duration_ms: 1000, tokens_in: 1, tokens_out: 1, cost_usd: 0, findings: 0, grounding: "0/0 passed" },
  prompt_assembly: { system: "SYS", skills: null, memory: null, specs: SPECS_TEXT, user: "USER" },
  skills_applied: [],
  tool_calls: [],
  raw_output: "",
  memory_pulled: [],
  specs_read: [],
  log: [],
} as unknown as RunTrace;

const withDocs = (context_docs: RunTrace["context_docs"]): RunTrace => ({
  ...base,
  specs_read: context_docs.filter((d) => d.status === "included").map((d) => d.path),
  context_docs,
});

const FIXTURE = withDocs([
  { path: "docs/a.md", source: "agent", tokens: 200, status: "included" },
  { path: "specs/b.md", source: "skill", skill_name: "Sec", tokens: 117, status: "included" },
  { path: "docs/c.md", source: "agent", tokens: 900, status: "skipped", reason: "budget" },
]);

function renderBody(trace: RunTrace) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <TraceBody trace={trace} findings={[]} />
    </NextIntlClientProvider>,
  );
}

const openPrompt = () => fireEvent.click(screen.getByText("Prompt assembly"));
const specsToggle = () => screen.getByRole("button", { name: /Project context — attached specs \(untrusted\)/ });

describe("TraceBody project context", () => {
  it("labels the block, shows meta, collapsed by default (AC-49)", () => {
    renderBody(FIXTURE);
    openPrompt();
    expect(specsToggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("2 docs · ≈ 317 tokens")).toBeInTheDocument();
    expect(screen.queryByText(/HELLO-SPEC/)).toBeNull();
  });

  it("expanding shows the specs text and toggles aria-expanded (AC-50, NFR-8)", () => {
    renderBody(FIXTURE);
    openPrompt();
    fireEvent.click(specsToggle());
    expect(specsToggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/HELLO-SPEC/)).toBeInTheDocument();
    fireEvent.click(specsToggle());
    expect(specsToggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("copy sends the specs text to the clipboard (AC-51)", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderBody(FIXTURE);
    openPrompt();
    fireEvent.click(screen.getAllByRole("button", { name: "Copy" })[1]!);
    expect(writeText).toHaveBeenCalledWith(SPECS_TEXT);
  });

  it("Specs read lists included and skipped rows (AC-52)", () => {
    renderBody(FIXTURE);
    expect(screen.getByText("docs/a.md · agent")).toBeInTheDocument();
    expect(screen.getByText("specs/b.md · via skill Sec")).toBeInTheDocument();
    expect(screen.getByText("docs/c.md · skipped (budget)")).toBeInTheDocument();
  });

  it("old trace without context_docs renders 'none' (AC-53)", () => {
    const old = { ...base } as Record<string, unknown>;
    delete old.context_docs;
    renderBody(old as unknown as RunTrace);
    expect(screen.getByText("none")).toBeInTheDocument();
  });
});
