#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { ApiClient } from './api/client.js';
import { loadConfig } from './config.js';
import { log } from './log.js';
import { buildServer } from './server.js';

async function main(): Promise<void> {
  const config = loadConfig();
  // API calls are lazy (per tool call), so startup succeeds even when the API is down.
  const api = new ApiClient({ baseUrl: config.apiUrl, timeoutMs: config.timeoutMs });
  const server = buildServer(api);
  await server.connect(new StdioServerTransport());
  log.info('devdigest-mcp ready', { apiUrl: config.apiUrl });
}

process.on('unhandledRejection', (reason) => {
  log.error('unhandled rejection', { reason: String(reason) });
  process.exit(1);
});

main().catch((err: unknown) => {
  log.error('fatal', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
