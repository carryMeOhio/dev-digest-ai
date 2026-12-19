// Covers (SPEC-04, server integration, Testcontainers Postgres):
//  AC-1 start creates multi-run + linked queued->done runs, request order
//  AC-2 invalid agent_ids -> 422, no rows           AC-3 unknown PR/agent -> 404, no rows
//  AC-4 second start while active -> 409 multi_run_active + active id
//  AC-5 11th start within a minute -> 429 (non-test nodeEnv)
//  AC-6 finding -> review -> agent run -> multi-run attribution
//  AC-7 POST /pulls/:id/review never creates a multi-run
//  AC-16 boot reaper fails queued + running rows; multi-run derives failed
//  AC-18/19/20 GET multi-run (parse, 404, latest or null)
//  AC-23 deleted run omitted      AC-24 deleted agent labelled "Deleted agent"
//  AC-25/26/28 estimates (last 5 done only, sample 0 -> nulls, null last_summary)
//  NFR-3 estimates timing (soft)  NFR-6 workspace isolation on every new route
//  REC9  a cancelled running single run stays cancelled
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { AgentEstimates, MultiAgentRun } from '@devdigest/shared';
import type { StructuredRequest } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const finding = (severity: 'CRITICAL' | 'WARNING', title: string) => ({
  id: 'f1',
  severity,
  category: 'security',
  title,
  file: 'src/config.ts',
  start_line: 11,
  end_line: 11,
  rationale: 'because',
  confidence: 0.9,
  kind: 'finding',
});
const review = (f: ReturnType<typeof finding>[]) => ({ verdict: 'comment', summary: 'sum', score: 70, findings: f });

/** LLM whose passes wait on a gate and whose output depends on the agent prompt. */
class ControlledLLM extends MockLLMProvider {
  gate: Promise<void> = Promise.resolve();
  passes = 0;
  async completeStructured<T>(req: StructuredRequest<T>) {
    this.passes++;
    await this.gate;
    return super.completeStructured(req);
  }
}
const hold = () => {
  let release!: () => void;
  const p = new Promise<void>((r) => (release = r));
  return { p, release };
};

