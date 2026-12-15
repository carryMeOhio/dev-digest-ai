// Covers: AC-74 (client/server vendor/shared byte parity; differing and one-sided paths are named)
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { treeDiff } from './helpers/tree-parity.js';

const SERVER = path.resolve(__dirname, '../src/vendor/shared');
const CLIENT = path.resolve(__dirname, '../../client/src/vendor/shared');

const tmp: string[] = [];
afterEach(() => {
  while (tmp.length) rmSync(tmp.pop()!, { recursive: true, force: true });
});
function copyOfClient(): string {
  const d = mkdtempSync(path.join(os.tmpdir(), 'parity-'));
  tmp.push(d);
  cpSync(CLIENT, d, { recursive: true });
  return d;
}

describe('vendor/shared byte parity (AC-74)', () => {
  // Expected: the real trees are identical, so the list of differing paths is empty.
  it('client and server shared trees are identical', () => {
    expect(treeDiff(SERVER, CLIENT)).toEqual([]);
  });

  // Would fail if: a one-byte change were not detected.
  it('names a file that differs by one byte', () => {
    const d = copyOfClient();
    appendFileSync(path.join(d, 'index.ts'), ' ');
    expect(treeDiff(SERVER, d)).toEqual(['index.ts']);
  });

  // Would fail if: client-only files were ignored.
  it('names a file that exists only on the client side', () => {
    const d = copyOfClient();
    writeFileSync(path.join(d, 'extra-only.ts'), 'export {};');
    expect(treeDiff(SERVER, d)).toEqual(['extra-only.ts']);
  });

  // Would fail if: server-only files were ignored.
  it('names a file that exists only on the server side', () => {
    const d = copyOfClient();
    rmSync(path.join(d, 'index.ts'));
    expect(treeDiff(SERVER, d)).toEqual(['index.ts']);
  });
});
