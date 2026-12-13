// Covers: AC-1, AC-2, AC-3 (frozen diff), AC-5, AC-6, AC-8, AC-14, AC-17, AC-18, AC-25, AC-26, NFR-5 (per-route cross-workspace 404)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import {
  DIFF, appWith, defaultWorkspaceId, insertAgent, insertCase, insertFinding, otherWorkspaceId,
} from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('eval cases (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  let other: string;
  const db = () => pg.handle.db;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    ws = await defaultWorkspaceId(pg.handle.db);
    other = await otherWorkspaceId(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const caseCount = async () => (await db().select().from(t.evalCases)).length;

  it('AC-1: accepted finding -> 201 confirmed must_find with the finding as expectation', async () => {
    // Would fail if: kind/status/source/expectation were not copied from the accepted finding.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const { finding } = await insertFinding(db(), ws, agent.id, 'accepted');
    const res = await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` });
    expect(res.statusCode).toBe(201);
    const [row] = await db().select().from(t.evalCases).where(eq(t.evalCases.sourceFindingId, finding.id));
    expect([row!.kind, row!.status, row!.ownerId]).toEqual(['must_find', 'confirmed', agent.id]);
    expect(row!.expectedOutput).toEqual([
      { file: 'a.ts', start_line: 2, end_line: 2, severity: 'WARNING', category: 'bug', title: 'Null deref' },
    ]);
    await app.close();
  });

  it('AC-2: dismissed finding -> draft must_not_flag', async () => {
    // Would fail if: dismissed findings were confirmed or typed must_find.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const { finding } = await insertFinding(db(), ws, agent.id, 'dismissed');
    expect((await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` })).statusCode).toBe(201);
    const [row] = await db().select().from(t.evalCases).where(eq(t.evalCases.sourceFindingId, finding.id));
    expect([row!.kind, row!.status]).toEqual(['must_not_flag', 'draft']);
    await app.close();
  });

  it('AC-3: the stored diff and head sha are frozen when pr_files change later', async () => {
    // Would fail if: the case re-read the live PR files.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const { finding, pr } = await insertFinding(db(), ws, agent.id, 'accepted');
    const created = (await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` })).json();
    await db().delete(t.prFiles).where(eq(t.prFiles.prId, pr.id));
    await db().update(t.pullRequests).set({ headSha: 'newsha' }).where(eq(t.pullRequests.id, pr.id));
    const got = (await app.inject({ method: 'GET', url: `/eval-cases/${created.id}` })).json();
    expect(got.input_diff).toBe(created.input_diff);
    expect(got.input_diff).toContain('+const y = 2;');
    expect(got.input_meta.head_sha).toBe('sha1');
    await app.close();
  });

  it('AC-5: a finding of another workspace -> 404 and no case created', async () => {
    // Would fail if: findings were not scoped to the caller workspace.
    const app = await appWith(db());
    const foreignAgent = await insertAgent(db(), other);
    const { finding } = await insertFinding(db(), other, foreignAgent.id, 'accepted');
    const before = await caseCount();
    expect((await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` })).statusCode).toBe(404);
    expect(await caseCount()).toBe(before);
    await app.close();
  });

  it('AC-6: converting twice -> second call 409 eval_case_exists carrying the first case id; one row', async () => {
    // Would fail if: duplicates were created or the existing id not reported.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const { finding } = await insertFinding(db(), ws, agent.id, 'accepted');
    const first = (await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` })).json();
    const second = await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('eval_case_exists');
    expect(second.json().error.details.case_id).toBe(first.id);
    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.sourceFindingId, finding.id))).toHaveLength(1);
    await app.close();
  });

  it('AC-8: a PR with no pr_files -> 409 diff_unavailable', async () => {
    // Would fail if: a case with an empty diff were stored.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const { finding } = await insertFinding(db(), ws, agent.id, 'accepted', { withFiles: false });
    const res = await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'diff_unavailable']);
    await app.close();
  });

  it('AC-18 + AC-14 + AC-17: manual create is confirmed v1; each PUT bumps version by 1; confirm sets confirmed', async () => {
    // Would fail if: version did not increase by exactly 1 per save or updated_at did not advance.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const body = { name: 'manual', kind: 'must_find', input_diff: DIFF('a.ts'), expectations: [{ file: 'a.ts', start_line: 2 }] };
    const created = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: body });
    expect(created.statusCode).toBe(201);
    const c = created.json();
    expect([c.status, c.version, c.source_finding_id, c.name]).toEqual(['confirmed', 1, null, 'manual']);

    await new Promise((r) => setTimeout(r, 15));
    const v2 = (await app.inject({ method: 'PUT', url: `/eval-cases/${c.id}`, payload: { ...body, name: 'edit1' } })).json();
    const v3 = (await app.inject({ method: 'PUT', url: `/eval-cases/${c.id}`, payload: { ...body, name: 'edit2' } })).json();
    expect([v2.version, v3.version]).toEqual([2, 3]);
    expect(new Date(v3.updated_at).getTime()).toBeGreaterThan(new Date(c.updated_at).getTime());

    const draft = await insertCase(db(), ws, agent.id, { status: 'draft' });
    const confirmed = (await app.inject({ method: 'POST', url: `/eval-cases/${draft.id}/confirm` })).json();
    expect(confirmed.status).toBe('confirmed');
    await app.close();
  });

  it('AC-25 + AC-26: deleting the source review keeps the case with null source; re-triage never changes a case', async () => {
    // Would fail if: the case were cascade-deleted, or re-dismissing mutated it.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const { finding, review } = await insertFinding(db(), ws, agent.id, 'accepted');
    const c = (await app.inject({ method: 'POST', url: `/findings/${finding.id}/eval-case` })).json();

    await db().update(t.findings).set({ dismissedAt: new Date(), acceptedAt: null }).where(eq(t.findings.id, finding.id));
    const same = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json();
    expect([same.kind, same.status, same.version]).toEqual(['must_find', 'confirmed', 1]);

    await db().delete(t.reviews).where(eq(t.reviews.id, review.id));
    const after = await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` });
    expect(after.statusCode).toBe(200);
    expect(after.json().source_finding_id).toBeNull();
    await app.close();
  });

  it('NFR-5: every case/run route answers 404 for ids of another workspace', async () => {
    // Would fail if: any route skipped workspace scoping.
    const app = await appWith(db());
    const foreignAgent = await insertAgent(db(), other);
    const foreignCase = await insertCase(db(), other, foreignAgent.id);
    const [foreignRun] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId: other, agentId: foreignAgent.id, status: 'completed', scope: 'full', provider: 'openai',
        model: 'm', agentVersion: 1, promptHash: 'h', datasetVersion: 'd', configSnapshot: { provider: 'openai', model: 'm', agent_version: 1, system_prompt: 's', strategy: 'single-pass', skills: [] } as never,
        caseCount: 1,
      })
      .returning();
    const body = { name: 'n', kind: 'must_find', input_diff: DIFF('a.ts'), expectations: [] };
    const routes: Array<[string, string, unknown?]> = [
      ['GET', `/agents/${foreignAgent.id}/eval-cases`],
      ['POST', `/agents/${foreignAgent.id}/eval-cases`, body],
      ['GET', `/eval-cases/${foreignCase.id}`],
      ['PUT', `/eval-cases/${foreignCase.id}`, body],
      ['DELETE', `/eval-cases/${foreignCase.id}`],
      ['POST', `/eval-cases/${foreignCase.id}/confirm`],
      ['POST', `/agents/${foreignAgent.id}/eval-runs`, {}],
      ['GET', `/agents/${foreignAgent.id}/eval-runs`],
      ['GET', `/eval-runs/${foreignRun!.id}`],
      ['GET', `/eval-runs/compare?a=${foreignRun!.id}&b=${foreignRun!.id}`],
      ['POST', `/findings/${randomUUID()}/eval-case`],
    ];
    for (const [method, url, payload] of routes) {
      const res = await app.inject({ method: method as 'GET', url, ...(payload ? { payload } : {}) });
      expect(res.statusCode, `${method} ${url}`).toBe(404);
    }
    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.id, foreignCase.id))).toHaveLength(1);
    await app.close();
  });
});
