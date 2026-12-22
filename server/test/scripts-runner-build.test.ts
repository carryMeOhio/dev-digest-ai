// Covers: S8 — AC-83 (dev.sh and e2e.sh build agent-runner before starting the API).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const root = new URL('../../scripts/', import.meta.url);

describe.each([
  ['dev.sh', /\(cd server && pnpm dev\)/],
  ['e2e.sh', /pnpm exec tsx src\/server\.ts/],
])('%s', (file, apiStart) => {
  it('builds agent-runner before the API start line (AC-83)', () => {
    const text = fs.readFileSync(new URL(file, root), 'utf8');
    const build = text.search(/cd agent-runner && pnpm build/);
    const start = text.search(apiStart);
    // The build must exist, and appear earlier than the API start, else exports embed no runner.
    expect(build).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(-1);
    expect(build).toBeLessThan(start);
  });
});
