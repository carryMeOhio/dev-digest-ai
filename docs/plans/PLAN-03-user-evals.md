# Development Plan: User Evals
**Goal:** Let users turn triaged findings into frozen eval cases, run an agent's snapshotted config on those cases through reviewer-core, score the runs deterministically, compare any two runs, and see the results on a workspace Eval Dashboard. The shared contract trees must be byte-identical. · **Packages:** server (incl. `server/src/vendor/shared`), client (incl. `client/src/vendor/shared`); reviewer-core read-only; e2e flow by test-writer · **Spec:** docs/specs/SPEC-03-user-evals.md (Status: approved) · **Plan file:** docs/plans/PLAN-03-user-evals.md · **Execution mode:** multi-agent · **Status:** READY

## Requirements review
- **Requirements:** AC-1…AC-80 and NFR-1…NFR-14 exactly as written in the spec. The IDs are used unchanged below.
- **Clarified:** execution mode is multi-agent (user's choice, given by the caller).
- **Feasibility findings.** The spec is approved, so only these were checked against the code:
  - **F1, AC-36 "diff over the token budget":** no review token budget exists anywhere today. `git grep budget server/src` finds only repo-map and tokenizer code. The plan adds a constant `EVAL_MAX_DIFF_TOKENS = 100_000`, checked with `container.tokenizer.count(diff.raw)`. Over the limit, the case gets the error code `diff_too_large`. See Risks.
  - **F2, AC-40 rate limit:** `@fastify/rate-limit` is registered only when `config.nodeEnv !== 'test'` (`server/src/app.ts:107-109`). A per-route `config.rateLimit` therefore does nothing in a default test app, so the AC-40 test has to build the app with a non-test `nodeEnv`. This follows `brief/constants.ts` (`GENERATE_RATE_LIMIT`).
  - **F3, AC-28 / AC-35 / AC-36 / NFR-9 test fixtures:** `MockLLMProvider` (`server/src/adapters/mocks.ts:59-112`) has no delay, no per-call failure and no prompt-keyed fixtures. Its id union also lacks `'openrouter'`. The mock gets small, additive options (S3).
  - **F4, AC-74 parity audit (done read-only):** `diff -rq` shows 5 differing files: `adapters.ts`, `contracts/{eval-ci,knowledge,productionize,trace}.ts`. Every client-side difference is either a missing server addition (`sessionId`, the `'openrouter'` provider id, `CommitFile`/`commitFiles`/`findOpenPr`, the resync docs, `AgentManifest`, `AgentVersionConfig`/`AgentVersion`, `'openrouter'` in `ConformanceInput` and productionize) or comment-only drift (`knowledge.ts` CiFailOn comment, `trace.ts` T1.3/T3 comments). No client-only fields exist. Copying server → client only widens types. The client `Provider` enum already includes `'openrouter'` (`client/src/vendor/shared/contracts/knowledge.ts:228`). No client class implements `GitHubClient` or `LLMProvider` (git grep).
  - **F5, legacy eval contracts:** the only consumer outside `vendor/shared` is `server/test/contracts.test.ts:13,140` (`EvalRun.parse`). The plan keeps `EvalRun`/`EvalPerTrace` unchanged (marked legacy) so this test stays green. It removes the other old eval shapes, which have no consumers.
  - **F6, route path:** the caller's notes said `/eval/agents/[agentId]`. The spec (AC-54, AC-62, AC-73) says `/eval/[agentId]`, and the plan follows the spec.
  - **F7, AC-9:** conversion feedback is inline, with no modal. So the FindingsPanel window j/k/a/d handler (`FindingsPanel.tsx:52-66`) needs no new gating: no modal opens on the PR page. The agent id for links comes from the API response (`EvalCase.owner_id`, or `details.agent_id` on a 409), not from the parent. `AppError` already carries `details` into the envelope (`server/src/app.ts:167-170`, `platform/errors.ts:7-16`).
- **Assumptions:**
  - `eval_cases` and `eval_runs` are empty in every DB. No code reads or writes them (git grep finds only `db/schema.ts:37,74-75`).
  - A case's `kind` applies to all of its expectations. An empty expectation list means "expect no findings" (Q-2), whatever the kind.
  - Cases in a run execute sequentially, so cost stays predictable and no new concurrency primitive is needed.

## Recommendations
| # | Recommendation | Why | Status |
|---|----------------|-----|--------|
| REC1 | Generate the migration in **two drizzle-kit passes**. Pass 1 removes old `eval_runs` and adds the new `eval_cases` columns. Pass 2 adds the new `eval_runs` and `eval_run_results`. | When the same generate both drops and creates a table, or drops and adds columns, drizzle-kit asks an interactive rename question that a headless implementer can't answer. Splitting the passes leaves each one pure drops/adds. | Applied (S2) |
| REC2 | Enforce AC-35 with a **partial unique index** `eval_runs(agent_id) WHERE status='running'`. Map the unique violation to 409 `eval_run_in_progress`. | A check-then-insert races on a double click (EC-6). The DB constraint makes the rule atomic. | Applied (S2, S7) |
| REC3 | Store each case snapshot in its `eval_run_results` row, inserted as `status='pending'` when the run is created. Progress = rows whose status is not `pending`. | One write satisfies AC-27 (snapshot persisted before 202), AC-28 (executor reads only snapshots), AC-21 (results survive case delete; `case_id` has no FK) and AC-38 (progress with no SSE). | Applied (S2, S5, S7) |
| REC4 | AC-76 cascade: FK `eval_runs.agent_id → agents ON DELETE CASCADE`, FK `eval_run_results.run_id → eval_runs ON DELETE CASCADE`. `eval_cases` (polymorphic `owner_id`, no FK) rows are deleted inside `AgentsRepository.deleteById` in one transaction. | `owner_id` can't hold an FK (`eval.ts:13`, EC-37). One transaction prevents orphans. | Applied (S2, S8) |
| REC5 | Pull the skill gating and formatting out of `ReviewRunExecutor.resolveSkills` into pure exported helpers: `activeSkills(links)` and `skillBlock(name, body)`. Reviews and eval both use them. | `resolveSkills` is private and tied to `RunLogger` (`run-executor.ts:484-526`). Eval needs the same gates and `### Skill:` format so its prompts match real reviews (AC-29, EC-32), but without run logging or `agent_runs`. | Applied (S3) |
| REC6 | The server computes the prompt line diff (an LCS over lines) and the client only renders it. | AC-57 puts the diff in the API response. No line-diff helper exists, so writing it once on the server avoids a client copy. | Applied (S4) |
| REC7 | Key the eval-run rate limit by workspace with an async `keyGenerator` (`container.auth.currentWorkspace(req)`). | AC-40 says "a workspace". With `LocalNoAuthProvider` this behaves the same as IP keying, but it matches the spec literally. | Applied (S8) |
| REC8 | Put eval components shared by the agent Evals tab and the `/eval` pages in `client/src/components/eval/`. | The precedent is `client/src/components/project-context/`. react-architecture §10 says code shared by sibling routes moves up to the common level. The common level of `/agents/[id]` and `/eval` is the app root. | Applied (S10) |
| REC9 | Later, add a `latest_result_id` column on `eval_cases` if the case list gets slow. | `DISTINCT ON (case_id)` over results should meet NFR-1 at 200 cases × 100 runs with the S2 indexes. Denormalise only if the NFR-1 timing test fails. | Proposed |

## Scope
- **In scope:**
  - shared contracts: the new `contracts/eval.ts`, removal of the old eval shapes, whole-tree server→client sync;
  - eval schema and migrations;
  - a new `server/src/modules/eval/` module (cases, conversion, runs, scoring, compare, dashboard);
  - the skills helper extraction;
  - the `diffFromPrFiles` signature widening;
  - mock extensions;
  - the boot reaper;
  - the agent-delete cascade;
  - the `verify:l06` script;
  - client: API hooks and keys, FindingCard action, nav item, AgentEditor Evals tab, case editor, `/eval` dashboard, `/eval/[agentId]` page with compare modal, i18n strings.
- **Out of scope (implementation must not touch):**
  - NG-1…NG-11;
  - `reviewer-core/**` (including `INJECTION_GUARD` and grounding);
  - `mcp/**`, `.claude/skill-evals/**`, `.github/workflows/evals.yml`;
  - the seed (`server/src/db/seed*.ts`);
  - `PluginEvalCase` (`contracts/productionize.ts:47`);
  - `FindingsPanel.tsx` keyboard logic;
  - writing any new test (test-writer owns them).

## Context consulted
- `docs/specs/SPEC-03-user-evals.md` (full); `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md`; `docs/plans/PLAN-02-pr-brief.md` (format).
- `server/insights.md`:
  - "Never wrap skill bodies in wrapUntrusted"
  - "Skills are resolved and named in run-executor, never in reviewer-core"
  - "Vendored shared contracts drift…" (and its supersede note)
  - "Drizzle text(col, { enum }) emits plain text"
  - "drizzle-kit emits ADD COLUMN … NOT NULL…" / "…only emits a bare NOT NULL when the column has no default"
  - "PR-list cost aggregation"
  - "MockRepoIntel is the entry point…"
  - "Auditing reviewer-core type changes…"
- `client/insights.md`:
  - "Window-level finding shortcuts fire behind modals"
  - "Kit Modal: no Escape handling…"
  - "Kit Modal leaves body padding and footer layout to the caller"
  - "Kit Checkbox is a button with role=checkbox"
  - "Kit Toggle has no accessible name"
  - "Client test wrapper: copy AgentCard.test.tsx"
  - "Number.toPrecision(n)…"
  - "Mutations that touch findings/reviews must also invalidate [pulls]"
  - Session notes 2026-11-22 (RunCostBadge / formatCost) and 2026-11-25 (UI architecture pass)
- Code read:
  - server: `server/src/db/schema/eval.ts`, `db/schema/reviews.ts`, `drizzle.config.ts`, `vendor/shared/{index.ts,contracts/knowledge.ts,contracts/eval-ci.ts}`, `reviewer-core/src/review/run.ts:44-200`, `modules/reviews/{run-executor.ts:54-300,476-526, diff-loader.ts, findings.ts, repository.ts, repository/review.repo.ts:110-160}`, `adapters/git/diff-parser.ts`, `modules/agents/{routes.ts:141-146, repository.ts:59-230, service.ts:72}`, `platform/container.ts:60-235`, `platform/errors.ts`, `app.ts:60-175`, `modules/index.ts`, `modules/brief/{routes.ts,constants.ts}`, `modules/_shared/context.ts`, `adapters/mocks.ts:40-112`, `package.json`, `vitest.config.ts`, `test/contracts.test.ts`, `test/routes-smoke.test.ts`
  - client: `FindingCard.tsx`, `FindingsPanel.tsx`, `ReviewRunAccordion.tsx:135-160`, `AgentEditor.tsx`, `AgentEditor/constants.ts`, `AgentEditorView.tsx:15-26`, `vendor/ui/nav.ts`, `nav.test.ts`, `components/app-shell/helpers.ts:26-41`, `vendor/ui/kit/Modal.tsx`, `vendor/ui/charts/*`, `lib/api.ts`, `lib/format.ts`, `lib/hooks/brief.ts`, `i18n/request.ts`, `messages/en/eval.json`, `messages/en/agents.json:46-52`
  - skills: `.claude/skills/pr-self-review/SKILL.md` (File routing), `onion-architecture/SKILL.md` + `rules/anti-patterns.md`, `react-architecture/SKILL.md`, `drizzle-orm-patterns/SKILL.md`

## Constraints (must hold)
| # | Constraint | Source |
|---|------------|--------|
| C1 | "Source code dependencies only point inward." Routes call services only. "Route calls `service.get(id)`; the service calls the repository." | onion-architecture §The Dependency Rule; rules/anti-patterns.md §2 |
| C2 | Repositories are the "**Only** place Drizzle is imported inside a module". Services "depend only on port interfaces via `app.container`". | onion-architecture §Mapping to DevDigest |
| C3 | "Depend on `LLMProvider` (the port). Resolve via `await container.llm('openai')`." No `process.env` in services. No module-level mutable singletons ("Wire it via `app.container`"). | onion-architecture anti-patterns §3, §7, §8 |
| C4 | Zod contracts in `@devdigest/shared` are the single source for request validation and response serialization. "No Drizzle imports. No Fastify imports." New contract files extend the barrel. | CLAUDE.md §Project overview; onion §Mapping; `vendor/shared/index.ts:13-14` |
| C5 | Byte parity: every file under `client/src/vendor/shared` must equal `server/src/vendor/shared`. The server tree is the source. Edit server first, then copy each changed file verbatim. | Spec AC-74 (supersedes the field-parity insight) |
| C6 | "Hand-edit the generated SQL" whenever drizzle-kit emits a bare `ADD COLUMN … NOT NULL` with no default. "Always read the generated SQL either way." Give new NOT NULL columns on existing tables a `.default(...)`. | server/insights.md, drizzle-kit entries (2026-11-27, 2026-11-29) |
| C7 | "Use transactions for multi-step operations that must succeed together." "Add indexes on frequently queried columns and foreign keys." | drizzle-orm-patterns §Best Practices 3, 5 |
| C8 | `text(col, { enum })` emits no CHECK constraint. `kind`/`status`/`scope` values are enforced only by Zod (EC-25). | server/insights.md "Drizzle text(col, { enum })…" |
| C9 | A skill body "is joined into `## Skills / rules` raw. Wrapping it in `<untrusted>` makes it inert." Use the same `### Skill: <name>\n<body>` blocks and both gates (`skills.enabled` and `agent_skills.enabled`). | server/insights.md "Never wrap skill bodies…"; `run-executor.ts:500-505` |
| C10 | The grounding gate and `INJECTION_GUARD` are mandatory. Eval calls `reviewPullRequest()` (`reviewer-core/src/review/run.ts:126`), never a hand-built prompt. reviewer-core is not edited. | CLAUDE.md §Review pipeline; spec AC-29 |
| C11 | Services throw `AppError(code, message, status, details?)` for non-500s. Route validation failures are 422 automatically. | server/CLAUDE.md §Error handling; `app.ts:130-170` |
| C12 | Migrations are never applied on boot. After schema edits run `pnpm db:generate`. Boot reaping is awaited in `buildApp()` before requests, wrapped in a non-fatal try/catch. | CLAUDE.md §DB schema; `app.ts:71-86` |
| C13 | Secrets only through `SecretsProvider`. Provider presence is checked via `container.llm(provider)`, which throws `ConfigError` when the key is missing (`container.ts:190-224`). Never log or return a key. | CLAUDE.md; spec AC-34 |
| C14 | Eval logs carry only ids, counts, durations and outcomes: never diff text, expectations, prompts or model output (NFR-7). Don't use `RunLogger`/`runBus` (both are tied to `agent_runs`, AC-31). | Spec NFR-7, AC-31 |
| C15 | Client: "`page.tsx` is thin. It reads params and renders one feature component." Route UI goes in `_components/`. "Business rules are pure functions" in `helpers.ts`, and orchestration goes in hooks. | react-architecture §10, §5 |
| C16 | "Query keys come only from `lib/hooks/keys.ts`." No hooks barrel: import `@/lib/hooks/eval` directly. API access only through `client/src/lib/api.ts`. | client/insights.md 2026-11-25; client/CLAUDE.md §Data layer |
| C17 | Kit Modal: "add a local `keydown` Escape listener in the consumer". Wrap the body in `{ padding: 24 }` and the footer in a flex row. Toggle needs a wrapping `<label>`. Checkbox needs `label`. | client/insights.md (Kit Modal ×2, Toggle, Checkbox) |
| C18 | User-facing copy goes in `client/messages/en/*.json`, never inline. "User-facing copy is not a constant." | react-architecture §7; client/CLAUDE.md |
| C19 | Untrusted text (diff, titles, expectations, model output) renders as React text nodes only. No `dangerouslySetInnerHTML`, no `Markdown`, for eval-rendered strings (NFR-4). | Spec NFR-4 |
| C20 | Cost display uses `formatCost` (`client/src/lib/format.ts:7`). A `null` cost renders "—" with `aria-label="cost unknown"` (AC-67, NFR-14). | client/insights.md RunCostBadge note |

## Reuse
- `reviewer-core/src/review/run.ts:126` `reviewPullRequest` (returns `review.findings`, `dropped`, `costUsd`, `tokensIn/out`): used in S7.
- `server/src/adapters/git/diff-parser.ts:14` `parseUnifiedDiff`: used in S6 and S7 (AC-19/20, files list, frozen diff re-parse).
- `server/src/modules/reviews/diff-loader.ts:33` `diffFromPrFiles`: used in S6 (AC-3, AC-8). S3 widens its parameter to `Pick<ReviewRepository,'getPrFiles'>`.
- `server/src/modules/reviews/repository.ts:130` / `repository/review.repo.ts:120` `findingContext` (finding + review + pull, workspace check pattern from `findings.ts:17-20`): used in S6 via `container.reviewRepo`.
- `container.reviewRepo.getRepo(repoId)` (`reviews/repository.ts:34`) for the repo full name: S6.
- `container.agentsRepo.getById(ws, id)` / `.linkedSkills(id)` / `.getVersion` (`agents/repository.ts:88,215,204`): S6, S7.
- `server/src/modules/_shared/context.ts:14` `getContext`; `_shared/schemas.ts` `IdParams`: S8.
- `server/src/modules/brief/constants.ts` `GENERATE_RATE_LIMIT` pattern and `brief/routes.ts:34-38` route config: S8.
- `server/src/app.ts:81-86` review reaper pattern: S8.
- `Severity`, `FindingCategory` (`contracts/findings.ts:11,14`): S1.
- Client: `api`/`ApiError` (`lib/api.ts:8-74`), `formatCost` (`lib/format.ts:7`), `Modal`, `Checkbox`, `Toggle`, `Tabs`, `Button`, `EmptyState` (`@devdigest/ui`), `MetricCard`, `Sparkline`, `LineChart` (`vendor/ui/charts/index.ts`), `useAgents` (`lib/hooks/agents.ts`), `EvalExpectation` Zod (S1) for AC-16 client validation, `CreateAgentModal/styles.ts` modal layout.

## Waves
| Wave | Steps | Package(s) | Depends on | Parallel with | Files (union) |
|------|-------|------------|------------|---------------|---------------|
| W1 | S1, S2 | server (shared contracts, DB) + client vendor copy | — | — | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `server/src/db/schema/eval.ts`, `server/src/db/schema.ts`, `server/src/db/migrations/00NN_*.sql` (+ `meta/`) |
| W2 | S3, S4, S5 | server | W1 | W3 | `server/src/modules/reviews/{skills.ts(new),run-executor.ts,diff-loader.ts}`, `server/src/adapters/mocks.ts`, `server/src/modules/eval/{constants.ts,types.ts,scoring.ts,hashing.ts,prompt-diff.ts,mappers.ts,repository.ts}` |
| W3 | S9, S10, S11 | client | W1 | W2, W4 | `client/src/lib/hooks/{eval.ts(new),keys.ts}`, `client/src/lib/use-escape-close.ts(new)`, `client/src/components/eval/**`(new), `client/src/vendor/ui/nav.ts`, `client/messages/en/eval.json`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/{FindingCard.tsx,_components/EvalCaseAction/**}` |
| W4 | S6, S7, S8 | server | W2 | W3, W5, W6 | `server/src/modules/eval/{case-service.ts,run-service.ts,run-executor.ts,dashboard-service.ts,routes.ts,public.ts}`, `server/src/modules/index.ts`, `server/src/app.ts`, `server/src/modules/agents/repository.ts`, `server/package.json` |
| W5 | S12, S13 | client | W3 | W4 | `client/src/app/agents/[id]/_components/{AgentEditor/{AgentEditor.tsx,constants.ts,_components/EvalsTab/**},AgentEditorView/AgentEditorView.tsx}`, `client/src/components/eval/EvalCaseEditor/**`(new), `client/messages/en/eval.json` |
| W6 | S14, S15 | client | W5 | W4 | `client/src/app/eval/**`(new), `client/messages/en/eval.json` |

Server waves (W2 → W4) and client waves (W3 → W5 → W6) share no file. W5 and W6 are sequential because both append to `eval.json`. W3 creates every file under `client/src/components/eval/` except `EvalCaseEditor/`, which W5 owns. W5 and W6 may only *import* from `components/eval/**`; any change there needs W3's file list (escalate).

## Steps

### S1: Eval contracts plus whole-tree byte parity
- Wave: W1 · Package: server/src/vendor/shared → client/src/vendor/shared · Depends on: —
- Files:
  - `server/src/vendor/shared/contracts/eval.ts` (create);
  - `server/src/vendor/shared/contracts/knowledge.ts` (modify, `:49-84`);
  - `server/src/vendor/shared/contracts/eval-ci.ts` (modify, `:1-89`);
  - `server/src/vendor/shared/index.ts` (modify);
  - then copy the whole tree verbatim to `client/src/vendor/shared/**` (5 pre-existing diffs: `adapters.ts`, `contracts/{eval-ci,knowledge,productionize,trace}.ts`, plus the new `eval.ts` and `index.ts`).
- Change:
  - **knowledge.ts:** delete `EvalCase`. Keep `EvalPerTrace`, `EvalRun` and `EvalOwnerKind`, adding a `/** @deprecated legacy shape, unused by the eval module */` comment on the first two (F5).
  - **eval-ci.ts:** delete `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint` and `EvalDashboard`. Fix the import line so unused imports go (keep `Conformance`, `Provider`, `CiFailOn`). Update the header comment.
  - **eval.ts** (zod only; imports `Severity`, `FindingCategory` from `./findings.js` and `Provider`, `ReviewStrategy` from `./knowledge.js`):
    - `EvalCaseKind = z.enum(['must_find','must_not_flag'])`, `EvalCaseStatus = z.enum(['draft','confirmed'])`.
    - `EVAL_LIMITS = { name: 120, diff: 1_000_000, expectations: 50, title: 300, casesPerRun: 50 } as const` (NFR-6, AC-41).
    - `EvalExpectation = z.object({ file: z.string().min(1), start_line: int().min(1), end_line: int().min(1).nullish(), severity: Severity.nullish(), category: FindingCategory.nullish(), title: z.string().max(300).nullish() }).refine(e => e.end_line == null || e.end_line >= e.start_line, { path:['end_line'] })` (AC-15).
    - `EvalCaseInput = { name: string.trim().min(1).max(120), kind: EvalCaseKind, input_diff: string.min(1).max(1_000_000), expectations: array(EvalExpectation).max(50), notes: string.nullish() }` (AC-15, AC-18, NFR-6).
    - `EvalCaseMeta = { repo: string, pr_number: int, title: string, head_sha: string }`.
    - `EvalFailureReason = { kind: enum(['missed','flagged','error']), file: string.nullish(), start_line: int.nullish(), code: string.nullish() }` (AC-77).
    - `EvalCaseLatest = { run_id, ran_at, pass: boolean, error: string.nullable(), expected_count: int, got_count: int, first_failure: EvalFailureReason.nullable() }`.
    - `EvalCase = { id, owner_kind: literal('agent'), owner_id, name, kind, status, version: int, input_diff, input_files: array(string), input_meta: EvalCaseMeta.nullable(), expectations: array(EvalExpectation), notes: string.nullable(), source_finding_id: string.nullable(), created_at, updated_at, latest_result: EvalCaseLatest.nullable() }`.
    - `EvalCaseList = { cases: array(EvalCase), confirmed_count: int, draft_count: int }` (AC-78).
    - `CreateEvalRunInput = { case_ids: array(string.uuid()).min(1).max(50).optional() }`.
    - `EvalRunStatus = enum(['running','completed','failed'])`, `EvalRunScope = enum(['full','subset'])`.
    - `EvalRunSummary`: `id, agent_id, agent_name: string.nullable(), status, scope, provider: Provider, model, agent_version: int, prompt_hash, dataset_version, case_count: int, cases_done: int, recall/precision/citation_accuracy: number.min(0).max(1).nullable(), invalid_citations: int, passed: int, total: int, cost_usd: number.nullable(), duration_ms: int.nullable(), started_at, finished_at: string.nullable(), error: string.nullable()` (AC-63).
    - `EvalSkillSnapshot = { id, name, body }`; `EvalConfigSnapshot = { provider, model, agent_version, system_prompt, strategy: ReviewStrategy, skills: array(EvalSkillSnapshot) }` (AC-27).
    - `EvalResultFinding = { file, start_line, end_line, severity: string, title: string }`.
    - `EvalCaseResult = { case_id, case_version: int, case_name, kind: EvalCaseKind, status: enum(['pending','done','error']), pass: boolean.nullable(), error: string.nullable(), expected_count: int, got_count: int, matched: array(EvalExpectation), missed: array(EvalExpectation), flagged: array(EvalExpectation), false_positives: array(EvalResultFinding), findings: array(EvalResultFinding), kept: int, invalid_citations: int, tp: int, fp: int, must_find_total: int, duration_ms: int.nullable(), cost_usd: number.nullable() }`. `findings`/`kept`/`tp`/`fp` are persisted for NFR-8 re-scoring.
    - `EvalRunDetail = EvalRunSummary.extend({ config: EvalConfigSnapshot, results: array(EvalCaseResult) })` (AC-52).
    - `EvalRunList = { runs: array(EvalRunSummary) }`; `EvalRunsQuery = { days: z.coerce.number().pipe(z.union([literal(7),literal(30),literal(90)])).default(30) }` (AC-54); `EvalCompareQuery = { a: uuid, b: uuid }`.
    - `EvalPromptDiffLine = { op: enum(['+','-',' ']), text }`.
    - `EvalCompare = { a: EvalRunSummary, b: EvalRunSummary, deltas: { recall, precision, citation_accuracy: number.nullable(), invalid_citations: int, pass_rate: number.nullable(), cost_usd: number.nullable() }, prompt_diff: array(EvalPromptDiffLine), provider_change: {from,to}.nullable(), model_change: {from,to}.nullable(), skills: { added: array(EvalSkillSnapshot.pick({id,name})), removed: …, changed: … }, same_dataset: boolean }` (AC-57).
    - `EvalDashboardAgent = { agent_id, name, model, case_count: int, draft_count: int, last_run: EvalRunSummary.nullable(), recall_series: array(number) }`; `EvalDashboard = { agents: array(EvalDashboardAgent), recent_runs: array(EvalRunSummary).max(20), has_cases: boolean }` (AC-69/70/71/78).
    - `EvalCaseConflictDetails = { case_id, agent_id }` (AC-6/AC-11).
    - Export every type with `z.infer`, plus `EvalCaseInputBody = z.input<…>`.
  - **index.ts:** add `export * from './contracts/eval.js';` and update the header comment.
  - **Parity:** after the server edits, copy every server file over the client copy and confirm `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing.
- Satisfies: AC-15, AC-18, AC-27, AC-41, AC-52, AC-57, AC-63, AC-69, AC-70, AC-74, NFR-6.
- Skills (load only if needed): zod; typescript-expert (only for the `z.input`/`z.infer` typing of `.default`).
- Existing tests to keep green: `server/test/contracts.test.ts`, `server/test/brief-contracts.test.ts`, `server/test/context-contracts.test.ts`, the whole client suite (the type widening could ripple).
- New tests (test-writer):
  - `server/test/shared-parity.test.ts` + helper `server/test/helpers/tree-parity.ts`: passes on the synced tree; a temp-dir copy with one changed byte, or a one-sided file, is reported by path (AC-74).
  - `server/test/eval-contracts.test.ts`: each invalid shape and NFR-6 limit+1 rejected, at-limit accepted (AC-15, NFR-6).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/vendor/shared/contracts/eval.ts src/vendor/shared/contracts/knowledge.ts src/vendor/shared/contracts/eval-ci.ts 2>&1 | tail -n 40` · `cd ../client && pnpm typecheck 2>&1 | tail -n 30` · `diff -r ../server/src/vendor/shared src/vendor/shared | head -n 5`
- Done when: both packages typecheck, `diff -r` prints nothing, and `contracts.test.ts` passes. The parity test passes (test-writer).

### S2: DB schema and migration
- Wave: W1 · Package: server · Depends on: S1
- Files: `server/src/db/schema/eval.ts` (modify `:1-37`), `server/src/db/schema.ts` (modify `:37,74-75`), two generated migrations `server/src/db/migrations/0016_*.sql`, `0017_*.sql` + `meta/` (generated).
- Change:
  - **`evalCases`:** add `kind: text('expectation_kind', {enum:['must_find','must_not_flag']}).notNull().default('must_find')`, `status: text('status', {enum:['draft','confirmed']}).notNull().default('confirmed')`, `version: integer('version').notNull().default(1)`, `sourceFindingId: uuid('source_finding_id').references(() => findings.id, { onDelete: 'set null' })`, `createdAt`/`updatedAt` timestamptz `.notNull().defaultNow()`. Use `now()` from `./_shared` if it fits.
  - Keep the existing columns' nullability unchanged (no `ALTER … SET NOT NULL`).
  - Indexes: `uniqueIndex('eval_cases_source_finding_owner_uq').on(sourceFindingId, ownerId)` (AC-6; NULLs are distinct, so manual cases are unaffected) and `index('eval_cases_owner_idx').on(workspaceId, ownerKind, ownerId)` (NFR-1).
  - **Pass 1:** delete the `evalRuns` definition (and its export in `schema.ts`), add the `evalCases` columns, run `pnpm db:generate`. Expect `DROP TABLE "eval_runs"` plus `ADD COLUMN`s only.
  - **Pass 2:** add the new `evalRuns`:
    - `id`
    - `workspaceId` FK workspaces cascade
    - `agentId uuid notNull` FK `agents.id` cascade (AC-76)
    - `status text enum notNull default 'running'`
    - `scope text enum notNull`
    - `provider`, `model` (text notNull)
    - `agentVersion int notNull`
    - `promptHash`, `datasetVersion` (text notNull)
    - `configSnapshot jsonb notNull` (`$type<EvalConfigSnapshot>`)
    - `caseCount int notNull`
    - `recall`, `precision`, `citationAccuracy` (double precision, nullable)
    - `invalidCitations int notNull default 0`, `passed int notNull default 0`
    - `costUsd` double, nullable
    - `durationMs` int, nullable
    - `startedAt` timestamptz notNull defaultNow
    - `finishedAt` timestamptz, nullable
    - `error` text, nullable
    - indexes: `(agent_id, started_at)` and `(workspace_id, started_at)`, plus the partial unique index `uniqueIndex('eval_runs_one_running_per_agent').on(agentId).where(sql\`status = 'running'\`)` (AC-35, REC2).
  - Also add new `evalRunResults`:
    - `id`
    - `runId` FK `eval_runs.id` cascade
    - `caseId uuid notNull` with **no FK** (AC-21)
    - `caseVersion int notNull`
    - `ord int notNull`
    - `caseSnapshot jsonb notNull` (`{ name, kind, input_diff, expectations, input_meta }`)
    - `status text enum ['pending','done','error'] notNull default 'pending'`
    - `pass` boolean, nullable
    - `error` text, nullable
    - `result jsonb` (nullable; the scored `EvalCaseResult` fields)
    - `durationMs` int, nullable
    - `costUsd` double, nullable
    - `finishedAt` timestamptz, nullable
    - `index('eval_run_results_run_idx').on(runId, ord)` and `index('eval_run_results_case_idx').on(caseId)`.
  - Run `pnpm db:generate` again. Export both tables from `schema.ts`.
  - Read both generated SQL files (C6): no bare `NOT NULL` without a default on `eval_cases`, FK `ON DELETE set null`/`cascade` as above, the partial index has its `WHERE`.
- Satisfies: AC-6, AC-21, AC-25, AC-27, AC-35, AC-76, NFR-1, NFR-11, NFR-13.
- Skills (load only if needed): drizzle-orm-patterns; postgresql-table-design (index and partial-index choices).
- Existing tests to keep green: `server/test/integration.it.test.ts`, `server/test/reviews.it.test.ts` (they migrate a fresh DB).
- New tests (test-writer): `server/test/eval-migration.it.test.ts`: migrate to 0015, seed, apply 0016+0017 → succeeds (NFR-11).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/db/schema/eval.ts 2>&1 | tail -n 40` (no `--exclude`, because the schema changed) · `ls src/db/migrations | tail -n 3`
- Done when: two new migration files exist with no interactive prompt during generation, the SQL has been reviewed, and typecheck is clean.

### S3: Shared skills helpers, diff-loader widening, mock extensions
- Wave: W2 · Package: server · Depends on: W1
- Files: `server/src/modules/reviews/skills.ts` (create), `server/src/modules/reviews/run-executor.ts` (modify `:484-526`), `server/src/modules/reviews/diff-loader.ts` (modify `:33`), `server/src/adapters/mocks.ts` (modify `:45-107`).
- Change:
  - **`skills.ts`:**
    - `export function activeSkills(links: LinkedSkillRow[]): LinkedSkillRow[]` (filter `l.enabled && l.skill.enabled`, keep order);
    - `export function skillBlock(name: string, body: string): string` (returns `` `### Skill: ${name}\n${body}` ``).
    - Pure, no logger.
  - `resolveSkills` calls both helpers. Its behaviour, log lines and output are byte-identical.
  - **`diffFromPrFiles`:** change the first param type to `Pick<ReviewRepository, 'getPrFiles'>`. No behaviour change.
  - **`MockLLMOptions`:** add optional `delayMs?: number`, `structuredFn?: (req: StructuredRequest<unknown>, callIndex: number) => unknown` (when present, overrides the fixture lookup; if it throws, the call rejects, for AC-36), and `costUsd?: number | null` (default stays `0.001`). Widen `id` to `'openai' | 'anthropic' | 'openrouter'`. Existing behaviour stays the default.
- Satisfies: AC-29 (same skill formatting), AC-3 (reuse), enables AC-28, AC-35, AC-36, NFR-2, NFR-9 tests.
- Skills (load only if needed): none (C2, C3, C9 cover it).
- Existing tests to keep green: `server/test/prompt-skills.test.ts`, `server/test/skills-in-run.it.test.ts`, `server/test/reviews.it.test.ts`, `server/test/adapters.test.ts`, `server/test/conventions.it.test.ts` (uses `structuredBySchema`).
- New tests (test-writer): `server/test/eval-skills-helpers.test.ts`: the gates and order of `activeSkills`, the exact format of `skillBlock`.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/reviews/skills.ts src/modules/reviews/run-executor.ts src/modules/reviews/diff-loader.ts src/adapters/mocks.ts 2>&1 | tail -n 40`
- Done when: typecheck is clean, the related tests pass, and `resolveSkills` output is unchanged.

### S4: Pure scoring, hashing, aggregation, prompt diff
- Wave: W2 · Package: server · Depends on: W1
- Files: `server/src/modules/eval/constants.ts`, `types.ts`, `scoring.ts`, `hashing.ts`, `prompt-diff.ts` (all new).
- Change. None of these files imports an adapter, the container, Drizzle or Fastify (AC-50).
  - **`constants.ts`:** `EVAL_RUN_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const`, `EVAL_MAX_DIFF_TOKENS = 100_000`, `RECENT_RUNS_LIMIT = 20`, `SPARKLINE_RUNS = 10`, `REGRESSION_THRESHOLD = 0.01`, and case error codes `'llm_timeout' | 'structured_output_invalid' | 'diff_too_large' | 'review_failed'`.
  - **`scoring.ts`:**
    - `overlaps(e, f)`: same `file` (exact string), with closed ranges `[e.start_line, e.end_line ?? e.start_line]` and `[f.start_line, f.end_line]` intersecting (AC-44).
    - `scoreCase({ kind, expectations, findings, dropped, error }): CaseScore`.
      - Sort the expectations by `(file, start_line, end_line ?? start_line, original index)`.
      - Sort the findings by `(file, start_line, end_line, severity, title)`.
      - Greedy one-to-one: each expectation in order takes the first unpaired overlapping finding (AC-45).
      - `must_find`: TP = paired count; missed = unpaired expectations.
      - `must_not_flag`: FP = the number of findings overlapping any expectation, counted once per finding; flagged = the hit expectations.
      - Empty expectations: FP = all findings.
      - Every other finding is unlabeled (AC-47).
      - `error` set: findings = [], all `must_find` missed, pass = false (AC-36).
      - Pass = no missed, no flagged, no error, and (empty-expectation case ⇒ 0 findings) (AC-49).
      - Also returns `kept`, `invalid_citations = dropped`, `first_failure` (AC-77 order: missed → flagged → error), `expected_count = expectations.length`, `got_count = findings.length`.
    - `aggregateRun(cases)`:
      - recall = ΣTP / Σmust_find_total, or null if the denominator is 0 (AC-46);
      - precision = ΣTP / (ΣTP + ΣFP), or null (AC-47);
      - citation = Σkept / (Σkept + Σdropped), or null (AC-48);
      - `invalid_citations = Σdropped`, `passed`, `total`, `duration_ms = Σ`;
      - `cost_usd` = sum, or null if any case is null (AC-51).
    - Round nothing in storage. The client formats.
  - **`hashing.ts`** (`node:crypto` sha256 hex):
    - `promptHash(systemPrompt, skills: {name, body}[])` = sha256 of `JSON.stringify({ s: systemPrompt, k: skills.map(x => [x.name, x.body]) })` (AC-64);
    - `datasetVersion(pairs: {id, version}[])` = sha256 of the sorted `"id:version"` joined with `\n` (AC-65).
  - **`prompt-diff.ts`:** `lineDiff(a: string, b: string): EvalPromptDiffLine[]`, an LCS over `split('\n')`, emitting `' '`, `'-'`, `'+'` in order. Cap the input at 2,000 lines per side; beyond that, emit all `-` then all `+` (AC-57).
  - **`types.ts`:** `CaseScore`, `RunAggregate`, `CaseSnapshot`.
- Satisfies: AC-36, AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-57, AC-64, AC-65, AC-77, NFR-3, NFR-8.
- Skills (load only if needed): none (C1, C2 cover it).
- Existing tests to keep green: none.
- New tests (test-writer):
  - `server/test/eval-scoring.test.ts`: the AC-44 table; AC-45 shuffle ×20; AC-46/47/48/49 clauses; AC-50 import check; AC-51 aggregator; NFR-8 round-trip through `EvalCaseResult`.
  - `server/test/eval-hashing.test.ts` (AC-64, AC-65).
  - `server/test/eval-prompt-diff.test.ts` (`+`/`-` markers).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/eval/scoring.ts src/modules/eval/hashing.ts src/modules/eval/prompt-diff.ts 2>&1 | tail -n 40`
- Done when: it typechecks, and `grep -n "adapters\|container\|drizzle" src/modules/eval/scoring.ts` finds nothing. Behaviour is pinned by tests (test-writer).

### S5: Eval repository and mappers
- Wave: W2 · Package: server · Depends on: S4
- Files: `server/src/modules/eval/repository.ts`, `server/src/modules/eval/mappers.ts` (new).
- Change: `class EvalRepository { constructor(private db: Db) }`. Every method takes `workspaceId` and filters on it (NFR-5).
  - **Cases:**
    - `listCases(ws, agentId)`: cases for `owner_kind='agent', owner_id=agentId`, ordered by `created_at`, joined to the latest **non-pending** result per case via `DISTINCT ON (case_id)` over `eval_run_results` ⋈ `eval_runs` (same agent), ordered by `eval_runs.started_at desc`.
    - `getCase(ws, id)`, `findCaseBySource(ws, findingId, agentId)`, `insertCase(values)`, `updateCase(ws, id, patch)` (sets `version = version + 1`, `updated_at = now()`, returning; AC-14), `confirmCase(ws, id)`, `deleteCase(ws, id)`.
    - `confirmedCases(ws, agentId, ids?)`, `countCases(ws, agentId)` (`{confirmed, draft}`).
  - **Runs:**
    - `createRunWithSnapshots(run, snapshots[])`: one transaction inserting `eval_runs` plus N `eval_run_results` pending rows (C7). Surface Postgres unique violation `23505` on `eval_runs_one_running_per_agent` as a typed `RunInProgressError` (repository-local class).
    - `getRun(ws, id)` with results ordered by `ord`; `listRuns(ws, agentId, sinceDate)` newest first, with `cases_done` = count of non-pending results (subquery); `recentRuns(ws, limit)` joined to `agents.name`.
    - `fullCompletedRunsPerAgent(ws, n)` (`row_number() over (partition by agent_id order by started_at desc) <= n`, `status='completed' AND scope='full'`); `agentsWithCases(ws)` (agent id, name, model, confirmed/draft counts; only agents with ≥1 case, AC-69).
    - `runningRunsCount`; `saveCaseResult(resultId, {status, pass, error, result, durationMs, costUsd, finishedAt})`; `completeRun(id, aggregate, finishedAt, durationMs)`; `failRun(id, error)`; `reapRunning()` (`UPDATE … SET status='failed', finished_at=now(), duration_ms = extract(epoch from now()-started_at)*1000, error='api_restarted' WHERE status='running'`, returns the count; AC-37, NFR-13).
  - Use the Drizzle query builder or `sql` with bound parameters only. No string-concatenated SQL.
  - **`mappers.ts`:** row → `EvalCase`/`EvalRunSummary`/`EvalCaseResult`/`EvalRunDetail` (ISO strings, `null`→`''` for `input_diff`, `owner_kind` narrowed to `'agent'`).
- Satisfies: AC-14, AC-17, AC-21, AC-25, AC-27, AC-35, AC-37, AC-43, AC-54, AC-63, AC-69, AC-70, AC-78, NFR-1, NFR-5, NFR-13.
- Skills (load only if needed): drizzle-orm-patterns (window functions, `DISTINCT ON`, transactions); onion-architecture rules/module-layout.md.
- Existing tests to keep green: none directly.
- New tests (test-writer): covered by the S6–S8 `.it` tests.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/modules/eval/repository.ts src/modules/eval/mappers.ts 2>&1 | tail -n 40` (no `--exclude`, because a `repository.ts` changed)
- Done when: it typechecks and every query takes and filters `workspaceId`.

### S6: Case service (CRUD, confirm, finding conversion)
- Wave: W4 · Package: server · Depends on: W2
- Files: `server/src/modules/eval/case-service.ts` (new).
- Change: `class EvalCaseService { constructor(container: Container, repo = new EvalRepository(container.db)) }`.
  - **`createFromFinding(ws, findingId)`:**
    1. `container.reviewRepo.findingContext(id)`. If missing or `pull.workspaceId !== ws` → `NotFoundError` (AC-5).
    2. Neither accepted nor dismissed → `AppError('finding_not_triaged', …, 409)` (AC-4).
    3. `review.agentId` null, or `agentsRepo.getById(ws, agentId)` missing → 409 `agent_missing` (AC-7).
    4. Existing `findCaseBySource` → 409 `eval_case_exists`, details `{case_id, agent_id}` (AC-6).
    5. `diff = await diffFromPrFiles(container.reviewRepo, pull.id)`. If `diff.files` is empty or has no `path === finding.file` → 409 `diff_unavailable` (AC-8).
    6. Repo name via `reviewRepo.getRepo(pull.repoId)`.
    7. Insert `{ kind: accepted ? 'must_find' : 'must_not_flag', status: accepted ? 'confirmed' : 'draft', version: 1, input_diff: diff.raw, input_files: diff.files.map(f => f.path), input_meta: { repo: owner/name, pr_number, title, head_sha: pull.headSha }, expected_output: [{file, start_line, end_line, severity, category, title}], name: <slug from title, ≤120 chars>, source_finding_id }` (AC-1, AC-2, AC-3).
    8. Catch the unique violation as well, and map it to `eval_case_exists`.
    9. No GitHub or git calls.
  - **`listForAgent(ws, agentId)`:** agent must exist (404) → `EvalCaseList` (AC-12, AC-78). **`get`**, **`update`** (AC-14), **`confirm`** (AC-17), **`delete`** (AC-21), **`createManual(ws, agentId, input)`** (AC-18).
  - **`validateInput`** for create and update: `parseUnifiedDiff(input.input_diff)` gives 0 files → 422 `invalid_diff` (AC-19). Any expectation whose `file` is not among the parsed paths → 422 `expectation_outside_diff` (AC-20). Recompute `input_files` from the parsed paths.
  - The service never re-reads the finding after creation (AC-26).
- Satisfies: AC-1–AC-8, AC-12, AC-14, AC-17–AC-21, AC-25, AC-26, AC-78, NFR-3, NFR-5.
- Skills (load only if needed): onion-architecture rules/ports-and-adapters.md.
- Existing tests to keep green: `server/test/runs-findings.it.test.ts`, `server/test/reviews.it.test.ts`.
- New tests (test-writer):
  - `server/test/eval-cases.test.ts` (unit, repository mocks): AC-4, AC-7, AC-8 unit, AC-19, AC-20, NFR-3 (0 LLM calls).
  - `server/test/eval-cases.it.test.ts`: AC-1, AC-2, AC-3 (replace `pr_files`, re-read; Mock GitHub/Git 0 calls), AC-5, AC-6, AC-8 it, AC-14, AC-17, AC-18, AC-21, AC-25, AC-26, NFR-5.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/eval/case-service.ts 2>&1 | tail -n 40`
- Done when: it typechecks and each error path throws the listed code. Behaviour is covered by tests (test-writer).

### S7: Run service and eval run executor
- Wave: W4 · Package: server · Depends on: S6
- Files: `server/src/modules/eval/run-service.ts`, `server/src/modules/eval/run-executor.ts` (new).
- Change:
  - **`EvalRunService.start(ws, agentId, input, log)`:**
    1. `agentsRepo.getById` → 404.
    2. `confirmed = repo.confirmedCases(ws, agentId)`. Empty → 409 `no_eval_cases` (AC-32).
    3. If `case_ids` is given, every id must be in `confirmed`, else 422 `unknown_case` (AC-33).
    4. More than 50 selected → 422 `too_many_cases` (AC-41).
    5. `await container.llm(agent.provider)`, catching `ConfigError` → 409 `provider_key_missing` (AC-34, C13).
    6. Build the config snapshot: provider, model, `agent.version`, system prompt, strategy, and `activeSkills(await agentsRepo.linkedSkills(id))` mapped to `{id, name, body}` (AC-27).
    7. Compute `scope = selected.length === confirmed.length ? 'full' : 'subset'` (AC-42), plus `prompt_hash` and `dataset_version`.
    8. `createRunWithSnapshots`. `RunInProgressError` → 409 `eval_run_in_progress` (AC-35).
    9. Fire `void executor.execute(runId, ws)` with a `.catch(→ failRun)`, not awaited (NFR-2).
    10. Return `{ id }` (202).
  - **Reads:**
    - `list(ws, agentId, days)` (AC-54); `get(ws, runId)` (AC-52).
    - `compare(ws, a, b)`: both must exist in the workspace (404), both `completed`, else 409 `eval_run_not_completed` (AC-60). Deltas are b − a; `pass_rate = passed / total`; `prompt_diff = lineDiff(a.config.system_prompt, b.config.system_prompt)`; provider/model change; skills added/removed/changed by id, with `changed` meaning a body differs; `same_dataset` (AC-57).
    - `reapStaleRuns()` → `repo.reapRunning()`.
  - **`EvalRunExecutor.execute(runId, ws)`:**
    1. Load the run and its pending results. Use **only** `config_snapshot` and `case_snapshot` (AC-28).
    2. `llm = await container.llm(snapshot.provider)`.
    3. For each result, in `ord` order:
       - `diff = parseUnifiedDiff(snapshot.input_diff)`.
       - If `container.tokenizer.count(diff.raw) > EVAL_MAX_DIFF_TOKENS` → error `diff_too_large`.
       - Otherwise call `reviewPullRequest({ systemPrompt, model, diff, llm, strategy, ...(skills.length ? { skills: skills.map(s => skillBlock(s.name, s.body)) } : {}) })`. No repoMap, callers, specs, prDescription, intent, task, sessionId or onEvent, and the code never reads `config.repoIntelEnabled`, `embeddingsEnabled` or `container.repoIntel` (AC-29, AC-30, NFR-12).
       - Map errors to codes: timeout → `llm_timeout`, structured/zod → `structured_output_invalid`, else `review_failed` (AC-36).
       - `scoreCase` with `review.findings` and `dropped.length`, then `saveCaseResult` with duration and `costUsd` (NFR-13).
    4. After the loop: `aggregateRun` → `completeRun`. An unexpected throw → `failRun` (NFR-13).
    5. Log only `{ runId, agentId, caseIndex, durationMs, outcome, counts }` (C14, NFR-7).
    6. No writes to `agent_runs`, `reviews`, `findings` or `run_traces`, and no GitHub (AC-31).
- Satisfies: AC-27–AC-36, AC-41, AC-42, AC-52, AC-54, AC-57, AC-60, AC-63, NFR-2, NFR-3, NFR-4, NFR-7, NFR-12, NFR-13.
- Skills (load only if needed): onion-architecture rules/ports-and-adapters.md; fastify-best-practices (fire-and-forget after reply).
- Existing tests to keep green: `server/test/reviews.it.test.ts`, `server/test/skills-in-run.it.test.ts`.
- New tests (test-writer):
  - `server/test/eval-run.test.ts` (unit): AC-29 captured messages (`INJECTION_GUARD` present, skill body outside `<untrusted>`, ungrounded findings land in `dropped`); AC-30 byte-identical prompts with the flags on/off and `MockRepoIntel` 0 calls; AC-33; AC-34; AC-36 (throw on call 2 of 3); AC-41; AC-60; NFR-7 (`SECRET_MARKER_123` absent from logs); NFR-12 (3 confirmed + 1 draft → 3 calls).
  - `server/test/eval-sensitivity.test.ts`: NFR-9, using `structuredFn` keyed by the system prompt.
  - `server/test/eval-runs.it.test.ts`: AC-27, AC-28 (slow mock), AC-31, AC-32, AC-35, AC-42, AC-52, AC-57, AC-63, NFR-2, NFR-13.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/eval/run-service.ts src/modules/eval/run-executor.ts 2>&1 | tail -n 40`
- Done when: it typechecks, `grep -n "repoIntel\|agent_runs\|runBus\|RunLogger" src/modules/eval/run-executor.ts` finds nothing, and the only LLM entry point is `reviewPullRequest`.

### S8: Dashboard, routes, registration, boot reaper, agent cascade, verify script
- Wave: W4 · Package: server · Depends on: S7
- Files: `server/src/modules/eval/dashboard-service.ts`, `routes.ts`, `public.ts` (new); `server/src/modules/index.ts` (modify); `server/src/app.ts` (modify `:81-86`); `server/src/modules/agents/repository.ts` (modify `:99-106`); `server/package.json` (modify scripts).
- Change:
  - **`EvalDashboardService.get(ws)`:**
    - `agentsWithCases` plus `fullCompletedRunsPerAgent(ws, 10)` give each agent's `last_run` (the latest full completed run) and `recall_series` (chronological; AC-69, AC-43).
    - `recentRuns(ws, 20)` newest first (AC-70).
    - `has_cases` (AC-71), `draft_count` (AC-78).
  - **`routes.ts`:** default Fastify plugin with `withTypeProvider<ZodTypeProvider>()`. Each handler calls `getContext` → service.

    | Method | Path | Schema / response | Status |
    |--------|------|-------------------|--------|
    | POST | `/findings/:id/eval-case` | → `EvalCase` | 201 |
    | GET | `/agents/:id/eval-cases` | → `EvalCaseList` | |
    | POST | `/agents/:id/eval-cases` | body `EvalCaseInput` → `EvalCase` | 201 |
    | GET | `/eval-cases/:id` | | |
    | PUT | `/eval-cases/:id` | body `EvalCaseInput` | |
    | DELETE | `/eval-cases/:id` | → `{ ok: true }` | |
    | POST | `/eval-cases/:id/confirm` | | |
    | POST | `/agents/:id/eval-runs` | body `CreateEvalRunInput` (default `{}`) → `{ id }` | 202 |
    | GET | `/agents/:id/eval-runs` | querystring `EvalRunsQuery` → `EvalRunList` | |
    | GET | `/eval-runs/compare` | querystring `EvalCompareQuery` → `EvalCompare` | |
    | GET | `/eval-runs/:id` | → `EvalRunDetail` | |
    | GET | `/eval/dashboard` | → `EvalDashboard` | |

    - Register `/eval-runs/compare` **before** `/eval-runs/:id`.
    - POST `/agents/:id/eval-runs` gets `config: { rateLimit: { ...EVAL_RUN_RATE_LIMIT, keyGenerator: async (req) => (await app.container.auth.currentWorkspace(req)).id } }` (AC-40, REC7).
  - **`public.ts`:** `export { EvalRunService } from './run-service.js'`.
  - **`modules/index.ts`:** `import evalModule from './eval/routes.js'` and add `eval: evalModule`.
  - **`app.ts`:** right after the review reaper, add a second try/catch: `const reaped = await new EvalRunService(container).reapStaleRuns()`, log the count, warn non-fatally on error (AC-37, C12).
  - **`AgentsRepository.deleteById`:** wrap in `this.db.transaction`: delete `eval_cases` where `workspace_id = ws AND owner_kind = 'agent' AND owner_id = id`, then delete the agent. Runs and results cascade by FK (AC-76, REC4). Return the same boolean.
  - **`package.json`:** `"verify:l06": "vitest run --exclude '**/*.it.test.ts' test/eval-"`. This runs every hermetic `server/test/eval-*.test.ts` file (AC-75). Until test-writer adds those files it exits non-zero ("no test files"), which is expected.
- Satisfies: AC-37, AC-40, AC-43, AC-69, AC-70, AC-71, AC-75, AC-76, AC-78, NFR-1, NFR-5, plus the HTTP surface for all server ACs.
- Skills (load only if needed): fastify-best-practices (route schemas, rate-limit per route); onion-architecture.
- Existing tests to keep green: `server/test/routes-smoke.test.ts` (boot with lazy DB: the reaper must stay non-fatal), `server/test/agents-versions.it.test.ts`, `server/test/agent-skills-links.it.test.ts`, `server/test/integration.it.test.ts`.
- New tests (test-writer):
  - `server/test/eval-routes.test.ts` (unit inject): AC-15 422 shapes with no repository update, AC-19, AC-33, AC-40 (11th → 429, app built with non-test nodeEnv, F2), NFR-6.
  - `server/test/eval-dashboard.it.test.ts`: AC-69, AC-70 (25 → 20), AC-78 `draft_count`, NFR-1 timing (soft).
  - `server/test/eval-reaper.it.test.ts` (AC-37); `server/test/eval-agent-delete.it.test.ts` (AC-76); NFR-5 second-workspace 404 per route.
  - `server/test/eval-verify.test.ts`: the AC-75 end-to-end hermetic flow (fixture finding → case via service with mocked repos, snapshot, mock run, scoring, compare, sensitivity) and the deliberately broken scorer fixture.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/modules/eval/routes.ts src/modules/agents/repository.ts src/app.ts 2>&1 | tail -n 40` (no `--exclude`, because a `repository.ts` changed)
- Done when: it typechecks, routes-smoke stays green, `grep -n "eval" src/modules/index.ts` shows the registration, and the `verify:l06` script exists.

### S9: Client data layer (API hooks, keys, Escape helper)
- Wave: W3 · Package: client · Depends on: W1
- Files: `client/src/lib/hooks/keys.ts` (modify), `client/src/lib/hooks/eval.ts` (create), `client/src/lib/use-escape-close.ts` (create).
- Change:
  - **`keys.ts`:** `export const evalKeys = { all: ['eval'] as const, dashboard: () => ['eval','dashboard'] as const, cases: (agentId) => ['eval','cases',agentId] as const, case: (id) => ['eval','case',id] as const, runs: (agentId, days) => ['eval','runs',agentId,days] as const, runsAll: (agentId) => ['eval','runs',agentId] as const, run: (id) => ['eval','run',id] as const, compare: (a,b) => ['eval','compare',a,b] as const }`.
  - **`eval.ts`:** every query sets `retry: false` (AC-72). Every hook calls `api.*` with types from `@devdigest/shared`.
    - `useEvalDashboard()`, `useEvalCases(agentId)`;
    - `useEvalRuns(agentId, days)` with `refetchInterval: (q) => q.state.data?.runs.some(r => r.status === 'running') ? 2000 : false` (AC-38, EC-34);
    - `useEvalRun(id)`, `useEvalCompare(a, b)` (enabled only when both are set);
    - mutations: `useCreateEvalCaseFromFinding()` (invalidate `evalKeys.all`), `useCreateEvalCase(agentId)`, `useUpdateEvalCase()`, `useConfirmEvalCase()`, `useDeleteEvalCase()`, `useStartEvalRun(agentId)` (body `{ case_ids? }`; invalidate `runsAll(agentId)`, `cases`, `dashboard`).
    - `export function conflictDetails(e: unknown): EvalCaseConflictDetails | null` (parses `ApiError.details` with the shared schema).
  - **`use-escape-close.ts`:** `useEscapeClose(onClose: () => void, enabled = true)`. It adds a document `keydown` listener for `Escape` that calls `onClose`, and on unmount restores focus to the element that was `document.activeElement` when it mounted (NFR-10, C17).
- Satisfies: AC-38, AC-72, NFR-10 (base), the data for every UI AC.
- Skills (load only if needed): react-architecture §6; next-best-practices (`"use client"`).
- Existing tests to keep green: `client/src/lib/hooks/*.test.tsx`.
- New tests (test-writer): `client/src/lib/hooks/eval.test.tsx`: `retry: false`, the invalidation set, the refetch interval only while running (AC-72, AC-38).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/lib/hooks/eval.ts src/lib/hooks/keys.ts src/lib/use-escape-close.ts 2>&1 | tail -n 40`
- Done when: it typechecks and existing hook tests pass.

### S10: Shared eval UI pieces, nav item, i18n base
- Wave: W3 · Package: client · Depends on: S9
- Files: `client/src/components/eval/` (create): `helpers.ts`, `MetricTiles/`, `RunStatus/`, `CostCell/`, `ConfirmDialog/`, `CaseRow/`, `RunProgress/` (each folder `<Name>.tsx` + `index.ts` + `styles.ts` as needed); `client/src/vendor/ui/nav.ts` (modify); `client/messages/en/eval.json` (modify).
- Change:
  - **`helpers.ts`** (pure, React-free):
    - `fullCompleted(runs)`: filter `completed && full`, sorted newest first (AC-43).
    - `tileDeltas(runs)`: latest vs previous, in points `Math.round((b-a)*100)`, with no delta when there is only one run (AC-53).
    - `regressions(runs)`: the latest two full completed runs with the same `dataset_version`, listing each metric with a drop ≥ 0.01 → `{metric, points, agentVersion}` (AC-61).
    - `caseState(c)`: `draft` / `never_run` / `passed` / `failed` (AC-12).
    - `failureText(reason)` produces i18n keys plus params (AC-77).
    - `pct(n)`; `short(hash)` = first 7 characters (AC-66); `preselectCompare(runs)` returns the two newest full completed ids, or [] (AC-79); `withinWindow(runs, days)`.
  - **`MetricTiles`:** 4 `MetricCard`s (recall, precision, citation, passed/total), each with a visible text value and an `aria-label` (NFR-10). Signed delta "▲ 4pt" / "▼ 2pt".
  - **`RunStatus`:** a text label plus an icon for running/completed/failed and pass/fail/error (NFR-10).
  - **`CostCell`:** `formatCost`, or for null renders `<span aria-label="cost unknown">—</span>` (AC-67, NFR-14, C20).
  - **`ConfirmDialog`:** kit `Modal` + `useEscapeClose`, with the name in the body and Cancel/Confirm buttons. Confirm calls `onConfirm` once (AC-80, NFR-10).
  - **`CaseRow`:** name, kind, state label, "expected N findings, got M", the first expectation's `severity · category` or `empty []`, the inline failure reason, and Run/Edit/Delete buttons with a `disabled` prop (AC-12, AC-39, AC-77). All strings are text nodes (C19).
  - **`RunProgress`:** "3 / 20" (AC-38).
  - **`nav.ts`:** add `{ key: "eval", label: "Eval Dashboard", icon: "BarChart", href: "/eval" }` to SKILLS LAB after `conventions`. `activeKeyFor` already maps `/eval` (`helpers.ts:35`), so it needs no edit (AC-68).
  - **`eval.json`:** add the keys every component in S10, S11 and S9 needs: states, the "N drafts awaiting confirmation" plural, failure reasons, cost unknown, delete-confirm text, error/Retry, empty state, the `fromFinding.*` strings ("Turn into eval case", "Accept or dismiss first", "Saved as eval case", "Saved as draft: confirm it in the agent's Evals tab", "Already an eval case", link labels). Don't rename existing keys.
- Satisfies: AC-12, AC-38, AC-39, AC-43, AC-53, AC-61, AC-66, AC-67, AC-68, AC-77, AC-79, AC-80, NFR-4, NFR-10, NFR-14.
- Skills (load only if needed): react-architecture §4, §5, §8; react-best-practices.
- Existing tests to keep green: `client/src/vendor/ui/nav.test.ts`, `client/src/lib/format.test.ts`.
- New tests (test-writer):
  - `client/src/components/eval/helpers.test.ts`: AC-43, AC-53 (0.78 → 0.82 = "▲ 4pt"), AC-61 (0.93 → 0.91 banner; dataset change and 0.005 → none), AC-79, AC-77.
  - `CostCell.test.tsx`: AC-67, NFR-14 (0.0000001 and 0.23 match `formatCost`).
  - `ConfirmDialog.test.tsx`: AC-80, Escape and focus return (NFR-10).
  - `CaseRow.test.tsx`: AC-12, AC-77, NFR-4 (`<img onerror>` name rendered literally).
  - `nav.test.ts`: add an AC-68 case.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/components/eval/helpers.ts src/vendor/ui/nav.ts 2>&1 | tail -n 40`
- Done when: it typechecks, `nav.test.ts` stays green, and no eval component uses `Markdown` or `dangerouslySetInnerHTML`.

### S11: FindingCard "Turn into eval case"
- Wave: W3 · Package: client · Depends on: S9, S10
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx` (modify `:91-112`), `.../FindingCard/_components/EvalCaseAction/{EvalCaseAction.tsx,index.ts}` (create).
- Change:
  - `EvalCaseAction({ finding })` uses `useCreateEvalCaseFromFinding`.
  - Untriaged finding: the button is `disabled`, with the visible hint "Accept or dismiss first" (AC-10).
  - On success: inline text, "Saved as eval case" (accepted) or "Saved as draft: confirm it in the agent's Evals tab" (dismissed), plus a `next/link` to `/agents/${data.owner_id}?tab=evals` (AC-9).
  - On 409 `eval_case_exists`: "Already an eval case" with a link to `/agents/${details.agent_id}?tab=evals&case=${details.case_id}` (AC-11).
  - Other errors: inline error text.
  - No modal, so FindingsPanel is untouched (F7, EC-24).
  - Rendered in the existing actions row, after Dismiss. FindingCard's props are unchanged.
- Satisfies: AC-9, AC-10, AC-11, NFR-4.
- Skills (load only if needed): react-architecture §4.
- Existing tests to keep green: `FindingCard/FindingCard.test.tsx`, `FindingsPanel/FindingsPanel.test.tsx`, `ReviewRunAccordion` tests. These may now need `@/lib/hooks/eval` mocked or a QueryClient wrapper. If they break only because no QueryClient is present, escalate rather than editing the tests.
- New tests (test-writer):
  - `EvalCaseAction.test.tsx`: AC-9 (both texts, href, no `role="dialog"`), AC-10, AC-11.
  - e2e flow `e2e/specs/NN-eval.flow.json`: sidebar item opens `/eval` with the empty state (AC-68, AC-71), and the PR #482 FindingCard button is present without a click (AC-10).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx" 2>&1 | tail -n 40`
- Done when: it typechecks and the existing FindingCard/FindingsPanel tests pass.

### S12: Agent Editor Evals tab
- Wave: W5 · Package: client · Depends on: W3
- Files: `client/src/app/agents/[id]/_components/AgentEditor/constants.ts` (modify), `AgentEditor.tsx` (modify), `AgentEditorView/AgentEditorView.tsx` (modify `:15`), `AgentEditor/_components/EvalsTab/{EvalsTab.tsx,useEvalsTab.ts,index.ts,styles.ts}` (create), `client/messages/en/eval.json` (append only).
- Change:
  - Add `{ key: "evals", labelKey: "editor.tabs.evals", icon: "FlaskConical" }` to `TABS` (the i18n key exists, `agents.json:50`) and `"evals"` to `VALID_TABS`. AgentEditor renders `<EvalsTab agent={agent} />`.
  - **EvalsTab:**
    - header with case count and "N drafts awaiting confirmation" (AC-78);
    - `MetricTiles` from `useEvalRuns(agent.id, 90)` (AC-53);
    - `RunProgress` while running (AC-38);
    - "Run all evals", "New case" and "View full dashboard" (`router.push('/eval/'+id)`, AC-73);
    - `CaseRow` list (AC-12, AC-77); Run per case → `useStartEvalRun` with `case_ids:[id]`;
    - every run button `disabled` while a run is running (AC-39);
    - Delete → `ConfirmDialog` → `useDeleteEvalCase` (AC-80);
    - Edit/New/`?case=` opens `EvalCaseEditor` (S13);
    - error state with Retry, no auto retry (AC-72);
    - drafts get a Confirm action (AC-17).
  - Orchestration lives in `useEvalsTab`.
- Satisfies: AC-12, AC-17, AC-38, AC-39, AC-53, AC-72, AC-73, AC-77, AC-78, AC-80.
- Skills (load only if needed): react-architecture §5, §6.
- Existing tests to keep green: `AgentEditor/AgentEditor.test.tsx`, `SkillsTab.test.tsx`, `ContextTab.test.tsx`.
- New tests (test-writer): `EvalsTab.test.tsx`: AC-12 (four states, `empty []`, "expected 1 finding, got 0"), AC-38 "3 / 20", AC-39, AC-53, AC-72, AC-73, AC-77, AC-78, AC-80.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx" "src/app/agents/[id]/_components/AgentEditorView/AgentEditorView.tsx" 2>&1 | tail -n 40`
- Done when: `?tab=evals` renders the tab and existing AgentEditor tests pass.

### S13: Eval case editor modal
- Wave: W5 · Package: client · Depends on: S12
- Files: `client/src/components/eval/EvalCaseEditor/{EvalCaseEditor.tsx,useEvalCaseEditor.ts,helpers.ts,index.ts,styles.ts}` (create), `client/messages/en/eval.json` (append only).
- Change:
  - Kit `Modal` + `useEscapeClose`, with padded body and flex footer (C17).
  - Fields:
    - name;
    - kind selector `must_find` / `must_not_flag`;
    - input tabs: Diff (`<pre>` text), Files (`case.input_files`), PR meta (repo, PR number, title, head SHA);
    - expected-output JSON `Textarea` (AC-13).
  - **Validation (`helpers.validateExpectations(text)`):** `JSON.parse`, then `z.array(EvalExpectation).max(50)` → `{ ok, error }`. On an error, show it in place of the "valid JSON" badge and disable Save (AC-16).
  - **Buttons and controls:**
    - "Finding skeleton" appends `{file:"",start_line:1,end_line:1,severity:"WARNING",category:"bug",title:""}` (AC-23).
    - Last-result banner: passed / failed / error / never run / draft (AC-13).
    - "source finding deleted" note when `source_finding_id` is null and `input_meta` is set (AC-25).
    - "Run on save" `Toggle` wrapped in a `<label>` (NFR-10). After a successful save with the toggle on → `useStartEvalRun` with `{ case_ids: [id] }` (AC-22).
    - "Run case" button.
  - Closing with unsaved edits → `window.confirm` (follows `SkillCard.tsx:34`); Cancel keeps the modal open (AC-24).
  - Save calls create or update.
- Satisfies: AC-13, AC-16, AC-18, AC-22, AC-23, AC-24, AC-25, NFR-4, NFR-10.
- Skills (load only if needed): react-architecture §5; zod (client-side parse).
- Existing tests to keep green: none.
- New tests (test-writer): `EvalCaseEditor.test.tsx`: AC-13 tabs and banners, AC-16, AC-22, AC-23, AC-24, AC-25, Escape and focus return, Toggle name (NFR-10). `helpers.test.ts`.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/components/eval/EvalCaseEditor/EvalCaseEditor.tsx 2>&1 | tail -n 40`
- Done when: it typechecks and the editor opens from EvalsTab.

### S14: `/eval` Eval Dashboard
- Wave: W6 · Package: client · Depends on: W5
- Files: `client/src/app/eval/page.tsx` (create, thin), `client/src/app/eval/_components/EvalDashboardView/{EvalDashboardView.tsx,index.ts,styles.ts}` (create), `client/messages/en/eval.json` (append only).
- Change:
  - Agent rows: name, model, last full run (agent version, date, passed/total), recall `Sparkline` with a text value and `aria-label` (AC-69, NFR-10), recall/precision/citation, drafts text (AC-78). A row click → `router.push('/eval/'+id)` (AC-73).
  - Recent runs table (≤20): agent, ran at, version, `RunStatus`, scope, metrics, pass (AC-70).
  - Empty state when `!has_cases`, with a link to `/agents` (AC-71).
  - Error + Retry (AC-72).
- Satisfies: AC-69, AC-70, AC-71, AC-72, AC-73, AC-78, NFR-10.
- Skills (load only if needed): next-best-practices (App Router page), react-architecture §10.
- Existing tests to keep green: none.
- New tests (test-writer): `EvalDashboardView.test.tsx`: AC-69, AC-70 ("failed"), AC-71, AC-72, AC-73, AC-78.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/app/eval/_components/EvalDashboardView/EvalDashboardView.tsx 2>&1 | tail -n 40`
- Done when: `/eval` renders.

### S15: `/eval/[agentId]` per-agent page and Compare modal
- Wave: W6 · Package: client · Depends on: S14
- Files: `client/src/app/eval/[agentId]/page.tsx` (create, thin), `client/src/app/eval/[agentId]/_components/{AgentEvalView,RunsTable,RunDetail,CompareModal}/…` (create; orchestration in `AgentEvalView/useAgentEval.ts`), `client/messages/en/eval.json` (append only).
- Change:
  - Agent picker (`useAgents`), with change → `router.push('/eval/'+id)` (AC-62).
  - Window select 7/30/90, default 30 (AC-54).
  - `MetricTiles` (AC-53); regression banner via `regressions()`, e.g. "Precision dipped 2pts on v7" (AC-61).
  - `LineChart` of recall/precision/citation over the full completed runs in the window, chronological (AC-55).
  - **RunsTable:** ran at, agent version, scope, status, recall, precision, citation, invalid citations, pass, `CostCell` (AC-54, AC-67).
    - Each completed row has a `Checkbox` with `label` (NFR-10); running rows have none (AC-56).
    - A focusable expand button reveals model, provider, `short(prompt_hash)`, `short(dataset_version)` (AC-66).
    - Row click opens `RunDetail` (per-case results via `useEvalRun`, AC-52).
    - Preselect via `preselectCompare` (AC-79).
    - Compare is enabled only with exactly 2 selected (AC-56).
  - **CompareModal:** `useEvalCompare`; "78% → 82%" and "+4pt" for each metric including invalid citations, pass rate and cost; prompt diff lines prefixed with `+`/`−`/space as text, plus colour (AC-58); model/provider and skill changes (AC-57); the `same_dataset:false` warning "Different case sets: deltas are not like-for-like" (AC-59). Escape and focus return (NFR-10). Read-only, no Promote (NG-1).
  - "Run eval" is disabled while running (AC-39), with progress (AC-38). Error + Retry (AC-72).
- Satisfies: AC-38, AC-39, AC-52–AC-59, AC-61, AC-62, AC-66, AC-67, AC-72, AC-79, NFR-4, NFR-10.
- Skills (load only if needed): react-architecture §4, §5; next-best-practices.
- Existing tests to keep green: none.
- New tests (test-writer): `AgentEvalView.test.tsx` (AC-54, AC-55, AC-56, AC-61, AC-62, AC-79, AC-38, AC-39, AC-72), `RunsTable.test.tsx` (AC-66, AC-67), `RunDetail.test.tsx` (AC-52), `CompareModal.test.tsx` (AC-58, AC-59, Escape).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/eval/[agentId]/_components/AgentEvalView/AgentEvalView.tsx" 2>&1 | tail -n 40`
- Done when: `/eval/<id>` renders and Compare opens with two selected runs.

## Requirements coverage
| Requirement | Step(s) | Test (owner) |
|-------------|---------|--------------|
| AC-1–AC-8 | S6, S8 | eval-cases.test.ts / eval-cases.it.test.ts (test-writer) |
| AC-9–AC-11 | S11 | EvalCaseAction.test.tsx; e2e flow for AC-10 (test-writer) |
| AC-12 | S10, S12 | CaseRow / EvalsTab tests (test-writer) |
| AC-13, AC-16, AC-22–AC-24 | S13 | EvalCaseEditor.test.tsx (test-writer) |
| AC-14, AC-17, AC-18, AC-21, AC-26 | S5, S6, S8 | eval-cases.it.test.ts (test-writer) |
| AC-15, AC-19, AC-20 | S1, S6, S8 | eval-routes.test.ts / eval-cases.test.ts (test-writer) |
| AC-25 | S2, S6, S13 | it + editor unit (test-writer) |
| AC-27–AC-36 | S2, S3, S5, S7 | eval-run.test.ts / eval-runs.it.test.ts (test-writer) |
| AC-37 | S5, S8 | eval-reaper.it.test.ts (test-writer) |
| AC-38, AC-39 | S9, S10, S12, S15 | EvalsTab / AgentEvalView (test-writer) |
| AC-40 | S8 | eval-routes.test.ts (test-writer) |
| AC-41, AC-42 | S7 | eval-run.test.ts / it (test-writer) |
| AC-43 | S5, S8, S10 | helpers.test.ts (test-writer) |
| AC-44–AC-51 | S4 | eval-scoring.test.ts (test-writer) |
| AC-52 | S7, S15 | it + RunDetail.test.tsx (test-writer) |
| AC-53 | S10, S12, S15 | helpers.test.ts (test-writer) |
| AC-54–AC-59, AC-62, AC-79 | S7, S10, S15 | eval-runs.it + AgentEvalView / CompareModal (test-writer) |
| AC-60 | S7 | eval-run.test.ts (test-writer) |
| AC-61 | S10, S15 | helpers.test.ts (test-writer) |
| AC-63–AC-65 | S4, S7 | eval-hashing.test.ts / it (test-writer) |
| AC-66, AC-67 | S10, S15 | RunsTable / CostCell tests (test-writer) |
| AC-68 | S10 | nav.test.ts + e2e (test-writer) |
| AC-69–AC-73 | S8, S14, S12 | dashboard it + EvalDashboardView (test-writer) |
| AC-74 | S1 | shared-parity.test.ts (test-writer) |
| AC-75 | S8 | eval-verify.test.ts via `pnpm verify:l06` (test-writer) |
| AC-76 | S2, S8 | eval-agent-delete.it.test.ts (test-writer) |
| AC-77 | S4, S10 | eval-scoring + CaseRow tests (test-writer) |
| AC-78 | S5, S8, S10, S12, S14 | dashboard it + EvalsTab / Dashboard (test-writer) |
| AC-80 | S10, S12 | ConfirmDialog / EvalsTab (test-writer) |
| NFR-1 | S2, S5 | timing it, soft (test-writer) |
| NFR-2 | S7 | eval-runs.it (test-writer) |
| NFR-3 | S4, S6, S7 | unit with `calls === 0` (test-writer) |
| NFR-4 | S7, S10, S11, S13 | eval-run.test (guard) + component literal-render (test-writer) |
| NFR-5 | S5, S6, S8 | per-route 404 it (test-writer) |
| NFR-6 | S1, S8 | eval-routes.test.ts (test-writer) |
| NFR-7 | S7 | eval-run.test.ts log marker (test-writer) |
| NFR-8 | S4 | eval-scoring.test.ts (test-writer) |
| NFR-9 | S3, S4, S7 | eval-sensitivity.test.ts (test-writer) |
| NFR-10 | S9, S10, S13, S15 | RTL role/name + Escape tests (test-writer) |
| NFR-11 | S2 | eval-migration.it.test.ts (test-writer) |
| NFR-12, NFR-13 | S5, S7 | eval-run.test / it (test-writer) |
| NFR-14 | S10 | CostCell.test.tsx (test-writer) |

## Final verification
- server:
  - `cd server && pnpm typecheck 2>&1 | tail -n 30`
  - `pnpm exec vitest run --exclude '**/*.it.test.ts' 2>&1 | tail -n 40`
  - `pnpm exec vitest run .it.test 2>&1 | tail -n 40` (DB code changed; needs Docker)
  - `pnpm verify:l06 2>&1 | tail -n 40` (expected to fail until test-writer adds `test/eval-*.test.ts`)
- client:
  - `cd client && pnpm typecheck 2>&1 | tail -n 30`
  - `pnpm test 2>&1 | tail -n 40`
- parity: `diff -r server/src/vendor/shared client/src/vendor/shared | head -n 5` prints nothing.
- reviewer-core is untouched. Confirm with `git diff --stat -- reviewer-core` (empty).

## Execution handoff
- multi-agent: the main thread runs `/execute-plan docs/plans/PLAN-03-user-evals.md`.
  1. One `implementer` per wave (plan path + wave ID), in this order: W1 → (W2 ∥ W3) → (W4 ∥ W5) → W6. W4 may also overlap W6, because the file sets are disjoint.
  2. Gate 1: `architecture-reviewer` with *Notes for reviewers* ∥ `plan-verifier` in completeness mode.
  3. Fix rounds.
  4. Gate 2: `plan-verifier` in final mode, `tests: pending`.
  5. `/security-review` (required, see below).
  6. `doc-writer`. It should also record the byte-parity supersede note for the server insights "Vendored shared contracts…" entry, add the `eval` module row to `server/CLAUDE.md`, and add the `/eval` routes to `client/CLAUDE.md`.

  Afterwards the user runs `test-writer` by hand on the *New tests* lines, naming hermetic server eval tests `server/test/eval-*.test.ts` so that `verify:l06` picks them up, then re-runs Gate 2 without `tests: pending`.

## Risks / open questions
- **F1, token budget invented:** `EVAL_MAX_DIFF_TOKENS = 100_000` is a plan-level choice, because the spec assumes a budget that doesn't exist. If the user wants a different value, or a per-model value, it is a one-constant change.
- **drizzle-kit interactive prompts:** if either generate pass still prompts (for example a rename question), the implementer must stop (see Escalate if). The fallback is `drizzle-kit generate --custom` with hand-written SQL plus a regenerated snapshot, which needs approval.
- **Rate limit untestable in the default test app (F2):** test-writer must build the app with a non-`test` nodeEnv for AC-40. The async `keyGenerator` relies on `@fastify/rate-limit` v11 support for async key generators. If it doesn't support them, ask `researcher`; the fallback is IP keying, which is equivalent under `LocalNoAuthProvider`.
- **Fire-and-forget execution:** this follows the reviews pattern (route returns before `executeRuns`). Whether reviews dispatch through `container.jobs` was not verified. The implementer should mirror whatever `ReviewService` does for `executeRuns` and must not add a new job system.
- **Existing client tests and the new hook:** FindingCard/FindingsPanel tests may render without a `QueryClientProvider`. Adding `EvalCaseAction`, which calls `useMutation`, could break them. If so, escalate; don't silently restructure.
- **AC-75 before tests exist:** `verify:l06` exits non-zero until test-writer runs. Gate 2 with `tests: pending` should treat this as expected.
- **Route path:** the caller's note (`/eval/agents/[agentId]`) conflicts with the spec. The plan uses the spec's `/eval/[agentId]`.
- **Snapshot size:** 50 cases × up to 1 MB diffs per run are stored in `eval_run_results.case_snapshot`. This is acceptable for a local tool, but the NFR-2 500 ms target may be at risk with very large diffs. NFR-2 is measured with typical fixtures.

## Escalate if
- `pnpm db:generate` asks any interactive question, or emits a bare `NOT NULL` without a default on `eval_cases`, or emits anything that touches tables other than `eval_cases`/`eval_runs`/`eval_run_results`.
- Making the client and server shared trees byte-identical breaks client or server typecheck in code outside `vendor/shared`.
- Any step would need to edit `reviewer-core/**`, `INJECTION_GUARD`, grounding, or wrap skill bodies as untrusted.
- An existing test fails for a reason other than the planned changes, or keeping it green would need a test edit (the implementer writes or edits no tests).
- `resolveSkills` output (block text, order, log lines) would change after the S3 extraction.
- A wave needs a file owned by another wave (see the *Waves* table), especially `client/src/components/eval/**` from W5/W6 or `eval.json` outside W3/W5/W6.
- The eval executor would have to write `agent_runs`, `reviews`, `findings` or `run_traces`, or read repo-intel or project context, to work.

## Notes for reviewers
- **New HTTP surface:** 12 routes (S8), all of which must scope by workspace (NFR-5, a broken-access-control hot spot). The conversion route reads across modules via `container.reviewRepo.findingContext`.
- **Untrusted input:**
  - Frozen PR diffs (repo content, can contain secrets or prompt-like text, EC-23/EC-27) go into the LLM only via `reviewPullRequest` (`INJECTION_GUARD` plus grounding).
  - Finding titles/rationale copied into expectations are LLM-written.
  - User-edited expectation JSON and diffs are validated by Zod with the NFR-6 bounds and the `invalid_diff`/`expectation_outside_diff` checks.
  - Model output is grounded and scored, never executed or rendered as HTML.
  - Check that no eval log line includes diff, prompt, expectation or model text (NFR-7), and that client eval views never use `Markdown`/`dangerouslySetInnerHTML` (NFR-4).
- **Skill bodies** are deliberately not wrapped as untrusted (AC-29, C9). The reviewer should confirm this is intentional, not a regression.
- **SQL:** window functions and `DISTINCT ON` in `eval/repository.ts` must use bound parameters only. The partial unique index enforces AC-35.
- **Secrets:** the provider key is checked via `container.llm()` presence only, and its value is never returned or logged (AC-34).
- **Cost/abuse:** POST eval-runs is rate-limited (10/min/workspace) and capped at 50 cases. Runs are sequential.
- **Cross-aggregate write:** `AgentsRepository.deleteById` now deletes `eval_cases` in a transaction (REC4). This is an architecture boundary decision for `architecture-reviewer`.
- **Cross-module imports:** eval → `reviews/skills.ts`, `reviews/diff-loader.ts`, and `app.ts` → `eval/public.ts`.
- **Contract removals:** old eval shapes are deleted from `knowledge.ts`/`eval-ci.ts`, and the whole client `vendor/shared` tree is overwritten from the server.
- security-review: yes
