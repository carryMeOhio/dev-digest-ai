// Covers: AC-4 (untriaged -> 409 finding_not_triaged, no insert), AC-7 (agent missing -> 409), AC-8 (diff without file -> 409),
// AC-1/AC-2 (kind/status from triage), AC-19 (invalid_diff 422), AC-20 (expectation_outside_diff 422), NFR-3 (zero LLM calls in case paths)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { EvalCaseService } from '../src/modules/eval/case-service.js';
import { AppError } from '../src/platform/errors.js';
import { AGENT_ID, FakeEvalRepo, WS, agentRow, caseRow, makeContainer, mkDiff } from './helpers/eval-fakes.js';

const finding = (over: Record<string, unknown> = {}) => ({
  id: 'f1', file: 'a.ts', startLine: 2, endLine: 2, severity: 'high', category: 'bug', title: 'Null deref',
  acceptedAt: null, dismissedAt: null, ...over,
});

function setup(opts: { finding?: Record<string, unknown>; agentId?: string | null; agent?: unknown; files?: string[]; llm?: MockLLMProvider } = {}) {
  const llm = opts.llm ?? new MockLLMProvider('openai');
  const container = makeContainer({ llm });
  const repo = new FakeEvalRepo();
  const files = (opts.files ?? ['a.ts']).map((p) => ({ path: p, patch: '@@ -1,2 +1,3 @@\n const x = 1;\n+const y = 2;\n const z = 3;' }));
  vi.spyOn(container.reviewRepo, 'findingContext').mockResolvedValue({
    finding: finding(opts.finding), review: { agentId: opts.agentId === undefined ? AGENT_ID : opts.agentId },
    pull: { id: 'pr1', workspaceId: WS, repoId: 'r1', number: 7, title: 'T', headSha: 'abc' },
  } as never);
  vi.spyOn(container.reviewRepo, 'getRepo').mockResolvedValue({ fullName: 'acme/api' } as never);
  vi.spyOn(container.reviewRepo, 'getPrFiles').mockResolvedValue(files as never);
  vi.spyOn(container.agentsRepo, 'getById').mockResolvedValue((opts.agent === undefined ? agentRow() : opts.agent) as never);
  return { svc: new EvalCaseService(container, repo.asRepo()), repo, llm };
}

const rejects = async (p: Promise<unknown>) => (await p.then(() => null, (e) => e)) as AppError;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-06-01T00:00:00Z')); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('createFromFinding', () => {
  it('AC-4: untriaged finding -> 409 finding_not_triaged and nothing inserted', async () => {
    // Would fail if: an untriaged finding produced a case.
    const { svc, repo } = setup();
    const e = await rejects(svc.createFromFinding(WS, 'f1'));
    expect([e.statusCode, e.code]).toEqual([409, 'finding_not_triaged']);
    expect(repo.insertCase).not.toHaveBeenCalled();
  });
  it('AC-7: review without agent -> 409 agent_missing', async () => {
    // Would fail if: a case were owned by a null agent.
    const { svc, repo } = setup({ finding: { acceptedAt: new Date() }, agentId: null });
    const e = await rejects(svc.createFromFinding(WS, 'f1'));
    expect([e.statusCode, e.code]).toEqual([409, 'agent_missing']);
    expect(repo.insertCase).not.toHaveBeenCalled();
  });
  it('AC-8: diff lacking the finding file -> 409 diff_unavailable', async () => {
    // Would fail if: a case with an unusable diff were stored.
    const { svc, repo } = setup({ finding: { acceptedAt: new Date() }, files: ['other.ts'] });
    const e = await rejects(svc.createFromFinding(WS, 'f1'));
    expect([e.statusCode, e.code]).toEqual([409, 'diff_unavailable']);
    expect(repo.insertCase).not.toHaveBeenCalled();
  });
  it('AC-1: accepted -> confirmed must_find with one expectation copied from the finding', async () => {
    // Would fail if: kind/status/expectation were wrong.
    const { svc, repo } = setup({ finding: { acceptedAt: new Date() } });
    await svc.createFromFinding(WS, 'f1');
    const v = repo.insertCase.mock.calls[0]![0];
    expect([v.kind, v.status, v.sourceFindingId, v.ownerId]).toEqual(['must_find', 'confirmed', 'f1', AGENT_ID]);
    expect(v.expectedOutput).toEqual([{ file: 'a.ts', start_line: 2, end_line: 2, severity: 'high', category: 'bug', title: 'Null deref' }]);
    expect(v.inputMeta).toMatchObject({ repo: 'acme/api', pr_number: 7, head_sha: 'abc' });
  });
  it('AC-2: dismissed -> draft must_not_flag', async () => {
    // Would fail if: dismissed findings became confirmed must_find.
    const { svc, repo } = setup({ finding: { dismissedAt: new Date() } });
    await svc.createFromFinding(WS, 'f1');
    const v = repo.insertCase.mock.calls[0]![0];
    expect([v.kind, v.status]).toEqual(['must_not_flag', 'draft']);
  });
});

