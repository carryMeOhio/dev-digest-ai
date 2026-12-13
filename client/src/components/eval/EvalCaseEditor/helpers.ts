/* Pure helpers for the eval case editor (React-free). */
import { z } from "zod";
import { EvalExpectation, EVAL_LIMITS, type EvalCase } from "@devdigest/shared";

export type ExpectationsResult =
  | { ok: true; value: z.infer<typeof EvalExpectation>[] }
  | { ok: false; error: string };

const ExpectationList = z.array(EvalExpectation).max(EVAL_LIMITS.expectations);

/** Parse + validate the expected-output JSON text (AC-16). */
export function validateExpectations(text: string): ExpectationsResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "invalid JSON" };
  }
  const parsed = ExpectationList.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  const path = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  return { ok: false, error: `${path}${issue?.message ?? "invalid"}` };
}

export const FINDING_SKELETON = {
  file: "",
  start_line: 1,
  end_line: 1,
  severity: "WARNING",
  category: "bug",
  title: "",
} as const;

/** Pretty-print expectations for the textarea. */
export function formatExpectations(list: unknown[]): string {
  return JSON.stringify(list, null, 2);
}

/** Append a skeleton finding to the JSON text; falls back to a fresh array if the text isn't an array. */
export function appendSkeleton(text: string): string {
  let list: unknown[] = [];
  try {
    const v = JSON.parse(text);
    if (Array.isArray(v)) list = v;
  } catch {
    /* start over */
  }
  return formatExpectations([...list, FINDING_SKELETON]);
}

export type Banner = "draft" | "never_run" | "passed" | "failed" | "error";

/** Last-result banner for an existing case (AC-13). */
export function lastResultBanner(c: Pick<EvalCase, "status" | "latest_result">): Banner {
  if (c.status === "draft") return "draft";
  const r = c.latest_result;
  if (!r) return "never_run";
  if (r.error) return "error";
  return r.pass ? "passed" : "failed";
}

export interface EditorForm {
  name: string;
  kind: string;
  diff: string;
  expectations: string;
  notes: string;
}

export function isFormDirty(a: EditorForm, b: EditorForm): boolean {
  return (
    a.name !== b.name ||
    a.kind !== b.kind ||
    a.diff !== b.diff ||
    a.expectations !== b.expectations ||
    a.notes !== b.notes
  );
}
