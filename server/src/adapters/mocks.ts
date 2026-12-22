import type { z } from 'zod';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
  Embedder,
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  WorkflowRunSummary,
  RunArtifactResult,
  IssueMeta,
  GitClient,
  CloneOptions,
  UnifiedDiff,
  BlameLine,
  GitCommit,
  CodeIndex,
  CodeMatch,
  CodeSymbol,
  CodeReference,
  AuthProvider,
  AuthUser,
  AuthWorkspace,
  SecretsProvider,
  SecretKey,
} from '@devdigest/shared';
import type { RepoIntel, IndexState, IndexResult, BlastResult, RepoMapResult, FileRankRow, SymbolRow, SignatureRow, RefRow } from '../modules/repo-intel/types.js';
import { parseUnifiedDiff } from './git/diff-parser.js';

/**
 * Deterministic MOCK adapters for tests/dev — NO real network. Each mirrors the
 * adapter interface. The mock LLM returns a caller-supplied fixture (or a default)
 * for completeStructured, so review/grounding flows can be tested end-to-end.
 */

// ---------- Mock LLM ----------
export interface MockLLMOptions {
  models?: ModelInfo[];
  /** Fixture returned by completeStructured (validated against the schema). */
  structured?: unknown;
  /**
   * Per-schemaName fixtures for multi-call flows (e.g. the conventions 2-step
   * dialogue: 'ConventionFileSelection' then 'ConventionExtraction'). Looked up
   * by req.schemaName; falls back to `structured` when no entry matches.
   */
  structuredBySchema?: Record<string, unknown>;
  completionText?: string;
  embedding?: number[];
  /** Artificial latency (ms) before completeStructured resolves. */
  delayMs?: number;
  /**
   * When present, overrides the fixture lookup; its return value is validated
   * against the schema. If it throws, the call rejects. `callIndex` is the
   * 0-based count of completeStructured calls so far.
   */
  structuredFn?: (req: StructuredRequest<unknown>, callIndex: number) => unknown;
  /** costUsd reported by complete/completeStructured (default 0.001). */
  costUsd?: number | null;
}

export class MockLLMProvider implements LLMProvider {
  readonly id: 'openai' | 'anthropic' | 'openrouter';
  private structuredCalls = 0;
  public calls: { method: string; req: unknown }[] = [];

  constructor(
    id: 'openai' | 'anthropic' | 'openrouter' = 'openai',
    private opts: MockLLMOptions = {},
  ) {
    this.id = id;
  }

  async listModels(): Promise<ModelInfo[]> {
    this.calls.push({ method: 'listModels', req: null });
    return (
      this.opts.models ?? [
        { id: 'gpt-4.1', provider: this.id === 'anthropic' ? 'anthropic' : 'openai' },
      ]
    );
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push({ method: 'complete', req });
    return {
      text: this.opts.completionText ?? 'mock completion',
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push({ method: 'completeStructured', req });
    const callIndex = this.structuredCalls++;
    if (this.opts.delayMs) await new Promise((r) => setTimeout(r, this.opts.delayMs));
    const fixture = this.opts.structuredFn
      ? this.opts.structuredFn(req as StructuredRequest<unknown>, callIndex)
      : (this.opts.structuredBySchema?.[req.schemaName] ?? this.opts.structured ?? {});
    const parsed = (req.schema as z.ZodType<T>).safeParse(fixture);
    if (!parsed.success) {
      throw new Error(`MockLLMProvider fixture failed schema: ${parsed.error.message}`);
    }
    return {
      data: parsed.data,
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: this.opts.costUsd === undefined ? 0.001 : this.opts.costUsd,
      raw: JSON.stringify(fixture),
      attempts: 1,
    };
  }

  async embed(texts: string[]): Promise<number[][]> {
    this.calls.push({ method: 'embed', req: texts });
    return texts.map(() => this.opts.embedding ?? new Array(1536).fill(0));
  }
}

// ---------- Mock Embedder ----------
export class MockEmbedder implements Embedder {
  readonly dims = 1536;
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((_, i) => new Array(1536).fill(0).map((_, j) => (i + j) % 2));
  }
}

// ---------- Mock GitHub ----------
export interface MockGitHubOptions {
  pulls?: PrMeta[];
  detail?: Partial<PrDetail>;
  login?: string;
  /** Existing inline review comments returned by listReviewComments. */
  comments?: PrReviewComment[];
  /** Repo files served by getFileContent, keyed by repo-relative path. */
  files?: Record<string, string>;
  /** Overrides findOpenPr (null = no open PR). */
  openPr?: { url: string } | null;
  commitError?: Error;
  prError?: Error;
  workflowRuns?: WorkflowRunSummary[];
  artifacts?: Record<number, RunArtifactResult>;
  listRunsError?: Error;
}

