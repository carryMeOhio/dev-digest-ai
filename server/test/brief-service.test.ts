import { describe, it, expect, vi, afterEach } from 'vitest';
import { BriefService, redactSecrets } from '../src/modules/brief/service.js';
import type { BriefStore, BriefRow } from '../src/modules/brief/types.js';
import { MockLLMProvider, MockRepoIntel } from '../src/adapters/mocks.js';
import { AppError } from '../src/platform/errors.js';
import { BRIEF_HEADINGS as H } from '../src/modules/brief/constants.js';
import type { Container } from '../src/platform/container.js';

const PULL = { id: 'pr1', repoId: 'repo1', headSha: 'sha-new', title: 'T', body: 'B <!-- hidden -->' } as never;
const REPO = { id: 'repo1', owner: 'acme', name: 'api' } as never;
const FILES = [{ path: 'src/a.ts', additions: 3, deletions: 1, patch: '@@ -1,2 +10,5 @@ code\n+SECRET_BODY' }];

const DERIVATION = {
  summary: 'does things',
  risk_areas: [
    { title: 'Risk', explanation: 'e', severity: 'high', kind: 'auth', file: 'src/a.ts', line: 11 },
    { title: 'Ghost', explanation: 'e', severity: 'low', kind: 'other', file: 'src/ghost.ts', line: 1 },
  ],
  review_focus: [{ file: 'src/a.ts', line: 99, reason: 'look' }],
};

function row(over: Partial<BriefRow> = {}): BriefRow {
  return {
    prId: 'pr1',
    json: { summary: 'old', risk_areas: [], review_focus: [] },
    status: 'ready',
    error: null,
    model: 'old-model',
    tokensIn: 1,
    tokensOut: 2,
    costUsd: 0.5,
    headSha: 'sha-new',
    generatedAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  } as BriefRow;
}

function makeStore(existing?: BriefRow, over: Partial<BriefStore> = {}) {
  const upserts: unknown[] = [];
  const store: BriefStore = {
    getPull: async () => PULL,
    getRepo: async () => REPO,
    listFiles: async () => FILES,
    get: async () => existing,
    upsert: async (_id, values) => {
      upserts.push(values);
      return row({ ...(values as object) } as Partial<BriefRow>);
    },
    ...over,
  };
  return { store, upserts };
}

function fakeDb(featureModels?: unknown) {
  const rows = featureModels ? [{ key: 'feature_models', value: featureModels }] : [];
  return { select: () => ({ from: () => ({ where: async () => rows }) }) };
}

function setup(opts: { llm?: MockLLMProvider; llmFn?: () => Promise<unknown>; featureModels?: unknown; existing?: BriefRow; storeOver?: Partial<BriefStore>; deps?: object; repoIntel?: MockRepoIntel } = {}) {
  const llm = opts.llm ?? new MockLLMProvider('openai', { structuredBySchema: { BriefDerivation: DERIVATION } });
  const { store, upserts } = makeStore(opts.existing, opts.storeOver);
  const container = {
    db: fakeDb(opts.featureModels),
    llm: opts.llmFn ?? (async () => llm),
    repoIntel: opts.repoIntel ?? new MockRepoIntel(),
    tokenizer: { count: (s: string) => Math.ceil(s.length / 4) },
  } as unknown as Container;
  const log = { info: vi.fn(), warn: vi.fn() };
  const ensureIntent = vi.fn(async () => null as never);
  const svc = new BriefService(container, { store, ensureIntent, resolveSpecs: async () => [], ...(opts.deps ?? {}) });
  return { svc, llm, log, upserts, ensureIntent };
}
const structuredCalls = (llm: MockLLMProvider) => llm.calls.filter((c) => c.method === 'completeStructured');

afterEach(() => vi.useRealTimers());

