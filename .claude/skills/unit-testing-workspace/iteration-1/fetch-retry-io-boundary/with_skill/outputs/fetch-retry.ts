import { randomUUID } from 'node:crypto';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(`HTTP ${status}`);
    this.name = 'HttpError';
  }
}

export interface FetchOutcome<T> {
  data: T;
  attempts: number;
  requestId: string;
  finishedAt: string;
}

export function backoffDelay(attempt: number, baseMs: number): number {
  return baseMs * 2 ** (attempt - 1);
}

function maxAttempts(): number {
  const raw = Number(process.env.DEVDIGEST_FETCH_MAX_ATTEMPTS);
  return Number.isInteger(raw) && raw > 0 ? raw : 3;
}

export async function fetchJsonWithRetry<T>(url: string, baseMs = 200): Promise<FetchOutcome<T>> {
  const limit = maxAttempts();
  const requestId = randomUUID();
  let lastError: unknown;
  for (let attempt = 1; attempt <= limit; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'x-request-id': requestId } });
      if (res.ok) {
        const data = (await res.json()) as T;
        return { data, attempts: attempt, requestId, finishedAt: new Date().toISOString() };
      }
      if (res.status < 500) throw new HttpError(res.status, false);
      lastError = new HttpError(res.status, true);
    } catch (err) {
      if (err instanceof HttpError && !err.retryable) throw err;
      lastError = err;
    }
    if (attempt < limit) await new Promise((resolve) => setTimeout(resolve, backoffDelay(attempt, baseMs)));
  }
  throw lastError;
}