export class MockGitHubClient implements GitHubClient {
  public posted: { n: number; review: GitHubReviewPayload }[] = [];
  public openedPrs: OpenPrPayload[] = [];
  public committed: CommitFilesPayload[] = [];
  public createdComments: CreateReviewCommentInput[] = [];
  public workflowRunQueries: { repo: RepoRef; workflowFile: string }[] = [];
  public artifactFetches: { runId: number; name: string }[] = [];

  constructor(private opts: MockGitHubOptions = {}) {}

  async listPullRequests(_repo: RepoRef): Promise<PrMeta[]> {
    return (
      this.opts.pulls ?? [
        {
          number: 482,
          title: 'Add rate limiting to public API endpoints',
          author: 'marisa.koch',
          branch: 'feat/rate-limit-public',
          base: 'main',
          head_sha: 'a1b2c3d4',
          additions: 247,
          deletions: 38,
          files_count: 9,
          status: 'open',
          opened_at: '2026-06-01T00:00:00Z',
          updated_at: '2026-06-01T03:00:00Z',
        },
      ]
    );
  }

  async getPullRequest(_repo: RepoRef, n: number): Promise<PrDetail> {
    const base: PrDetail = {
      number: n,
      title: 'Add rate limiting to public API endpoints',
      author: 'marisa.koch',
      branch: 'feat/rate-limit-public',
      base: 'main',
      head_sha: 'a1b2c3d4',
      additions: 247,
      deletions: 38,
      files_count: 9,
      status: 'open',
      body: 'Add rate limiting. Closes #471. Plan: docs/plans/rate-limit.md',
      files: [
        {
          path: 'src/config.ts',
          additions: 4,
          deletions: 0,
          patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
        },
      ],
      commits: [
        { sha: 'a1b2c3d4', message: 'Add limiter', author: 'marisa.koch', committed_at: null },
      ],
      linked_issue: null,
    };
    return { ...base, ...this.opts.detail };
  }

  async postReview(_repo: RepoRef, n: number, review: GitHubReviewPayload): Promise<{ id: string }> {
    this.posted.push({ n, review });
    return { id: `mock-review-${n}` };
  }

  async listReviewComments(_repo: RepoRef, _n: number): Promise<PrReviewComment[]> {
    return this.opts.comments ?? [];
  }

  async createReviewComment(
    _repo: RepoRef,
    _n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    this.createdComments.push(input);
    return {
      id: this.createdComments.length,
      path: input.path,
      line: input.line,
      original_line: input.line,
      side: input.side ?? 'RIGHT',
      body: input.body,
      user: this.opts.login ?? 'mock-user',
      created_at: '2026-06-01T00:00:00Z',
      html_url: `https://github.com/mock/mock/pull/1#discussion_r${this.createdComments.length}`,
      in_reply_to_id: input.inReplyTo ?? null,
      is_outdated: false,
    };
  }

  async openPullRequest(_repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }> {
    if (this.opts.prError) throw this.opts.prError;
    this.openedPrs.push(payload);
    return { url: 'https://github.com/mock/mock/pull/1' };
  }

  async commitFiles(_repo: RepoRef, payload: CommitFilesPayload): Promise<{ branch: string }> {
    if (this.opts.commitError) throw this.opts.commitError;
    this.committed.push(payload);
    return { branch: payload.branch };
  }

  async listWorkflowRuns(repo: RepoRef, workflowFile: string): Promise<WorkflowRunSummary[]> {
    this.workflowRunQueries.push({ repo, workflowFile });
    if (this.opts.listRunsError) throw this.opts.listRunsError;
    return this.opts.workflowRuns ?? [];
  }

  async getRunArtifact(
    _repo: RepoRef,
    runId: number,
    name: string,
    _opts: { maxBytes: number },
  ): Promise<RunArtifactResult> {
    this.artifactFetches.push({ runId, name });
    return this.opts.artifacts?.[runId] ?? { kind: 'missing' };
  }

  async findOpenPr(_repo: RepoRef, branch: string): Promise<{ url: string } | null> {
    if (this.opts.openPr !== undefined) return this.opts.openPr;
    const pr = this.openedPrs.find((p) => p.head === branch);
    return pr ? { url: 'https://github.com/mock/mock/pull/1' } : null;
  }

