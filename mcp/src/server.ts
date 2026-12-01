import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { ApiClient } from './api/client.js';
import { SERVER_INSTRUCTIONS, tools } from './tools/index.js';

/**
 * The only module (besides test/server.test.ts) that imports the MCP SDK.
 * Results are text content only: no outputSchema, no structuredContent.
 */
export function buildServer(api: ApiClient): McpServer {
  const server = new McpServer(
    { name: 'devdigest', version: '0.0.0' },
    { instructions: SERVER_INSTRUCTIONS },
  );

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: z.object(tool.shape),
        annotations: tool.annotations,
      },
      async (args: unknown) => {
        const result = await tool.handler(args, { api });
        return {
          content: [{ type: 'text' as const, text: result.text }],
          ...(result.isError ? { isError: true } : {}),
        };
      },
    );
  }
  return server;
}
