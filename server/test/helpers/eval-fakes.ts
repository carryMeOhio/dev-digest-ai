// Test helpers for the hermetic eval tests: an in-memory EvalRepository stand-in,
// a real Container over a stub db (no connection is ever made), and fixture builders.
import { vi } from 'vitest';
import { Container, type ContainerOverrides } from '../../src/platform/container.js';
import { loadConfig } from '../../src/platform/config.js';
import { MockAuthProvider, MockLLMProvider, MockSecretsProvider } from '../../src/adapters/mocks.js';
import type { Db } from '../../src/db/client.js';
import type { EvalRepository } from '../../src/modules/eval/repository.js';
import type { LLMProvider, Tokenizer } from '@devdigest/shared';

export const WS = 'ws-1';
export const AGENT_ID = 'agent-1';
export const HUGE_MARKER = 'HUGE_DIFF_MARKER';

/** A tiny valid unified diff: file `path`, new-side lines 1..3 (line 2 is added). */
export function mkDiff(path: string, extra = ''): string {
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    '@@ -1,2 +1,3 @@',
    ' const x = 1;',
    `+const y = 2; ${extra}`.trimEnd(),
    ' const z = 3;',
    '',
  ].join('\n');
}

export const reviewOf = (findings: Array<{ file: string; start: number; end?: number; title?: string }>) => ({
  verdict: 'comment',
  summary: 's',
  score: 80,
  findings: findings.map((f, i) => ({
    id: `f${i}`,
    severity: 'WARNING',
    category: 'bug',
    title: f.title ?? `finding ${i}`,
    file: f.file,
    start_line: f.start,
    end_line: f.end ?? f.start,
    rationale: 'r',
    confidence: 0.9,
  })),
});

export function config(env: Record<string, string> = {}) {
  return loadConfig({ NODE_ENV: 'test', ...env } as NodeJS.ProcessEnv);
}

export const stubTokenizer: Tokenizer = {
  count: (s: string) => (s.includes(HUGE_MARKER) ? 200_000 : s.length),
} as unknown as Tokenizer;

export function makeContainer(opts: {
  llm?: LLMProvider | null;
  env?: Record<string, string>;
  overrides?: ContainerOverrides;
} = {}): Container {
  const llm = opts.llm === undefined ? new MockLLMProvider('openai') : opts.llm;
  const c = new Container(config(opts.env), {} as Db, {
    auth: new MockAuthProvider({ id: 'u1', email: 'e', name: 'n' }, { id: WS, name: 'w' }),
    secrets: new MockSecretsProvider({}),
    tokenizer: stubTokenizer,
    ...(llm ? { llm: { openai: llm } } : {}),
    ...opts.overrides,
  });
  return c;
}

export function agentRow(over: Record<string, unknown> = {}) {
  return {
    id: AGENT_ID,
    name: 'Agent One',
    provider: 'openai',
    model: 'gpt-x',
    version: 3,
    systemPrompt: 'PROMPT:baseline',
    strategy: 'single-pass',
    ...over,
  };
}

export function caseRow(id: string, file: string, over: Record<string, unknown> = {}) {
  return {
    id,
    workspaceId: WS,
    ownerKind: 'agent',
    ownerId: AGENT_ID,
    name: `case ${id}`,
    kind: 'must_find',
    status: 'confirmed',
    version: 1,
    inputDiff: mkDiff(file),
    inputFiles: [file],
    inputMeta: null,
    expectedOutput: [{ file, start_line: 2 }],
    notes: null,
    sourceFindingId: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

type Row = Record<string, any>;

/** In-memory stand-in for EvalRepository covering what the run/case services use. */
export class FakeEvalRepo {
  cases: Row[] = [];
  runs: Row[] = [];
  results: Row[] = [];
  insertCase = vi.fn(async (v: Row) => {
    const row = { ...caseRow(`c${this.cases.length + 1}`, 'a.ts'), ...v, id: `c${this.cases.length + 1}` };
    this.cases.push(row);
    return row;
  });
  createRunWithSnapshots = vi.fn(async (run: Row, snaps: Row[]) => {
    const row = { id: `run${this.runs.length + 1}`, status: 'running', startedAt: new Date(), finishedAt: null, ...run };
    this.runs.push(row);
    snaps.forEach((s, i) =>
      this.results.push({ id: `res${this.results.length + 1}`, runId: row.id, status: 'pending', ...s, ord: i }),
    );
    return row;
  });
  findCaseBySource = vi.fn(async (_ws: string, _f: string, _a: string) => null as Row | null);
  confirmedCases = vi.fn(async () => this.cases.filter((c) => c.status === 'confirmed'));
  getCase = vi.fn(async (_ws: string, id: string) => this.cases.find((c) => c.id === id) ?? null);
  updateCase = vi.fn(async () => null as Row | null);
  deleteCase = vi.fn(async () => true);
  confirmCase = vi.fn(async (_ws: string, id: string) => this.cases.find((c) => c.id === id) ?? null);
  latestResults = vi.fn(async () => new Map());
  getRun = vi.fn(async (_ws: string, id: string) => {
    const run = this.runs.find((r) => r.id === id);
    return run
      ? { run, agentName: 'Agent One', results: this.results.filter((r) => r.runId === id) }
      : null;
  });
  pendingResults = vi.fn(async (runId: string) =>
    this.results.filter((r) => r.runId === runId && r.status === 'pending'),
  );
  saveCaseResult = vi.fn(async (resultId: string, u: Row) => {
    Object.assign(this.results.find((r) => r.id === resultId)!, u);
  });
  completeRun = vi.fn(async (id: string, agg: Row, finishedAt: Date, durationMs: number) => {
    Object.assign(this.runs.find((r) => r.id === id)!, {
      status: 'completed',
      recall: agg.recall,
      precision: agg.precision,
      citationAccuracy: agg.citation_accuracy,
      invalidCitations: agg.invalid_citations,
      passed: agg.passed,
      costUsd: agg.cost_usd,
      durationMs,
      finishedAt,
    });
  });
  failRun = vi.fn(async (id: string, error: string) => {
    Object.assign(this.runs.find((r) => r.id === id)!, { status: 'failed', error });
  });

  asRepo(): EvalRepository {
    return this as unknown as EvalRepository;
  }

  /** Wait until the (single) run leaves `running`. */
  async settle(runId = 'run1', timeoutMs = 5000): Promise<Row> {
    const t0 = Date.now();
    for (;;) {
      const r = this.runs.find((x) => x.id === runId);
      if (r && r.status !== 'running') return r;
      if (Date.now() - t0 > timeoutMs) throw new Error('run did not settle');
      await new Promise((res) => setTimeout(res, 5));
    }
  }
}

export function capturingLog() {
  const lines: string[] = [];
  const rec = (o: Record<string, unknown>, msg?: string) => lines.push(JSON.stringify({ ...o, msg }));
  return { info: rec, warn: rec, lines };
}
