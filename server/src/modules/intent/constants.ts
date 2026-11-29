/** Constants for the intent module. */

export const PROMPT_VERSION = 'intent-v1';

/** Source caps (characters unless stated). */
export const MAX_TITLE_CHARS = 300;
export const MAX_BRANCH_CHARS = 300;
export const MAX_BODY_CHARS = 4000;
export const MAX_COMMITS = 20;
export const MAX_COMMIT_CHARS = 200;
export const MAX_FILE_PATHS = 60;
export const MAX_ISSUE_BODY_CHARS = 3000;
export const MAX_DOC_BYTES = 20 * 1024;
export const MAX_DOCS_TOTAL_BYTES = 40 * 1024;

/** Output clamps. */
export const MAX_INTENT_CHARS = 300;
export const MAX_ITEM_CHARS = 160;
export const MAX_ITEMS = 6;
export const MAX_RISK_LABEL_CHARS = 80;

/** A description at least this long earns `medium` confidence. */
export const MEDIUM_BODY_MIN_CHARS = 200;

/** Refresh endpoint rate limit (follows settings/routes.ts). */
export const REFRESH_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;
