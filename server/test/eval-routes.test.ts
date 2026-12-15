// Covers: AC-40 (11th POST /agents/:id/eval-runs within a minute -> 429), AC-19 (route: invalid_diff 422), AC-33 (route: unknown_case 422),
// AC-20 (route: expectation_outside_diff 422), NFR-5 (unknown ids -> 404 envelope, hermetic part)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockAuthProvider, MockLLMProvider } from '../src/adapters/mocks.js';
import { EvalRepository } from '../src/modules/eval/repository.js';
import { AgentsRepository } from '../src/modules/agents/repository.js';
import { WS, agentRow, caseRow, mkDiff } from './helpers/eval-fakes.js';

const AGENT = '11111111-1111-4111-8111-111111111111';
const DRAFT = '22222222-2222-4222-8222-222222222222';

// nodeEnv 'development' registers the global rate-limit plugin (disabled under 'test'); logs stay silent.
const mk = (nodeEnv: 'test' | 'development') =>
  buildApp({
    config: loadConfig({ NODE_ENV: nodeEnv, LOG_LEVEL: 'silent' } as NodeJS.ProcessEnv),
    overrides: {
      auth: new MockAuthProvider({ id: 'u1', email: 'e', name: 'n' }, { id: WS, name: 'w' }),
      llm: { openai: new MockLLMProvider('openai') },
    },
  });

beforeEach(() => {
  vi.spyOn(EvalRepository.prototype, 'reapRunning').mockResolvedValue(0);
  vi.spyOn(AgentsRepository.prototype, 'getById').mockResolvedValue(agentRow({ id: AGENT }) as never);
  vi.spyOn(AgentsRepository.prototype, 'linkedSkills').mockResolvedValue([] as never);
});
afterEach(() => vi.restoreAllMocks());

describe('eval routes (hermetic)', () => {
  it('AC-40: the 11th eval-run POST in a minute gets 429; the first 10 reach the service', async () => {
    // Would fail if: the per-route rate limit were missing or set above 10.
    vi.spyOn(EvalRepository.prototype, 'confirmedCases').mockResolvedValue([]);
    const app = await mk('development');
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await app.inject({ method: 'POST', url: `/agents/${AGENT}/eval-runs`, payload: {} });
      codes.push(res.statusCode);
    }
    await app.close();
    expect(codes.slice(0, 10).every((c) => c === 409)).toBe(true); // no_eval_cases: handler ran
    expect(codes[10]).toBe(429);
  });

  it('AC-33: a draft/foreign case id -> 422 unknown_case', async () => {
    // Would fail if: non-confirmed ids were accepted at the route level.
    vi.spyOn(EvalRepository.prototype, 'confirmedCases').mockResolvedValue([caseRow('c1', 'a.ts')] as never);
    const create = vi.spyOn(EvalRepository.prototype, 'createRunWithSnapshots');
    const app = await mk('test');
    const res = await app.inject({ method: 'POST', url: `/agents/${AGENT}/eval-runs`, payload: { case_ids: [DRAFT] } });
    await app.close();
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('unknown_case');
    expect(create).not.toHaveBeenCalled();
  });

  it('AC-19: a non-diff input_diff -> 422 invalid_diff', async () => {
    // Would fail if: the route accepted text that is not a unified diff.
    const insert = vi.spyOn(EvalRepository.prototype, 'insertCase');
    const app = await mk('test');
    const res = await app.inject({
      method: 'POST', url: `/agents/${AGENT}/eval-cases`,
      payload: { name: 'n', kind: 'must_find', input_diff: 'hello', expectations: [] },
    });
    await app.close();
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('invalid_diff');
    expect(insert).not.toHaveBeenCalled();
  });

  it('AC-20: expectation file outside the diff -> 422 expectation_outside_diff', async () => {
    // Would fail if: expectations on files absent from the diff were stored.
    const insert = vi.spyOn(EvalRepository.prototype, 'insertCase');
    const app = await mk('test');
    const res = await app.inject({
      method: 'POST', url: `/agents/${AGENT}/eval-cases`,
      payload: { name: 'n', kind: 'must_find', input_diff: mkDiff('a.ts'), expectations: [{ file: 'b.ts', start_line: 2 }] },
    });
    await app.close();
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('expectation_outside_diff');
    expect(insert).not.toHaveBeenCalled();
  });

  it('NFR-5: unknown case/run ids answer 404 in the error envelope', async () => {
    // Would fail if: a miss returned 200/500 instead of a workspace-scoped 404.
    vi.spyOn(EvalRepository.prototype, 'getCase').mockResolvedValue(null);
    vi.spyOn(EvalRepository.prototype, 'getRun').mockResolvedValue(null);
    const app = await mk('test');
    const c = await app.inject({ method: 'GET', url: `/eval-cases/${DRAFT}` });
    const r = await app.inject({ method: 'GET', url: `/eval-runs/${DRAFT}` });
    await app.close();
    expect([c.statusCode, r.statusCode]).toEqual([404, 404]);
    expect(c.json().error.code).toBe('not_found');
  });
});
