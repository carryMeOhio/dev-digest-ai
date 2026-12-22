// Covers (SPEC-04, server executor, hermetic):
//  R1  AC-8   capped concurrent execution (peak in-flight == cap, wall time < sequential)
//  R2  AC-11  waiting column stays `queued`, then becomes `running`
//  R3  AC-12  one agent's failure does not stop the others
//  R4  AC-13  diff load failure fails every column with the same message
//  R5  AC-14  repo map reaches every agent prompt (and is absent when degraded)
//  R6  AC-17  a column cancelled while queued never starts; the running one finishes `done`
//  R7  NFR-1  4 agents x 300 ms under cap 4 finish in <= 600 ms
//  R8  NFR-5  exactly one review LLM pass per selected agent
import { describe, it, expect, afterEach } from 'vitest';
import { Container } from '../src/platform/container.js';
import { loadConfig } from '../src/platform/config.js';
import { ReviewRunExecutor } from '../src/modules/reviews/run-executor.js';
import {
  MockAuthProvider,
  MockGitClient,
  MockLLMProvider,
  MockRepoIntel,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import type { Db } from '../src/db/client.js';
import type { AgentRow, PullRow } from '../src/db/rows.js';
import type { ReviewRepository } from '../src/modules/reviews/repository.js';
import type { StructuredRequest } from '@devdigest/shared';

const REVIEW = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };
const MAP_TEXT = 'REPO_MAP_SENTINEL_TEXT';

type Status = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

/** In-memory ReviewRepository stand-in for the methods the executor touches. */
class FakeRepo {
  status = new Map<string, Status>();
  history = new Map<string, Status[]>();
  errors = new Map<string, string | null | undefined>();
  failPrFiles = false;

  constructor(runIds: string[]) {
    for (const id of runIds) this.set(id, 'queued');
  }
  set(id: string, s: Status) {
    this.status.set(id, s);
    this.history.set(id, [...(this.history.get(id) ?? []), s]);
  }
  async markRunStarted(id: string) {
    if (this.status.get(id) !== 'queued') return false;
    this.set(id, 'running');
    return true;
  }
  async completeAgentRun(id: string, v: { status: Status; error?: string | null }) {
    // Mirrors the real guard: only queued/running rows may be completed.
    const cur = this.status.get(id);
    if (cur !== 'queued' && cur !== 'running') return;
    this.set(id, v.status);
    this.errors.set(id, v.error);
  }
  async saveRunTrace() {}
  async insertReview() {
    return { id: `review-${Math.random()}` };
  }
  async insertFindings() {
    return [];
  }
  async markReviewed() {}
  async getPrFiles() {
    if (this.failPrFiles) throw new Error('no pr files');
    return [];
  }
}

class TrackingLLM extends MockLLMProvider {
  inflight = 0;
  peak = 0;
  async completeStructured<T>(req: StructuredRequest<T>) {
    this.inflight++;
    this.peak = Math.max(this.peak, this.inflight);
    try {
      return await super.completeStructured(req);
    } finally {
      this.inflight--;
    }
  }
  get passCalls() {
    return this.calls.filter((c) => c.method === 'completeStructured');
  }
}

const pull = {
  id: 'pr-1',
  repoId: 'repo-1',
  number: 7,
  title: 'T',
  body: null,
  base: 'main',
  headSha: 'abc',
} as unknown as PullRow;
const repoRow = { id: 'repo-1', owner: 'acme', name: 'api' } as never;

const mkAgent = (n: number): AgentRow =>
  ({
    id: `agent-${n}`,
    name: `Agent ${n}`,
    provider: 'openai',
    model: 'gpt-4.1',
    systemPrompt: `AGENT_PROMPT_${n}`,
    strategy: 'single-pass',
    repoIntel: true,
    ciFailOn: 'CRITICAL',
    version: 1,
  }) as unknown as AgentRow;

function setup(
  n: number,
  llmOpts: ConstructorParameters<typeof MockLLMProvider>[1] = {},
  overrides: { git?: MockGitClient; repoIntel?: MockRepoIntel } = {},
) {
  const llm = new TrackingLLM('openai', { structured: REVIEW, ...llmOpts });
  const container = new Container(loadConfig({ NODE_ENV: 'test' } as NodeJS.ProcessEnv), {} as Db, {
    auth: new MockAuthProvider({ id: 'u1', email: 'e', name: 'n' }, { id: 'ws-1', name: 'w' }),
    secrets: new MockSecretsProvider({}),
    llm: { openai: llm },
    git: overrides.git ?? new MockGitClient(),
    repoIntel: overrides.repoIntel ?? new MockRepoIntel(),
  });
  const jobs = Array.from({ length: n }, (_, i) => ({ agent: mkAgent(i + 1), runId: `run-${i + 1}-${Math.random()}` }));
  const repo = new FakeRepo(jobs.map((j) => j.runId));
  const exec = new ReviewRunExecutor(container, repo as unknown as ReviewRepository, container.agentsRepo);
  return { llm, jobs, repo, exec, container };
}

