import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError, backoffDelay, fetchJsonWithRetry } from './fetch-retry';

const URL_UNDER_TEST = 'https://api.example.test/data';
const FIXED_NOW = '2026-01-15T12:00:00.000Z';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function statusResponse(status: number): Response {
  return new Response('error', { status });
}

/** Pulls the x-request-id header sent on the n-th fetch call. */
function requestIdOfCall(fetchMock: ReturnType<typeof vi.fn>, n: number): string {
  const init = fetchMock.mock.calls[n]![1] as RequestInit;
  return (init.headers as Record<string, string>)['x-request-id']!;
}

describe('backoffDelay', () => {
  it('doubles the delay on each attempt starting from the base', () => {
    // Exponential backoff: attempt 1 waits base, then 2x, 4x, 8x.
    expect(backoffDelay(1, 200)).toBe(200);
    expect(backoffDelay(2, 200)).toBe(400);
    expect(backoffDelay(3, 200)).toBe(800);
    expect(backoffDelay(4, 50)).toBe(400);
  });
});

describe('fetchJsonWithRetry', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(FIXED_NOW));
    fetchMock = vi.fn();
    // The network is the only I/O boundary here; stub global fetch.
    vi.stubGlobal('fetch', fetchMock);
    // Start every test from the default attempt limit.
    vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', '');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns data on first success without waiting', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ hello: 'world' }));

    const outcome = await fetchJsonWithRetry<{ hello: string }>(URL_UNDER_TEST);

    // A 2xx on the first try returns the parsed body and reports one attempt.
    expect(outcome.data).toEqual({ hello: 'world' });
    expect(outcome.attempts).toBe(1);
    // finishedAt is the (fixed) completion time as ISO string.
    expect(outcome.finishedAt).toBe(FIXED_NOW);
    // requestId is a UUID and is the same value sent in the x-request-id header.
    expect(outcome.requestId).toMatch(UUID_RE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(URL_UNDER_TEST, {
      headers: { 'x-request-id': outcome.requestId },
    });
  });

  it('retries 5xx with exponential backoff and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const promise = fetchJsonWithRetry<{ ok: boolean }>(URL_UNDER_TEST, 100);
    await vi.advanceTimersByTimeAsync(0);

    // The first attempt fires immediately; no retry until the backoff elapses.
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(99);
    // Retry 2 must wait the full base delay (100ms), not fire early.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    // After exactly 100ms the second attempt happens.
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(199);
    // Retry 3 waits double the base (200ms).
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    // After the doubled delay the third attempt happens.
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const outcome = await promise;
    // Success after retries returns data and the number of attempts used.
    expect(outcome.data).toEqual({ ok: true });
    expect(outcome.attempts).toBe(3);
    // finishedAt reflects completion time, 300ms of backoff after the pinned clock.
    expect(outcome.finishedAt).toBe('2026-01-15T12:00:00.300Z');
  });

  it('reuses the same request id on every retry', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(502))
      .mockResolvedValueOnce(jsonResponse({}));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
    await vi.advanceTimersByTimeAsync(10);
    const outcome = await promise;

    // All attempts of one logical request share one correlation id.
    expect(requestIdOfCall(fetchMock, 0)).toBe(outcome.requestId);
    expect(requestIdOfCall(fetchMock, 1)).toBe(outcome.requestId);
  });

  it('uses a fresh request id per call', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}));

    const a = await fetchJsonWithRetry(URL_UNDER_TEST);
    const b = await fetchJsonWithRetry(URL_UNDER_TEST);

    // Separate logical requests must not share a correlation id.
    expect(a.requestId).not.toBe(b.requestId);
  });

  it('retries network errors and succeeds', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse({ recovered: true }));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 50);
    await vi.advanceTimersByTimeAsync(50);
    const outcome = await promise;

    // A thrown network error is treated as transient and retried.
    expect(outcome.data).toEqual({ recovered: true });
    expect(outcome.attempts).toBe(2);
  });

  it('does not retry 4xx and throws a non-retryable HttpError', async () => {
    fetchMock.mockResolvedValue(statusResponse(404));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 50);
    const assertion = expect(promise).rejects.toMatchObject({
      name: 'HttpError',
      status: 404,
      retryable: false,
      message: 'HTTP 404',
    });
    await vi.advanceTimersByTimeAsync(10_000);

    // Client errors fail fast as a non-retryable HttpError.
    await assertion;
    await expect(promise).rejects.toBeInstanceOf(HttpError);
    // Exactly one request: a 4xx is never retried.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives up after the default 3 attempts and throws the last 5xx error', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(statusResponse(502))
      .mockResolvedValueOnce(statusResponse(503));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 100);
    const assertion = expect(promise).rejects.toMatchObject({ status: 503, retryable: true });
    await vi.advanceTimersByTimeAsync(10_000);

    // When retries are exhausted, the error from the final attempt surfaces.
    await assertion;
    // Default limit is 3 attempts.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not sleep after the final failed attempt', async () => {
    fetchMock.mockResolvedValue(statusResponse(500));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 100);
    let settled = false;
    promise.catch(() => {
      settled = true;
    });

    // Backoffs between 3 attempts total 100 + 200 = 300ms; no extra 400ms sleep at the end.
    await vi.advanceTimersByTimeAsync(300);
    expect(settled).toBe(true);
    await expect(promise).rejects.toBeInstanceOf(HttpError);
  });

  it('rethrows the last network error when every attempt throws', async () => {
    const lastErr = new TypeError('final failure');
    fetchMock
      .mockRejectedValueOnce(new TypeError('first'))
      .mockRejectedValueOnce(new TypeError('second'))
      .mockRejectedValueOnce(lastErr);

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
    const assertion = expect(promise).rejects.toBe(lastErr);
    await vi.advanceTimersByTimeAsync(1_000);

    // The caller gets the most recent underlying error, unwrapped.
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('stops retrying once a 4xx follows a 5xx', async () => {
    fetchMock
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(statusResponse(401))
      .mockResolvedValueOnce(jsonResponse({}));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
    const assertion = expect(promise).rejects.toMatchObject({ status: 401, retryable: false });
    await vi.advanceTimersByTimeAsync(1_000);

    // A non-retryable response aborts the loop even mid-retry.
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('honours DEVDIGEST_FETCH_MAX_ATTEMPTS', async () => {
    vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', '5');
    fetchMock.mockResolvedValue(statusResponse(500));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
    const assertion = expect(promise).rejects.toBeInstanceOf(HttpError);
    await vi.advanceTimersByTimeAsync(10_000);

    // A valid positive integer from env overrides the default limit.
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('makes a single attempt when the limit is 1', async () => {
    vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', '1');
    fetchMock.mockResolvedValue(statusResponse(503));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
    const assertion = expect(promise).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(0);

    // Limit 1 means no retry and no backoff sleep.
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['0', '-2', '2.5', 'abc'])(
    'falls back to 3 attempts for invalid env value %j',
    async (raw) => {
      vi.stubEnv('DEVDIGEST_FETCH_MAX_ATTEMPTS', raw);
      fetchMock.mockResolvedValue(statusResponse(500));

      const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
      const assertion = expect(promise).rejects.toBeInstanceOf(HttpError);
      await vi.advanceTimersByTimeAsync(10_000);

      // Non-positive or non-integer values are ignored in favour of the default of 3.
      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(3);
    },
  );

  it('treats a malformed JSON body on 2xx as a retryable failure', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('not json', { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ fixed: true }));

    const promise = fetchJsonWithRetry(URL_UNDER_TEST, 10);
    await vi.advanceTimersByTimeAsync(10);
    const outcome = await promise;

    // A body parse error is caught like a network error and retried.
    expect(outcome.data).toEqual({ fixed: true });
    expect(outcome.attempts).toBe(2);
  });
});
