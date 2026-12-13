import type {
  EvalCase,
  EvalCaseInput,
  EvalCaseList,
  EvalExpectation,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { diffFromPrFiles } from '../reviews/public.js';
import { EvalRepository, type EvalCaseRow } from './repository.js';
import { toEvalCase } from './mappers.js';

const NAME_MAX = 120;
const UNIQUE_SOURCE_INDEX = 'eval_cases_source_finding_owner_uq';

function isSourceUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; constraint_name?: string; message?: string; cause?: unknown };
  const hit = (x: { code?: string; constraint_name?: string; message?: string }) =>
    x.code === '23505' &&
    (x.constraint_name === UNIQUE_SOURCE_INDEX || (x.message ?? '').includes(UNIQUE_SOURCE_INDEX));
  return hit(e) || (e.cause ? hit(e.cause as typeof e) : false);
}

/** Cases CRUD, confirmation, and finding -> case conversion. No LLM, no GitHub/git calls. */
export class EvalCaseService {
  constructor(
    private container: Container,
    private repo: EvalRepository = new EvalRepository(container.db),
  ) {}

  async createFromFinding(ws: string, findingId: string): Promise<EvalCase> {
    const rb = this.container.reviewRepo;
    const ctx = await rb.findingContext(findingId);
    if (!ctx || ctx.pull.workspaceId !== ws) throw new NotFoundError('Finding not found');
    const { finding, review, pull } = ctx;

    const accepted = finding.acceptedAt != null;
    const dismissed = finding.dismissedAt != null;
    if (!accepted && !dismissed) {
      throw new AppError('finding_not_triaged', 'Accept or dismiss the finding first', 409);
    }

    const agent = review.agentId
      ? await this.container.agentsRepo.getById(ws, review.agentId)
      : undefined;
    if (!agent) {
      throw new AppError('agent_missing', 'The agent that produced this finding no longer exists', 409);
    }

    const existing = await this.repo.findCaseBySource(ws, findingId, agent.id);
    if (existing) throw this.existsError(existing);

    const diff = await diffFromPrFiles(rb, pull.id);
    if (diff.files.length === 0 || !diff.files.some((f) => f.path === finding.file)) {
      throw new AppError('diff_unavailable', 'The diff for this finding is no longer available', 409);
    }

    const repoRow = await rb.getRepo(pull.repoId);
    const expectation: EvalExpectation = {
      file: finding.file,
      start_line: finding.startLine,
      end_line: finding.endLine,
      severity: finding.severity as EvalExpectation['severity'],
      category: finding.category as EvalExpectation['category'],
      title: finding.title.slice(0, 300),
    };

    try {
      const row = await this.repo.insertCase({
        workspaceId: ws,
        ownerId: agent.id,
        name: this.nameFrom(finding.title, finding.file, finding.startLine),
        kind: accepted ? 'must_find' : 'must_not_flag',
        status: accepted ? 'confirmed' : 'draft',
        inputDiff: diff.raw,
        inputFiles: diff.files.map((f) => f.path),
        inputMeta: {
          repo: repoRow?.fullName ?? '',
          pr_number: pull.number,
          title: pull.title,
          head_sha: pull.headSha,
        },
        expectedOutput: [expectation],
        notes: null,
        sourceFindingId: findingId,
      });
      return toEvalCase(row, null);
    } catch (err) {
      if (isSourceUniqueViolation(err)) {
        const again = await this.repo.findCaseBySource(ws, findingId, agent.id);
        if (again) throw this.existsError(again);
      }
      throw err;
    }
  }

  async listForAgent(ws: string, agentId: string): Promise<EvalCaseList> {
    await this.requireAgent(ws, agentId);
    const rows = await this.repo.listCases(ws, agentId);
    const latest = await this.repo.latestResults(
      ws,
      agentId,
      rows.map((r) => r.id),
    );
    const counts = await this.repo.countCases(ws, agentId);
    return {
      cases: rows.map((r) => toEvalCase(r, latest.get(r.id) ?? null)),
      confirmed_count: counts.confirmed,
      draft_count: counts.draft,
    };
  }

  async get(ws: string, id: string): Promise<EvalCase> {
    const row = await this.requireCase(ws, id);
    const latest = await this.repo.latestResults(ws, row.ownerId, [row.id]);
    return toEvalCase(row, latest.get(row.id) ?? null);
  }

  async createManual(ws: string, agentId: string, input: EvalCaseInput): Promise<EvalCase> {
    await this.requireAgent(ws, agentId);
    const files = this.validateInput(input);
    const row = await this.repo.insertCase({
      workspaceId: ws,
      ownerId: agentId,
      name: input.name,
      kind: input.kind,
      status: 'confirmed',
      inputDiff: input.input_diff,
      inputFiles: files,
      inputMeta: null,
      expectedOutput: input.expectations,
      notes: input.notes ?? null,
      sourceFindingId: null,
    });
    return toEvalCase(row, null);
  }

  async update(ws: string, id: string, input: EvalCaseInput): Promise<EvalCase> {
    const existing = await this.requireCase(ws, id);
    const files = this.validateInput(input);
    const row = await this.repo.updateCase(ws, id, {
      name: input.name,
      kind: input.kind,
      inputDiff: input.input_diff,
      inputFiles: files,
      expectedOutput: input.expectations,
      notes: input.notes ?? null,
    });
    if (!row) throw new NotFoundError('Eval case not found');
    const latest = await this.repo.latestResults(ws, existing.ownerId, [id]);
    return toEvalCase(row, latest.get(id) ?? null);
  }

  async confirm(ws: string, id: string): Promise<EvalCase> {
    await this.requireCase(ws, id);
    const row = await this.repo.confirmCase(ws, id);
    if (!row) throw new NotFoundError('Eval case not found');
    return toEvalCase(row, null);
  }

  async delete(ws: string, id: string): Promise<{ ok: true }> {
    const ok = await this.repo.deleteCase(ws, id);
    if (!ok) throw new NotFoundError('Eval case not found');
    return { ok: true };
  }

  // ------------------------------------------------------------ helpers

  /** AC-19 / AC-20; returns the file list recomputed from the diff. */
  private validateInput(input: EvalCaseInput): string[] {
    const parsed = parseUnifiedDiff(input.input_diff);
    if (parsed.files.length === 0) {
      throw new AppError('invalid_diff', 'The diff contains no files', 422);
    }
    const paths = parsed.files.map((f) => f.path);
    const set = new Set(paths);
    if (input.expectations.some((e) => !set.has(e.file))) {
      throw new AppError(
        'expectation_outside_diff',
        'An expectation points at a file that is not in the diff',
        422,
      );
    }
    return paths;
  }

  private async requireAgent(ws: string, agentId: string): Promise<void> {
    const agent = await this.container.agentsRepo.getById(ws, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
  }

  private async requireCase(ws: string, id: string): Promise<EvalCaseRow> {
    const row = await this.repo.getCase(ws, id);
    if (!row) throw new NotFoundError('Eval case not found');
    return row;
  }

  private existsError(row: EvalCaseRow): AppError {
    return new AppError('eval_case_exists', 'An eval case already exists for this finding', 409, {
      case_id: row.id,
      agent_id: row.ownerId,
    });
  }

  private nameFrom(title: string, file: string, line: number): string {
    const t = title.trim().slice(0, NAME_MAX).trim();
    return t || `${file}:${line}`.slice(0, NAME_MAX);
  }
}
