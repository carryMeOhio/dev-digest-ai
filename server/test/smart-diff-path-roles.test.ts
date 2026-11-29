import { describe, it, expect } from 'vitest';
import { classifyPath, isJunkPath, JUNK_PATH_PATTERNS } from '../src/platform/path-roles.js';
import type { SmartDiffRole } from '@devdigest/shared';

const CASES: Array<[string, SmartDiffRole]> = [
  // boilerplate: lockfiles (case-insensitive, any directory)
  ['package-lock.json', 'boilerplate'],
  ['pnpm-lock.yaml', 'boilerplate'],
  ['apps/web/yarn.lock', 'boilerplate'],
  ['bun.lockb', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['poetry.lock', 'boilerplate'],
  ['Gemfile.lock', 'boilerplate'],
  ['composer.lock', 'boilerplate'],
  ['go.sum', 'boilerplate'],
  // boilerplate: suffixes / dirs / generated
  ['public/app.min.js', 'boilerplate'],
  ['public/app.min.css', 'boilerplate'],
  ['public/app.js.map', 'boilerplate'],
  ['src/__snapshots__/a.test.ts.snap', 'boilerplate'],
  ['src/types/foo.d.ts', 'boilerplate'],
  ['api/foo.pb.go', 'boilerplate'],
  ['api/foo_pb2.py', 'boilerplate'],
  ['server/src/db/migrations/0001_init.sql', 'boilerplate'],
  ['src/generated/client.ts', 'boilerplate'],
  ['src/__generated__/schema.ts', 'boilerplate'],
  ['dist/index.js', 'boilerplate'],
  ['src/api.generated.ts', 'boilerplate'],
  // wiring: tests / configs (junk), barrels, config|settings, docs, data, env, docker, github
  ['src/foo.test.ts', 'wiring'],
  ['src/foo.spec.tsx', 'wiring'],
  ['server/test/helpers/pg.ts', 'wiring'],
  ['vitest.config.ts', 'wiring'],
  ['src/index.ts', 'wiring'],
  ['src/components/index.tsx', 'wiring'],
  ['src/lib/index.mjs', 'wiring'],
  ['src/config.ts', 'wiring'],
  ['src/api/settings.py', 'wiring'],
  ['README.md', 'wiring'],
  ['guide/page.mdx', 'wiring'],
  ['notes.rst', 'wiring'],
  ['notes.txt', 'wiring'],
  ['docs/plans/rate-limit.ts', 'wiring'],
  ['package.json', 'wiring'],
  ['deploy/app.yaml', 'wiring'],
  ['deploy/app.yml', 'wiring'],
  ['pyproject.toml', 'wiring'],
  ['setup.ini', 'wiring'],
  ['.env', 'wiring'],
  ['apps/web/.env.local', 'wiring'],
  ['Dockerfile', 'wiring'],
  ['docker/Dockerfile.prod', 'wiring'],
  ['docker-compose.yml', 'wiring'],
  ['.github/workflows/ci.ts', 'wiring'],
  // core
  ['src/middleware/ratelimit.ts', 'core'],
  ['src/api/users.ts', 'core'],
  ['server/src/modules/reviews/service.py', 'core'],
  // precedence: boilerplate wins over wiring rules
  ['package-lock.json', 'boilerplate'],
  ['src/migrations/0002.test.ts', 'boilerplate'],
  ['src/types/api.d.ts', 'boilerplate'],
];

describe('classifyPath', () => {
  it.each(CASES)('%s -> %s', (path, role) => {
    expect(classifyPath(path)).toBe(role);
  });

  it('is case-insensitive', () => {
    expect(classifyPath('SRC/INDEX.TS')).toBe('wiring');
    expect(classifyPath('YARN.LOCK')).toBe('boilerplate');
  });
});

describe('isJunkPath (moved to platform/path-roles)', () => {
  it.each([
    'src/a.test.ts',
    'src/a.spec.ts',
    'src/types.d.ts',
    'src/__tests__/a.ts',
    'src/__mocks__/a.ts',
    'server/test/a.ts',
    'server/tests/a.ts',
    'db/migrations/001.sql',
    'src/__fixtures__/a.ts',
    'vite.config.ts',
    'vitest.setup.ts',
    'jest.setup.js',
    '.eslintrc.js',
    'prettier.cjs',
    'SRC/A.TEST.TS',
  ])('flags %s', (p) => {
    expect(isJunkPath(p)).toBe(true);
  });

  it.each(['src/middleware/ratelimit.ts', 'src/api/users.ts', 'src/contest.ts'])('does not flag %s', (p) => {
    expect(isJunkPath(p)).toBe(false);
  });

  it('keeps the original pattern list', () => {
    expect([...JUNK_PATH_PATTERNS]).toEqual([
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
    ]);
  });
});
