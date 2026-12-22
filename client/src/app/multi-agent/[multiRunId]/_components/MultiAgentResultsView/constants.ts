import type { MultiAgentColumnStatus, Severity } from "@devdigest/shared";

/** URL search params owned by the results page. */
export const PARAM = { view: "view", trace: "trace", agent: "agent", finding: "finding" } as const;

export const VIEWS = ["columns", "tabs"] as const;
export type ResultsView = (typeof VIEWS)[number];
export const DEFAULT_VIEW: ResultsView = "columns";

/** Number of skeleton columns shown while the run loads. */
export const SKELETON_COLUMNS = 3;

/** Elapsed-timer tick for running columns. */
export const TICK_MS = 1000;

/** Higher = more severe; used to sort findings inside a column. */
export const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

/** Column statuses that still have work in flight. */
export const ACTIVE_STATUSES: readonly MultiAgentColumnStatus[] = ["queued", "running"];

export const COLUMN_MIN_WIDTH = 300;
