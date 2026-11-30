import { describe, it, expect } from 'vitest';
import { classifyPath, isJunkPath, JUNK_PATH_PATTERNS } from '../src/platform/path-roles.js';
import type { SmartDiffRole } from '@devdigest/shared';

const CASES: Array<[string, SmartDiffRole]> = [
  // boilerplate
  ['package-lock.json', 'boilerplate'],
  ['apps/web/pnpm-lock.yaml', 'boilerplate'],
  ['yarn.lock', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['dist/index.js', 'boilerplate'],
  ['packages/a/dist/index.js', 'boilerplate'],
  ['build/out.js', 'boilerplate'],
  ['src/__snapshots__/a.txt', 'boilerplate'],
  ['src/a.test.ts.snap', 'boilerplate'],
  ['src/api.generated.ts', 'boilerplate'],
  ['public/app.min.js', 'boilerplate'],
  // tests
  ['src/foo.test.ts', 'tests'],
  ['src/foo.test.tsx', 'tests'],
  ['server/test/smart-diff.it.test.ts', 'tests'],
  ['src/foo.spec.ts', 'tests'],
  ['server/test/helpers/pg.ts', 'tests'],
  ['test/helpers/pg.ts', 'tests'],
  ['tests/a.ts', 'tests'],
  ['src/__tests__/a.ts', 'tests'],
  ['e2e/specs/05-pr-diff.flow.json', 'tests'],
  ['e2e/README.md', 'tests'],
  // wiring
  ['src/index.ts', 'wiring'],
  ['src/lib/index.js', 'wiring'],
  ['vitest.config.ts', 'wiring'],
  ['next.config.mjs', 'wiring'],
  ['tsconfig.json', 'wiring'],
  ['client/tsconfig.build.json', 'wiring'],
  ['.eslintrc.js', 'wiring'],
  ['.eslintrc.json', 'wiring'],
  ['.env', 'wiring'],
  ['apps/web/.env.local', 'wiring'],
  ['docker-compose.yml', 'wiring'],
  ['docker-compose.prod.yaml', 'wiring'],
  ['.github/workflows/ci.yml', 'wiring'],
  ['.github/README.md', 'wiring'],
  ['.claude/settings.json', 'wiring'],
  ['.claude/agents/planner.md', 'wiring'],
  // docs
  ['README.md', 'docs'],
  ['README', 'docs'],
  ['packages/a/readme.txt', 'docs'],
  ['CHANGELOG.md', 'docs'],
  ['CHANGELOG', 'docs'],
  ['LICENSE', 'docs'],
  ['LICENSE.md', 'docs'],
  ['docs/features/smart-diff.md', 'docs'],
  ['docs/plans/rate-limit.ts', 'docs'],
  ['guide/page.md', 'docs'],
  // core: everything else
  ['src/middleware/ratelimit.ts', 'core'],
  ['src/api/users.ts', 'core'],
  ['src/config.ts', 'core'],
  ['package.json', 'core'],
  ['server/src/db/migrations/0001_init.sql', 'core'],
  ['src/types/foo.d.ts', 'core'],
  ['deploy/app.yaml', 'core'],
  // precedence: boilerplate > tests > wiring > docs
  ['src/__snapshots__/a.test.ts', 'boilerplate'],
  ['e2e/dist/out.js', 'boilerplate'],
  ['e2e/vitest.config.ts', 'tests'],
  ['docs/a.test.ts', 'tests'],
  ['docs/index.ts', 'wiring'],
  ['docs/tsconfig.json', 'wiring'],
];

describe('classifyPath', () => {
  it.each(CASES)('%s -> %s', (path, role) => {
    expect(classifyPath(path)).toBe(role);
  });

  it('is case-insensitive', () => {
    expect(classifyPath('SRC/INDEX.TS')).toBe('wiring');
    expect(classifyPath('YARN.LOCK')).toBe('boilerplate');
    expect(classifyPath('Readme.MD')).toBe('docs');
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
