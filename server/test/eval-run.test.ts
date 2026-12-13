// Covers: AC-28 (executor reads snapshots only), AC-29 (prompt capture: INJECTION_GUARD, skill outside <untrusted>, diff; ungrounded dropped),
// AC-30 (flags on/off -> identical prompt, zero repo-intel calls), AC-33 (unknown_case 422), AC-34 (provider_key_missing 409),
// AC-36 (case failure recorded, run continues; diff_too_large), AC-41 (too_many_cases 422), AC-60 (compare needs completed runs),
// NFR-7 (no diff/title text in logs), NFR-12 (one review call per confirmed case, none for drafts)
import { describe, it, expect, afterEach, vi } from 'vitest';
import { INJECTION_GUARD } from '@devdigest/reviewer-core';
import { MockLLMProvider, MockRepoIntel } from '../src/adapters/mocks.js';
import { EvalRunService } from '../src/modules/eval/run-service.js';
import { AppError } from '../src/platform/errors.js';
import {
  AGENT_ID, FakeEvalRepo, HUGE_MARKER, WS, agentRow, capturingLog, caseRow, makeContainer, mkDiff, reviewOf,
} from './helpers/eval-fakes.js';

afterEach(() => vi.restoreAllMocks());

type Finds = Record<string, Array<{ file: string; start: number; end?: number; title?: string }>>;
const byFile = (finds: Finds) => (req: { messages: Array<{ content: string }> }) => {
  const text = req.messages.map((m) => m.content).join('\n');
  const file = Object.keys(finds).find((f) => text.includes(`+++ b/${f}`));
  return reviewOf(file ? finds[file]! : []);
};

function setup(opts: {
  llm?: MockLLMProvider | null;
  env?: Record<string, string>;
  cases?: ReturnType<typeof caseRow>[];
  skills?: Array<{ id: string; name: string; body: string }>;
  repoIntel?: MockRepoIntel;
} = {}) {
  const llm = opts.llm === undefined ? new MockLLMProvider('openai', { structuredFn: byFile({}) }) : opts.llm;
  const container = makeContainer({
    llm,
    env: opts.env,
    overrides: opts.repoIntel ? { repoIntel: opts.repoIntel } : {},
  });
  const repo = new FakeEvalRepo();
  repo.cases = opts.cases ?? [caseRow('c1', 'a.ts')];
  vi.spyOn(container.agentsRepo, 'getById').mockResolvedValue(agentRow() as never);
  vi.spyOn(container.agentsRepo, 'linkedSkills').mockResolvedValue(
    (opts.skills ?? []).map((s, order) => ({ skill: { ...s, enabled: true }, order, enabled: true })) as never,
  );
  return { svc: new EvalRunService(container, repo.asRepo()), repo, llm, container };
}

const reject = async (p: Promise<unknown>) => (await p.then(() => null, (e) => e)) as AppError;

describe('start() guards', () => {
  it('AC-41: more than 50 confirmed cases -> 422 too_many_cases, no run created', async () => {
    // Would fail if: the 50-case cap were not enforced before persisting.
    const cases = Array.from({ length: 51 }, (_, i) => caseRow(`c${i}`, 'a.ts'));
    const { svc, repo } = setup({ cases });
    const e = await reject(svc.start(WS, AGENT_ID, {}, capturingLog()));
    expect([e.statusCode, e.code]).toEqual([422, 'too_many_cases']);
    expect(repo.createRunWithSnapshots).not.toHaveBeenCalled();
  });
  it('AC-33: a draft or foreign case id -> 422 unknown_case, no run created', async () => {
    // Would fail if: non-confirmed ids could be run.
    const { svc, repo } = setup({ cases: [caseRow('c1', 'a.ts'), caseRow('d1', 'b.ts', { status: 'draft' })] });
    for (const id of ['d1', 'foreign']) {
      const e = await reject(svc.start(WS, AGENT_ID, { case_ids: [id] }, capturingLog()));
      expect([e.statusCode, e.code]).toEqual([422, 'unknown_case']);
    }
    expect(repo.createRunWithSnapshots).not.toHaveBeenCalled();
  });
  it('AC-34: no provider key -> 409 provider_key_missing, no run created', async () => {
    // Would fail if: a run started without a key (and then failed in the background).
    const { svc, repo } = setup({ llm: null });
    const e = await reject(svc.start(WS, AGENT_ID, {}, capturingLog()));
    expect([e.statusCode, e.code]).toEqual([409, 'provider_key_missing']);
    expect(repo.createRunWithSnapshots).not.toHaveBeenCalled();
  });
});