d('multi-agent review (Testcontainers pg)', () => {
  let pg: PgFixture;
  let db: PgFixture['handle']['db'];
  let workspaceId: string;
  let llm: ControlledLLM;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let seq = 0;

  const mkApp = (nodeEnv: 'test' | 'production' = 'test') =>
    buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: nodeEnv, LOG_LEVEL: 'silent' } as NodeJS.ProcessEnv),
      db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
      },
    });

  beforeAll(async () => {
    pg = await startPg();
    db = pg.handle.db;
    await seed(db);
    const [ws] = await db.select().from(t.workspaces);
    workspaceId = ws!.id;
    llm = new ControlledLLM('openai', {
      structuredFn: (req) => {
        const s = JSON.stringify(req);
        if (s.includes('PROMPT_CRIT')) return review([finding('CRITICAL', 'Hardcoded Stripe key')]);
        if (s.includes('PROMPT_WARN')) return review([finding('WARNING', 'Hardcoded Stripe key')]);
        return review([]);
      },
    });
    app = await mkApp();
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function mkPr(ws = workspaceId) {
    const name = `mar-${seq++}`;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId: repo!.id,
        number: 482,
        title: 'Add rate limiting',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'abc',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    await db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
    });
    return pr!;
  }
  async function mkAgent(prompt: string, ws = workspaceId) {
    const [a] = await db
      .insert(t.agents)
      .values({ workspaceId: ws, name: `${prompt}-${seq++}`, provider: 'openai', model: 'gpt-4.1', systemPrompt: prompt })
      .returning();
    return a!;
  }
  const start = (prId: string, ids: string[], a = app) =>
    a.inject({ method: 'POST', url: `/pulls/${prId}/multi-agent-run`, payload: { agent_ids: ids } });
  const counts = async () => ({
    multi: (await db.select().from(t.multiAgentRuns)).length,
    runs: (await db.select().from(t.agentRuns)).length,
  });
  async function startAndFinish(prId: string, ids: string[]) {
    const res = await start(prId, ids);
    expect(res.statusCode).toBe(200);
    const body = MultiAgentRun.parse(res.json());
    await waitForPrRuns(db, prId, { expected: ids.length });
    // finish bookkeeping happens just after the last run is terminal
    await new Promise((r) => setTimeout(r, 150));
    return body;
  }

  it('AC-1/AC-6/AC-18: starts, runs, attributes findings to the right agent, columns follow request order', async () => {
    const pr = await mkPr();
    const crit = await mkAgent('PROMPT_CRIT');
    const warn = await mkAgent('PROMPT_WARN');
    const before = await counts();
    const body = await startAndFinish(pr.id, [warn.id, crit.id]); // reversed on purpose

    // would fail if: columns were ordered by creation/agent id rather than request order
    expect(body.columns.map((c) => c.agent_id)).toEqual([warn.id, crit.id]);
    const after = await counts();
    expect(after.multi - before.multi).toBe(1);
    expect(after.runs - before.runs).toBe(2);
    const linked = await db.select().from(t.agentRuns).where(eq(t.agentRuns.multiAgentRunId, body.id));
    expect(linked).toHaveLength(2);

    const got = MultiAgentRun.parse((await app.inject({ method: 'GET', url: `/multi-agent-runs/${body.id}` })).json());
    expect(got.status).toBe('done');
    expect(got.pr_number).toBe(482);
    for (const col of got.columns) {
      const row = linked.find((r) => r.id === col.run_id)!;
      // would fail if: column status/cost diverged from the persisted agent_runs row
      expect(col.status).toBe(row.status);
      expect(col.cost_usd).toBe(row.costUsd);
      expect(col.findings).toHaveLength(1);
    }
    expect(got.groups).toHaveLength(1);
    expect(got.groups[0]!.conflict).toBe(true); // CRITICAL vs WARNING

    // AC-6: finding -> review -> agent run -> multi-run, agent id matches
    const rows = await db.execute(sql`
      select ar.agent_id as agent_id, ar.multi_agent_run_id as mid, f.title as title, r.agent_id as review_agent
      from findings f join reviews r on r.id = f.review_id
      join agent_runs ar on ar.id = r.run_id
      where ar.multi_agent_run_id = ${body.id}`);
    expect([...rows]).toHaveLength(2);
    for (const r of rows as unknown as { agent_id: string; mid: string; review_agent: string }[]) {
      // would fail if: a finding's review pointed at another agent's run
      expect(r.mid).toBe(body.id);
      expect(r.review_agent).toBe(r.agent_id);
    }
  });

  it('AC-2: invalid agent_ids -> 422 and no rows', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const before = await counts();
    for (const ids of [[], [a.id], [a.id, a.id]]) {
      expect((await start(pr.id, ids)).statusCode).toBe(422);
    }
    expect((await app.inject({ method: 'POST', url: `/pulls/${pr.id}/multi-agent-run`, payload: {} })).statusCode).toBe(422);
    expect(await counts()).toEqual(before);
  });

  it('AC-3: unknown agent or PR -> 404 and no rows', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const b = await mkAgent('y');
    const before = await counts();
    const ghost = '00000000-0000-4000-8000-000000000000';
    // would fail if: validation happened after the rows were written
    expect((await start(pr.id, [a.id, ghost])).statusCode).toBe(404);
    expect((await start(ghost, [a.id, b.id])).statusCode).toBe(404);
    expect(await counts()).toEqual(before);
  });

  it('AC-4: a second start while columns are active -> 409 multi_run_active with the first id', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const b = await mkAgent('y');
    const g = hold();
    llm.gate = g.p;
    try {
      const first = MultiAgentRun.parse((await start(pr.id, [a.id, b.id])).json());
      const before = await counts();
      const second = await start(pr.id, [a.id, b.id]);
      // would fail if: a second concurrent multi-run was created for the same PR
      expect(second.statusCode).toBe(409);
      expect(second.json().error.code).toBe('multi_run_active');
      expect(second.json().error.details.multi_agent_run_id).toBe(first.id);
      expect(await counts()).toEqual(before);
    } finally {
      llm.gate = Promise.resolve();
      g.release();
    }
    await waitForPrRuns(db, pr.id, { expected: 2 });
  });

  it('AC-5: the 11th start within a minute returns 429', async () => {
    const prodApp = await mkApp('production');
    try {
      const ghost = '00000000-0000-4000-8000-000000000001';
      const ids = [await mkAgent('x'), await mkAgent('y')].map((a) => a.id);
      const codes: number[] = [];
      for (let i = 0; i < 11; i++) codes.push((await start(ghost, ids, prodApp)).statusCode);
      // would fail if: the route had no (or a looser) per-route rate limit
      expect(codes.slice(0, 10).every((c) => c === 404)).toBe(true);
      expect(codes[10]).toBe(429);
    } finally {
      await prodApp.close();
    }
  });

  it('AC-7: POST /pulls/:id/review {all:true} never creates a multi-run', async () => {
    const pr = await mkPr();
    await mkAgent('x');
    const before = await counts();
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { all: true } });
    expect(res.statusCode).toBe(200);
    await waitForPrRuns(db, pr.id);
    // would fail if: the legacy route started writing multi_agent_runs
    expect((await counts()).multi).toBe(before.multi);
    const linked = await db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    expect(linked.every((r) => r.multiAgentRunId === null)).toBe(true);
  });

  it('AC-19/AC-20: unknown multi-run -> 404; latest is null, then the newer run', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const b = await mkAgent('y');
    expect((await app.inject({ method: 'GET', url: '/multi-agent-runs/00000000-0000-4000-8000-000000000002' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr.id}/multi-agent` })).json()).toBeNull();
    await startAndFinish(pr.id, [a.id, b.id]);
    const second = await startAndFinish(pr.id, [a.id, b.id]);
    // would fail if: the oldest (or an arbitrary) multi-run were returned
    const latest = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/multi-agent` })).json();
    expect(latest.id).toBe(second.id);
  });

  it('AC-23/AC-24: a deleted run is omitted; a deleted agent column reads "Deleted agent"', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const b = await mkAgent('y');
    const c = await mkAgent('z');
    const run = await startAndFinish(pr.id, [a.id, b.id, c.id]);
    const del = await app.inject({ method: 'DELETE', url: `/runs/${run.columns[0]!.run_id}` });
    expect(del.statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/agents/${b.id}` })).statusCode).toBe(200);
    const got = MultiAgentRun.parse((await app.inject({ method: 'GET', url: `/multi-agent-runs/${run.id}` })).json());
    // would fail if: the deleted run were still listed or the orphaned column were dropped/blank
    expect(got.columns.map((x) => x.run_id)).toEqual([run.columns[1]!.run_id, run.columns[2]!.run_id]);
    expect(got.columns[0]!.agent_name).toBe('Deleted agent');
    expect(got.columns[0]!.agent_id).toBeNull();
    expect(got.columns[1]!.agent_name).not.toBe('Deleted agent');
  });

  it('AC-25/26/28 + NFR-3: estimates use the latest 5 done runs; no history -> nulls; no review -> null summary', async () => {
    const pr = await mkPr();
    const withRuns = await mkAgent('x');
    const noRuns = await mkAgent('y');
    const base = Date.parse('2026-01-01T00:00:00Z');
    // 7 done runs: oldest two (1000,2000 ms) must be excluded; latest five are 3000..7000
    for (let i = 1; i <= 7; i++) {
      await db.insert(t.agentRuns).values({
        workspaceId,
        agentId: withRuns.id,
        prId: pr.id,
        provider: 'openai',
        model: 'gpt-4.1',
        status: 'done',
        durationMs: i * 1000,
        costUsd: i * 0.01,
        ranAt: new Date(base + i * 60_000),
      });
    }
    const t0 = Date.now();
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/agent-estimates` });
    const elapsed = Date.now() - t0;
    console.log(`NFR-3 soft: agent-estimates took ${elapsed} ms`);
    expect(res.statusCode).toBe(200);
    const est = AgentEstimates.parse(res.json());
    const e1 = est.estimates.find((e) => e.agent_id === withRuns.id)!;
    const e0 = est.estimates.find((e) => e.agent_id === noRuns.id)!;
    // would fail if: all 7 runs were averaged (mean 4000) instead of the latest 5 (mean 5000)
    expect(e1.sample_size).toBe(5);
    expect(e1.mean_duration_ms).toBe(5000);
    expect(e1.mean_cost_usd).toBeCloseTo(0.05, 6);
    expect(e0.sample_size).toBe(0);
    expect(e0.mean_duration_ms).toBeNull();
    expect(e0.mean_cost_usd).toBeNull();
    expect(e0.last_summary).toBeNull();
    expect(e1.last_summary).toBeNull();
    expect(est.concurrency).toBe(4);
  });

  it('AC-25: estimates ignore CI runs, even when they are the most recent', async () => {
    const pr = await mkPr();
    const agent = await mkAgent('x');
    const ciOnly = await mkAgent('y');
    const base = Date.parse('2026-01-01T00:00:00Z');
    const mk = (agentId: string, source: 'local' | 'ci', durationMs: number, costUsd: number, minute: number) =>
      db.insert(t.agentRuns).values({
        workspaceId,
        agentId,
        prId: source === 'ci' ? null : pr.id,
        source,
        status: 'done',
        durationMs,
        costUsd,
        ranAt: new Date(base + minute * 60_000),
      });
    await mk(agent.id, 'local', 2000, 0.02, 1);
    await mk(agent.id, 'local', 4000, 0.04, 2);
    // five newer CI runs would fill the whole 5-run sample if they counted
    for (let i = 0; i < 5; i++) await mk(agent.id, 'ci', 90_000, 1, 10 + i);
    await mk(ciOnly.id, 'ci', 90_000, 1, 20);
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/agent-estimates` });
    const est = AgentEstimates.parse(res.json());
    const e = est.estimates.find((x) => x.agent_id === agent.id)!;
    // would fail if: CI runs were averaged in or pushed local runs out of the sample
    expect(e.sample_size).toBe(2);
    expect(e.mean_duration_ms).toBe(3000);
    expect(e.mean_cost_usd).toBeCloseTo(0.03, 6);
    // would fail if: an agent that only ran in CI got a local estimate
    const c = est.estimates.find((x) => x.agent_id === ciOnly.id)!;
    expect(c.sample_size).toBe(0);
    expect(c.mean_duration_ms).toBeNull();
  });

  it('AC-16: the boot reaper fails queued and running rows; the multi-run derives failed', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const b = await mkAgent('y');
    const [multi] = await db.insert(t.multiAgentRuns).values({ workspaceId, prId: pr.id }).returning();
    const mk = (status: string, pos: number, agentId: string) =>
      db.insert(t.agentRuns).values({
        workspaceId,
        agentId,
        prId: pr.id,
        provider: 'openai',
        model: 'gpt-4.1',
        status,
        multiAgentRunId: multi!.id,
        multiAgentPosition: pos,
      });
    await mk('queued', 0, a.id);
    await mk('running', 1, b.id);
    const booted = await mkApp();
    try {
      const rows = await db.select().from(t.agentRuns).where(eq(t.agentRuns.multiAgentRunId, multi!.id));
      // would fail if: the reaper only handled `running` (queued would be stuck forever)
      expect(rows.map((r) => r.status).sort()).toEqual(['failed', 'failed']);
      const got = MultiAgentRun.parse((await booted.inject({ method: 'GET', url: `/multi-agent-runs/${multi!.id}` })).json());
      expect(got.status).toBe('failed');
    } finally {
      await booted.close();
    }
  });

  it('NFR-6: ids from another workspace answer 404 on every new route', async () => {
    const [other] = await db.insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const otherPr = await mkPr(other!.id);
    const oa = await mkAgent('x', other!.id);
    const ob = await mkAgent('y', other!.id);
    const [multi] = await db.insert(t.multiAgentRuns).values({ workspaceId: other!.id, prId: otherPr.id }).returning();
    const myPr = await mkPr();
    const ma = await mkAgent('x');
    const mb = await mkAgent('y');
    const before = await counts();

    // would fail if: any route trusted the id without scoping to the caller's workspace
    expect((await start(otherPr.id, [ma.id, mb.id])).statusCode).toBe(404); // foreign PR
    expect((await start(myPr.id, [oa.id, ob.id])).statusCode).toBe(404); // foreign agents
    expect((await app.inject({ method: 'GET', url: `/multi-agent-runs/${multi!.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/pulls/${otherPr.id}/multi-agent` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/pulls/${otherPr.id}/agent-estimates` })).statusCode).toBe(404);
    expect(await counts()).toEqual(before);
  });

  it('REC9: a cancelled running single run stays cancelled when the LLM call later returns', async () => {
    const pr = await mkPr();
    const a = await mkAgent('x');
    const g = hold();
    llm.gate = g.p;
    try {
      const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: a.id } });
      expect(res.statusCode).toBe(200);
      const runId = res.json().runs[0].run_id as string;
      // wait until the run is actually in flight
      for (let i = 0; i < 100 && llm.passes === 0; i++) await new Promise((r) => setTimeout(r, 20));
      expect((await app.inject({ method: 'POST', url: `/runs/${runId}/cancel` })).statusCode).toBe(200);
      g.release();
      await new Promise((r) => setTimeout(r, 400));
      const [row] = await db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
      // would fail if: the finishing run overwrote `cancelled` with `done`
      expect(row!.status).toBe('cancelled');
    } finally {
      llm.gate = Promise.resolve();
      g.release();
    }
  });
});
