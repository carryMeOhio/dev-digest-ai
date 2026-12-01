import type { z } from 'zod';
import { ApiErrorBody } from './schemas.js';

export type ApiErrorKind = 'unreachable' | 'timeout' | 'http' | 'bad_response';

export class ApiError extends Error {
  constructor(
    public readonly kind: ApiErrorKind,
    message: string,
    public readonly status?: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

type Query = Record<string, string | number | boolean | undefined>;

/**
 * Thin fetch wrapper over the DevDigest API. Never sends an Origin header (the
 * API's local-only guard treats a missing Origin as a trusted non-browser
 * client) and aborts every call after timeoutMs.
 */
export class ApiClient {
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: ApiClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = opts.timeoutMs;
    this.fetchImpl = opts.fetch ?? fetch;
  }

  get<T>(path: string, schema: z.ZodType<T>, query?: Query): Promise<T> {
    return this.request('GET', path, schema, undefined, query);
  }

  post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    return this.request('POST', path, schema, body);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
    query?: Query,
  ): Promise<T> {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
    const headers: Record<string, string> = { accept: 'application/json' };
    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    };
    if (method === 'POST') {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body ?? {});
    }

    let res: Response;
    let text: string;
    try {
      res = await this.fetchImpl(url, init);
      text = await res.text();
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ApiError('timeout', `Request timed out after ${this.timeoutMs}ms`);
      }
      throw new ApiError('unreachable', `Cannot reach ${this.baseUrl}`);
    }

    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }

    if (!res.ok) {
      const env = ApiErrorBody.safeParse(json);
      if (env.success) {
        throw new ApiError('http', env.data.error.message, res.status, env.data.error.code);
      }
      throw new ApiError('http', `HTTP ${res.status}`, res.status);
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError('bad_response', `Unexpected response shape from ${method} ${path}`);
    }
    return parsed.data;
  }
}
