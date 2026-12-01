import { describe, expect, it } from 'vitest';
import { getBlastRadius as tool } from '../../src/tools/get-blast-radius.js';
import { fakeApi } from '../helpers.js';

describe('get_blast_radius', () => {
  it('always returns a one-line not-implemented error and makes no API calls', async () => {
    const { api, calls } = fakeApi({});
    const r = await tool.handler({ repo: 'a/b', pr_number: 1 }, { api });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/not implemented/);
    expect(r.text.split('\n')).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });
});
