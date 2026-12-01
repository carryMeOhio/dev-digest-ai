import { describe, expect, it } from 'vitest';
import { runAgentOnPullRequest as tool } from '../../src/tools/run-agent.js';
import { AGENT_A, AGENT_B, apiError, fakeApi, json } from '../helpers.js';

const LOOKUP = {
  pr_id: 'pr-1', repo_id: 'r-1', repo: 'acme/payments-api', number: 482,
  title: 'Fix auth', status: 'open', head_sha: 'abc', refreshed: true,
};
const STARTED = {
  pr_id: 'pr-1',
  runs: [{ run_id: 'run-1', agent_id: AGENT_A.id, agent_name: AGENT_A.name }],
  reviews: [],
};

function routes(onPost?: (init: RequestInit) => void) {
  return {
    'GET /agents': json([AGENT_A, AGENT_B]),
    'GET /pulls/lookup': json(LOOKUP),
    'GET /pulls/pr-1': json({ id: 'pr-1', files: [] }),
    'POST /pulls/pr-1/review': (_u: URL, init: RequestInit) => {
      onPost?.(init);
      return json(STARTED);
    },
  };
}
const args = (agent: string) => ({ repo: 'acme/payments-api', pr_number: 482, agent });

describe('run_agent_on_pull_request', () => {
  it('posts {agentId} when resolving by name (case-insensitive) and fills pr_files first', async () => {
    let body = '';
    const { api, calls } = fakeApi(routes((i) => (body = String(i.body))));
    const r = await tool.handler(args('security reviewer'), { api });
    expect(JSON.parse(body)).toEqual({ agentId: AGENT_A.id });
    expect(r.text).toContain('run-1 · Security Reviewer');
    expect(r.text).toContain('get_findings');
    const order = calls.map((c) => `${c.method} ${c.path}`);
    expect(order).toEqual(['GET /agents', 'GET /pulls/lookup', 'GET /pulls/pr-1', 'POST /pulls/pr-1/review']);
    expect(calls[1]!.url.searchParams.get('repo')).toBe('acme/payments-api');
    expect(calls[1]!.url.searchParams.get('number')).toBe('482');
  });

  it('posts {agentId} when given an id', async () => {
    let body = '';
    const { api } = fakeApi(routes((i) => (body = String(i.body))));
    await tool.handler(args(AGENT_B.id), { api });
    expect(JSON.parse(body)).toEqual({ agentId: AGENT_B.id });
  });

  it('posts {all:true} for "all"', async () => {
    let body = '';
    const { api } = fakeApi(routes((i) => (body = String(i.body))));
    await tool.handler(args('ALL'), { api });
    expect(JSON.parse(body)).toEqual({ all: true });
  });

  it('errors on an unknown agent without starting anything', async () => {
    const { api, calls } = fakeApi(routes());
    const r = await tool.handler(args('nobody'), { api });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('list_agents');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('maps repo_not_found and pr_not_found', async () => {
    const r1 = routes();
    const a = fakeApi({ ...r1, 'GET /pulls/lookup': apiError(404, 'repo_not_found', 'x') });
    expect((await tool.handler(args('all'), { api: a.api })).text).toMatch(/not added in DevDigest/);
    const b = fakeApi({ ...r1, 'GET /pulls/lookup': apiError(404, 'pr_not_found', 'x') });
    expect((await tool.handler(args('all'), { api: b.api })).text).toMatch(/PR #482 not found/);
  });

  it('is marked not read-only, not idempotent, open-world', () => {
    expect(tool.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: false, openWorldHint: true });
  });
});
