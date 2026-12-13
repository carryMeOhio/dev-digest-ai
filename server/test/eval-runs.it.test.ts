// Covers: AC-21 (case delete keeps run results), AC-27 (202 + running run with snapshots before responding), AC-31 (no review-pipeline rows),
// AC-32 (no_eval_cases), AC-35 (eval_run_in_progress), AC-42 (scope full/subset), AC-52 (detail parses), AC-54 (days filter),
// AC-57 (compare deltas = b - a), AC-63 (provenance fields), NFR-2 (POST does not wait for the LLM), NFR-13 (timing fields set)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { EvalCompare, EvalRunDetail, EvalRunSummary } from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { appWith, defaultWorkspaceId, insertAgent, insertCase, reviewJson, waitRun } from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('eval runs (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  const db = () => pg.handle.db;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    ws = await defaultWorkspaceId(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const counts = async () => {
    const n = async (tbl: Parameters<ReturnType<typeof db>['select']>[0] extends never ? never : any) =>
      Number((await db().select({ c: sql<number>`count(*)` }).from(tbl))[0]!.c);
    return [await n(t.agentRuns), await n(t.reviews), await n(t.findings), await n(t.runTraces)];
  };

  it('AC-32: only draft cases -> 409 no_eval_cases and no run row', async () => {
    // Would fail if: a run were created with zero confirmed cases.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    await insertCase(db(), ws, agent.id, { status: 'draft' });
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'no_eval_cases']);
    expect(await db().select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agent.id))).toHaveLength(0);
    await app.close();
  });

  it('AC-27/35/NFR-2/AC-31/AC-42/AC-63/NFR-13: snapshot before 202, second POST 409, completes without pipeline rows', async () => {
    // Would fail if: the response waited for the LLM, snapshots were missing, a 2nd run started, or review tables were written.
    const llm = new MockLLMProvider('openai', { delayMs: 300, structured: reviewJson('a.ts') });
    const app = await appWith(db(), llm);
    const agent = await insertAgent(db(), ws);
    const c1 = await insertCase(db(), ws, agent.id);
    await insertCase(db(), ws, agent.id);
    const before = await counts();

    const t0 = Date.now();
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} });
    expect(res.statusCode).toBe(202);
    expect(Date.now() - t0).toBeLessThan(250); // NFR-2: not waiting for the 2 x 300ms LLM calls
    const runId = res.json().id as string;

    const [running] = await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    expect([running!.status, running!.caseCount, running!.scope]).toEqual(['running', 2, 'full']);
    expect(running!.configSnapshot).toMatchObject({ provider: 'openai', model: 'gpt-4.1', system_prompt: 'sys' });
    const snaps = await db().select().from(t.evalRunResults).where(eq(t.evalRunResults.runId, runId));
    expect(snaps).toHaveLength(2);
    expect(snaps.find((s) => s.caseId === c1.id)!.caseSnapshot).toMatchObject({ name: c1.name });

    const second = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} });
    expect([second.statusCode, second.json().error.code]).toEqual([409, 'eval_run_in_progress']);

    const done = await waitRun(db(), runId);
    expect(done.status).toBe('completed');
    expect([done.startedAt, done.finishedAt, done.durationMs].every((v) => v != null)).toBe(true);
    expect(await counts()).toEqual(before);

    const list = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs` })).json();
    const summary = EvalRunSummary.parse(list.runs[0]);
    expect([summary.provider, summary.model, summary.agent_version]).toEqual(['openai', 'gpt-4.1', 1]);
    expect(summary.prompt_hash).toBeTruthy();
    expect(summary.dataset_version).toBeTruthy();
    await app.close();
  });

  it('AC-42: one case id -> subset scope', async () => {
    // Would fail if: a partial selection were recorded as full.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const c1 = await insertCase(db(), ws, agent.id);
    await insertCase(db(), ws, agent.id);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: { case_ids: [c1.id] } });
    expect(res.statusCode).toBe(202);
    const run = await waitRun(db(), res.json().id);
    expect([run.scope, run.caseCount]).toEqual(['subset', 1]);
    await app.close();
  });

  it('AC-21 + AC-52: deleting a case keeps the run result with its snapshot name; detail parses', async () => {
    // Would fail if: results were cascade-deleted with the case or the detail contract broke.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const c = await insertCase(db(), ws, agent.id, { name: 'snap-name' });
    const runId = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().id;
    await waitRun(db(), runId);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` })).statusCode).toBe(200);
    const res = await app.inject({ method: 'GET', url: `/eval-runs/${runId}` });
    const detail = EvalRunDetail.parse(res.json());
    expect(detail.results.map((r) => r.case_name)).toEqual(['snap-name']);
    await app.close();
  });

  it('AC-54: ?days filters server-side', async () => {
    // Would fail if: old runs were returned for a 30-day window.
    const app = await appWith(db());
    const agent = await insertAgent(db(), ws);
    const old = new Date(Date.now() - 40 * 86_400_000);
    await db().insert(t.evalRuns).values({
      workspaceId: ws, agentId: agent.id, status: 'completed', scope: 'full', provider: 'openai', model: 'm',
      agentVersion: 1, promptHash: 'h', datasetVersion: 'd', caseCount: 1, startedAt: old, finishedAt: old,
      configSnapshot: { provider: 'openai', model: 'm', agent_version: 1, system_prompt: 's', strategy: 'single-pass', skills: [] } as never,
    });
    const n = async (days: number) =>
      (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs?days=${days}` })).json().runs.length;
    expect([await n(30), await n(90)]).toEqual([0, 1]);
    await app.close();
  });

  it('AC-57: compare returns deltas b - a and the prompt diff', async () => {
    // Would fail if: delta sign or prompt diff were wrong.
    let hit = true;
    const llm = new MockLLMProvider('openai', { structuredFn: () => (hit ? reviewJson('a.ts') : { ...reviewJson('a.ts'), findings: [] }) });
    const app = await appWith(db(), llm);
    const agent = await insertAgent(db(), ws);
    await insertCase(db(), ws, agent.id);
    const a = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().id;
    await waitRun(db(), a);
    hit = false;
    await db().update(t.agents).set({ systemPrompt: 'sys changed' }).where(eq(t.agents.id, agent.id));
    const b = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().id;
    await waitRun(db(), b);

    const cmp = EvalCompare.parse((await app.inject({ method: 'GET', url: `/eval-runs/compare?a=${a}&b=${b}` })).json());
    expect(cmp.deltas.recall).toBe(-1);
    expect(cmp.deltas.pass_rate).toBe(-1);
    expect(cmp.prompt_diff.some((l) => l.op === '+' && l.text === 'sys changed')).toBe(true);
    expect(cmp.same_dataset).toBe(true);
    await app.close();
  });
});
