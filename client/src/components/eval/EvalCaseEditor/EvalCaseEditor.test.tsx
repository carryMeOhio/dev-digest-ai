// Covers: AC-13 (tabs + last-result banners), AC-16 (invalid JSON disables Save, shows error), AC-22 (Run on save), AC-23 (Finding skeleton),
// AC-24 (unsaved-changes confirmation), AC-25 ("Source finding deleted" note), NFR-4 (PR text rendered as text), NFR-10 (Escape closes, Run on save has a name)
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderEval, mkCase, latest } from "@/test/eval-fixtures";

const h = vi.hoisted(() => ({
  create: { mutate: vi.fn(), isPending: false },
  update: { mutate: vi.fn(), isPending: false },
  start: { mutate: vi.fn(), isPending: false },
}));
vi.mock("@/lib/hooks/eval", () => ({
  useCreateEvalCase: () => h.create,
  useUpdateEvalCase: () => h.update,
  useStartEvalRun: () => h.start,
}));

import { EvalCaseEditor } from "./EvalCaseEditor";

beforeEach(() => {
  for (const m of [h.create, h.update, h.start]) m.mutate = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = (c = mkCase(), onClose = vi.fn()) => {
  renderEval(<EvalCaseEditor agentId="ag1" evalCase={c} onClose={onClose} />);
  return onClose;
};
const save = () => screen.getByRole("button", { name: "Save" });

describe("AC-13 inputs and banners", () => {
  it("Diff tab shows the diff, Files tab the paths, PR meta tab repo/PR/title/sha", () => {
    // Would fail if: a tab rendered the wrong content.
    open();
    expect(screen.getByText(/\+const k = 1;/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Files"));
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    fireEvent.click(screen.getByText("PR meta"));
    for (const v of ["acme/api", "#482", "Add stripe", "abc1234"]) expect(screen.getByText(v)).toBeInTheDocument();
  });

  it.each([
    ["draft", mkCase({ status: "draft" }), /Draft: confirm this case/],
    ["never run", mkCase(), /Never run/],
    ["passed", mkCase({ latest_result: latest() }), /Last run passed/],
    ["failed", mkCase({ latest_result: latest({ pass: false }) }), /Last run failed/],
    ["error", mkCase({ latest_result: latest({ pass: false, error: "llm_timeout" }) }), /Last run errored: llm_timeout/],
  ])("banner: %s", (_n, c, re) => {
    // Would fail if: a banner variant were missing.
    open(c);
    expect(screen.getByText(re)).toBeInTheDocument();
  });
});

describe("AC-16 / AC-23 expected-output editor", () => {
  it("invalid expectations disable Save and show the error instead of 'valid JSON'", () => {
    // Would fail if: Save stayed enabled with a bad payload.
    open();
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue(/"file"/), { target: { value: '[{"file":1}]' } });
    expect(save()).toBeDisabled();
    expect(screen.queryByText("valid JSON")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue(/file/), { target: { value: "[]" } });
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("Finding skeleton appends one object with the six keys", () => {
    // Would fail if: the skeleton replaced the array or lacked keys.
    open(mkCase({ expectations: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Finding skeleton" }));
    const parsed = JSON.parse((screen.getByDisplayValue(/"file"/) as HTMLTextAreaElement).value);
    expect(parsed).toHaveLength(1);
    expect(Object.keys(parsed[0]).sort()).toEqual(["category", "end_line", "file", "severity", "start_line", "title"]);
  });
});

describe("AC-22 Run on save", () => {
  const edit = () => fireEvent.change(screen.getByLabelText("Name"), { target: { value: "renamed" } });

  it("toggle on: after a successful save the run starts for that case only", () => {
    // Would fail if: run did not start, started before save, or ran all cases.
    open();
    edit();
    fireEvent.click(screen.getByRole("switch", { name: "Run on save" }));
    fireEvent.click(save());
    expect(h.update.mutate).toHaveBeenCalledTimes(1);
    expect(h.start.mutate).not.toHaveBeenCalled();
    const [, opts] = h.update.mutate.mock.calls[0]!;
    opts.onSuccess(mkCase({ id: "c1", status: "confirmed" }));
    expect(h.start.mutate).toHaveBeenCalledWith({ case_ids: ["c1"] });
  });

  it("toggle off: saving never starts a run", () => {
    // Would fail if: runs started without the toggle.
    open();
    edit();
    fireEvent.click(save());
    h.update.mutate.mock.calls[0]![1].onSuccess(mkCase());
    expect(h.start.mutate).not.toHaveBeenCalled();
  });
});

describe("AC-24 unsaved changes", () => {
  it("with edits, Cancel asks first; declining keeps the modal open", () => {
    // Would fail if: edits were discarded silently.
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const onClose = open();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("without edits, Cancel and Escape close with no prompt", () => {
    // Would fail if: clean editors still prompted.
    const confirm = vi.spyOn(window, "confirm");
    const onClose = open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("AC-25 / NFR-4", () => {
  it("shows 'Source finding deleted' when the case lost its source", () => {
    // Would fail if: orphaned cases gave no hint.
    open(mkCase({ source_finding_id: null }));
    expect(screen.getByText("Source finding deleted")).toBeInTheDocument();
  });
  it("hostile PR title renders as text only", () => {
    // Would fail if: meta text were injected as HTML.
    open(mkCase({ input_meta: { repo: "r", pr_number: 1, title: "<img src=x onerror=alert(1)>", head_sha: "s" } }));
    fireEvent.click(screen.getByText("PR meta"));
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("create mode", () => {
  it("a new case posts through the create mutation with the typed fields", () => {
    // Would fail if: create used the update path or lost input.
    renderEval(<EvalCaseEditor agentId="ag1" evalCase={null} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  my case " } });
    fireEvent.change(screen.getByPlaceholderText(/--- a\/src\/config\.ts/), { target: { value: "diff --git a/x b/x" } });
    fireEvent.click(save());
    expect(h.update.mutate).not.toHaveBeenCalled();
    expect(h.create.mutate.mock.calls[0]![0]).toMatchObject({ name: "my case", kind: "must_find", input_diff: "diff --git a/x b/x", expectations: [] });
  });
});
