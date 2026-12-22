/* Pure derivations for the multi-agent results page. */
import type {
  AgentColumn,
  FindingGroup,
  FindingRecord,
  MultiAgentColumnStatus,
  RunEvent,
  Severity,
} from "@devdigest/shared";
import { ACTIVE_STATUSES, DEFAULT_VIEW, SEVERITY_RANK, VIEWS, type ResultsView } from "./constants";

export function isActiveStatus(status: MultiAgentColumnStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

/** `?view=` → a valid view; anything else falls back to the default. */
export function parseView(raw: string | null | undefined): ResultsView {
  return (VIEWS as readonly string[]).includes(raw ?? "") ? (raw as ResultsView) : DEFAULT_VIEW;
}

/** Findings of one column: severity (high first), then file, then start line. */
export function sortColumnFindings(findings: FindingRecord[]): FindingRecord[] {
  return [...findings].sort(
    (a, b) =>
      (SEVERITY_RANK[b.severity as Severity] ?? 0) - (SEVERITY_RANK[a.severity as Severity] ?? 0) ||
      a.file.localeCompare(b.file) ||
      a.start_line - b.start_line,
  );
}

/** Run ids of columns that are still queued or running. */
export function activeRunIds(columns: AgentColumn[]): string[] {
  return columns.filter((c) => isActiveStatus(c.status)).map((c) => c.run_id);
}

/** The latest live-log message per run id (events arrive merged in one array). */
export function latestMessages(events: RunEvent[], runIds: string[]): Record<string, string> {
  const wanted = new Set(runIds);
  const out: Record<string, string> = {};
  for (const e of events) {
    if (wanted.has(e.runId) && e.msg) out[e.runId] = e.msg;
  }
  return out;
}

/** Run ids that reported a terminal event (`result` or `error`). */
export function finishedRunIds(events: RunEvent[]): string[] {
  return events.filter((e) => e.kind === "result" || e.kind === "error").map((e) => e.runId);
}

/** Whole seconds since `startedAt`; 0 when unknown or in the future. */
export function elapsedSeconds(startedAt: string | null, nowMs: number): number {
  if (!startedAt) return 0;
  const start = Date.parse(startedAt);
  return Number.isNaN(start) ? 0 : Math.max(0, Math.floor((nowMs - start) / 1000));
}

/** The tab to show: the `?agent=` column when it exists, otherwise the first. */
export function selectedColumn(columns: AgentColumn[], agentParam: string | null): AgentColumn | null {
  return columns.find((c) => c.run_id === agentParam) ?? columns[0] ?? null;
}

export function visibleGroups(groups: FindingGroup[], onlyConflicts: boolean): FindingGroup[] {
  return onlyConflicts ? groups.filter((g) => g.conflict) : groups;
}

export function waitingCount(columns: AgentColumn[]): number {
  return columns.filter((c) => isActiveStatus(c.status)).length;
}

/** Status text key for a column (done columns have no status text of their own). */
export function statusKey(status: MultiAgentColumnStatus): "queued" | "running" | "failed" | "cancelled" | null {
  return status === "done" ? null : status;
}