const run = (s: ReturnType<typeof setup>, concurrency: number) =>
  s.exec.executeRuns('ws-1', pull, repoRow, s.jobs, undefined, { concurrency });

describe('multi-agent executor', () => {
  afterEach(() => undefined);

  it('AC-8: peaks at the cap and beats sequential wall time', async () => {
    const s = setup(6, { delayMs: 200 });
    const t0 = Date.now();
    await run(s, 4);
    const wall = Date.now() - t0;
    // would fail if: executor ran sequentially (peak 1) or ignored the cap (peak 6)
    expect(s.llm.peak).toBe(4);
    expect(wall).toBeLessThan(6 * 200);
    expect([...s.repo.status.values()].every((v) => v === 'done')).toBe(true);
  });

  it('NFR-1: 4 agents x 300 ms with cap 4 finish within 600 ms', async () => {
    const s = setup(4, { delayMs: 300 });
    const t0 = Date.now();
    await run(s, 4);
    // would fail if: agents ran one after another (>= 1200 ms)
    expect(Date.now() - t0).toBeLessThanOrEqual(600);
  });

  it('NFR-5: exactly one review LLM pass per agent', async () => {
    const s = setup(3);
    await run(s, 2);
    // would fail if: an agent made extra passes or an agent was skipped
    expect(s.llm.passCalls).toHaveLength(3);
  });

  it('AC-11: the waiting column is queued until the first finishes, then runs', async () => {
    const s = setup(2, { delayMs: 150 });
    const [a, b] = s.jobs.map((j) => j.runId) as [string, string];
    const p = run(s, 1);
    await new Promise((r) => setTimeout(r, 60));
    // would fail if: the second column were marked running before a slot was free
    expect(s.repo.status.get(a)).toBe('running');
    expect(s.repo.status.get(b)).toBe('queued');
    await p;
    expect(s.repo.history.get(b)).toEqual(['queued', 'running', 'done']);
    expect(s.repo.status.get(a)).toBe('done');
  });

  it('AC-12: a failing agent ends failed with its error; the others finish done', async () => {
    const s = setup(3, {
      structuredFn: (req) => {
        if (JSON.stringify(req).includes('AGENT_PROMPT_2')) throw new Error('provider exploded');
        return REVIEW;
      },
    });
    await run(s, 3);
    const [a, b, c] = s.jobs.map((j) => j.runId) as [string, string, string];
    // would fail if: one failure aborted siblings or its error text was lost
    expect(s.repo.status.get(a)).toBe('done');
    expect(s.repo.status.get(c)).toBe('done');
    expect(s.repo.status.get(b)).toBe('failed');
    expect(s.repo.errors.get(b)).toContain('provider exploded');
  });

  it('AC-13: a diff load failure fails every column with the same message', async () => {
    const git = new MockGitClient();
    git.diff = async () => {
      throw new Error('git down');
    };
    const s = setup(3, {}, { git });
    s.repo.failPrFiles = true;
    await run(s, 3);
    const msgs = s.jobs.map((j) => s.repo.errors.get(j.runId));
    // would fail if: only some columns failed, or messages differed
    expect(s.jobs.every((j) => s.repo.status.get(j.runId) === 'failed')).toBe(true);
    expect(new Set(msgs).size).toBe(1);
    expect(msgs[0]).toContain('Failed to load PR diff');
    expect(s.llm.passCalls).toHaveLength(0);
  });

  it('AC-14: the repo map reaches every agent prompt', async () => {
    class MapIntel extends MockRepoIntel {
      async getRepoMap() {
        return { text: MAP_TEXT, tokens: 3, cached: false };
      }
    }
    const s = setup(3, {}, { repoIntel: new MapIntel() });
    await run(s, 3);
    // would fail if: some agent runs skipped repo-map enrichment
    expect(s.llm.passCalls).toHaveLength(3);
    for (const c of s.llm.passCalls) expect(JSON.stringify(c.req)).toContain(MAP_TEXT);
  });

  it('AC-14: a degraded repo map is absent from every prompt', async () => {
    const s = setup(2);
    await run(s, 2);
    // would fail if: a placeholder/degraded map text leaked into prompts
    for (const c of s.llm.passCalls) expect(JSON.stringify(c.req)).not.toContain(MAP_TEXT);
  });

  it('AC-17: a column cancelled while queued never starts; the running one completes', async () => {
    const s = setup(2, { delayMs: 150 });
    const [a, b] = s.jobs.map((j) => j.runId) as [string, string];
    const p = run(s, 1);
    await new Promise((r) => setTimeout(r, 60));
    s.repo.set(b, 'cancelled'); // what POST /runs/:id/cancel does to a queued row
    await p;
    // would fail if: the cancelled column still ran (2 LLM calls) or took the sibling down
    expect(s.repo.status.get(b)).toBe('cancelled');
    expect(s.repo.history.get(b)).toEqual(['queued', 'cancelled']);
    expect(s.repo.status.get(a)).toBe('done');
    expect(s.llm.passCalls).toHaveLength(1);
  });
});
