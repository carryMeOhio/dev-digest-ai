import type { SmartDiffRole } from '@devdigest/shared';

/** A PR whose changed lines exceed this is flagged `too_big`. */
export const SPLIT_SUGGESTION_MAX_LINES = 400;

/** Group order in the response. */
export const ROLE_ORDER: readonly SmartDiffRole[] = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];

export const SPLIT_NAMES: Record<SmartDiffRole, string> = {
  core: 'Core logic',
  tests: 'Tests',
  wiring: 'Wiring',
  docs: 'Docs',
  boilerplate: 'Boilerplate',
};
