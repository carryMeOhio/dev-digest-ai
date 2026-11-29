import type { IntentSource, PrIntentRecord } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { parsePrLinks } from '../../platform/pr-links.js';
import type { PullRow } from '../../db/rows.js';
import * as t from '../../db/schema.js';
import { isIntentLayerEnabled, resolveFeatureModel } from '../settings/feature-models.js';
import { IntentRepository, type IntentRow } from './repository.js';
import { computeInputHash } from './input-hash.js';
import { scoreConfidence } from './confidence.js';
import {
  PrIntentDerivation,
  buildIntentPrompt,
  clampDerivation,
  type IntentEvidence,
} from './prompt.js';
import {
  MAX_BODY_CHARS,
  MAX_BRANCH_CHARS,
  MAX_COMMITS,
  MAX_COMMIT_CHARS,
  MAX_DOCS_TOTAL_BYTES,
  MAX_DOC_BYTES,
  MAX_FILE_PATHS,
  MAX_ISSUE_BODY_CHARS,
  MAX_TITLE_CHARS,
  PROMPT_VERSION,
} from './constants.js';

/** The slice of RunLogger the service needs (also satisfied by a no-op). */
export interface IntentLog {
  info(msg: string, data?: unknown): void;
  tool(msg: string, data?: unknown): void;
}

const NOOP_LOG: IntentLog = { info: () => undefined, tool: () => undefined };

type RepoRow = typeof t.repos.$inferSelect;

/** Strip HTML comments (a classic hiding place for injected instructions). */
export function stripHtmlComments(s: string): string {
  return s.replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim();
}

export function toIntentRecord(row: IntentRow): PrIntentRecord {
  return {
    pr_id: row.prId,
    intent: row.intent,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
    risk_areas: row.riskAreas.map((r) => ({ label: r.label, kind: (r.kind ?? null) as never })),
    confidence: row.confidence,
    confidence_reasons: row.confidenceReasons,
    sources: row.sources as IntentSource[],
    model: row.model,
    input_hash: row.inputHash,
    prompt_version: row.promptVersion,
    tokens_in: row.tokensIn,
    tokens_out: row.tokensOut,
    cost_usd: row.costUsd,
    error: row.error,
    generated_at: row.generatedAt.toISOString(),
    status: row.status,
  };
}

/**
 * Intent service — derives a PR's intent with one cheap structured LLM call,
 * caches it by input hash in `pr_intent`, and hands the review a rendered hint.
 */
export class IntentService {
  private repo: IntentRepository;

  constructor(private container: Container) {
    this.repo = new IntentRepository(container.db);
  }

