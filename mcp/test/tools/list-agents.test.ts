import { describe, expect, it } from 'vitest';
import { listAgents } from '../../src/tools/list-agents.js';
import { AGENT_A, AGENT_B, apiError, fakeApi, json } from '../helpers.js';

describe('list_agents', () => {
  it('lists id, name, model, enabled and never leaks system_prompt/output_schema', async () => {
    const { api } = fakeApi({ 'GET /agents': json([AGENT_A, AGENT_B]) });
    const r = await listAgents.handler({}, { api });
    expect(r.isError).toBeUndefined();
    expect(r.text).toContain(`${AGENT_A.id} · Security Reviewer · gpt-x · enabled`);
    expect(r.text).toContain('Style Reviewer · gpt-x · disabled');
    expect(r.text).not.toContain('SECRET PROMPT');
    expect(r.text).not.toContain('secret');
  });

  it('says so when there are no agents', async () => {
    const { api } = fakeApi({ 'GET /agents': json([]) });
    expect((await listAgents.handler({}, { api })).text).toMatch(/No agents/);
  });

  it('returns the API-down message as an error', async () => {
    const api = fakeApi({}).api;
    const bad = new (api.constructor as typeof import('../../src/api/client.js').ApiClient)({
      baseUrl: 'http://x', timeoutMs: 10,
      fetch: (async () => { throw new TypeError('fail'); }) as unknown as typeof fetch,
    });
    const r = await listAgents.handler({}, { api: bad });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('./scripts/dev.sh');
  });

  it('surfaces rate limiting', async () => {
    const { api } = fakeApi({ 'GET /agents': apiError(429, 'rate_limited', 'slow down') });
    const r = await listAgents.handler({}, { api });
    expect(r).toMatchObject({ isError: true });
    expect(r.text).toMatch(/rate limit/i);
  });
});
