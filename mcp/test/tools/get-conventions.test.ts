import { describe, expect, it } from 'vitest';
import { getConventions as tool } from '../../src/tools/get-conventions.js';
import { fakeApi, json } from '../helpers.js';

const conv = (i: number, accepted: boolean) => ({
  id: `c${i}`, rule: `Rule ${i}`, evidence_path: `src/e${i}.ts`, evidence_snippet: 'x', confidence: 0.9, accepted,
});
const setup = (list: unknown[]) =>
  fakeApi({
    'GET /repos': json([{ id: 'r-1', full_name: 'Acme/Payments-API' }]),
    'GET /repos/r-1/conventions': json(list),
  });
const base = { repo: 'acme/payments-api', include_pending: false, limit: 30 };

describe('get_conventions', () => {
  it('matches repo case-insensitively and returns accepted rules only', async () => {
    const { api } = setup([conv(1, true), conv(2, false)]);
    const r = await tool.handler(base, { api });
    expect(r.text).toContain('Rule 1');
    expect(r.text).not.toContain('Rule 2');
    expect(r.text).not.toContain('evidence_snippet');
  });

  it('includes pending when asked, tagged', async () => {
    const { api } = setup([conv(1, true), conv(2, false)]);
    const r = await tool.handler({ ...base, include_pending: true }, { api });
    expect(r.text).toContain('[pending] Rule 2');
  });

  it('hints about pending rules when none accepted', async () => {
    const { api } = setup([conv(2, false)]);
    const r = await tool.handler(base, { api });
    expect(r.text).toMatch(/No accepted conventions.*1 pending/);
  });

  it('respects limit', async () => {
    const { api } = setup(Array.from({ length: 10 }, (_, i) => conv(i, true)));
    const r = await tool.handler({ ...base, limit: 3 }, { api });
    expect(r.text).toContain('Showing 3 of 10.');
  });

  it('errors on an unknown repo without fetching conventions', async () => {
    const { api, calls } = setup([]);
    const r = await tool.handler({ ...base, repo: 'x/y' }, { api });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('not added in DevDigest');
    expect(calls).toHaveLength(1);
  });
});
