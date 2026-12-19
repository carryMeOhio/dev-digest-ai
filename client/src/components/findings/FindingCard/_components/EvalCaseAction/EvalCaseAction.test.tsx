// Covers: AC-9 (inline saved text + link to the agent's Evals tab, no dialog; draft wording for dismissed), AC-10 (disabled + "Accept or dismiss first" when untriaged),
// AC-11 (409 eval_case_exists -> "Already an eval case" + link to the existing case)
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import type { FindingRecord } from "@devdigest/shared";
import { renderEval } from "@/test/eval-fixtures";

const state = vi.hoisted(() => ({
  mutation: { mutate: vi.fn(), isPending: false, isSuccess: false, isError: false, data: undefined as unknown, error: undefined as unknown },
  conflict: null as unknown,
}));
vi.mock("@/lib/hooks/eval", () => ({
  useCreateEvalCaseFromFinding: () => state.mutation,
  conflictDetails: () => state.conflict,
}));

import { EvalCaseAction } from "./EvalCaseAction";

const finding = (over: Partial<FindingRecord> = {}): FindingRecord =>
  ({
    id: "f1", severity: "CRITICAL", category: "security", title: "t", file: "a.ts", start_line: 1, end_line: 1,
    rationale: "r", suggestion: null, confidence: 0.9, kind: "finding", trifecta_components: null, evidence: null,
    review_id: "r1", accepted_at: null, dismissed_at: null, ...over,
  }) as FindingRecord;

beforeEach(() => {
  state.mutation = { mutate: vi.fn(), isPending: false, isSuccess: false, isError: false, data: undefined, error: undefined };
  state.conflict = null;
});
afterEach(cleanup);

describe("EvalCaseAction", () => {
  it("AC-10: untriaged -> disabled button with the hint", () => {
    // Would fail if: an untriaged finding could be converted.
    renderEval(<EvalCaseAction finding={finding()} />);
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeDisabled();
    expect(screen.getByText("Accept or dismiss first")).toBeInTheDocument();
  });

  it("an accepted finding enables the button and mutates with its id", () => {
    // Would fail if: click did not call the mutation with the finding id.
    renderEval(<EvalCaseAction finding={finding({ accepted_at: "2026-01-01T00:00:00Z" })} />);
    const b = screen.getByRole("button", { name: /Turn into eval case/ });
    expect(b).toBeEnabled();
    fireEvent.click(b);
    expect(state.mutation.mutate).toHaveBeenCalledWith("f1");
  });

  it("AC-9: accepted success -> inline text + link to the Evals tab, no dialog", () => {
    // Would fail if: a modal opened or the link pointed elsewhere.
    state.mutation = { ...state.mutation, isSuccess: true, data: { owner_id: "ag9" } };
    renderEval(<EvalCaseAction finding={finding({ accepted_at: "2026-01-01T00:00:00Z" })} />);
    expect(screen.getByText(/Saved as eval case/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Evals tab" })).toHaveAttribute("href", "/agents/ag9?tab=evals");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("AC-9: dismissed success -> draft wording", () => {
    // Would fail if: dismissed findings claimed a confirmed case.
    state.mutation = { ...state.mutation, isSuccess: true, data: { owner_id: "ag9" } };
    renderEval(<EvalCaseAction finding={finding({ dismissed_at: "2026-01-01T00:00:00Z" })} />);
    expect(screen.getByText(/Saved as draft: confirm it in the agent's Evals tab/)).toBeInTheDocument();
  });

  it("AC-11: 409 conflict -> 'Already an eval case' with a link to the existing case", () => {
    // Would fail if: the duplicate showed a generic error or no link.
    state.mutation = { ...state.mutation, isError: true, error: new Error("conflict") };
    state.conflict = { case_id: "c7", agent_id: "ag3" };
    renderEval(<EvalCaseAction finding={finding({ accepted_at: "2026-01-01T00:00:00Z" })} />);
    expect(screen.getByText(/Already an eval case/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View case" })).toHaveAttribute("href", "/agents/ag3?tab=evals&case=c7");
  });

  it("other errors show the error message and keep the button", () => {
    // Would fail if: failures were swallowed silently.
    state.mutation = { ...state.mutation, isError: true, error: new Error("nope") };
    renderEval(<EvalCaseAction finding={finding({ accepted_at: "2026-01-01T00:00:00Z" })} />);
    expect(screen.getByText(/Could not save eval case: nope/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeInTheDocument();
  });
});
