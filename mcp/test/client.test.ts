import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiClient, ApiError } from '../src/api/client.js';
import { loadConfig } from '../src/config.js';
import { apiError, fakeApi, json } from './helpers.js';

const S = z.object({ ok: z.boolean() });

describe('ApiClient', () => {
  it('parses a 2xx body and sends no Origin header', async () => {
    const { api, calls } = fakeApi({ 'GET /x': json({ ok: true }) });
    await expect(api.get('/x', S, { a: 1, b: undefined })).resolves.toEqual({ ok: true });
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('origin');
    expect(calls[0]!.url.search).toBe('?a=1');
  });

  it('sends JSON on POST without Origin', async () => {
    const { api, calls } = fakeApi({ 'POST /x': json({ ok: true }) });
    await api.post('/x', { all: true }, S);
    expect(calls[0]!.init.body).toBe('{"all":true}');
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/json');
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('origin');
  });

  it('maps the API error envelope to an http ApiError with code', async () => {
    const { api } = fakeApi({ 'GET /x': apiError(404, 'pr_not_found', 'nope') });
    await expect(api.get('/x', S)).rejects.toMatchObject({
      kind: 'http', status: 404, code: 'pr_not_found', message: 'nope',
    });
  });

  it('maps a non-envelope error body to an http ApiError without code', async () => {
    const { api } = fakeApi({ 'GET /x': new Response('boom', { status: 500 }) });
    await expect(api.get('/x', S)).rejects.toMatchObject({ kind: 'http', status: 500, code: undefined });
  });

  it('maps a network failure to unreachable', async () => {
    const api = new ApiClient({
      baseUrl: 'http://api.test', timeoutMs: 50,
      fetch: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch,
    });
    await expect(api.get('/x', S)).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('maps an abort/timeout to timeout', async () => {
    const api = new ApiClient({
      baseUrl: 'http://api.test', timeoutMs: 20,
      fetch: ((_u: unknown, init: RequestInit) =>
        new Promise((_res, rej) => {
          init.signal?.addEventListener('abort', () => rej(init.signal!.reason));
        })) as unknown as typeof fetch,
    });
    await expect(api.get('/x', S)).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('maps an unexpected shape to bad_response', async () => {
    const { api } = fakeApi({ 'GET /x': json({ nope: 1 }) });
    const err = await api.get('/x', S).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ kind: 'bad_response' });
  });
});

describe('loadConfig', () => {
  it('uses defaults', () => {
    expect(loadConfig({})).toEqual({ apiUrl: 'http://localhost:3001', timeoutMs: 15000 });
  });
  it('reads env, trims trailing slash, ignores bad timeout', () => {
    expect(loadConfig({ DEVDIGEST_API_URL: 'http://h:1/', DEVDIGEST_API_TIMEOUT_MS: 'abc' })).toEqual({
      apiUrl: 'http://h:1', timeoutMs: 15000,
    });
    expect(loadConfig({ DEVDIGEST_API_TIMEOUT_MS: '500' }).timeoutMs).toBe(500);
  });
});
