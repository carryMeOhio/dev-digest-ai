import type { SmartDiffRole } from '@devdigest/shared';

/**
 * Path kinds excluded from rank-driven file samples (conventions/onboarding):
 * tests, configs, declaration files, migrations, generated dirs. Substring
 * match on the repo-relative path (kept deliberately simple + deterministic).
 */
export const JUNK_PATH_PATTERNS = [
  '.test.',
  '.spec.',
  '.d.ts',
  '__tests__/',
  '__mocks__/',
  '/test/',
  '/tests/',
  '/migrations/',
  '/__fixtures__/',
  '.config.',
  'vitest.',
  'jest.',
  'eslint',
  'prettier',
] as const;

export function isJunkPath(path: string): boolean {
  const lower = path.toLowerCase();
  return JUNK_PATH_PATTERNS.some((p) => lower.includes(p));
}

const BOILERPLATE_FILES = new Set(['pnpm-lock.yaml', 'package-lock.json']);
const BOILERPLATE_SUFFIXES = ['.lock', '.snap', '.min.js'];
const BOILERPLATE_DIRS = ['/dist/', '/build/', '/__snapshots__/'];

const TEST_DIRS = ['/test/', '/tests/', '/__tests__/', '/e2e/'];
const TEST_MARKERS = ['.test.', '.spec.'];

const WIRING_DIRS = ['/.github/', '/.claude/'];
const BARREL_RE = /\/index\.(ts|tsx|js|jsx|mjs|cjs)$/;
const CONFIG_FILE_RE = /\/(tsconfig[^/]*\.json|\.eslintrc[^/]*|\.env[^/]*|docker-compose[^/]*\.ya?ml)$/;

const DOC_BASENAME_PREFIXES = ['readme', 'changelog', 'license'];

/**
 * Classify a changed file for Smart Diff. Order matters, first match wins:
 * boilerplate, tests, wiring, docs, else core. Matching is case-insensitive
 * and the path is prefixed with `/` so a root-level `test/` or `docs/` counts.
 */
export function classifyPath(path: string): SmartDiffRole {
  const p = `/${path.toLowerCase()}`;
  const base = p.slice(p.lastIndexOf('/') + 1);

  if (
    BOILERPLATE_FILES.has(base) ||
    BOILERPLATE_SUFFIXES.some((x) => p.endsWith(x)) ||
    BOILERPLATE_DIRS.some((d) => p.includes(d)) ||
    base.includes('.generated.')
  ) {
    return 'boilerplate';
  }

  if (TEST_MARKERS.some((m) => p.includes(m)) || TEST_DIRS.some((d) => p.includes(d))) return 'tests';

  if (
    BARREL_RE.test(p) ||
    base.includes('.config.') ||
    CONFIG_FILE_RE.test(p) ||
    WIRING_DIRS.some((d) => p.includes(d))
  ) {
    return 'wiring';
  }

  if (p.endsWith('.md') || p.includes('/docs/') || DOC_BASENAME_PREFIXES.some((x) => base.startsWith(x))) {
    return 'docs';
  }

  return 'core';
}
