/** Constants for the brief module. */

export const PROMPT_VERSION = 'brief-v1';

/** Output clamps. */
export const MAX_SUMMARY = 400;
export const MAX_RISKS = 6;
export const MAX_RISK_TITLE = 80;
export const MAX_FOCUS = 8;
export const MAX_REASON = 200;

/** Prompt bounds. */
export const MAX_FILE_ROWS = 300;
export const MAX_RANGES_PER_FILE = 20;
export const MAX_PROMPT_TOKENS = 12_000;

/** Hard wall-clock limit for one generation. */
export const GENERATE_TIMEOUT_MS = 60_000;

/** Generate endpoint rate limit (follows intent/constants.ts). */
export const GENERATE_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;

export const BRIEF_HEADINGS = {
  pr: '## Pull request',
  intent: '## Intent',
  blast: '## Blast radius',
  stats: '## Diff statistics',
  ranges: '## Changed line ranges',
  specs: '## Specifications',
} as const;