describe('createManual validation', () => {
  const input = (diff: string, file = 'a.ts') => ({
    name: 'n', kind: 'must_find' as const, input_diff: diff, expectations: [{ file, start_line: 2 }],
  });
  it('AC-19: non-diff text -> 422 invalid_diff, nothing inserted', async () => {
    // Would fail if: garbage were accepted as a diff.
    const { svc, repo } = setup();
    const e = await rejects(svc.createManual(WS, AGENT_ID, input('hello') as never));
    expect([e.statusCode, e.code]).toEqual([422, 'invalid_diff']);
    expect(repo.insertCase).not.toHaveBeenCalled();
  });
  it('AC-20: expectation on a file not in the diff -> 422 expectation_outside_diff', async () => {
    // Would fail if: expectations could point outside the diff.
    const { svc, repo } = setup();
    const e = await rejects(svc.createManual(WS, AGENT_ID, input(mkDiff('a.ts'), 'b.ts') as never));
    expect([e.statusCode, e.code]).toEqual([422, 'expectation_outside_diff']);
    expect(repo.insertCase).not.toHaveBeenCalled();
  });
  it('accepts a valid case as confirmed with files recomputed from the diff', async () => {
    // Would fail if: valid input were rejected or files not derived from the diff.
    const { svc, repo } = setup();
    await svc.createManual(WS, AGENT_ID, input(mkDiff('a.ts')) as never);
    const v = repo.insertCase.mock.calls[0]![0];
    expect([v.status, v.inputFiles, v.sourceFindingId]).toEqual(['confirmed', ['a.ts'], null]);
  });
});

describe('NFR-3 zero LLM calls', () => {
  it('conversion, create, update, confirm, delete, list never call the LLM', async () => {
    // Would fail if: any case path invoked the provider.
    const llm = new MockLLMProvider('openai');
    const { svc, repo } = setup({ finding: { acceptedAt: new Date() }, llm });
    repo.cases.push(caseRow('c1', 'a.ts'));
    repo.updateCase.mockResolvedValue(repo.cases[0]!);
    (repo as unknown as Record<string, unknown>).listCases = vi.fn(async () => repo.cases);
    (repo as unknown as Record<string, unknown>).countCases = vi.fn(async () => ({ confirmed: 1, draft: 0 }));
    const body = { name: 'n', kind: 'must_find' as const, input_diff: mkDiff('a.ts'), expectations: [{ file: 'a.ts', start_line: 2 }] };
    await svc.createFromFinding(WS, 'f1');
    await svc.createManual(WS, AGENT_ID, body as never);
    await svc.update(WS, 'c1', body as never);
    await svc.confirm(WS, 'c1');
    await svc.listForAgent(WS, AGENT_ID);
    await svc.delete(WS, 'c1');
    expect(llm.calls).toHaveLength(0);
  });
});
