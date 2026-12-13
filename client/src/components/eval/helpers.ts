/* Pure helpers for the eval UI (React-free). */
import type {
  EvalCase,
  EvalFailureReason,
  EvalRunSummary,
} from "@devdigest/shared";

export type RunMetric = "recall" | "precision" | "citation_accuracy";
const METRICS: RunMetric[] = ["recall", "precision", "citation_accuracy"];
export const REGRESSION_THRESHOLD = 0.01;

const byNewest = (a: EvalRunSummary, b: EvalRunSummary) =>
  b.started_at.localeCompare(a.started_at);

/** Completed runs over the full confirmed set, newest first (AC-43). */
export function fullCompleted(runs: EvalRunSummary[]): EvalRunSummary[] {
  return runs.filter((r) => r.status === "completed" && r.scope === "full").sort(byNewest);
}

export interface TileDeltas {
  recall: number | null;
  precision: number | null;
  citation_accuracy: number | null;
}

/** Latest vs previous full run, in whole points. No delta with a single run (AC-53). */
export function tileDeltas(runs: EvalRunSummary[]): TileDeltas {
  const [latest, prev] = fullCompleted(runs);
  const none: TileDeltas = { recall: null, precision: null, citation_accuracy: null };
  if (!latest || !prev) return none;
  const d = (b: number | null, a: number | null) =>
    b == null || a == null ? null : Math.round((b - a) * 100);
  return {
    recall: d(latest.recall, prev.recall),
    precision: d(latest.precision, prev.precision),
    citation_accuracy: d(latest.citation_accuracy, prev.citation_accuracy),
  };
}

export interface Regression {
  metric: RunMetric;
  points: number;
  agentVersion: number;
}

/** Metrics that dropped >= 1pt between the latest two same-dataset full runs (AC-61). */
export function regressions(runs: EvalRunSummary[]): Regression[] {
  const [latest, prev] = fullCompleted(runs);
  if (!latest || !prev || latest.dataset_version !== prev.dataset_version) return [];
  const out: Regression[] = [];
  for (const metric of METRICS) {
    const b = latest[metric];
    const a = prev[metric];
    if (b == null || a == null) continue;
    if (a - b >= REGRESSION_THRESHOLD - 1e-9) {
      out.push({ metric, points: Math.round((a - b) * 100), agentVersion: latest.agent_version });
    }
  }
  return out;
}

export type CaseState = "draft" | "never_run" | "passed" | "failed";

export function caseState(c: Pick<EvalCase, "status" | "latest_result">): CaseState {
  if (c.status === "draft") return "draft";
  if (!c.latest_result) return "never_run";
  return c.latest_result.pass ? "passed" : "failed";
}

export interface FailureText {
  key: string;
  params: Record<string, string | number>;
}

/** i18n key + params for the inline failure reason (AC-77). */
export function failureText(reason: EvalFailureReason | null | undefined): FailureText | null {
  if (!reason) return null;
  if (reason.kind === "error") return { key: "failure.error", params: { code: reason.code ?? "" } };
  return {
    key: reason.kind === "missed" ? "failure.missed" : "failure.flagged",
    params: { file: reason.file ?? "", line: reason.start_line ?? 0 },
  };
}

/** 0..1 → "82" (rounded percent, no sign). */
export function pct(n: number | null | undefined): string {
  return n == null ? "—" : String(Math.round(n * 100));
}

/** First 7 characters of a hash (AC-66). */
export function short(hash: string): string {
  return hash.slice(0, 7);
}

/** The two newest full completed run ids [older, newer]'s pair, or [] (AC-79). */
export function preselectCompare(runs: EvalRunSummary[]): string[] {
  const [latest, prev] = fullCompleted(runs);
  return latest && prev ? [prev.id, latest.id] : [];
}

/** Runs started within the last `days` days of `now`. */
export function withinWindow(runs: EvalRunSummary[], days: number, now: number = Date.now()) {
  const cutoff = now - days * 86_400_000;
  return runs.filter((r) => Date.parse(r.started_at) >= cutoff);
}
