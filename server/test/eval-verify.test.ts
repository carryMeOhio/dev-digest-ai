// Covers: AC-75 (model-free pipeline: case from fixture finding -> snapshot -> full run with MockLLMProvider -> scoring -> compare; verify:l06 script wiring), NFR-3
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { EvalCaseService } from '../src/modules/eval/case-service.js';
import { EvalRunService } from '../src/modules/eval/run-service.js';
import { AGENT_ID, FakeEvalRepo, WS, agentRow, capturingLog, makeContainer, reviewOf } from './helpers/eval-fakes.js';

afterEach(() => vi.restoreAllMocks());

describe('AC-75 verify:l06 wiring', () => {
  it('script runs only hermetic test/eval- files (no *.it.test.ts)', () => {
    // Would fail if: the script pointed at DB tests or at a different subset.
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    expect(pkg.scripts['verify:l06']).toContain('--exclude');
    expect(pkg.scripts['verify:l06']).toContain('**/*.it.test.ts');
    expect(pkg.scripts['verify:l06']).toMatch(/test\/eval-/);
  });
});

describe('AC-75 model-free pipeline', () => {
  it('finding -> case -> snapshot -> full run -> scored -> compare, with fixtures only', async () => {
    // Would fail if: any stage of the pipeline were broken or reached for a real model.
    let variant: 'hit' | 'miss' = 'hit';
    const llm = new MockLLMProvider('openai', {
      structuredFn: () => reviewOf(variant === 'hit' ? [{ file: 'a.ts', start: 2 }] : []),
    });
    const container = makeContainer({ llm });
    const repo = new FakeEvalRepo();
    vi.spyOn(container.reviewRepo, 'findingContext').mockResolvedValue({
      finding: { id: 'f1', file: 'a.ts', startLine: 2, endLine: 2, severity: 'WARNING', category: 'bug', title: 'T', acceptedAt: new Date(), dismissedAt: null },
      review: { agentId: AGENT_ID },
      pull: { id: 'pr1', workspaceId: WS, repoId: 'r', number: 1, title: 'x', headSha: 'h' },
    } as never);
    vi.spyOn(container.reviewRepo, 'getRepo').mockResolvedValue({ fullName: 'o/r' } as never);
    vi.spyOn(container.reviewRepo, 'getPrFiles').mockResolvedValue(
      [{ path: 'a.ts', patch: '@@ -1,2 +1,3 @@\n const x = 1;\n+const y = 2;\n const z = 3;' }] as never,
    );
    const agent = vi.spyOn(container.agentsRepo, 'getById').mockResolvedValue(agentRow({ systemPrompt: 'P1' }) as never);
    vi.spyOn(container.agentsRepo, 'linkedSkills').mockResolvedValue([] as never);

    const created = await new EvalCaseService(container, repo.asRepo()).createFromFinding(WS, 'f1');
    expect(created.kind).toBe('must_find');

    const runs = new EvalRunService(container, repo.asRepo());
    await runs.start(WS, AGENT_ID, {}, capturingLog());
    const a = await repo.settle('run1');
    expect(repo.results[0]!.caseSnapshot.name).toBe(created.name);
    expect([a.status, a.scope, a.recall, a.precision, a.passed]).toEqual(['completed', 'full', 1, 1, 1]);

    variant = 'miss';
    agent.mockResolvedValue(agentRow({ systemPrompt: 'P2' }) as never);
    await runs.start(WS, AGENT_ID, {}, capturingLog());
    const b = await repo.settle('run2');
    expect(b.recall).toBe(0);

    const cmp = await runs.compare(WS, 'run1', 'run2');
    expect(cmp.deltas.recall).toBe(-1);
    expect(cmp.deltas.pass_rate).toBe(-1);
    expect(cmp.prompt_diff.some((l) => l.text.includes('P2'))).toBe(true);
    expect(cmp.same_dataset).toBe(true);
  });
});
