import { vi } from 'vitest';
import { ApiClient } from '../src/api/client.js';

export type Route = unknown | ((url: URL, init: RequestInit) => Response | Promise<Response>);

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function apiError(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

/** Fake fetch routed by "METHOD /path" (query ignored). Unrouted calls fail the test. */
export function fakeApi(routes: Record<string, Response | ((url: URL, init: RequestInit) => Response)>) {
  const calls: { method: string; path: string; url: URL; init: RequestInit }[] = [];
  const fetchMock = vi.fn(async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    calls.push({ method, path: url.pathname, url, init });
    const route = routes[`${method} ${url.pathname}`];
    if (!route) throw new Error(`unrouted ${method} ${url.pathname}`);
    return typeof route === 'function' ? route(url, init) : route.clone();
  });
  const api = new ApiClient({
    baseUrl: 'http://api.test',
    timeoutMs: 1000,
    fetch: fetchMock as unknown as typeof fetch,
  });
  return { api, calls, fetchMock };
}

export const AGENT_A = {
  id: 'a1111111-1111-4111-8111-111111111111',
  name: 'Security Reviewer',
  model: 'gpt-x',
  enabled: true,
  system_prompt: 'SECRET PROMPT',
  output_schema: { secret: true },
};
export const AGENT_B = { ...AGENT_A, id: 'b2222222-2222-4222-8222-222222222222', name: 'Style Reviewer', enabled: false };
