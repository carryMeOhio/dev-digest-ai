import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../src/server.js';
import { SERVER_INSTRUCTIONS } from '../src/tools/index.js';
import { AGENT_A, fakeApi, json } from './helpers.js';

async function connect(routes: Parameters<typeof fakeApi>[0] = {}) {
  const { api } = fakeApi(routes);
  const server = buildServer(api);
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  return { client, server };
}

let open: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open = [];
});

describe('MCP server', () => {
  it('exposes the 5 tools with annotations, no outputSchema/title', async () => {
    const { client, server } = await connect();
    open.push(client, server);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_blast_radius', 'get_conventions', 'get_findings', 'list_agents', 'run_agent_on_pull_request',
    ]);
    for (const t of tools) {
      expect(t.outputSchema).toBeUndefined();
      expect(t.title).toBeUndefined();
      expect(t.annotations).toBeDefined();
    }
    const by = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    for (const n of ['list_agents', 'get_findings', 'get_conventions', 'get_blast_radius']) {
      expect(by[n]).toMatchObject({ readOnlyHint: true, idempotentHint: true });
    }
    expect(by.run_agent_on_pull_request).toMatchObject({
      readOnlyHint: false, idempotentHint: false, openWorldHint: true,
    });
  });

  it('serves the instructions text', async () => {
    const { client, server } = await connect();
    open.push(client, server);
    expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
  });

  it('returns text-only content for a successful call', async () => {
    const { client, server } = await connect({ 'GET /agents': json([AGENT_A]) });
    open.push(client, server);
    const res = await client.callTool({ name: 'list_agents', arguments: {} });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toBeUndefined();
    expect(res.content).toHaveLength(1);
    expect(res.content[0]).toMatchObject({ type: 'text' });
    expect(JSON.stringify(res)).not.toContain('SECRET PROMPT');
  });

  it('returns isError for tool failures', async () => {
    const { client, server } = await connect();
    open.push(client, server);
    const res = await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'a/b', pr_number: 1 } });
    expect(res.isError).toBe(true);
  });
});
