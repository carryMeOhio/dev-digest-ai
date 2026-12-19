/** Multi-agent module constants (no user-facing copy; the client owns that). */

/** POST /pulls/:id/multi-agent-run rate limit (AC-5). */
export const START_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;

/** Past `done` runs per agent that feed the time/cost estimate (AC-25). */
export const ESTIMATE_SAMPLE = 5;

/** Title-token Jaccard similarity at or above which two findings match (C10). */
export const TITLE_JACCARD_MIN = 0.5;
/** Title words shorter than this are ignored when comparing titles. */
export const TITLE_TOKEN_MIN_LEN = 3;

/** Column label when the agent row has been deleted (AC-24). */
export const DELETED_AGENT_LABEL = 'Deleted agent';

export const SEVERITY_RANK = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 } as const;
