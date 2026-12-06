import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

let work: string;
let cloneDir: string;
const ref = { owner: 'acme', name: 'docs' };
let client: SimpleGitClient;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-git-tracked-'));
  cloneDir = join(work, 'clones');
  const repo = join(cloneDir, 'acme', 'docs');
  await mkdir(repo, { recursive: true });
  run(repo, 'init', '-q', '-b', 'main');
  run(repo, 'config', 'user.email', 't@example.com');
  run(repo, 'config', 'user.name', 't');
  for (const p of ['docs/a.md', 'specs/b.md', 'node_modules/x/c.md', 'vendor/d.md']) {
    await mkdir(join(repo, p, '..'), { recursive: true });
    await writeFile(join(repo, p), `# ${p}\n`);
  }
  await writeFile(join(repo, 'bad.md'), Buffer.from([0xff, 0xfe, 0x41]));
  await writeFile(join(work, 'secret.txt'), 'secret');
  await symlink(join(work, 'secret.txt'), join(repo, 'leak.md'));
  run(repo, 'add', '.');
  run(repo, 'commit', '-q', '-m', 'init');
  await writeFile(join(repo, 'e.md'), 'untracked');
  client = new SimpleGitClient(cloneDir);
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.listTrackedFiles / readFileBytes', () => {
  it('lists tracked files only, with size and sha (AC-1)', async () => {
    const files = (await client.listTrackedFiles(ref))!;
    const paths = files.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(['docs/a.md', 'specs/b.md', 'node_modules/x/c.md', 'vendor/d.md']));
    expect(paths).not.toContain('e.md');
    const a = files.find((f) => f.path === 'docs/a.md')!;
    expect(a.size).toBe('# docs/a.md\n'.length);
    expect(a.sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it('no clone -> null (AC-8)', async () => {
    expect(await client.listTrackedFiles({ owner: 'acme', name: 'missing' })).toBeNull();
  });

  it('returns invalid UTF-8 bytes unchanged (AC-12)', async () => {
    const bytes = await client.readFileBytes(ref, 'bad.md');
    expect(Array.from(bytes)).toEqual([0xff, 0xfe, 0x41]);
  });

  it('symlink escaping the clone throws E_PATH_ESCAPE (AC-15, NFR-5)', async () => {
    await expect(client.readFileBytes(ref, 'leak.md')).rejects.toMatchObject({ code: 'E_PATH_ESCAPE' });
  });
});