  async getIssue(_repo: RepoRef, n: number): Promise<IssueMeta> {
    return { number: n, title: `Issue #${n}`, body: 'mock issue', state: 'open', is_pull_request: false };
  }

  async getFileContent(
    _repo: RepoRef,
    path: string,
    _ref: string,
    opts: { maxBytes?: number } = {},
  ): Promise<{ path: string; content: string; size: number } | null> {
    const content = this.opts.files?.[path];
    if (content === undefined) return null;
    const size = Buffer.byteLength(content, 'utf8');
    if (opts.maxBytes !== undefined && size > opts.maxBytes) return null;
    return { path, content, size };
  }

  async currentLogin(): Promise<string> {
    return this.opts.login ?? 'mock-user';
  }
}

// ---------- Mock Git ----------
export interface MockGitOptions {
  diff?: string;
  files?: Record<string, string>;
  /** `listTrackedFiles` returns null (no clone). */
  notCloned?: boolean;
  /** Explicit tracked listing; default derives from `files` keys. */
  trackedFiles?: { path: string; size?: number; sha?: string }[];
  /** Raw bytes per path; preferred over `files` in `readFileBytes`. */
  fileBytes?: Record<string, Uint8Array>;
  /** Paths whose read throws an error with code `E_PATH_ESCAPE`. */
  escapePaths?: string[];
  /** Name-only diff result (drives the incremental indexer's "changed files since X" path). */
  diffNameOnly?: string[];
  /** Override `currentHead()` so tests can simulate "sha unchanged since last index". */
  head?: string;
  /** Head `currentHead()` returns AFTER `sync()` runs — simulates fetch+reset advancing HEAD. */
  syncedHead?: string;
}

export class MockGitClient implements GitClient {
  public cloned: { repo: RepoRef; url: string }[] = [];
  public syncs: { repo: RepoRef; branch: string }[] = [];
  private syncedHead?: string;

  constructor(private opts: MockGitOptions = {}) {}

  clonePathFor(repo: RepoRef): string {
    return `/mock/clones/${repo.owner}/${repo.name}`;
  }
  async clone(repo: RepoRef, url: string, _opts?: CloneOptions): Promise<{ path: string }> {
    this.cloned.push({ repo, url });
    return { path: this.clonePathFor(repo) };
  }
  async fetchPullHead(): Promise<void> {}
  async sync(repo: RepoRef, branch: string): Promise<{ head: string }> {
    this.syncs.push({ repo, branch });
    // After a sync, HEAD advances to syncedHead (or stays at head if unset).
    this.syncedHead = this.opts.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
    return { head: this.syncedHead };
  }
  async currentHead(): Promise<string> {
    return this.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
  }
  async diffNameOnly(): Promise<string[]> {
    return this.opts.diffNameOnly ?? [];
  }
  async diff(): Promise<UnifiedDiff> {
    const raw =
      this.opts.diff ??
      'diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
    return parseUnifiedDiff(raw);
  }
  async blame(): Promise<BlameLine[]> {
    return [{ line: 1, sha: 'a1b2c3d4', author: 'marisa.koch', date: '2026-06-01', summary: 'init' }];
  }
  async log(): Promise<GitCommit[]> {
    return [{ sha: 'a1b2c3d4', message: 'init', author: 'marisa.koch', date: '2026-06-01' }];
  }
  async readFile(_repo: RepoRef, path: string): Promise<string> {
    return this.opts.files?.[path] ?? '';
  }
  async readFileBytes(_repo: RepoRef, path: string): Promise<Uint8Array> {
    if (this.opts.escapePaths?.includes(path)) {
      throw Object.assign(new Error(`Path escapes the repository checkout: ${path}`), {
        code: 'E_PATH_ESCAPE',
      });
    }
    const bytes = this.opts.fileBytes?.[path];
    if (bytes) return bytes;
    const text = this.opts.files?.[path];
    if (text === undefined) {
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
    }
    return new Uint8Array(Buffer.from(text, 'utf8'));
  }
  async listTrackedFiles(): Promise<{ path: string; size: number; sha: string }[] | null> {
    if (this.opts.notCloned) return null;
    if (this.opts.trackedFiles) {
      return this.opts.trackedFiles.map((f) => ({
        path: f.path,
        size: f.size ?? Buffer.byteLength(this.opts.files?.[f.path] ?? '', 'utf8'),
        sha: f.sha ?? `mock-${f.path}`,
      }));
    }
    return Object.keys(this.opts.files ?? {}).map((path) => ({
      path,
      size: Buffer.byteLength(this.opts.files![path]!, 'utf8'),
      sha: `mock-${path}`,
    }));
  }
}

