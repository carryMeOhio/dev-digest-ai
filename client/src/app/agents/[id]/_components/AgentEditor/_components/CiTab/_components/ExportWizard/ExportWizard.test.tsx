// Covers: S12 — AC-1/AC-2 (dialog name, aria-current, "recommended"), AC-3/AC-4 (disabled Continue),
// AC-9/AC-10 (file viewer, editable badge, YAML error), AC-11 (preview failure: Try again, no auto-retry),
// AC-14/15/17/18 (trigger defaults, message, regen note, block-merge hint, no "Requires a GitHub App"),
// AC-19..21 (install card with count 6, secret note, docs link attrs), AC-29/30/35 (installing, success link, failure keeps edits),
// AC-37 (zip fires no request), AC-88 (Escape with edits confirms), AC-89 (clipboard + "Copied"), NFR-7 (focus returns to opener).
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, CiFile } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/ci.json";

const WF = ".github/workflows/devdigest-review-rev.yml";
const FILES: CiFile[] = [
  { path: ".devdigest/agents/rev.yaml", contents: "name: Rev\n", editable: false },
  { path: ".devdigest/skills/a.md", contents: "skill a", editable: false },
  { path: ".devdigest/skills/b.md", contents: "skill b", editable: false },
  { path: ".devdigest/memory.jsonl", contents: "", editable: false },
  { path: ".devdigest/runner/index.js", contents: "runner", editable: false },
  { path: WF, contents: "name: wf\non: x\n", editable: true },
];

const h = vi.hoisted(() => ({
  preview: { mutate: vi.fn(), isPending: false },
  install: { mutate: vi.fn(), isPending: false, isError: false, error: null as Error | null },
}));
vi.mock("@/lib/hooks/ci", () => ({
  usePreviewCi: () => h.preview,
  useInstallCi: () => h.install,
}));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ activeRepo: { full_name: "acme/app" } }) }));

import { ExportWizard } from "./ExportWizard";

const AGENT: Agent = {
  id: "ag1", name: "Rev", description: "", provider: "openrouter", model: "m", system_prompt: "p",
  output_schema: null, strategy: "single-pass", ci_fail_on: "critical", repo_intel: true, enabled: true, version: 1,
};

type PreviewOpts = { onSuccess?: (f: CiFile[]) => void; onError?: (e: Error) => void };
const onClose = vi.fn();

function wizard(agent: Agent = AGENT) {
  return (
    <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
      <ExportWizard agent={agent} mode="add" installation={null} onClose={onClose} />
    </NextIntlClientProvider>
  );
}
const renderWizard = (agent?: Agent) => render(wizard(agent));
const cont = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));
const toStep = (n: number) => {
  for (let i = 0; i < n; i++) cont();
};

