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

const LOCKFILES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'gemfile.lock',
  'composer.lock',
  'go.sum',
]);

const BOILERPLATE_SUFFIXES = ['.min.js', '.min.css', '.map', '.snap', '.d.ts', '.pb.go', '_pb2.py'];
const BOILERPLATE_DIRS = ['/__snapshots__/', '/migrations/', '/generated/', '/__generated__/', '/dist/'];
const WIRING_SUFFIXES = ['.md', '.mdx', '.rst', '.txt', '.json', '.yaml', '.yml', '.toml', '.ini'];

const BARREL_RE = /\/index\.(ts|tsx|js|jsx|mjs|cjs)$/;
const CONFIG_RE = /\/(config|settings)\.[^/]*$/;
const ENV_RE = /\/\.env[^/]*$/;
const DOCKER_RE = /\/(dockerfile[^/]*|docker-compose[^/]*)$/;

/**
 * Classify a changed file for Smart Diff. Order matters: boilerplate first,
 * then wiring (tests, configs, barrels, docs), else core.
 */
export function classifyPath(path: string): SmartDiffRole {
  const p = `/${path.toLowerCase()}`;
  const base = p.slice(p.lastIndexOf('/') + 1);

  if (
    LOCKFILES.has(base) ||
    BOILERPLATE_SUFFIXES.some((s) => p.endsWith(s)) ||
    BOILERPLATE_DIRS.some((d) => p.includes(d)) ||
    base.includes('.generated.')
  ) {
    return 'boilerplate';
  }

  if (
    isJunkPath(path) ||
    BARREL_RE.test(p) ||
    CONFIG_RE.test(p) ||
    WIRING_SUFFIXES.some((s) => p.endsWith(s)) ||
    p.includes('/docs/') ||
    ENV_RE.test(p) ||
    DOCKER_RE.test(p) ||
    p.includes('/.github/')
  ) {
    return 'wiring';
  }

  return 'core';
}