// ---------- Mock CodeIndex ----------
export class MockCodeIndex implements CodeIndex {
  async grep(_repo: RepoRef, pattern: string): Promise<CodeMatch[]> {
    return [{ path: 'src/config.ts', line: 12, text: `match for ${pattern}` }];
  }
  async symbols(): Promise<CodeSymbol[]> {
    return [{ path: 'src/middleware/ratelimit.ts', name: 'rateLimit', kind: 'function', line: 25 }];
  }
  async references(_repo: RepoRef, symbol: string): Promise<CodeReference[]> {
    return [{ fromPath: 'src/api/public/index.ts', toSymbol: symbol, line: 23 }];
  }
}

// ---------- Mock Auth / Secrets ----------
export class MockAuthProvider implements AuthProvider {
  constructor(
    private user: AuthUser = { id: 'u1', email: 'you@local', name: 'You' },
    private workspace: AuthWorkspace = { id: 'w1', name: 'default' },
  ) {}
  async currentUser(): Promise<AuthUser> {
    return this.user;
  }
  async currentWorkspace(): Promise<AuthWorkspace> {
    return this.workspace;
  }
}

export class MockSecretsProvider implements SecretsProvider {
  constructor(private secrets: Partial<Record<string, string>> = {}) {}
  async get(key: SecretKey): Promise<string | undefined> {
    return this.secrets[key as string];
  }
}

// ---------- Mock RepoIntel ----------
export interface MockRepoIntelOptions {
  /** Returned by getConventionSamples / getTopFilesByRank — [] means "not indexed". */
  conventionSamples?: string[];
  /** Returned by getFileRank (default []). */
  fileRanks?: FileRankRow[];
  indexState?: Partial<IndexState>;
  /** Returned by getBlastRadius (default: degraded `no_data`). */
  blast?: BlastResult;
}

/**
 * Minimal RepoIntel stub for features (e.g. conventions) that only need
 * `getConventionSamples` to be configurable. Every other method returns the
 * facade's documented "degraded" empty result rather than throwing, so a test
 * that injects this via `ContainerOverrides.repoIntel` doesn't have to stub
 * methods it never calls.
 */
export class MockRepoIntel implements RepoIntel {
  /** Arguments of every getBlastRadius call, for assertions. */
  readonly blastCalls: Array<{ repoId: string; changedFiles: string[] }> = [];

  constructor(private opts: MockRepoIntelOptions = {}) {}

  async indexRepo(repoId: string): Promise<IndexResult> {
    return { status: 'full', filesIndexed: 0, filesSkipped: 0, durationMs: 0 };
  }
  async refreshIndex(repoId: string): Promise<IndexResult> {
    return { status: 'full', filesIndexed: 0, filesSkipped: 0, durationMs: 0 };
  }
  async getIndexState(repoId: string): Promise<IndexState> {
    return {
      repoId,
      status: 'full',
      filesIndexed: 0,
      filesSkipped: 0,
      durationMs: 0,
      lastIndexedSha: '',
      indexerVersion: 1,
      updatedAt: new Date(),
      ...this.opts.indexState,
    };
  }
  async getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastResult> {
    this.blastCalls.push({ repoId, changedFiles });
    if (this.opts.blast) return this.opts.blast;
    return { changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'no_data' };
  }
  async getRepoMap(): Promise<RepoMapResult> {
    return { text: '', tokens: 0, cached: false, degraded: true, reason: 'no_data' };
  }
  async getFileRank(): Promise<FileRankRow[]> {
    return this.opts.fileRanks ?? [];
  }
  async getSymbolsInFiles(): Promise<SymbolRow[]> {
    return [];
  }
  async getCallerSignatures(): Promise<SignatureRow[]> {
    return [];
  }
  async getUnresolvedReferences(): Promise<RefRow[]> {
    return [];
  }
  async getConventionSamples(): Promise<string[]> {
    return this.opts.conventionSamples ?? [];
  }
  async getTopFilesByRank(): Promise<string[]> {
    return this.opts.conventionSamples ?? [];
  }
  async getCriticalPaths(): Promise<string[][]> {
    return [];
  }
}
