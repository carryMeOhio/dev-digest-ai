import { ApiError } from '../api/client.js';
import type { ToolResult } from './types.js';

/** A user-facing, already-actionable error raised by tool code. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

/** One actionable line per failure kind. */
export function describeApiError(err: ApiError): string {
  switch (err.kind) {
    case 'unreachable':
      return 'DevDigest API is not reachable. Start it with ./scripts/dev.sh and retry.';
    case 'timeout':
      return `DevDigest API timed out (${err.message}). Retry shortly.`;
    case 'bad_response':
      return 'DevDigest API returned an unexpected response. Check that the API and MCP package versions match.';
    case 'http':
      if (err.status === 429) return 'DevDigest API rate limit hit. Wait ~30s and retry.';
      if (err.status === 404) return `Not found: ${err.message}`;
      if (err.status === 422) return `Invalid request: ${err.message}`;
      return `DevDigest API error (${err.status ?? 'unknown'}): ${err.message}`;
  }
}

/** Maps any thrown value to an isError result. */
export function toErrorResult(err: unknown): ToolResult {
  if (err instanceof ToolError) return { text: err.message, isError: true };
  if (err instanceof ApiError) return { text: describeApiError(err), isError: true };
  const msg = err instanceof Error ? err.message : String(err);
  return { text: `Unexpected error: ${msg}`, isError: true };
}

/** Runs a tool body, converting failures to error results. */
export async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (err) {
    return toErrorResult(err);
  }
}

/** Rethrows an ApiError with a known `code` as a tool-specific ToolError. */
export function mapCode(err: unknown, messages: Record<string, string>): never {
  if (err instanceof ApiError && err.code && messages[err.code]) {
    throw new ToolError(messages[err.code] as string);
  }
  throw err;
}
