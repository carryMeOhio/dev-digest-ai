import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../src/server.js';
import { SERVER_INSTRUCTIONS } from '../src/tools/index.js';
import { fakeApi } from './helpers.js';

async function listTools() {
  const server = buildServer(fakeApi({}).api);
  const client = new Client({ name: 'budget', version: '0.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  const { tools } = await client.listTools();
  await client.close();
  await server.close();
  return tools;
}

function srcFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? srcFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('token budget', () => {
  it('tools/list JSON stays under 4500 chars', async () => {
    const tools = await listTools();
    const size = JSON.stringify({ tools }).length;
    console.error(`[budget] tools/list = ${size} chars, instructions = ${SERVER_INSTRUCTIONS.length} chars`);
    expect(size).toBeLessThan(4500);
  });

  it('descriptions are <= 250 chars', async () => {
    for (const t of await listTools()) expect(t.description!.length).toBeLessThanOrEqual(250);
  });

  it('instructions are <= 450 chars and <= 5 lines', () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(450);
    expect(SERVER_INSTRUCTIONS.split('\n').length).toBeLessThanOrEqual(5);
  });

  it('each tool has <= 3 params and no root anyOf/oneOf', async () => {
    for (const t of await listTools()) {
      const schema = t.inputSchema as Record<string, unknown>;
      expect(Object.keys((schema.properties as object) ?? {}).length).toBeLessThanOrEqual(3);
      expect(schema.anyOf).toBeUndefined();
      expect(schema.oneOf).toBeUndefined();
    }
  });

  it('src never writes to stdout', () => {
    const banned = /console\.(log|info)|process\.stdout/;
    for (const f of srcFiles(join(__dirname, '..', 'src'))) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(banned);
    }
  });
});
