import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError, backoffDelay, fetchJsonWithRetry } from './fetch-retry';

const FIXED_NOW = new Date('2026-01-15T10:00:00.000Z');
const URL = 'https://example.test/data.json';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function statusResponse(status: number): Response {
  return new Response('err', { status });
}

describe('backoffDelay', () => {
  it('doubles the base delay for each attempt', () => {
    // attempt 1 -> base, 2 -> 2x, 3 -> 4x, 4 -> 8x
    expect(backoffDelay(1, 200)).toBe(200);
    expect(backoffDelay(2, 200)).toBe(400);
    expect(backoffDelay(3, 200)).toBe(800);
    expect(backoffDelay(4, 100)).toBe(800);
  });
});

describe('HttpError', () => {
  it('carries status, retryable flag, name and message', () => {
    const err = new HttpError(503, true);
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(503);
    expect(err.retryable).toBe(true);
    expect(err.name).toBe('HttpError');
    expect(err.message).toBe('HTTP 503');
  });
});

describe('fetchJsonWithRetry', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
    vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', '');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns data on first success without waiting', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: 1 }));

    const out = await fetchJsonWithRetry<{ ok: number }>(URL);

    expect(out.data).toEqual({ ok: 1 });
    expect(out.attempts).toBe(1);
    expect(out.finishedAt).toBe(FIXED_NOW.toISOString());
    expect(out.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sends the same x-request-id header on every attempt and returns it', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(jsonResponse({ v: 2 }));

    const p = fetchJsonWithRetry(URL, 100);
    await vi.runAllTimersAsync();
    const out = await p;

    const ids = fetchMock.mock.calls.map(
      ([, init]) => (init as RequestInit & { headers: Record<string, string> }).headers['x-request-id'],
    );
    expect(fetchMock.mock.calls.every(([u]) => u === URL)).toBe(true);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[0]).toBe(out.requestId);
  });

  it('retries 5xx responses with exponential backoff and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(statusResponse(502))
      .mockResolvedValueOnce(jsonResponse({ done: true }));

    const p = fetchJsonWithRetry(URL, 100);

    // first attempt happens immediately
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // first backoff is 100ms: not yet at 99ms
    await vi.advanceTimersByTimeAsync(99);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // second backoff is 200ms
    await vi.advanceTimersByTimeAsync(199);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const out = await p;
    expect(out.data).toEqual({ done: true });
    expect(out.attempts).toBe(3);
    // finishedAt reflects the fake clock after 300ms of backoff
    expect(out.finishedAt).toBe(new Date(FIXED_NOW.getTime() + 300).toISOString());
  });

  it('uses the default base of 200ms when none is given', async () => {
    fetchMock.mockResolvedValueOnce(statusResponse(500)).mockResolvedValueOnce(jsonResponse(1));

    const p = fetchJsonWithRetry(URL);
    await vi.advanceTimersByTimeAsync(199);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await expect(p).resolves.toMatchObject({ data: 1, attempts: 2 });
  });

  it('throws the last retryable HttpError after exhausting the default 3 attempts', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(statusResponse(502))
      .mockResolvedValueOnce(statusResponse(504));

    const p = fetchJsonWithRetry(URL, 100);
    const assertion = expect(p).rejects.toMatchObject({ name: 'HttpError', status: 504, retryable: true });
    await vi.runAllTimersAsync();
    await assertion;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    // no trailing sleep after the final attempt: total elapsed = 100 + 200
    expect(Date.now()).toBe(FIXED_NOW.getTime() + 300);
  });

  it('does not retry 4xx responses and throws a non-retryable HttpError', async () => {
    fetchMock.mockResolvedValueOnce(statusResponse(404));

    const err = await fetchJsonWithRetry(URL, 100).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 404, retryable: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops retrying as soon as a 4xx follows a 5xx', async () => {
    fetchMock.mockResolvedValueOnce(statusResponse(500)).mockResolvedValueOnce(statusResponse(429));

    const p = fetchJsonWithRetry(URL, 100);
    const assertion = expect(p).rejects.toMatchObject({ status: 429, retryable: false });
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries network errors and rethrows the last one when all attempts fail', async () => {
    const e1 = new TypeError('fetch failed 1');
    const e2 = new TypeError('fetch failed 2');
    const e3 = new TypeError('fetch failed 3');
    fetchMock.mockRejectedValueOnce(e1).mockRejectedValueOnce(e2).mockRejectedValueOnce(e3);

    const p = fetchJsonWithRetry(URL, 10);
    const assertion = expect(p).rejects.toBe(e3);
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('recovers from a network error followed by success', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('ECONNRESET')).mockResolvedValueOnce(jsonResponse([1, 2]));

    const p = fetchJsonWithRetry<number[]>(URL, 10);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toMatchObject({ data: [1, 2], attempts: 2 });
  });

  it('treats a JSON parse failure on a 2xx as retryable', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('not json', { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const p = fetchJsonWithRetry(URL, 10);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toMatchObject({ data: { ok: true }, attempts: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  describe('DEVDIGEST_FETCH_MAX_ATTEMPTS', () => {
    it('honours a valid positive integer override', async () => {
      vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', '5');
      fetchMock.mockResolvedValue(statusResponse(500));

      const p = fetchJsonWithRetry(URL, 10);
      const assertion = expect(p).rejects.toBeInstanceOf(HttpError);
      await vi.runAllTimersAsync();
      await assertion;

      expect(fetchMock).toHaveBeenCalledTimes(5);
      // 10 + 20 + 40 + 80
      expect(Date.now()).toBe(FIXED_NOW.getTime() + 150);
    });

    it('makes a single attempt with no backoff when set to 1', async () => {
      vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', '1');
      fetchMock.mockResolvedValue(statusResponse(503));

      const err = await fetchJsonWithRetry(URL, 10).catch((e: unknown) => e);

      expect(err).toMatchObject({ status: 503, retryable: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(Date.now()).toBe(FIXED_NOW.getTime());
    });

    it.each(['0', '-2', '2.5', 'abc', ''])('falls back to 3 attempts for invalid value %j', async (value) => {
      vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', value);
      fetchMock.mockResolvedValue(statusResponse(500));

      const p = fetchJsonWithRetry(URL, 10);
      const assertion = expect(p).rejects.toBeInstanceOf(HttpError);
      await vi.runAllTimersAsync();
      await assertion;

      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });
});
