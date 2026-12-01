import type { z } from 'zod';
import type { ApiClient } from '../api/client.js';

/** SDK-agnostic tool result: a single text block, optionally flagged as an error. */
export interface ToolResult {
  text: string;
  isError?: boolean;
}

export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface ToolDeps {
  api: ApiClient;
}

/** A tool as the registry sees it. Only src/server.ts adapts this to the MCP SDK. */
export interface ToolDef {
  name: string;
  description: string;
  shape: z.ZodRawShape;
  annotations: ToolAnnotations;
  // Args are validated against `shape` by the SDK adapter before the call.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (args: any, deps: ToolDeps) => Promise<ToolResult>;
}

/** Keeps handler args strongly typed from the shape while erasing it for the registry. */
export function defineTool<S extends z.ZodRawShape>(def: {
  name: string;
  description: string;
  shape: S;
  annotations: ToolAnnotations;
  handler: (args: z.infer<z.ZodObject<S>>, deps: ToolDeps) => Promise<ToolResult>;
}): ToolDef {
  return def as unknown as ToolDef;
}

export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