describe('BriefService.get', () => {
  it('stale reflects head sha mismatch (AC-4) and makes zero LLM calls (AC-5)', async () => {
    const { svc, llm } = setup({ existing: row({ headSha: 'sha-old' }) });
    expect((await svc.get('ws', 'pr1')).stale).toBe(true);
    const fresh = setup({ existing: row({ headSha: 'sha-new' }) });
    expect((await fresh.svc.get('ws', 'pr1')).stale).toBe(false);
    expect(llm.calls).toEqual([]);
    expect(fresh.llm.calls).toEqual([]);
  });
  it('unknown PR -> pr_not_found 404; no row -> brief_not_found 404 (AC-2, AC-3)', async () => {
    const a = setup({ storeOver: { getPull: async () => undefined } });
    const e1 = await a.svc.get('ws', 'x').catch((e) => e);
    expect(e1).toBeInstanceOf(AppError);
    expect([e1.code, e1.statusCode]).toEqual(['pr_not_found', 404]);
    const e2 = await setup().svc.get('ws', 'pr1').catch((e) => e);
    expect([e2.code, e2.statusCode]).toEqual(['brief_not_found', 404]);
  });
});

describe('BriefService.generate', () => {
  it('makes exactly one BriefDerivation call with the default model, grounds and persists (AC-6, AC-10, NFR-7)', async () => {
    const { svc, llm, upserts, log } = setup();
    const rec = await svc.generate('ws', 'pr1', log);
    const calls = structuredCalls(llm);
    expect(calls).toHaveLength(1);
    const req = calls[0]!.req as { schemaName: string; model: string; messages: { content: string }[] };
    expect(req.schemaName).toBe('BriefDerivation');
    expect(req.model).toBe('gpt-4.1');
    expect(rec.status).toBe('ready');
    expect(rec.risk_areas.map((r) => r.file)).toEqual(['src/a.ts']); // ghost dropped
    expect(rec.review_focus[0]!.line).toBeNull(); // 99 outside 10-14
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({ status: 'ready', error: null, headSha: 'sha-new', model: 'gpt-4.1', tokensIn: 100, tokensOut: 50, costUsd: 0.001 });
    // prompt sees no patch body or HTML comments
    const all = req.messages.map((m) => m.content).join('\n');
    expect(all).not.toContain('SECRET_BODY');
    expect(all).not.toContain('hidden');
    // log carries ids and counts only
    expect(log.info).toHaveBeenCalledWith(
      expect.objectContaining({ prId: 'pr1', model: 'gpt-4.1', tokensIn: 100, tokensOut: 50, costUsd: 0.001, dropped: 1 }),
      expect.any(String),
    );
  });

  it('uses the workspace feature-model override (AC-6)', async () => {
    const { svc, llm, log } = setup({ featureModels: { risk_brief: { provider: 'openai', model: 'custom-model' } } });
    await svc.generate('ws', 'pr1', log);
    expect((structuredCalls(llm)[0]!.req as { model: string }).model).toBe('custom-model');
  });

  it('a ready intent is used and ensureIntent is the only intent path: no PrIntentDerivation call (AC-12)', async () => {
    const { svc, llm, log, ensureIntent } = setup({
      deps: { ensureIntent: vi.fn(async () => ({ status: 'ready', intent: 'Do X', in_scope: [], out_of_scope: [] }) as never) },
    });
    await svc.generate('ws', 'pr1', log);
    expect(structuredCalls(llm)).toHaveLength(1);
    expect((structuredCalls(llm)[0]!.req as { messages: { content: string }[] }).messages[1]!.content).toContain(H.intent);
    expect(ensureIntent).not.toHaveBeenCalled();
  });

  it('omits intent/blast/specs headings when absent, disabled or failing and still succeeds (AC-21..24)', async () => {
    const cases: object[] = [
      { ensureIntent: async () => null },
      { ensureIntent: async () => ({ status: 'failed', intent: 'stale text', in_scope: [], out_of_scope: [] }) },
      { ensureIntent: async () => { throw new Error('boom'); } },
      { resolveSpecs: async () => { throw new Error('boom'); } },
    ];
    for (const deps of cases) {
      const { svc, llm, log } = setup({ deps });
      const rec = await svc.generate('ws', 'pr1', log);
      const user = (structuredCalls(llm)[0]!.req as { messages: { content: string }[] }).messages[1]!.content;
      expect(rec.status).toBe('ready');
      expect(user).not.toContain(H.intent);
      expect(user).not.toContain(H.blast); // MockRepoIntel default is degraded
      expect(user).not.toContain(H.specs);
      expect(user).not.toContain('stale text');
    }
  });

  it('a second generate while one is running -> 409 brief_in_progress, call count stays 1 (AC-13)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let started = 0;
    class Slow extends MockLLMProvider {
      override async completeStructured<T>(req: never) {
        started++;
        await gate;
        return super.completeStructured<T>(req);
      }
    }
    const llm = new Slow('openai', { structuredBySchema: { BriefDerivation: DERIVATION } });
    const { svc, log } = setup({ llm });
    const first = svc.generate('ws', 'pr1', log);
    await vi.waitFor(() => expect(started).toBe(1));
    const err = await svc.generate('ws', 'pr1', log).catch((e) => e);
    expect([err.code, err.statusCode]).toEqual(['brief_in_progress', 409]);
    release();
    expect((await first).status).toBe('ready');
    expect(started).toBe(1);
    // lock released afterwards
    expect((await svc.generate('ws', 'pr1', log)).status).toBe('ready');
  });

  it('provider failure with no stored brief -> 200-shape failed, nothing persisted, log has no prompt text (AC-25, AC-28, NFR-7)', async () => {
    const llm = new MockLLMProvider('openai', { structuredBySchema: { BriefDerivation: { bad: true } } });
    const { svc, upserts, log } = setup({ llm });
    const rec = await svc.generate('ws', 'pr1', log);
    expect(rec).toMatchObject({ status: 'failed', summary: '', risk_areas: [], review_focus: [], stale: false, head_sha: 'sha-new' });
    expect(rec.error).toBeTruthy();
    expect(upserts).toEqual([]);
    expect(log.warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(log.warn.mock.calls);
    expect(logged).not.toContain('SECRET_BODY');
    expect(logged).not.toContain('Pull request');
  });

  it('failure with a stored brief returns it untouched with status failed, no upsert (AC-27)', async () => {
    const llm = new MockLLMProvider('openai', { structuredBySchema: { BriefDerivation: { bad: true } } });
    const { svc, upserts, log } = setup({ llm, existing: row() });
    const rec = await svc.generate('ws', 'pr1', log);
    expect(rec).toMatchObject({ status: 'failed', summary: 'old', model: 'old-model', cost_usd: 0.5 });
    expect(rec.error).toBeTruthy();
    expect(upserts).toEqual([]);
  });

  it('a missing key surfaces as failed with the env var name and no key material (AC-26, NFR-5)', async () => {
    const { svc, log } = setup({
      llmFn: async () => {
        throw new Error('OPENAI_API_KEY is not set (key sk-abcdefghijklmnop1234)');
      },
    });
    const rec = await svc.generate('ws', 'pr1', log);
    expect(rec.status).toBe('failed');
    expect(rec.error).toContain('OPENAI_API_KEY');
    expect(rec.error).not.toContain('sk-abcdefghijklmnop1234');
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('sk-abcdefghijklmnop');
  });

  it('a hanging provider fails after 60s (NFR-8)', async () => {
    vi.useFakeTimers();
    class Hang extends MockLLMProvider {
      override completeStructured<T>(): Promise<never> {
        return new Promise(() => undefined);
      }
    }
    const { svc, log } = setup({ llm: new Hang('openai') });
    const p = svc.generate('ws', 'pr1', log);
    await vi.advanceTimersByTimeAsync(60_001);
    const rec = await p;
    expect(rec.status).toBe('failed');
    expect(rec.error).toContain('60s');
  });

  it('unknown PR -> 404 before any work', async () => {
    const { svc, llm, log } = setup({ storeOver: { getPull: async () => undefined } });
    const e = await svc.generate('ws', 'x', log).catch((x) => x);
    expect(e.code).toBe('pr_not_found');
    expect(llm.calls).toEqual([]);
  });
});

describe('redactSecrets', () => {
  it('redacts provider-key shapes', () => {
    expect(redactSecrets('a sk-ant-abcdefgh12345 b ghp_abcdefghij c')).toBe('a [redacted] b [redacted] c');
  });
});
