import { describe, it, expect, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockGitClient } from '../src/adapters/mocks.js';

/** Validation-layer tests: rejected before any handler/DB access (no Docker). */
const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('context routes validation', () => {
  it.each(['../../etc/passwd.md', '/etc/x.md', 'a\\b.md', 'a%00.md'])(
    'GET content with path %s -> 422, no file read (AC-14)',
    async (path) => {
      const git = new MockGitClient({ files: {} });
      const spy = vi.spyOn(git, 'readFileBytes');
      const app = await buildApp({ config, overrides: { git } });
      const res = await app.inject({
        method: 'GET',
        url: `/repos/${ID}/context/docs/content?path=${encodeURIComponent(path).replace('%2500', '%00')}`,
      });
      expect(res.statusCode).toBe(422);
      expect(spy).not.toHaveBeenCalled();
      await app.close();
    },
  );

  it('GET content without a path -> 422', async () => {
    const app = await buildApp({ config });
    const res = await app.inject({ method: 'GET', url: `/repos/${ID}/context/docs/content` });
    expect(res.statusCode).toBe(422);
    await app.close();
  });

  it('PUT attachments with a traversal path or duplicates -> 422 (AC-14)', async () => {
    const app = await buildApp({ config });
    for (const paths of [['../x.md'], ['a.md', 'a.md']]) {
      const res = await app.inject({
        method: 'PUT',
        url: `/agents/${ID}/context/${OTHER}`,
        payload: { paths },
      });
      expect(res.statusCode).toBe(422);
      const res2 = await app.inject({
        method: 'PUT',
        url: `/skills/${ID}/context/${OTHER}`,
        payload: { paths },
      });
      expect(res2.statusCode).toBe(422);
    }
    await app.close();
  });

  it.each([0, -1, 1.5, 'abc', 200001])('PUT /settings budget %j -> 422 (AC-61)', async (v) => {
    const app = await buildApp({ config });
    const res = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { project_context_budget: v },
    });
    expect(res.statusCode).toBe(422);
    await app.close();
  });
});
