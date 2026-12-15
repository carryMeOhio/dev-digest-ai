// Covers: NFR-11 (the eval migrations apply on a database that already holds seeded agents, PRs and findings)
import { describe, it, expect, afterAll } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { dockerAvailable } from './helpers/pg.js';
import { runMigrations } from '../src/db/migrate.js';
import { createDb } from '../src/db/client.js';
import { seed } from '../src/db/seed.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/db/migrations');

d('eval migration on a populated database (Testcontainers pg)', () => {
  let container: StartedPostgreSqlContainer | undefined;
  let tmp = '';
  afterAll(async () => {
    await container?.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('applies the last migrations after the seed without manual steps', async () => {
    // Would fail if: a NOT NULL column without default (or a reshape) broke on existing data.
    const journal = JSON.parse(readFileSync(path.join(MIGRATIONS, 'meta/_journal.json'), 'utf8'));
    const evalFrom = journal.entries.findIndex((e: { tag: string }) => e.tag.startsWith('0016_'));
    expect(evalFrom).toBeGreaterThan(0);

    // Copy of the migrations folder holding only the pre-eval migrations.
    tmp = mkdtempSync(path.join(tmpdir(), 'mig-'));
    cpSync(MIGRATIONS, tmp, { recursive: true });
    mkdirSync(path.join(tmp, 'meta'), { recursive: true });
    writeFileSync(
      path.join(tmp, 'meta/_journal.json'),
      JSON.stringify({ ...journal, entries: journal.entries.slice(0, evalFrom) }),
    );

    container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
      .withDatabase('devdigest').withUsername('devdigest').withPassword('devdigest').start();
    const url = container.getConnectionUri();

    const sql = postgres(url, { max: 1 });
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    await migrate(drizzle(sql), { migrationsFolder: tmp });
    await sql.end({ timeout: 5 });

    const handle = createDb(url, { max: 2 });
    await seed(handle.db);
    await handle.close();

    await expect(runMigrations(url)).resolves.toBeUndefined();

    const check = postgres(url, { max: 1 });
    const [{ n }] = await check`select count(*)::int as n from information_schema.tables where table_name = 'eval_run_results'`;
    const [{ agents }] = await check`select count(*)::int as agents from agents`;
    await check.end({ timeout: 5 });
    expect(n).toBe(1);
    expect(agents).toBeGreaterThan(0);
  });
});
