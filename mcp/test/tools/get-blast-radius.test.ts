import { describe, expect, it } from 'vitest';
import { getBlastRadius as tool } from '../../src/tools/get-blast-radius.js';
import { formatBlast } from '../../src/tools/blast-format.js';
import { BlastRadiusResponse } from '../../src/api/schemas.js';
import { MAX_RESULT_CHARS } from '../../src/tools/format.js';
import { apiError, fakeApi, json } from '../helpers.js';

const LOOKUP = {
  pr_id: 'pr1', repo_id: 'repo1', repo: 'acme/payments-api', number: 482, title: 't', status: 'open',
  head_sha: 'abcdef123456',
};
const BLAST = {
  blast: {
    changed_symbols: [
      { name: 'rateLimit', file: 'src/middleware/ratelimit.ts', kind: 'function' },
      { name: 'unused', file: 'src/unused.ts', kind: 'function' },
    ],
    downstream: [
      {
        symbol: 'rateLimit',
        callers: [{ name: 'usersRoute', file: 'src/api/users.ts', line: 52 }],
        endpoints_affected: ['GET /users'],
        crons_affected: ['nightly'],
      },
    ],
    summary: 's',
  },
  stats: { symbols: 2, callers: 1, endpoints: 2, crons: 1 },
  unattributed_endpoints: ['GET /orphan'],
  degraded: false,
  reason: null,
  truncated: false,
  caller_cap: 20,
};
const routes = (over: Record<string, Response> = {}) => ({
  'GET /pulls/lookup': json(LOOKUP),
  'GET /pulls/pr1': json({ anything: true }),
  'GET /pulls/pr1/blast-radius': json(BLAST),
  'GET /repos/repo1/index-state': json({ status: 'full' }),
  ...over,
});
const call = (over: Record<string, Response> = {}) => {
  const f = fakeApi(routes(over));
  return { ...f, run: tool.handler({ repo: 'acme/payments-api', pr_number: 482 }, { api: f.api }) };
};

describe('get_blast_radius', () => {
  it('calls lookup, detail (persists pr_files), blast-radius, then index-state, in order', async () => {
    const { calls, run } = call();
    await run;
    expect(calls.map((c) => c.path)).toEqual([
      '/pulls/lookup', '/pulls/pr1', '/pulls/pr1/blast-radius', '/repos/repo1/index-state',
    ]);
  });

  it('formats header, stats, per-symbol callers, endpoints, crons and unattributed endpoints', async () => {
    const r = await call().run;
    expect(r.isError).toBeUndefined();
    const lines = r.text.split('\n');
    expect(lines[0]).toContain('acme/payments-api#482 @ abcdef1');
    expect(lines[1]).toBe('Changed symbols 2 · callers 1 · endpoints 2 · crons 1');
    expect(lines[2]).toBe('Status: ok');
    expect(r.text).toContain('rateLimit (src/middleware/ratelimit.ts) · 1 caller(s)');
    expect(r.text).toContain('  - src/api/users.ts:52 (usersRoute)');
    expect(r.text).toContain('  endpoints: GET /users');
    expect(r.text).toContain('  crons: nightly');
    expect(r.text).toContain('No callers found for: unused');
    expect(r.text).toContain('Endpoints not tied to a symbol: GET /orphan');
  });

  it('flags a partial index and truncation', async () => {
    const r = await call({
      'GET /pulls/pr1/blast-radius': json({ ...BLAST, truncated: true }),
      'GET /repos/repo1/index-state': json({ status: 'partial' }),
    }).run;
    expect(r.text).toContain('Status: index partial, callers may be missing; callers capped at the top 20');
  });

  it('flags an unindexed repo (degraded no_data)', async () => {
    const r = await call({
      'GET /pulls/pr1/blast-radius': json({ ...BLAST, degraded: true, reason: 'no_data' }),
      'GET /repos/repo1/index-state': json({ status: 'degraded', degradedReason: 'no_data' }),
    }).run;
    expect(r.text).toContain('Status: repo not indexed, best-effort scan only');
  });

  it('still succeeds when index-state fails (best effort)', async () => {
    const r = await call({ 'GET /repos/repo1/index-state': apiError(500, 'internal', 'boom') }).run;
    expect(r.isError).toBeUndefined();
    expect(r.text).toContain('Status: ok');
  });

  it.each([
    [{ status: 'failed' }, { ...BLAST }, 'Status: index failed, results may be incomplete'],
    [{ status: 'degraded', degradedReason: 'flag_off' }, { ...BLAST, degraded: true, reason: 'no_data' }, 'Status: repo intelligence is off'],
    [{ status: 'full' }, { ...BLAST, degraded: true, reason: 'other' }, 'Status: degraded (other)'],
    [{ status: 'full' }, { ...BLAST, truncated: true, caller_cap: 5 }, 'Status: callers capped at the top 5'],
  ])('reports status line for index-state %j', async (indexState, blast, expected) => {
    const r = await call({
      'GET /pulls/pr1/blast-radius': json(blast),
      'GET /repos/repo1/index-state': json(indexState),
    }).run;
    expect(r.isError).toBeUndefined();
    expect(r.text).toContain(expected);
  });

  it('turns an unmapped lookup failure into an error result', async () => {
    const r = await call({ 'GET /pulls/lookup': apiError(500, 'internal', 'boom') }).run;
    expect(r.isError).toBe(true);
  });

  it('maps an unknown repo and PR to actionable errors', async () => {
    const a = await call({ 'GET /pulls/lookup': apiError(404, 'repo_not_found', 'x') }).run;
    expect(a.isError).toBe(true);
    expect(a.text).toMatch(/not added in DevDigest/);
    const b = await call({ 'GET /pulls/lookup': apiError(404, 'pr_not_found', 'x') }).run;
    expect(b.text).toMatch(/PR #482 not found/);
  });

  it('turns a blast-radius API failure into an error result', async () => {
    const r = await call({ 'GET /pulls/pr1/blast-radius': apiError(500, 'internal', 'boom') }).run;
    expect(r.isError).toBe(true);
  });

  it('caps very large output', async () => {
    const big = {
      ...BLAST,
      blast: {
        ...BLAST.blast,
        downstream: [
          {
            symbol: 'rateLimit',
            callers: Array.from({ length: 800 }, (_, i) => ({ name: `caller${i}`, file: `src/f${i}.ts`, line: i + 1 })),
            endpoints_affected: [],
            crons_affected: [],
          },
        ],
      },
    };
    const r = await call({ 'GET /pulls/pr1/blast-radius': json(big) }).run;
    expect(r.text.length).toBeLessThanOrEqual(MAX_RESULT_CHARS);
    expect(r.text).toMatch(/truncated/);
  });
});

describe('formatBlast', () => {
  it('handles a PR with no changed symbols', () => {
    const data = BlastRadiusResponse.parse({
      ...BLAST,
      blast: { changed_symbols: [], downstream: [], summary: '' },
      stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
      unattributed_endpoints: [],
    });
    const text = formatBlast({ repo: 'a/b', number: 1, data, indexState: null });
    expect(text).toContain('No changed symbols found');
  });
});