describe('executor', () => {
  it('AC-29: prompt has INJECTION_GUARD, diff, skill body outside <untrusted>; ungrounded finding is dropped', async () => {
    // Would fail if: skill were wrapped as untrusted, guard missing, or ungrounded findings scored.
    const llm = new MockLLMProvider('openai', {
      structuredFn: byFile({ 'a.ts': [{ file: 'a.ts', start: 2 }, { file: 'a.ts', start: 99, title: 'ghost' }] }),
    });
    const { svc, repo } = setup({ llm, skills: [{ id: 's1', name: 'sec', body: 'SKILLBODY_XYZ' }] });
    await svc.start(WS, AGENT_ID, {}, capturingLog());
    const run = await repo.settle();
    const msgs = (llm.calls[0]!.req as { messages: Array<{ content: string }> }).messages;
    const all = msgs.map((m) => m.content).join('\n');
    expect(all).toContain(INJECTION_GUARD);
    expect(all).toContain('+const y = 2;');
    const withoutUntrusted = all.replace(/<untrusted[\s\S]*?<\/untrusted[^>]*>/g, '');
    expect(withoutUntrusted).toContain('### Skill: sec\nSKILLBODY_XYZ');
    const res = repo.results[0]!;
    expect(res.result.findings.map((f: { title: string }) => f.title)).not.toContain('ghost');
    expect(res.result.invalid_citations).toBe(1);
    expect(run.invalidCitations).toBe(1);
  });

  it('AC-30: repo-intel/embeddings flags on vs off give a byte-identical prompt and zero repo-intel calls', async () => {
    // Would fail if: the eval prompt picked up repo map/context when flags are on.
    const prompts: string[] = [];
    const intel = new MockRepoIntel();
    const spies = [vi.spyOn(intel, 'getBlastRadius'), vi.spyOn(intel, 'getConventionSamples')];
    for (const env of [
      { REPO_INTEL_ENABLED: 'true', EMBEDDINGS_ENABLED: 'true' },
      { REPO_INTEL_ENABLED: 'false', EMBEDDINGS_ENABLED: 'false' },
    ]) {
      const llm = new MockLLMProvider('openai', { structuredFn: byFile({}) });
      const { svc, repo } = setup({ llm, env, repoIntel: intel });
      await svc.start(WS, AGENT_ID, {}, capturingLog());
      await repo.settle();
      prompts.push(JSON.stringify((llm.calls[0]!.req as { messages: unknown }).messages));
    }
    expect(prompts[0]).toBe(prompts[1]);
    expect(spies.every((s) => s.mock.calls.length === 0)).toBe(true);
  });

  it('AC-36: case 2 of 3 throws -> three results, case 2 error, run completed, recall counts its expectation missed', async () => {
    // Would fail if: one failure aborted the run or the failed case was not counted as missed.
    const ok = byFile({ 'a.ts': [{ file: 'a.ts', start: 2 }], 'c.ts': [{ file: 'c.ts', start: 2 }] });
    const llm = new MockLLMProvider('openai', {
      structuredFn: (req, i) => {
        if (i === 1) throw new Error('request timed out');
        return ok(req as never);
      },
    });
    const cases = [caseRow('c1', 'a.ts'), caseRow('c2', 'b.ts'), caseRow('c3', 'c.ts')];
    const { svc, repo } = setup({ llm, cases });
    await svc.start(WS, AGENT_ID, {}, capturingLog());
    const run = await repo.settle();
    expect(repo.results).toHaveLength(3);
    expect(repo.results.map((r) => r.status)).toEqual(['done', 'error', 'done']);
    expect(repo.results[1]).toMatchObject({ error: 'llm_timeout', pass: false });
    expect(run.status).toBe('completed');
    expect(run.recall).toBeCloseTo(2 / 3, 5);
    expect(run.passed).toBe(2);
  });

  it('AC-36: a diff over the token budget is recorded as diff_too_large without calling the LLM', async () => {
    // Would fail if: oversized diffs were sent to the model.
    const llm = new MockLLMProvider('openai', { structuredFn: byFile({}) });
    const { svc, repo } = setup({ llm, cases: [caseRow('c1', 'a.ts', { inputDiff: mkDiff('a.ts', HUGE_MARKER) })] });
    await svc.start(WS, AGENT_ID, {}, capturingLog());
    await repo.settle();
    expect(repo.results[0]).toMatchObject({ error: 'diff_too_large', pass: false });
    expect(llm.calls).toHaveLength(0);
  });

  it('NFR-12: 3 confirmed + 1 draft case -> exactly 3 review calls', async () => {
    // Would fail if: drafts were reviewed or a case reviewed twice.
    const llm = new MockLLMProvider('openai', { structuredFn: byFile({}) });
    const cases = [caseRow('c1', 'a.ts'), caseRow('c2', 'b.ts'), caseRow('c3', 'c.ts'), caseRow('d', 'd.ts', { status: 'draft' })];
    const { svc, repo } = setup({ llm, cases });
    await svc.start(WS, AGENT_ID, {}, capturingLog());
    await repo.settle();
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(3);
  });

  it('AC-28: edits to the live case after start do not change the scored result', async () => {
    // Would fail if: the executor re-read live case rows instead of the snapshot.
    const llm = new MockLLMProvider('openai', {
      delayMs: 40,
      structuredFn: byFile({ 'a.ts': [{ file: 'a.ts', start: 2 }] }),
    });
    const { svc, repo } = setup({ llm });
    await svc.start(WS, AGENT_ID, {}, capturingLog());
    repo.cases[0]!.expectedOutput = [{ file: 'a.ts', start_line: 3 }];
    repo.cases.length = 0;
    const run = await repo.settle();
    expect(repo.results[0]!.pass).toBe(true);
    expect(run.recall).toBe(1);
  });

  it('NFR-7: logs never contain diff text, titles or the secret marker', async () => {
    // Would fail if: diff/expectation/model text leaked into log lines.
    const llm = new MockLLMProvider('openai', {
      structuredFn: byFile({ 'a.ts': [{ file: 'a.ts', start: 2, title: 'LEAKY_TITLE' }] }),
    });
    const log = capturingLog();
    const { svc, repo } = setup({
      llm,
      cases: [caseRow('c1', 'a.ts', { inputDiff: mkDiff('a.ts', 'SECRET_MARKER_123') })],
    });
    await svc.start(WS, AGENT_ID, {}, log);
    await repo.settle();
    expect(log.lines.length).toBeGreaterThan(0);
    const all = log.lines.join('\n');
    for (const needle of ['SECRET_MARKER_123', 'LEAKY_TITLE', 'const y']) expect(all).not.toContain(needle);
  });
});

describe('compare', () => {
  it('AC-60: a non-completed run -> 409 eval_run_not_completed', async () => {
    // Would fail if: running/failed runs could be compared.
    const { svc, repo } = setup();
    repo.runs.push({ id: 'ra', status: 'completed' }, { id: 'rb', status: 'running' });
    const e = await reject(svc.compare(WS, 'ra', 'rb'));
    expect([e.statusCode, e.code]).toEqual([409, 'eval_run_not_completed']);
  });
});