beforeEach(() => {
  h.preview = { mutate: vi.fn((_b: unknown, o: PreviewOpts) => o.onSuccess?.(FILES)), isPending: false };
  h.install = { mutate: vi.fn(), isPending: false, isError: false, error: null };
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ExportWizard — target step", () => {
  it("exposes an accessible dialog, the current step and the recommended target (AC-1, AC-2)", () => {
    renderWizard();
    expect(screen.getByRole("dialog", { name: "Export to CI" })).toBeInTheDocument();
    expect(document.querySelectorAll('[aria-current="step"]')[0]).toHaveTextContent("Target");
    expect(screen.getByText(/GitHub Actions \(recommended\)/)).toBeInTheDocument();
    expect(screen.getByText("Repository: acme/app")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("disables Continue for coming-soon targets (AC-3)", () => {
    renderWizard();
    fireEvent.click(screen.getByRole("radio", { name: /CircleCI/ }));
    expect(screen.getByText(/CircleCI \(coming soon\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("blocks non-OpenRouter agents with the explanation (AC-4)", () => {
    renderWizard({ ...AGENT, provider: "openai" });
    expect(screen.getByRole("alert")).toHaveTextContent("CI export currently supports OpenRouter agents only");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });
});

describe("ExportWizard — preview step", () => {
  it("requests the preview once, lists files, marks only the workflow editable and flags YAML errors (AC-9, AC-10)", () => {
    renderWizard();
    cont();
    expect(h.preview.mutate).toHaveBeenCalledTimes(1);
    expect(h.preview.mutate.mock.calls[0]![0]).toEqual({
      repo: "acme/app", target: "gha", post_as: "github_review", triggers: ["opened", "synchronize"],
    });
    for (const f of FILES) expect(screen.getByRole("button", { name: new RegExp(f.path.replace(/[.]/g, "\\.")) })).toBeInTheDocument();
    // Exactly one "editable" badge, on the workflow row.
    expect(screen.getAllByText("editable")).toHaveLength(1);

    // Non-workflow files are read-only viewers showing their contents.
    fireEvent.click(screen.getByRole("button", { name: /\.devdigest\/skills\/a\.md/ }));
    expect(screen.getByLabelText("File contents: .devdigest/skills/a.md")).toHaveTextContent("skill a");

    fireEvent.click(screen.getByRole("button", { name: new RegExp("devdigest-review-rev") }));
    const editor = screen.getByLabelText("Workflow file contents") as HTMLTextAreaElement;
    expect(editor.value).toBe("name: wf\non: x\n");
    // Invalid YAML disables Continue and shows the parser's message.
    fireEvent.change(editor, { target: { value: "a: [unclosed" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/^YAML error:/);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.change(editor, { target: { value: "a: 1\n" } });
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("on failure shows the error and retries only when 'Try again' is clicked (AC-11)", () => {
    h.preview.mutate = vi.fn((_b: unknown, o: PreviewOpts) => o.onError?.(new Error("boom")));
    renderWizard();
    cont();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't generate the files: boom");
    // No automatic retry: exactly one request so far.
    expect(h.preview.mutate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.preview.mutate).toHaveBeenCalledTimes(2);
  });
});

describe("ExportWizard — configure step", () => {
  it("defaults triggers, requires at least one, regenerates on change and shows corrected copy (AC-14, 15, 17, 18)", () => {
    renderWizard();
    toStep(2);
    expect(screen.getByRole("checkbox", { name: "opened" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "synchronize" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "reopened" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /GitHub review \(recommended\)/ })).toBeChecked();

    expect(screen.getByText("Changing these options regenerates the workflow and replaces your edits.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "To block merges: set Fail CI on (CI tab) so the run exits non-zero, then add a required status check in the repo's GitHub branch protection. No GitHub App needed.",
      ),
    ).toBeInTheDocument();
    // The old wrong claim must not appear anywhere.
    expect(document.body.textContent).not.toMatch(/Requires a GitHub App/i);

    const before = h.preview.mutate.mock.calls.length;
    fireEvent.click(screen.getByRole("checkbox", { name: "reopened" }));
    expect(h.preview.mutate).toHaveBeenCalledTimes(before + 1);
    expect((h.preview.mutate.mock.calls.at(-1)![0] as { triggers: string[] }).triggers).toEqual(["opened", "synchronize", "reopened"]);

    fireEvent.click(screen.getByRole("checkbox", { name: "reopened" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "opened" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "synchronize" }));
    expect(screen.getByText("Select at least one trigger")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });
});

describe("ExportWizard — install step", () => {
  it("shows the PR card with the file count, secret note and a safe docs link (AC-19, 20, 21)", () => {
    renderWizard();
    toStep(3);
    expect(screen.getByText(/Open a PR with these files \(recommended\)/)).toBeInTheDocument();
    expect(screen.getByText(/titled “Add DevDigest CI review” with the 6 generated files/)).toBeInTheDocument();
    expect(screen.getByText(/Download the 6 generated files as a zip and add them manually\./)).toBeInTheDocument();
    expect(screen.getByText(/OPENROUTER_API_KEY to the repo's Actions secrets.*GITHUB_TOKEN is provided automatically/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "GitHub Action setup docs" });
    expect(link.getAttribute("href")!.startsWith("https://docs.github.com/")).toBe(true);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("sends the edited workflow, shows Installing… and then the PR link (AC-29, AC-30)", () => {
    const { rerender } = renderWizard();
    toStep(1);
    fireEvent.change(screen.getByLabelText("Workflow file contents"), { target: { value: "edited: true\n" } });
    toStep(2);
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(h.install.mutate).toHaveBeenCalledTimes(1);
    expect(h.install.mutate.mock.calls[0]![0]).toEqual({
      repo: "acme/app", target: "gha", post_as: "github_review", triggers: ["opened", "synchronize"], workflow: "edited: true\n",
    });

    // While pending the button is disabled and says Installing…, Back stays enabled.
    h.install.isPending = true;
    rerender(wizard());
    expect(screen.getByRole("button", { name: "Installing…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();

    // Success: the hook's onSuccess shows the PR link.
    h.install.isPending = false;
    rerender(wizard());
    const opts = h.install.mutate.mock.calls[0]![1] as { onSuccess: (r: unknown) => void };
    React.act(() => opts.onSuccess({ pr_url: "https://github.com/acme/app/pull/9", files: [], installation: {} }));
    expect(screen.getByRole("link", { name: "View pull request" })).toHaveAttribute("href", "https://github.com/acme/app/pull/9");
  });

  it("does not link a non-GitHub pr_url (NFR-3)", () => {
    renderWizard();
    toStep(3);
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    const opts = h.install.mutate.mock.calls[0]![1] as { onSuccess: (r: unknown) => void };
    React.act(() => opts.onSuccess({ pr_url: "javascript:alert(1)", files: [], installation: {} }));
    expect(screen.queryByRole("link", { name: "View pull request" })).not.toBeInTheDocument();
  });

  it("on failure shows the API message and keeps selections and edits (AC-35)", () => {
    const { rerender } = renderWizard();
    toStep(1);
    fireEvent.change(screen.getByLabelText("Workflow file contents"), { target: { value: "edited: true\n" } });
    toStep(2);
    h.install.isError = true;
    h.install.error = new Error("branch protected");
    rerender(wizard());
    expect(screen.getByRole("alert")).toHaveTextContent("Install failed: branch protected");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    // Retry re-sends the same edited workflow: nothing was lost by the failure.
    expect(h.install.mutate).toHaveBeenCalledTimes(1);
    expect(h.install.mutate.mock.calls[0]![0]).toMatchObject({ workflow: "edited: true\n" });
  });

  it("zip choice downloads client-side and fires no install request (AC-36, AC-37)", () => {
    const create = vi.fn(() => "blob:x");
    vi.stubGlobal("URL", { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderWizard();
    toStep(3);
    const previews = h.preview.mutate.mock.calls.length;
    fireEvent.click(screen.getByRole("radio", { name: /Copy files as a zip/ }));
    fireEvent.click(screen.getByRole("button", { name: "Download zip" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(h.install.mutate).not.toHaveBeenCalled();
    expect(h.preview.mutate).toHaveBeenCalledTimes(previews);
  });

  it("copies the secret name and announces Copied (AC-89)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderWizard();
    toStep(3);
    fireEvent.click(screen.getByRole("button", { name: "Copy secret name" }));
    expect(writeText).toHaveBeenCalledWith("OPENROUTER_API_KEY");
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(screen.getByText("Copied").getAttribute("role")).toBe("status");
  });
});

describe("ExportWizard — closing (AC-88, NFR-7)", () => {
  it("Escape with unsaved workflow edits asks first; cancelling keeps the dialog open", () => {
    renderWizard();
    toStep(1);
    fireEvent.change(screen.getByLabelText("Workflow file contents"), { target: { value: "edited: 1\n" } });
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(window.confirm).toHaveBeenCalledWith("Discard your edits to the workflow file?");
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Workflow file contents") as HTMLTextAreaElement).value).toBe("edited: 1\n");
    // Confirming closes.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape without edits closes without prompting", () => {
    renderWizard();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(window.confirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("returns focus to the opener when the dialog closes", () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
          <button onClick={() => setOpen(true)}>opener</button>
          {open && <ExportWizard agent={AGENT} mode="add" installation={null} onClose={() => setOpen(false)} />}
        </NextIntlClientProvider>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "opener" });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("dialog", { name: "Export to CI" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
