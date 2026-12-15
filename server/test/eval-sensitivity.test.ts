// Covers: NFR-9 (sensitivity: recall/passed ordering baseline >= modified > poor, precision(poor) < precision(baseline)), NFR-3 (no LLM call outside the review path)
import { describe, it, expect, afterEach, vi } from 'vitest';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { EvalRunService } from '../src/modules/eval/run-service.js';
import { AGENT_ID, FakeEvalRepo, WS, agentRow, capturingLog, caseRow, makeContainer } from './helpers/eval-fakes.js';

afterEach(() => vi.restoreAllMocks());

// Which files each prompt "finds" something in (deterministic fixtures keyed by the system prompt text).
const BEHAVIOUR: Record<string, string[]> = {
  'PROMPT:baseline': ['a.ts', 'b.ts', 'c.ts'],
  'PROMPT:modified': ['a.ts', 'b.ts'],
  'PROMPT:poor': ['a.ts', 'd.ts', 'e.ts'], // finds 1 real issue, flags the must_not_flag case and the clean case
};

function fixtureLlm() {
  return new MockLLMProvider('openai', {
    structuredFn: (req) => {
      const text = (req as { messages: Array<{ content: string }> }).messages.map((m) => m.content).join('\n');
      const prompt = Object.keys(BEHAVIOUR).find((p) => text.includes(p))!;
      const file = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'].find((f) => text.includes(`+++ b/${f}`))!;
      const hit = BEHAVIOUR[prompt]!.includes(file);
      return {
        verdict: 'comment', summary: 's', score: 80,
        findings: hit
          ? [{ id: 'f', severity: 'WARNING', category: 'bug', title: 't', file, start_line: 2, end_line: 2, rationale: 'r', confidence: 0.9 }]
          : [],
      };
    },
  });
}

async function runWith(prompt: string) {
  const llm = fixtureLlm();
  const container = makeContainer({ llm });
  const repo = new FakeEvalRepo();
  repo.cases = [
    caseRow('c1', 'a.ts'),
    caseRow('c2', 'b.ts'),
    caseRow('c3', 'c.ts'),
    caseRow('c4', 'd.ts', { kind: 'must_not_flag' }),
    caseRow('c5', 'e.ts', { expectedOutput: [] }),
  ];
  vi.spyOn(container.agentsRepo, 'getById').mockResolvedValue(agentRow({ systemPrompt: prompt }) as never);
  vi.spyOn(container.agentsRepo, 'linkedSkills').mockResolvedValue([] as never);
  const svc = new EvalRunService(container, repo.asRepo());
  await svc.start(WS, AGENT_ID, {}, capturingLog());
  return repo.settle();
}

describe('NFR-9 sensitivity', () => {
  it('orders baseline >= modified > poor on recall and passed, and poor precision < baseline', async () => {
    // Would fail if: the pipeline were insensitive to which findings the prompt produced.
    const base = await runWith('PROMPT:baseline');
    const mod = await runWith('PROMPT:modified');
    const poor = await runWith('PROMPT:poor');
    expect(base.recall).toBe(1);
    expect(mod.recall).toBeCloseTo(2 / 3, 5);
    expect(poor.recall).toBeCloseTo(1 / 3, 5);
    expect(base.recall).toBeGreaterThanOrEqual(mod.recall);
    expect(mod.recall).toBeGreaterThan(poor.recall);
    expect(base.passed).toBeGreaterThanOrEqual(mod.passed);
    expect(mod.passed).toBeGreaterThan(poor.passed);
    expect(poor.precision).toBeLessThan(base.precision);
    expect([base.passed, mod.passed, poor.passed]).toEqual([5, 4, 1]);
  });
});
