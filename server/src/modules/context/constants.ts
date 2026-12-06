import { EXCLUDED_DIRS } from '../repo-intel/constants.js';

/** Docs larger than this are listed as `too_large` and never read or counted. */
export const MAX_DOC_BYTES = 256 * 1024;
/** Max docs returned by a list; extra docs set `truncated`. */
export const MAX_LISTED_DOCS = 2000;
/** Bounded parallelism for reads during a scan. */
export const SCAN_READ_CONCURRENCY = 16;

/** Path segments that never contribute eligible docs (shared with repo-intel). */
export const EXCLUDED_SEGMENTS: ReadonlySet<string> = new Set<string>(EXCLUDED_DIRS);