  async get(workspaceId: string, prId: string): Promise<PrIntentRecord> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const row = await this.repo.get(prId);
    if (!row) throw new AppError('intent_not_found', 'No intent derived for this PR yet', 404);
    return toIntentRecord(row);
  }

  /** Force a recompute (POST /pulls/:id/intent/refresh). */
  async refresh(workspaceId: string, prId: string): Promise<PrIntentRecord> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    if (!(await isIntentLayerEnabled(this.container, workspaceId))) {
      throw new AppError('intent_disabled', 'The Intent Layer is turned off in Settings', 409);
    }
    const repoRow = await this.repo.getRepo(pull.repoId);
    if (!repoRow) throw new NotFoundError('Repository not found');
    const rec = await this.ensureIntent(workspaceId, pull, repoRow, undefined, { force: true });
    if (!rec) throw new AppError('intent_disabled', 'The Intent Layer is turned off in Settings', 409);
    return rec;
  }

  /**
   * Return the PR's intent, deriving it when missing/stale. Returns null only
   * when the layer is disabled. A derivation failure is persisted as a
   * `failed` record (never thrown).
   *
   * File paths are read from `pr_files` here (never passed in) so every entry
   * point — Refresh and the review executor — hashes the same inputs. The
   * executor's `diff.files` can differ (clone vs GitHub vs `diffFromPrFiles`).
   */
  async ensureIntent(
    workspaceId: string,
    pull: PullRow,
    repoRow: RepoRow,
    log: IntentLog = NOOP_LOG,
    opts: { force?: boolean } = {},
  ): Promise<PrIntentRecord | null> {
    if (!(await isIntentLayerEnabled(this.container, workspaceId))) {
      log.info('Intent layer disabled');
      return null;
    }

    const choice = await resolveFeatureModel(this.container, workspaceId, 'review_intent');
    const filePaths = await this.repo.listFilePaths(pull.id);
    const commitMessages = await this.repo.listCommitMessages(pull.id);
    const subjects = commitMessages
      .map((m) => (m.split('\n')[0] ?? '').slice(0, MAX_COMMIT_CHARS))
      .filter((s) => s.length > 0);
    const body = stripHtmlComments(pull.body ?? '').slice(0, MAX_BODY_CHARS);

    const inputHash = await computeInputHash({
      provider: choice.provider,
      model: choice.model,
      title: pull.title,
      body,
      branch: pull.branch,
      headSha: pull.headSha,
      paths: filePaths,
      commitSubjects: subjects,
    });

    const existing = await this.repo.get(pull.id);
    if (!opts.force && existing && existing.status === 'ready' && existing.inputHash === inputHash) {
      log.info(`Intent cache hit (hash ${inputHash.slice(0, 7)})`, {
        prId: pull.id,
        cacheHit: true,
      });
      return toIntentRecord(existing);
    }

    const started = Date.now();
    log.info(`Deriving PR intent (${choice.model})…`);
    try {
      const row = await this.derive({
        pull,
        repoRow,
        body,
        subjects,
        commitMessages,
        filePaths,
        choice,
        inputHash,
        log,
        started,
      });
      return toIntentRecord(row);
    } catch (err) {
      const msg = (err as Error).message ?? String(err);
      log.info(`Intent unavailable: ${msg} — continuing without it`, { prId: pull.id, model: choice.model });
      const failed = await this.repo
        .upsert(pull.id, {
          intent: '',
          inScope: [],
          outOfScope: [],
          riskAreas: [],
          confidence: 'low',
          confidenceReasons: [],
          sources: [],
          model: choice.model,
          inputHash: null,
          promptVersion: PROMPT_VERSION,
          tokensIn: null,
          tokensOut: null,
          costUsd: null,
          generatedAt: new Date(),
          status: 'failed',
          error: msg.slice(0, 500),
        })
        .catch(() => undefined);
      return failed ? toIntentRecord(failed) : null;
    }
  }

  private async derive(a: {
    pull: PullRow;
    repoRow: RepoRow;
    body: string;
    subjects: string[];
    commitMessages: string[];
    filePaths: string[];
    choice: { provider: 'openai' | 'anthropic' | 'openrouter'; model: string };
    inputHash: string;
    log: IntentLog;
    started: number;
  }): Promise<IntentRow> {
    const { pull, repoRow, log } = a;
    const repoRef = { owner: repoRow.owner, name: repoRow.name };

    // ---- links (title + body + commit messages) ----
    const links = parsePrLinks({
      title: pull.title,
      body: pull.body,
      commitMessages: a.commitMessages,
      repo: repoRef,
      selfNumber: pull.number,
    });

    const sources: IntentSource[] = [];
    const issues: IntentEvidence['issues'] = [];
    const docs: IntentEvidence['docs'] = [];

    if (links.issues.length > 0 || links.docs.length > 0) {
      let gh: Awaited<ReturnType<Container['github']>> | undefined;
      try {
        gh = await this.container.github();
      } catch (err) {
        log.tool(`Skipped linked issues/docs: GitHub unavailable (${(err as Error).message})`);
      }

      for (const n of links.issues) {
        let fetched = false;
        if (gh) {
          try {
            const issue = await gh.getIssue(repoRef, n);
            if (issue.is_pull_request) {
              log.tool(`Skipped #${n}: it is a pull request`);
            } else {
              issues.push({
                number: n,
                title: issue.title,
                body: stripHtmlComments(issue.body ?? '').slice(0, MAX_ISSUE_BODY_CHARS),
              });
              log.tool(`Fetched issue #${n}`);
              fetched = true;
            }
          } catch (err) {
            log.tool(`Skipped issue #${n}: ${(err as Error).message}`);
          }
        }
        sources.push({ kind: 'issue', ref: `#${n}`, fetched });
      }

      let docBytes = 0;
      for (const path of links.docs) {
        let fetched = false;
        if (gh) {
          const remaining = MAX_DOCS_TOTAL_BYTES - docBytes;
          if (remaining <= 0) {
            log.tool(`Skipped doc ${path}: total doc budget used`);
          } else {
            try {
              const file = await gh.getFileContent(repoRef, path, pull.headSha, {
                maxBytes: Math.min(MAX_DOC_BYTES, remaining),
              });
              if (file) {
                docBytes += file.size;
                docs.push({ path, content: file.content });
                log.tool(`Fetched doc ${path}`);
                fetched = true;
              } else {
                log.tool(`Skipped doc ${path}: not found, not a file, or too large`);
              }
            } catch (err) {
              log.tool(`Skipped doc ${path}: ${(err as Error).message}`);
            }
          }
        }
        sources.push({ kind: 'doc', ref: path, fetched });
      }
    }

    // ---- evidence ----
    const evidence: IntentEvidence = {
      title: pull.title.slice(0, MAX_TITLE_CHARS),
      branch: pull.branch.slice(0, MAX_BRANCH_CHARS),
      description: a.body,
      issues,
      docs,
      commits: a.subjects.slice(0, MAX_COMMITS),
      files: a.filePaths.slice(0, MAX_FILE_PATHS),
    };

    const base: IntentSource[] = [];
    if (a.body) base.push({ kind: 'description', ref: 'PR description', fetched: true });
    base.push({ kind: 'title', ref: 'PR title', fetched: true });
    if (evidence.branch) base.push({ kind: 'branch', ref: evidence.branch, fetched: true });
    if (evidence.commits.length > 0) base.push({ kind: 'commits', ref: `${evidence.commits.length} commits`, fetched: true });
    if (evidence.files.length > 0) base.push({ kind: 'files', ref: `${evidence.files.length} files`, fetched: true });
    const external: IntentSource[] = links.external.map((x) => ({ kind: x.kind, ref: x.ref, fetched: false }));
    const allSources = [...base, ...sources, ...external];

    // ---- LLM ----
    const llm = await this.container.llm(a.choice.provider);
    const prompt = buildIntentPrompt(evidence);
    const result = await llm.completeStructured<PrIntentDerivation>({
      model: a.choice.model,
      schema: PrIntentDerivation,
      schemaName: 'PrIntentDerivation',
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
    });
    const d = clampDerivation(result.data);

    const { confidence, reasons } = scoreConfidence({
      issuesWithBody: issues.filter((i) => i.body.trim().length > 0).map((i) => i.number),
      docsFetched: docs.length,
      bodyLength: a.body.length,
      anyLinkReferenced: links.issues.length > 0 || links.docs.length > 0,
      selfConfidence: d.self_confidence,
    });

    const row = await this.repo.upsert(pull.id, {
      intent: d.intent,
      inScope: d.in_scope,
      outOfScope: d.out_of_scope,
      riskAreas: d.risk_areas,
      confidence,
      confidenceReasons: reasons,
      sources: allSources,
      model: a.choice.model,
      inputHash: a.inputHash,
      promptVersion: PROMPT_VERSION,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      costUsd: result.costUsd,
      generatedAt: new Date(),
      status: 'ready',
      error: null,
    });

    const secs = ((Date.now() - a.started) / 1000).toFixed(1);
    const cost = result.costUsd == null ? 'n/a' : `$${result.costUsd.toFixed(4)}`;
    log.info(
      `Intent ready — confidence=${confidence}, sources=${allSources.length}, ${result.tokensIn}→${result.tokensOut} tokens, ${cost} (${secs}s)`,
      {
        prId: pull.id,
        model: a.choice.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        costUsd: result.costUsd,
        cacheHit: false,
      },
    );
    return row;
  }
}
