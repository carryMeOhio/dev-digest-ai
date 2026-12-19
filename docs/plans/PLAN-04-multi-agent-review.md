# Development Plan: Multi-Agent Review
**Goal:** Let a reviewer pick 2–10 agents for a PR, see a time and cost estimate, run them in parallel under one saved multi-run with a concurrency cap and per-agent failure isolation, and compare the results in Columns or Tabs with deterministic "Where agents disagree" groups. The existing Run Trace drawer, FindingCard and triage actions are reused. · **Packages:** server (incl. `server/src/vendor/shared`), client (incl. `client/src/vendor/shared`), e2e; reviewer-core and mcp read-only · **Spec:** docs/specs/SPEC-04-multi-agent-review.md (Status: approved) · **Plan file:** docs/plans/PLAN-04-multi-agent-review.md · **Execution mode:** multi-agent · **Status:** READY

## Requirements review
- **Requirements:** AC-1…AC-102 and NFR-1…NFR-12, exactly as written in the spec. IDs are used unchanged.
- **Clarified (user, 2026-12-19):**
  - Execution mode → **multi-agent** (`/execute-plan`).
  - Migration → **generate `0018` and test it only through testcontainers (`*.it.test.ts`). Never run `pnpm db:migrate` against the shared dev Postgres** during this plan. Coordinate with the feature-b worktree before applying it.
  - `POST /pulls/:id/review` with `{all:true}` → **stays sequential**, with no `queued` status (AC-7 read literally; MCP `run_agent` unchanged).
  - Spec Q-1…Q-12 defaults and NG-12 (drawer reused as-is) are settled and not re-opened.
  - REC1–REC6 applied; REC7 (MCP `queued` wording) stays out of the plan and is recorded as a risk.
  - REC8–REC10 (extra nullable columns, cancel-safe `completeAgentRun`, `ran_at` on queued start) → **approved by the user (2026-12-19)**.
- **Feasibility findings (spec vs code):**
  - **F1 — `queued` is new everywhere.** In-flight logic only looks for `'running'`: `run.repo.ts:28` (active runs), `:120` (cancel), `:131` (reaper). Also `RunHistory.tsx:25,212` (no badge; delete button shown). The client live status is server-sourced (`client/src/lib/hooks/reviews.ts:26-38`, `usePrDetailData.ts:25`), so changing the repository is enough there. → S4, S13.
  - **F2 — cancelling a queued run.** `ReviewService.cancelRun` calls `runBus.complete(runId)` straight after the DB update (`server/src/modules/reviews/service.ts:86-91`), and `RunBus.complete` **deletes the cancel flag** (`server/src/platform/sse.ts:72-76`). The executor therefore can't use `isCancelled` for queued jobs. It must use a guarded `UPDATE … SET status='running' WHERE status='queued' RETURNING`; zero rows means skip. → S4, S5.
  - **F3 — cancelling a running run gets overwritten today.** For the same reason, a running run's `checkCancelled` never fires after cancel. Its `completeAgentRun` later overwrites `cancelled` with `done`/`failed`, which would break AC-17 for running columns. → REC9 (S4).
  - **F4 — the executor runs agents one after another** (`run-executor.ts:135`). `p-queue` is already a server dependency (`server/package.json:38`, pattern at `server/src/platform/jobs.ts:1`), so no new package is needed. → S5.
  - **F5 — request order and wall clock can't be derived from the existing columns.** All `agent_runs` inserted in one transaction get the same `defaultNow()`, and `duration_ms` is measured from the agent's own start (`run-executor.ts:178`), not from the multi-run's creation. → REC8 (S2).
  - **F6 — contract gaps.** `AgentColumn.agent_id` is a required string (`observability.ts:37`), but AC-24 needs it nullable. Its findings are a subset type, but Tabs/FindingCard and the drawer need `FindingRecord` (`review-api.ts:23-27`; `RunTraceDrawer.tsx:25`). `git grep` finds no consumer of `MultiAgentRun`, `AgentColumn`, `Conflict`, `ConflictTake` or `AgentColumnFinding` outside `vendor/shared`, so they can be reshaped freely. → S1.
  - **F7 — the drawer has one route-level import.** `RunTraceDrawer/_components/FindingsSection/FindingsSection.tsx:9` imports `formatFindingLocation` from `client/src/app/repos/[repoId]/pulls/helpers.ts:45`. It moves to `client/src/lib/format.ts`, and `pulls/helpers.ts` re-exports it. FindingCard and EvalCaseAction import only `@/lib`, `@devdigest/ui` and their own folder. → S11.
  - **F8 — the 409 path already works end to end.** `AppError` carries `details` (`server/src/platform/errors.ts:7-16`) and `ApiError.details` reaches the client (`client/src/lib/api.ts:8-17,47-58`). The precedent is `conflictDetails` in `client/src/lib/hooks/eval.ts:122`.
  - **F9 — rate limiting is off in tests.** `@fastify/rate-limit` is only registered when `nodeEnv !== 'test'` (`server/src/app.ts:118-119`), so the AC-5 test must build the app with a non-test `nodeEnv` (same as PLAN-03 F2).
  - **F10 — the kit `Dropdown` can't host checkboxes.** Its items are click-to-act (`RunReviewDropdown.tsx:54-82`), so the picker needs its own popover. Kit `Checkbox` is a `button role="checkbox"` and needs `label` for an accessible name (`client/insights.md`, "Kit Checkbox is a button…").
  - **F11 — existing copy is wrong.** `client/messages/en/runs.json:133` says "fan-out via p-queue", which is replaced. The `page.*` keys there are scaffolds; check each one's meaning against the designs (`client/insights.md`, "A scaffolded i18n namespace's prefix…"). `shell.json:26` already has `nav.multi-agent`, and `activeKeyFor` already maps `/multi-agent` (`client/src/components/app-shell/helpers.ts:28`).
  - **F12 — `useRunEvents` merges all streams.** Events from several run ids arrive in one array, but each `RunEvent` carries `runId` (`trace.ts:21-28`), so per-column latest messages can be filtered client-side.
- **Assumptions:**
  - `multi_agent_runs` is empty in every DB: nothing writes it (`server/insights.md`, "multi_agent_runs is declared but never written"). Adding columns is safe.
  - `MultiAgentRunRequest.agent_ids` are UUIDs. A non-UUID gives 422, and AC-3 tests use random UUIDs for "unknown agent".
  - The concurrency cap applies per multi-run (as AC-8 says), not across the whole process.

## Recommendations
| # | Recommendation | Why | Status |
|---|----------------|-----|--------|
| REC1 | New module `server/src/modules/multi-agent/` (routes → service → repository, plus pure `grouping.ts`/`helpers.ts`). It reaches the reviews module only through `reviews/public.ts`: a new `ReviewService.runQueuedJobs` and `findingRowToDto`. | Onion layering (C1–C3). `reviews/public.ts` is the existing narrow surface pattern used by eval (`server/src/modules/reviews/public.ts:1-3`). | Applied (S6, S8–S10) |
| REC2 | Make AC-4 atomic. The active check and the inserts run in one transaction under `pg_advisory_xact_lock(hashtext(pr_id))`. | A check-then-insert races on a double click (EC-17). A unique index can't express "a column of this PR's multi-run is in flight" across two tables. | Applied (S8) |
| REC3 | Put grouping, status derivation, cost, wall-clock, estimate means and concurrency parsing in pure functions. | Most ACs get cheap hermetic unit tests, and NFR-2's 500-finding benchmark needs no DB (C10). | Applied (S3, S7) |
| REC4 | Move the drawer subtree to `client/src/components/run-trace/RunTraceDrawer/`, FindingCard (with EvalCaseAction) to `client/src/components/findings/FindingCard/`, and `formatFindingLocation` to `client/src/lib/format.ts`. | A route must not import another route's private `_components` (C14). The precedent is `client/src/components/eval/` (PLAN-03 REC8). | Applied (S11) |
| REC5 | Rewrite `RunReviewDropdown` in place as the checkbox picker, keeping the file, export name and props. | `PrDetailHeader` keeps its import and callbacks (`PrDetailHeader.tsx:95-99`). The spec allows "or its successor" (AC-36). | Applied (S14) |
| REC6 | Add every new i18n string, plus the shared helpers the pages need (`multiRunActiveId`, `formatEstimateSeconds`), in W4. | W5, W6 and W7 then share no file and can run in parallel. | Applied (S12, S13) |
| REC7 | Add a `queued` branch to MCP `get_findings` (`mcp/src/tools/get-findings.ts:50`). | Without it a queued run reads "Review is being finalized". But mcp is read-only in this spec (NG-7). | Not applied (user decision); see Risks |
| REC8 | Two more nullable columns in `0018`: `agent_runs.multi_agent_position integer` (request order) and `multi_agent_runs.finished_at timestamptz` (set when the executor finishes). | F5: AC-1/AC-63 column order and AC-22 wall clock can't be derived otherwise. Both are additive and nullable; no existing code reads them. | Applied (S2), **approved by user 2026-12-19** |
| REC9 | `completeAgentRun` only updates rows still `queued`/`running` (`WHERE status IN ('queued','running')`), so a cancel is never overwritten. | F3: without it a cancelled running column flips back to `done`, breaking AC-17. It also changes single runs: a cancelled single run stays `cancelled`, which matches the UI's intent. | Applied (S4), **approved by user 2026-12-19** |
| REC10 | When a queued run starts, set `agent_runs.ran_at = now()` together with `status='running'`. | Column end time = `ran_at + duration_ms`, which drives the "running" elapsed timer (AC-65). Estimates use `duration_ms` only, so they are unaffected. | Applied (S4), **approved by user 2026-12-19** |

## Scope
- **In scope:**
  - Shared contracts (both copies).
  - `agent_runs`/`multi_agent_runs` schema and migration `0018` (generated, not applied to the shared DB).
  - `MULTI_AGENT_CONCURRENCY` config.
  - Reviews repo/executor/service changes (`queued`, capped concurrency, cancel and reaper coverage).
  - New `multi-agent` server module with 4 routes.
  - Moving the drawer and FindingCard on the client.
  - Hooks and API, i18n, the GLOBAL nav item, RunHistory `queued`.
  - PR-page picker, `/multi-agent` Configure run page, `/multi-agent/[multiRunId]` results page.
  - E2E flow 13.
- **Out of scope (must not be touched):**
  - `ci/`, `agent-runner/` (another worktree), `mcp/**` (NG-7, REC7), `reviewer-core/**`.
  - The `POST /pulls/:id/review` request, response and `RunRequest` contract (NG-7).
  - Seed data (NG-11).
  - The drawer's behaviour or content (NG-12).
  - Learn/Reply backends (NG-2), the extra sidebar items (NG-3), a history page (NG-4), `/agents/:id/stats` (NG-8).
  - Running `pnpm db:migrate` against the shared dev DB.

## Context consulted
- `docs/specs/SPEC-04-multi-agent-review.md` — requirements (approved).
- `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md` — layering, commands, conventions.
- `server/insights.md`: "multi_agent_runs is declared but never written"; "A `done` agent_run does not yet have a run_traces row"; PR-list cost aggregation (superseded 2026-11-22); "RunLogger.step fan-out".
- `client/insights.md`: "Mutations that touch findings/reviews must also invalidate ["pulls"]"; "Kit Checkbox is a button with role=checkbox"; "Kit Toggle has no accessible name"; "Client test wrapper: copy AgentCard.test.tsx"; "A scaffolded i18n namespace's prefix…"; 2026-11-22 Run Cost Badge (route-private `_components` rule, `formatCost`); 2026-11-25 UI architecture pass (keys only in `keys.ts`, mock `@/lib/hooks/<domain>`).
- `docs/plans/PLAN-03-user-evals.md` — format and precedents (F2 rate limit, REC8 shared components).
- `.claude/skills/pr-self-review/SKILL.md:48-76` — file routing.
- `.claude/skills/onion-architecture/SKILL.md:18-66`, `.claude/skills/react-architecture/SKILL.md:56,139-175`.
- Code: `server/src/modules/reviews/{run-executor.ts,service.ts,routes.ts,public.ts,helpers.ts,repository.ts,repository/run.repo.ts}`, `server/src/platform/{sse.ts,config.ts,container.ts,errors.ts}`, `server/src/app.ts:72-91,118-119`, `server/src/db/schema/runs.ts`, `server/src/vendor/shared/contracts/{observability.ts,review-api.ts,trace.ts,platform.ts:380-383}`, `server/src/modules/eval/scoring.ts:11-18`, `server/src/adapters/mocks.ts` (`MockLLMOptions.delayMs`, `structuredFn`), `server/test/helpers/runs.ts`.
- Client code: `client/src/lib/{api.ts,format.ts,search-params.ts,repo-context.tsx}`, `client/src/lib/hooks/{reviews.ts,eval.ts,keys.ts,agents.ts,pulls.ts}`, the PR route `_components/{RunReviewDropdown,RunStatus,RunTraceDrawer,FindingCard,PrDetailHeader,PrDetailView,RunHistory}`, `client/src/vendor/ui/{nav.ts,kit/*}`, `client/messages/en/{runs,prReview,shell}.json`, `e2e/specs/03-agents.flow.json`.

## Constraints (must hold)
| # | Constraint | Source |
|---|------------|--------|
| C1 | "Source code dependencies only point inward." Routes call services; only `repository.ts` (+ `repository/*.ts`) imports Drizzle inside a module. | onion-architecture §The Dependency Rule; §Mapping to DevDigest (`SKILL.md:20,62`) |
| C2 | "Presentation `routes.ts`: thin. Zod schemas + handler that calls `app.container` → service." | onion-architecture §Mapping (`SKILL.md:63`) |
| C3 | Register a new module with one import and one entry in `server/src/modules/index.ts`. Another module is reached only through its `public.ts`. | `server/src/modules/index.ts:21-27`; `server/src/modules/reviews/public.ts:1` |
| C4 | Service errors are thrown as `AppError(code, message, status, details)`, e.g. `new AppError('multi_run_active', msg, 409, { multi_agent_run_id })`. 404s use `NotFoundError`. | `server/CLAUDE.md` §Error handling; `server/src/platform/errors.ts:7-21` |
| C5 | Every route uses Zod for params, body and response (`IdParams` = uuid). Invalid input → 422 before the handler. | `server/src/modules/_shared/schemas.ts:11`; root `CLAUDE.md` §Request & DI flow |
| C6 | Shared contracts are byte-identical in `server/src/vendor/shared` and `client/src/vendor/shared` (`server/test/shared-parity.test.ts`). | NFR-12; `client/CLAUDE.md` §Non-obvious things |
| C7 | After schema edits run `pnpm db:generate`. **Do not run `pnpm db:migrate`** (user decision 2a); migrations are only applied by testcontainers (`runMigrations`, `server/src/db/migrate.ts:19`). | root `CLAUDE.md` §DB schema; user decision |
| C8 | Any test importing `server/test/helpers/pg.ts` is `*.it.test.ts`; everything else is hermetic with `server/src/adapters/mocks.ts`. | root `CLAUDE.md` §Testing conventions |
| C9 | The grounding gate and `INJECTION_GUARD` are untouched. Each agent still goes through `reviewPullRequest()` exactly once (NFR-5), and LLM text is never fed into another prompt (NFR-8). | `reviewer-core/src/prompt.ts`; `run-executor.ts:247-286` |
| C10 | Grouping and estimates make zero LLM calls (NFR-5). Matching: same file + overlapping inclusive ranges (`a.start ≤ b.end && b.start ≤ a.end`, missing `end_line` = `start_line`, as in `eval/scoring.ts:11-18`) + (same category OR title-token Jaccard ≥ 0.5; tokens = lowercased `[a-z0-9]+` words of length ≥ 3). | AC-29; `server/src/modules/eval/scoring.ts:11-18` |
| C11 | Secrets only through `SecretsProvider`. `MULTI_AGENT_CONCURRENCY` is a plain config value in `AppConfig`. The start/finish logs contain no diff text, prompt text or secrets (NFR-10). | root `CLAUDE.md` §Key environment variables |
| C12 | "Every `page.tsx` is a thin entry that reads params and renders one `_components/<X>View`. Orchestration goes in a colocated hook; pure derivations go in `helpers.ts` with tests." | `client/insights.md` 2026-11-25; react-architecture `SKILL.md:162,175` |
| C13 | Query keys come only from `client/src/lib/hooks/keys.ts`; there is no hooks barrel (import `@/lib/hooks/<domain>`). API calls go through `api` in `client/src/lib/api.ts`. | `client/CLAUDE.md` §Data layer; `client/insights.md` 2026-11-25 |
| C14 | "Code shared by several routes moves up to the nearest common route folder's `_components/`, or to `src/components/`." A route must not import another route's private `_components`. | react-architecture `SKILL.md:140`; `client/insights.md` 2026-11-22 Run Cost Badge |
| C15 | Mutations that touch findings must invalidate the `["pulls"]` prefix (`pullKeys.lists`) and `pullKeys.reviews(prId)`. `useFindingAction` already does this (`client/src/lib/hooks/reviews.ts:157-185`). | `client/insights.md` "Mutations that touch findings/reviews…" |
| C16 | All UI strings go in `client/messages/en/*.json` (next-intl), never inline. | `client/CLAUDE.md` §Non-obvious things |
| C17 | LLM text and error messages render as plain text or through the existing sanitising `Markdown` from `@devdigest/ui` (as in FindingCard). Never use `dangerouslySetInnerHTML`. | NFR-8; `FindingCard.tsx:9-19` |
| C18 | Cost display uses `formatCost` (`client/src/lib/format.ts:7`): null/0 → "—", otherwise 3 significant figures. | AC-73; `client/insights.md` Run Cost Badge |
| C19 | The drawer moves with unchanged props, tabs and behaviour. No Escape handling is added (the kit `Drawer` has none). | NG-12; AC-100; `client/src/vendor/ui/kit/Drawer.tsx:22,55` |
| C20 | E2E flows target read-only seeded data. The seed has no `agent_runs`, and e2e has no LLM, so no run is started in e2e. | root `CLAUDE.md` §Testing conventions; NG-11, EC-25 |
| C21 | Never touch `ci/`, `agent-runner/`, `mcp/`, `reviewer-core/`. | NG-7, NG-10; user boundary |

## Reuse
- `server/src/modules/reviews/run-executor.ts:67-163` (`executeRuns`: shared diff and intent pre-work, `failAll`, per-agent isolation), extended in S5.
- `server/src/modules/reviews/repository/run.repo.ts:110-168` (`cancelRunIfRunning`, `reapStaleRunningRuns`, `createAgentRun`, `completeAgentRun`), extended in S4.
- `server/src/modules/reviews/helpers.ts:34` `findingRowToDto` (→ `FindingRecord`), exported through `public.ts` in S6 and used in S8/S9.
- `server/src/platform/jobs.ts:1` `PQueue` usage pattern, in S5.
- `server/src/platform/errors.ts:7-21` `AppError`/`NotFoundError`, in S9.
- `server/src/modules/_shared/context.ts` `getContext` and `_shared/schemas.ts:11` `IdParams`, in S10.
- `server/src/modules/reviews/routes.ts:28-30` (rate-limit config shape), in S10.
- `server/src/app.ts:72-83` (awaited boot reaper), unchanged call; S4 widens what it reaps.
- `server/src/adapters/mocks.ts` `MockLLMProvider({ delayMs, structuredFn })` and `server/test/helpers/runs.ts` (`waitForPrRuns`), for test-writer.
- `client/src/lib/hooks/reviews.ts`: `useRunEvents` (192), `useCancelRun` (97), `useFindingAction` (157), `useRunReview` (142), `usePrActiveRuns` (28), in S12 and S14–S16.
- `client/src/lib/hooks/eval.ts:65,122`: `useCreateEvalCaseFromFinding`, `conflictDetails` (pattern for `multiRunActiveId`), in S12.
- `client/src/lib/hooks/agents.ts:9` `useAgents`; `client/src/lib/hooks/pulls.ts:13` `usePulls`; `client/src/lib/repo-context.tsx:58` `useActiveRepo`, in S14/S15.
- `client/src/lib/search-params.ts:31,45` `useSetSearchParam(s)` for `?view`, `?trace`, `?pr`, in S15/S16.
- `client/src/lib/format.ts:7` `formatCost`, in S14–S16.
- PR route `_components/RunStatus/RunStatus.tsx:12` (`runIds` live status), unchanged and fed by S14.
- Kit components `@devdigest/ui`: `Checkbox`, `Tabs`, `Drawer`, `Skeleton`, `ErrorState`, `EmptyState`, `SeverityBadge`, `Button`, `Toggle`, `LiveLogStream`, in S14–S16.
- `client/src/app/agents/_components/AgentCard/AgentCard.test.tsx:1` (test wrapper pattern), for test-writer.

## Waves
| Wave | Steps | Package(s) | Depends on | Parallel with | Files (union) |
|------|-------|------------|------------|---------------|---------------|
| W1 | S1, S2, S3 | server (shared contracts + client copy, DB, config) | — | — | `server/src/vendor/shared/contracts/observability.ts`, `client/src/vendor/shared/contracts/observability.ts`, `server/src/db/schema/runs.ts`, `server/src/db/migrations/0018_*.sql`, `server/src/db/migrations/meta/{_journal.json,0018_snapshot.json}`, `server/src/platform/config.ts`, `server/src/app.ts` |
| W2 | S4, S5, S6 | server (reviews module) | W1 | W4 | `server/src/modules/reviews/{repository/run.repo.ts,repository.ts,run-executor.ts,service.ts,public.ts}` |
| W3 | S7, S8, S9, S10 | server (new multi-agent module) | W2 | W4 | `server/src/modules/multi-agent/{constants.ts,grouping.ts,helpers.ts,repository.ts,service.ts,routes.ts}`, `server/src/modules/index.ts` |
| W4 | S11, S12, S13 | client (groundwork) | W1 | W2, W3 | `client/src/components/run-trace/**`, `client/src/components/findings/**`, removed `client/src/app/repos/[repoId]/pulls/[number]/_components/{RunTraceDrawer,FindingCard}/**`, `.../_components/{PrDetailView/PrDetailView.tsx,FindingsPanel/FindingsPanel.tsx,FindingsPanel/FindingsPanel.test.tsx,DiffTab/_components/InlineFindings/InlineFindings.tsx,DiffTab/DiffTab.test.tsx,RunHistory/RunHistory.tsx}`, `client/src/app/repos/[repoId]/conventions/_components/ConventionCard/ConventionCard.tsx` (only if it imports a moved file), `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/useEvalsTab.ts` (only if it imports a moved file), `client/src/app/repos/[repoId]/pulls/helpers.ts`, `client/src/lib/format.ts`, `client/src/lib/hooks/{keys.ts,multi-agent.ts}`, `client/src/vendor/ui/nav.ts`, `client/messages/en/{runs.json,prReview.json}` |
| W5 | S14 | client (PR page picker) | W4 | W6, W7 | `.../pulls/[number]/_components/RunReviewDropdown/{RunReviewDropdown.tsx,constants.ts,styles.ts,helpers.ts,index.ts}`, `.../pulls/[number]/_components/PrDetailHeader/PrDetailHeader.tsx` |
| W6 | S15 | client (Configure run page) | W4 | W5, W7 | `client/src/app/multi-agent/page.tsx`, `client/src/app/multi-agent/_components/ConfigureRunView/**` |
| W7 | S16 | client (results page) | W4 | W5, W6 | `client/src/app/multi-agent/[multiRunId]/page.tsx`, `client/src/app/multi-agent/[multiRunId]/_components/**` |
| W8 | S17 | e2e | W3, W5, W6 | — | `e2e/specs/13-multi-agent.flow.json` |

Parallel waves have disjoint file sets. W4 is the only client wave that touches `PrDetailView.tsx`, `messages/*` and `lib/*`. W5 must not touch `PrDetailView.tsx`. W6 and W7 live in disjoint folders under `client/src/app/multi-agent/`.

## Steps

### S1: Multi-agent contracts (both copies)
- Wave: W1 · Package: server/src/vendor/shared → client/src/vendor/shared · Depends on: —
- Files: `server/src/vendor/shared/contracts/observability.ts` (modify `:18-86`); then copy that file byte-for-byte to `client/src/vendor/shared/contracts/observability.ts`.
- Change. Replace the multi-agent section; leave AgentStats and Curator untouched. All schemas are zod, with `z.infer` types exported:
  - `MultiAgentColumnStatus = z.enum(['queued','running','done','failed','cancelled'])`; `MultiAgentRunStatus = z.enum(['running','done','partial','failed','cancelled'])`; `TriageState = z.enum(['pending','accepted','dismissed'])`.
  - `MULTI_AGENT_LIMITS = { minAgents: 2, maxAgents: 10, maxConcurrency: 8, defaultConcurrency: 4 } as const`.
  - `MultiAgentRunRequest = z.object({ agent_ids: z.array(z.string().uuid()).min(2).max(10) }).refine(v => new Set(v.agent_ids).size === v.agent_ids.length, { path: ['agent_ids'], message: 'duplicate agent ids' })` (AC-2).
  - `AgentColumn = { run_id, agent_id: string.nullable(), agent_name: string, provider: string.nullable(), model: string.nullable(), status: MultiAgentColumnStatus, verdict: string.nullable(), score: int.nullable(), summary: string.nullable(), duration_ms: int.nullable(), cost_usd: number.nullable(), error: string.nullable(), started_at: string.nullable(), findings: z.array(FindingRecord) }`. Import `FindingRecord` from `./review-api.js`. Delete `AgentColumnFinding`.
  - `GroupTakeFinding = { id, severity: Severity, title, triage: TriageState }`.
  - `GroupTake = { run_id, agent_id: nullable, agent_name, column_status: MultiAgentColumnStatus, verdict: z.union([Severity, z.literal('did_not_flag')]).nullable(), title: string.nullable(), findings: z.array(GroupTakeFinding) }`. `verdict`/`title` are null when `column_status !== 'done'` (AC-31, AC-32).
  - `FindingGroup = { id: string, file, start_line: int, end_line: int, title, conflict: boolean, takes: z.array(GroupTake) }` (AC-29–35, AC-102).
  - `MultiAgentRun = { id, pr_id, pr_number: int.nullable(), pr_title: string.nullable(), ran_at: string, status: MultiAgentRunStatus, agent_count: int, concurrency: int, total_duration_ms: int.nullable(), total_cost_usd: number.nullable(), columns: z.array(AgentColumn), groups: z.array(FindingGroup) }` (AC-18). Delete `Conflict` and `ConflictTake`.
  - `MultiRunActiveDetails = z.object({ multi_agent_run_id: z.string() })` (AC-4, AC-45).
  - `AgentRunEstimate = { agent_id, agent_name, enabled: boolean, provider: string.nullable(), model: string.nullable(), sample_size: int, mean_duration_ms: number.nullable(), mean_cost_usd: number.nullable(), last_summary: string.nullable() }`; `AgentEstimates = { pr_id, concurrency: int, estimates: z.array(AgentRunEstimate) }` (AC-25–28).
  - Update the file header comment (routes list).
- Satisfies: AC-1, AC-2, AC-18, AC-25, AC-31, AC-32, NFR-12.
- Skills (load only if needed): zod; typescript-expert (only if `z.infer` on the refined request type needs `z.input`).
- Existing tests to keep green: `server/test/shared-parity.test.ts`, `server/test/contracts.test.ts`.
- New tests (test-writer): `server/test/multi-agent-contracts.test.ts`: AC-2 (missing, 1 id, 11 ids, duplicates → parse fails; 2 and 10 unique UUIDs → ok); `MultiAgentRun` fixture round-trip with a `did_not_flag` take and a null `agent_id` (AC-24).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/vendor/shared/contracts/observability.ts 2>&1 | tail -n 40` · `cd ../client && pnpm typecheck 2>&1 | tail -n 30`
- Done when: both copies are byte-identical (`diff server/src/vendor/shared/contracts/observability.ts client/src/vendor/shared/contracts/observability.ts` prints nothing), both packages typecheck, and the parity test passes.

### S2: Schema and migration 0018 (generate only)
- Wave: W1 · Package: server · Depends on: S1
- Files: `server/src/db/schema/runs.ts` (modify `:8-52`); `server/src/db/migrations/0018_<generated>.sql` + `meta/0018_snapshot.json` + `meta/_journal.json` (generated).
- Change:
  - `agentRuns` gets `multiAgentRunId: uuid('multi_agent_run_id').references(() => multiAgentRuns.id, { onDelete: 'set null' })` (nullable). Add `multiAgentPosition: integer('multi_agent_position')` (nullable, REC8). Document the `status` values in a comment: `queued | running | done | failed | cancelled`.
  - Because `multiAgentRuns` is declared after `agentRuns`, use the lazy `() =>` reference (already the file's pattern). If drizzle-kit can't resolve it, move the `multiAgentRuns` declaration above `agentRuns`.
  - `multiAgentRuns` gets `finishedAt: timestamp('finished_at', { withTimezone: true })` (nullable, REC8).
  - Add an index `agent_runs_multi_agent_run_id_idx` on `multi_agent_run_id` (read path for AC-4/AC-18).
  - Run `cd server && pnpm db:generate`. Expect only `ALTER TABLE … ADD COLUMN`, `ADD CONSTRAINT … FOREIGN KEY … ON DELETE set null`, `ALTER TABLE multi_agent_runs ADD COLUMN finished_at` and `CREATE INDEX`. There should be no drops and no rename prompt.
  - **Do NOT run `pnpm db:migrate`** (C7).
- Satisfies: AC-1, AC-6, AC-22, AC-23, AC-63 (order).
- Skills (load only if needed): drizzle-orm-patterns (references/migrations.md); postgresql-table-design.
- Existing tests to keep green: `server/test/eval-migration.it.test.ts` (migrations apply cleanly in testcontainers).
- New tests (test-writer): covered by `server/test/multi-agent.it.test.ts` (S10).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/db/schema/runs.ts 2>&1 | tail -n 40` (no `--exclude`: schema change)
- Done when: `0018_*.sql` exists with only additive statements, `_journal.json` has idx 18, and typecheck passes. `git status` shows no DB side effects (nothing to check beyond files).

### S3: `MULTI_AGENT_CONCURRENCY` config
- Wave: W1 · Package: server · Depends on: —
- Files: `server/src/platform/config.ts` (modify `:20-110`); `server/src/app.ts` (modify, near `:44-70`, log warnings once the app logger exists).
- Change:
  - Export a pure `parseMultiAgentConcurrency(raw: string | undefined): { value: number; warning: string | null }`. Unset or empty gives `{4, null}`. An integer 1–8 (`/^\d+$/`) gives that value. Anything else gives `{4, 'MULTI_AGENT_CONCURRENCY="<raw>" is not an integer from 1 to 8; using 4'}`.
  - Add `MULTI_AGENT_CONCURRENCY: z.string().optional()` to the env schema.
  - `AppConfig` gets `multiAgentConcurrency: number` and `configWarnings: string[]`.
  - In `buildApp`, after the logger exists, call `app.log.warn({ variable: 'MULTI_AGENT_CONCURRENCY' }, w)` once per warning.
- Satisfies: AC-9, AC-10, NFR-7.
- Skills (load only if needed): none (C11 covers it).
- Existing tests to keep green: any test constructing `AppConfig` literally (`git grep -l "repoIntelEnabled:" server/test`); add the two new fields to those fixtures if typecheck demands it.
- New tests (test-writer): `server/test/multi-agent-config.test.ts`: AC-9 (unset → 4, `'2'` → 2, `'8'` → 8); AC-10 (`'0'`, `'9'`, `'abc'`, `'2.5'` → 4 plus exactly one warning naming the variable).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/platform/config.ts src/app.ts 2>&1 | tail -n 40`
- Done when: `loadConfig({})` returns `multiAgentConcurrency: 4` and invalid values produce exactly one warning string (test-writer).

### S4: Run repository: `queued`, guarded start/complete, cancel and reaper coverage
- Wave: W2 · Package: server · Depends on: S2
- Files: `server/src/modules/reviews/repository/run.repo.ts` (modify `:8-168`); `server/src/modules/reviews/repository.ts` (modify the facade `:70-130` to expose new and changed functions).
- Change:
  - `activeRunsForPull`: `inArray(t.agentRuns.status, ['queued','running'])` (F1, AC-41/AC-86 after reload).
  - `cancelRunIfRunning`: the WHERE becomes `status IN ('queued','running')` (AC-17).
  - `reapStaleRunningRuns`: same widening (AC-16). Also set `multi_agent_runs.finished_at = now()` where it is null and the multi-run has no remaining queued/running columns. One extra `UPDATE … WHERE finished_at IS NULL AND NOT EXISTS (…)` is acceptable.
  - `createAgentRun(values & { status?: 'queued' | 'running'; multiAgentRunId?: string | null; multiAgentPosition?: number | null })`. The default `status: 'running'` keeps the single-run path unchanged (AC-7).
  - New `markRunStarted(db, runId): Promise<boolean>`: `UPDATE agent_runs SET status='running', ran_at=now() WHERE id=$1 AND status='queued' RETURNING id` (F2, REC10).
  - `completeAgentRun`: add `inArray(status, ['queued','running'])` to the WHERE (REC9). The signature is unchanged.
- Satisfies: AC-11, AC-16, AC-17, AC-41, AC-86 (server side).
- Skills (load only if needed): drizzle-orm-patterns (`inArray`, `returning`).
- Existing tests to keep green: `server/test/reviews.it.test.ts`, `server/test/runs-findings.it.test.ts`, `server/test/skills-in-run.it.test.ts`, `server/test/eval-reaper.it.test.ts`.
- New tests (test-writer): `server/test/multi-agent.it.test.ts`: AC-16 (insert one `queued` + one `running` row linked to a multi-run, `buildApp()` → both `failed`, `GET` → multi-run `failed`); REC9 regression (cancel a running single run with a slow mock → the final status stays `cancelled`).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/modules/reviews/repository/run.repo.ts src/modules/reviews/repository.ts 2>&1 | tail -n 40` (no `--exclude`: repository change)
- Done when: the functions compile with the new signatures, single-run callers are unchanged, and the existing reviews it-tests pass.

### S5: Executor: capped concurrent mode
- Wave: W2 · Package: server · Depends on: S4
- Files: `server/src/modules/reviews/run-executor.ts` (modify `:67-163`, `:498-530` `traceFromBuffer` reused).
- Change:
  - `executeRuns(workspaceId, pull, repo, jobs, logger?, opts?: { concurrency?: number })`. Without `opts.concurrency` the code path is **unchanged** (the sequential `for…await`, Q3a / AC-7).
  - With it: after the shared pre-work (diff, `failAll`, intent; unchanged, AC-13/AC-14), `const queue = new PQueue({ concurrency: opts.concurrency })`. For each job, `queue.add(async () => { … })`:
    - `if (!(await this.repo.markRunStarted(runId)))`: the run was cancelled while queued. Run `saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed'))` (catch and ignore) so the drawer has a persisted log (AC-93), then `return` without calling `runOneAgent` (AC-17).
    - Otherwise call the same `runOneAgent` + log + try/catch as the sequential loop (AC-12 isolation). Extract that body into a private `runJob(...)` shared by both paths.
    - Then `await queue.onIdle()`.
  - Keep `failAll` working for `queued` rows: `completeAgentRun` accepts `queued` after S4.
- Satisfies: AC-8, AC-11, AC-12, AC-13, AC-14, AC-17, NFR-1, NFR-5.
- Skills (load only if needed): onion-architecture rules/testing.md (hermetic executor tests).
- Existing tests to keep green: `server/test/context-run.test.ts`, `server/test/reviews-helpers.test.ts`, `server/test/reviews.it.test.ts`, `server/test/skills-in-run.it.test.ts`.
- New tests (test-writer): `server/test/multi-agent-executor.test.ts` (hermetic; `ReviewRunExecutor` with a fake `ReviewRepository` and container, `MockLLMProvider({ delayMs })`, `structuredFn` to throw for one agent):
  - AC-8: 6 agents, cap 4, 200 ms → peak in-flight = 4 and wall time < 1200 ms.
  - NFR-1: 4 agents, cap 4, 300 ms → ≤ 600 ms.
  - AC-11: cap 1, two agents → the second job's row stays `queued` until the first finishes.
  - AC-12: agent B throws → A and C `done`, B `failed` with its message.
  - AC-13: diff load rejects → all `failed` with the same message.
  - AC-14: repo-intel mock map present → every captured prompt contains it; flag off → none.
  - AC-17: cancel the queued run under cap 1 → `runOneAgent` is never called for it, and the other run ends `done`.
  - NFR-5: LLM call count = agent count.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/reviews/run-executor.ts 2>&1 | tail -n 40`
- Done when: the sequential path is unchanged (existing tests green), and the concurrency path compiles and is covered by the test-writer cases above.

### S6: ReviewService entry point and public surface
- Wave: W2 · Package: server · Depends on: S5
- Files: `server/src/modules/reviews/service.ts` (modify `:94-138`); `server/src/modules/reviews/public.ts` (modify).
- Change:
  - Add `ReviewService.runQueuedJobs(workspaceId: string, prId: string, jobs: { agent: AgentRow; runId: string }[], opts: { concurrency: number }, logger?: Logger): Promise<void>`. It loads the pull and repo (NotFound as in `runReview`) and returns the executor promise (it does **not** swallow it; the caller chains the finish log).
  - `runReview` is unchanged.
  - `public.ts`: add `export { ReviewService } from './service.js'; export { findingRowToDto } from './helpers.js'; export type { Logger } from './run-executor.js';`.
- Satisfies: AC-1 (execution hook), AC-7.
- Skills (load only if needed): onion-architecture rules/module-layout.md.
- Existing tests to keep green: `server/test/reviews.it.test.ts`.
- New tests (test-writer): none (covered by S10's it tests).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/reviews/service.ts src/modules/reviews/public.ts 2>&1 | tail -n 40`
- Done when: typecheck passes and `public.ts` exports the three symbols.

### S7: Pure grouping and multi-run helpers
- Wave: W3 · Package: server · Depends on: S1
- Files: `server/src/modules/multi-agent/constants.ts` (create); `server/src/modules/multi-agent/grouping.ts` (create); `server/src/modules/multi-agent/helpers.ts` (create).
- Change:
  - **constants.ts:** `START_RATE_LIMIT = { max: 10, timeWindow: '1 minute' }`, `ESTIMATE_SAMPLE = 5`, `TITLE_JACCARD_MIN = 0.5`, `TITLE_TOKEN_MIN_LEN = 3`, `DELETED_AGENT_LABEL = 'Deleted agent'`, `SEVERITY_RANK = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 }`.
  - **grouping.ts:**
    - `titleTokens(title): Set<string>`, `jaccard(a, b): number`, `findingsMatch(a, b): boolean` (C10).
    - `buildGroups(columns: AgentColumn[]): FindingGroup[]`. Union-find over all findings from **different** columns that match, so groups are transitive (AC-30). Findings from the same column fall into one group only through transitive links (EC-12).
    - Per group, each column gets exactly one take, in request order (AC-31):
      - `done` and has findings in the group → `verdict` = highest severity, `title` = that finding's title, `findings` = all of that column's findings in the group with `triage` from `accepted_at`/`dismissed_at` (AC-35);
      - `done` with none → `did_not_flag`;
      - not done → `column_status`, with null `verdict`/`title` (AC-32).
    - `conflict` = among done takes, any `did_not_flag`, or more than one distinct severity (AC-33).
    - Label: `file`, `start_line` = min, `end_line` = max, `title` = highest-severity finding, ties to the earliest column (AC-34). `id` = the smallest finding id (stable).
    - Sort by file, then `start_line` (AC-102).
    - Accepted and dismissed findings are included (AC-35).
  - **helpers.ts:**
    - `deriveMultiRunStatus(statuses: MultiAgentColumnStatus[]): MultiAgentRunStatus` (AC-15; empty → `failed`).
    - `totalCost(columns)`: sum of done `cost_usd`; null if any done cost is null; null if there are no done columns (AC-21).
    - `wallClockMs(ranAt: Date, finishedAt: Date | null, status)`: null while `running` or when `finishedAt` is null; otherwise `finishedAt - ranAt` (AC-22).
    - `meanEstimate(rows: { durationMs: number | null; costUsd: number | null }[])` → `{ sample_size, mean_duration_ms, mean_cost_usd }`. Cost mean only over non-null; null if none (AC-26, AC-27).
- Satisfies: AC-15, AC-21, AC-22, AC-26, AC-27, AC-29–35, AC-102, NFR-2, NFR-5.
- Skills (load only if needed): none (C10 covers it).
- Existing tests to keep green: none.
- New tests (test-writer): `server/test/multi-agent-grouping.test.ts`:
  - AC-29: the four spec pairs, including "Retry-After header omitted on 429" vs "429 omits Retry-After header".
  - AC-30: A~B, B~C, A≁C → one group.
  - AC-31: 3 columns, one flags → 3 takes, two `did_not_flag`; no take for an unselected agent.
  - AC-32: a failed column → `column_status: 'failed'`, null verdict.
  - AC-33: the 4 spec cases.
  - AC-34: labels; AC-102: ordering.
  - AC-35: equal across two calls; dismissed shows `triage: 'dismissed'`.
  - EC-12: two findings from the same agent → highest severity, both ids.
  - NFR-2: a 500-finding benchmark logged, soft assertion < 50 ms.
  
  `server/test/multi-agent-helpers.test.ts`:
  - AC-15: a table over all status combinations.
  - AC-21: `[0.02, 0.03]` → 0.05; `[0.02, null]` → null; failed ignored.
  - AC-22: fixture ms; running → null.
  - AC-27: `[0.04, null, 0.06]` → 0.05; `[null, null]` → null.
  - AC-26: empty → sample 0 and nulls.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/multi-agent/grouping.ts src/modules/multi-agent/helpers.ts 2>&1 | tail -n 40`
- Done when: the functions are pure (no imports from drizzle, fastify or container) and typecheck passes.

### S8: Multi-agent repository
- Wave: W3 · Package: server · Depends on: S2, S6
- Files: `server/src/modules/multi-agent/repository.ts` (create).
- Change: class `MultiAgentRepository(db)` with:
  - `createWithRuns({ workspaceId, prId, agents: AgentRow[] }): Promise<{ conflict: string } | { multiRunId: string; runIds: string[] }>`. One `db.transaction`:
    - `` sql`select pg_advisory_xact_lock(hashtext(${prId}))` `` (bound parameter, never interpolated text);
    - active check: `select mar.id from multi_agent_runs mar join agent_runs ar on ar.multi_agent_run_id = mar.id where mar.pr_id=$1 and mar.workspace_id=$2 and ar.status in ('queued','running') limit 1`;
    - insert `multi_agent_runs`; insert one `agent_runs` row per agent (status `queued`, `multi_agent_run_id`, `multi_agent_position = i`, provider and model from the agent, `source 'local'`) (REC2, AC-1, AC-4).
  - `getHeader(workspaceId, id)` → multi-run row + PR number/title (join `pull_requests`), or undefined (AC-19).
  - `latestIdForPull(workspaceId, prId)` → newest `ran_at` id or null (AC-20).
  - `columnRows(multiRunId)` → `agent_runs` left join `agents` (name) left join `reviews` on `reviews.run_id = agent_runs.id` (verdict, summary, score, review id), ordered by `multi_agent_position`. Rows for deleted runs are simply gone (AC-23).
  - `findingsForReviews(reviewIds)` → `FindingRow[]`.
  - `setFinished(id)` → `update multi_agent_runs set finished_at = now() where id=$1 and finished_at is null`.
  - `estimateRows(workspaceId)` → for each workspace agent, its last `ESTIMATE_SAMPLE` `done` runs across all PRs, via `row_number() over (partition by agent_id order by ran_at desc) <= 5` in a subquery.
  - `lastSummaries(workspaceId, prId)` → `distinct on (agent_id)` latest `reviews.summary` where `kind='review'` on this PR (AC-25, AC-28).
- Satisfies: AC-1, AC-3 (scoping), AC-4, AC-6, AC-18–20, AC-23–28, NFR-3, NFR-6.
- Skills (load only if needed): drizzle-orm-patterns (transactions, `sql` template); postgresql-table-design.
- Existing tests to keep green: none directly.
- New tests (test-writer): covered in `server/test/multi-agent.it.test.ts` (S10).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/modules/multi-agent/repository.ts 2>&1 | tail -n 40` (no `--exclude`)
- Done when: typecheck passes, every query filters on `workspace_id` (directly or through the scoped multi-run/PR), and SQL uses only bound parameters.

### S9: Multi-agent service
- Wave: W3 · Package: server · Depends on: S7, S8
- Files: `server/src/modules/multi-agent/service.ts` (create).
- Change: class `MultiAgentService(container)` uses `MultiAgentRepository(container.db)`, `container.agentsRepo`, and `ReviewService`/`findingRowToDto` from `../reviews/public.js` (C3).
  - **`start(workspaceId, prId, agentIds, logger)`:**
    - The PR must be in the workspace, else `NotFoundError('Pull request not found')`. Each agent must be found by `agentsRepo.getById(workspaceId, id)`, else `NotFoundError('Agent not found')`. Both checks happen before any write (AC-3).
    - `createWithRuns` → on `conflict`: `throw new AppError('multi_run_active', 'A multi-agent review is already running for this PR', 409, { multi_agent_run_id })` (AC-4).
    - Log `{ multiRunId, prId, agentCount }` "multi-agent run started" (NFR-10).
    - `void new ReviewService(container).runQueuedJobs(workspaceId, prId, jobs, { concurrency: container.config.multiAgentConcurrency }, logger).catch(log error).finally(async () => { await repo.setFinished(id); const r = await this.get(workspaceId, id); logger.info({ multiRunId, prId, agentCount, status: r.status, wallMs: r.total_duration_ms, totalCostUsd: r.total_cost_usd }, 'multi-agent run finished') })`. That is the only finish log, with no text fields (NFR-10).
    - Return `this.get(workspaceId, id)`, so the columns come back in request order (AC-1).
  - **`get(workspaceId, id)`:** header (404 via `NotFoundError`, AC-19). Columns from `columnRows` mapped to `AgentColumn`: `agent_name` = the agent name or `DELETED_AGENT_LABEL` (AC-24); `status` cast to `MultiAgentColumnStatus`; `findings` = `findingRowToDto`; `started_at` = `ran_at`. Then `status = deriveMultiRunStatus`, `total_cost_usd = totalCost`, `total_duration_ms = wallClockMs`, `groups = buildGroups(columns)` (AC-18, AC-21, AC-22, AC-35), `concurrency` from config.
  - **`latest(workspaceId, prId)`:** PR must be in the workspace (404, NFR-6) → `get` or `null` (AC-20).
  - **`estimates(workspaceId, prId)`:** PR must be in the workspace (404) → every workspace agent (`agentsRepo.list`) with `meanEstimate` of its rows and its last summary or null → `{ pr_id, concurrency, estimates }` (AC-25–28).
- Satisfies: AC-1, AC-3, AC-4, AC-6, AC-15, AC-18–28, NFR-5, NFR-6, NFR-7, NFR-10.
- Skills (load only if needed): onion-architecture rules/anti-patterns.md.
- Existing tests to keep green: none directly.
- New tests (test-writer): `server/test/multi-agent-service.test.ts` (hermetic, logger spy): NFR-10, exactly one start line and one finish line with only the listed fields.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/multi-agent/service.ts 2>&1 | tail -n 40`
- Done when: typecheck passes, the service imports no Drizzle, and all errors are `AppError`/`NotFoundError`.

### S10: Routes and registration
- Wave: W3 · Package: server · Depends on: S9
- Files: `server/src/modules/multi-agent/routes.ts` (create); `server/src/modules/index.ts` (modify: import + `multiAgent` entry).
- Change: a default Fastify plugin with `withTypeProvider<ZodTypeProvider>()`, `getContext(container, req)` for the workspace, and one `MultiAgentService`:
  - `POST /pulls/:id/multi-agent-run`: `{ schema: { params: IdParams, body: MultiAgentRunRequest, response: { 200: MultiAgentRun } }, config: { rateLimit: START_RATE_LIMIT } }` → `service.start(ws, id, body.agent_ids, req.log)` (AC-1, AC-2, AC-5).
  - `GET /multi-agent-runs/:id`: response `MultiAgentRun` (AC-18, AC-19).
  - `GET /pulls/:id/multi-agent`: response `MultiAgentRun.nullable()` (AC-20).
  - `GET /pulls/:id/agent-estimates`: response `AgentEstimates` (AC-25).
  - A header comment lists the routes.
- Satisfies: AC-1–5, AC-7, AC-18–20, AC-25, NFR-6, NFR-7.
- Skills (load only if needed): fastify-best-practices; onion-architecture.
- Existing tests to keep green: `server/test/reviews.it.test.ts` (AC-7), any app-boot smoke test.
- New tests (test-writer): `server/test/multi-agent.it.test.ts` (testcontainers; seeded PR #482 + 2 seeded agents; `MockLLMProvider`; poll with `waitForPrRuns` and poll for `run_traces` per `server/insights.md`):
  - AC-1: 200; 1 multi-run and 2 linked runs; body parses; order matches the request.
  - AC-2: each invalid body → 422; row counts unchanged.
  - AC-3: unknown agent / PR UUID → 404, no rows.
  - AC-4: slow mock, second start → 409 `multi_run_active` with `details.multi_agent_run_id`.
  - AC-5: app with a non-test `nodeEnv` (F9); 11 starts → the 11th is 429.
  - AC-6: join finding → review → `agent_runs` → multi-run gives the expected agent ids.
  - AC-7: `{all:true}` → `multi_agent_runs` stays empty.
  - AC-16 (from S4).
  - AC-18: done multi-run; columns match the rows.
  - AC-19: random UUID → 404.
  - AC-20: none → null; two → the newer.
  - AC-23: `DELETE /runs/:id` → remaining columns only.
  - AC-24: deleted agent → "Deleted agent".
  - AC-25: 7 done runs → mean of the latest 5, sample 5.
  - AC-26: seeded agents → sample 0, nulls.
  - AC-28: no review on PR #482 → `last_summary: null`.
  - NFR-3: 20 agents × 1000 rows timed (soft, logged).
  - NFR-2: timed `GET` with 10×50 (soft).
  - NFR-6: ids from a second workspace → 404 on all 4 routes.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/multi-agent/routes.ts src/modules/index.ts 2>&1 | tail -n 40`
- Done when: the 4 routes are registered and typecheck passes. The it-tests above are written by test-writer.

### S11: Move the Run Trace drawer and FindingCard to shared locations
- Wave: W4 · Package: client · Depends on: —
- Files:
  - `git mv` `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/` → `client/src/components/run-trace/RunTraceDrawer/` (whole subtree including tests).
  - `git mv` `.../_components/FindingCard/` → `client/src/components/findings/FindingCard/` (including `_components/EvalCaseAction/` and tests).
  - `client/src/lib/format.ts` (add `formatFindingLocation`, moved verbatim from `pulls/helpers.ts:45`).
  - `client/src/app/repos/[repoId]/pulls/helpers.ts` (replace the body with `export { formatFindingLocation } from "@/lib/format";`).
  - Fix imports in `PrDetailView.tsx:22` (`import RunTraceDrawer from "@/components/run-trace/RunTraceDrawer"`), `FindingsPanel.tsx`, `FindingsPanel.test.tsx`, `DiffTab/_components/InlineFindings/InlineFindings.tsx`, `DiffTab/DiffTab.test.tsx`, plus `ConventionCard.tsx` / `useEvalsTab.ts` only if `git grep` shows they import a moved path.
  - `FindingsSection.tsx:9` imports from `@/lib/format`.
  - Fix the relative `messages/en/*.json` imports in moved tests (`RunTraceDrawer.test.tsx`, `TraceBody.test.tsx`, `FindingCard.test.tsx`, `EvalCaseAction.test.tsx`) for the new depth.
- Change: placement and import paths only. No prop, markup or behaviour change (C19, AC-100).
- Satisfies: AC-100, AC-101 (EC-7, EC-29).
- Skills (load only if needed): react-architecture §placement (`SKILL.md:139-140`).
- Existing tests to keep green: the moved `RunTraceDrawer.test.tsx`, `TraceBody.test.tsx`, `FindingCard.test.tsx`, `EvalCaseAction.test.tsx`; `PrDetailView` tests, `FindingsPanel.test.tsx`, `DiffTab.test.tsx`, and any `pulls/helpers` test.
- New tests (test-writer): `client/src/app/multi-agent/import-boundary.test.ts` (AC-100: no file under `client/src/app/multi-agent/**` imports `app/repos/**/_components/**`; read files with `fs` and regex).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/components/run-trace/RunTraceDrawer/RunTraceDrawer.tsx src/components/findings/FindingCard/FindingCard.tsx src/lib/format.ts "src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx" 2>&1 | tail -n 40`
- Done when: `git grep -n "_components/RunTraceDrawer\|_components/FindingCard" client/src` returns nothing, typecheck passes, and the moved tests pass with only import changes.

### S12: Client data layer
- Wave: W4 · Package: client · Depends on: S1
- Files: `client/src/lib/hooks/keys.ts` (modify: add `multiAgentKeys = { all: ["multi-agent"], run: (id) => ["multi-agent", "run", id], latest: (prId) => ["multi-agent", "latest", prId], estimates: (prId) => ["multi-agent", "estimates", prId] }`); `client/src/lib/hooks/multi-agent.ts` (create); `client/src/lib/format.ts` (add `formatEstimateSeconds(ms: number | null): string`, giving `"8.2s"` with one decimal, or `"—"` for null).
- Change, in `multi-agent.ts` (all through `api` from `@/lib/api`):
  - `useStartMultiAgentRun()`: mutation `POST /pulls/${prId}/multi-agent-run` `{ agent_ids }` → `MultiAgentRun`; on success invalidate `multiAgentKeys.latest(prId)`, `pullKeys.reviews(prId)` and the PR runs.
  - `useMultiAgentRun(id)`: query with `retry: false` (AC-89).
  - `useLatestMultiAgentRun(prId)`, `useAgentEstimates(prId)` (enabled only with a `prId`).
  - `useInvalidateMultiAgentRun(id)`.
  - `multiRunActiveId(err: unknown): string | null`: `ApiError` with status 409 and code `multi_run_active` → `details.multi_agent_run_id`, following the `conflictDetails` pattern (`eval.ts:122`).
  - Finding actions reuse `useFindingAction` (C15). The results page additionally invalidates `multiAgentKeys.run(id)`.
- Satisfies: AC-45, AC-46 (plumbing), AC-69, AC-77, AC-89.
- Skills (load only if needed): react-best-practices; next-best-practices.
- Existing tests to keep green: `client/src/lib/hooks/*.test.tsx`.
- New tests (test-writer): `client/src/lib/hooks/multi-agent.test.tsx`: `multiRunActiveId` (409 → id; 429 → null); `useMultiAgentRun` has `retry: false`.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/lib/hooks/multi-agent.ts src/lib/hooks/keys.ts src/lib/format.ts 2>&1 | tail -n 40`
- Done when: the hooks compile against the S1 types and the key factory is only used from hooks.

### S13: Nav item, all i18n strings, RunHistory `queued`
- Wave: W4 · Package: client · Depends on: —
- Files: `client/src/vendor/ui/nav.ts` (modify `:21-40`); `client/messages/en/runs.json` (modify the `page.*` block `:122-147`); `client/messages/en/prReview.json` (modify the `runReview.*` block `:40-50`); `.../pulls/[number]/_components/RunHistory/RunHistory.tsx` (modify `:20-30,212`); the RunHistory i18n key, if its labels are i18n'd, in `prReview.json`.
- Change:
  - **nav.ts:** append `{ section: "GLOBAL", items: [{ key: "multi-agent", label: "Multi-Agent Review", icon: "Layers" /* or an existing IconName */, href: "/multi-agent" }] }` (AC-85; the label already exists in `shell.json:26`, and the active key is mapped at `helpers.ts:28`).
  - **runs.json `page.*`:** replace `meta` with "{count} agents · parallel fan-out · {duration} total · {cost}" (F11). Add every Configure run and results string from the spec:
    - Configure run: step labels; "Pick a pull request first"; "No pull requests yet"; "No past runs — no estimate"; "Select all"; "≈ {time} · {cost} · parallel fan-out"; "+ {n} without estimate"; "No estimate yet"; "Pick at least 2 agents"; "Run multi-agent review ({count})"; "View latest multi-agent review"; "A multi-agent review is already running for this PR"; "View it".
    - Results header: "Configure run"; "{count} selected agents · parallel".
    - Column states: "Queued", "Running", "Failed", "Cancelled", "No findings".
    - Column controls: "View trace — {agent}", "Cancel", "{count} findings".
    - Tabs and actions: "Columns"/"Tabs"; "Learn" + "Coming soon".
    - Disagree section: "Where agents disagree"; "Show only conflicts"; "Agents agree on every flagged location"; "No findings to compare"; "did not flag"; "Waiting for {count} agent(s) — groups update as they finish".
    - Page states: "Multi-agent review not found"; "Retry"; "Estimates unavailable".
    - Reuse `page.noAgents` (AC-59).
  - **prReview.json `runReview.*`:** "Pick agents to run", "Clear", "Run multi-agent review ({count})", "Run review", "disabled", "No agents yet — create one", "Open results"; keep `configureAgents` and `mergedWarning`.
  - **RunHistory:** a `queued` badge ("Queued"); the delete button hidden for `queued` as well as `running` (F1).
- Satisfies: AC-85 (+ the strings used by AC-36–99), F1.
- Skills (load only if needed): react-architecture; next-best-practices (next-intl).
- Existing tests to keep green: RunHistory tests (if present), app-shell nav tests (`git grep -l "NAV" client/src/components/app-shell`).
- New tests (test-writer): `client/src/components/app-shell/*.test.tsx` (AC-85: item with href `/multi-agent`, active on `/multi-agent/x`); RunHistory: a queued row shows "Queued" and no delete.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/vendor/ui/nav.ts "src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.tsx" 2>&1 | tail -n 40`
- Done when: the nav renders the GLOBAL section, the JSON files are valid, and RunHistory handles `queued`.

### S14: PR page "Pick agents to run" picker
- Wave: W5 · Package: client · Depends on: S11, S12, S13
- Files: `.../pulls/[number]/_components/RunReviewDropdown/RunReviewDropdown.tsx` (rewrite), `constants.ts`, `styles.ts`, `helpers.ts` (create: `initialChecked(agents)`, `startMode(count): 'none' | 'single' | 'multi'`), `index.ts`; `.../PrDetailHeader/PrDetailHeader.tsx` (only if a prop must be passed through, e.g. `prId` is already passed; no change expected).
- Change. Keep the export name and props (REC5). The trigger is the same "Run review" button and opens a custom popover (F10; portal not required in the header):
  - Merged warning on top when `warnMerged` (AC-44).
  - "Pick agents to run". One kit `Checkbox` per agent from `useAgents()`, with `label` = "name · ~{formatEstimateSeconds(mean)}" or "· —" from `useAgentEstimates(prId)` (AC-36, NFR-9). Enabled agents are pre-checked; disabled ones are labelled "disabled" (EC-15).
  - "Clear" unchecks all (AC-37). The run button is disabled at 0 (AC-38).
  - The label is "Run review" at 1 checked and "Run multi-agent review (N)" at 2 or more (AC-40).
  - With 1 checked → `useRunReview().mutateAsync({ prId, agentId })` (AC-39). With 2 or more → `useStartMultiAgentRun` (AC-40).
  - Both paths call `onRunStart`, `onRunsStarted(runIds)` (multi: `res.columns.map(c => c.run_id)`, AC-41) and `onRunSettled`.
  - After a multi start, show a `next/link` "Open results" → `/multi-agent/${id}` inside the popover/header area (AC-40).
  - "Configure agents…" → `router.push(\`/multi-agent?pr=${prId}\`)` (AC-42).
  - No agents → "No agents yet — create one" link to `/agents` and no checkboxes (AC-43).
  - Errors: `multiRunActiveId(err)` → the message plus a link to `/multi-agent/<id>` (AC-45); otherwise show `err.message` and keep the selection (AC-46).
  - All strings come from `prReview.runReview.*` (C16).
- Satisfies: AC-36–46, NFR-9 (checkbox names), NFR-11.
- Skills (load only if needed): react-architecture; react-best-practices.
- Existing tests to keep green: `.../RunReviewDropdown/RunReviewDropdown.test.tsx` asserts the removed "one or all" behaviour. The implementer **deletes only the obsolete cases** (listing them in the report) so the file stays valid; test-writer adds the new cases. Also `PrDetailHeader` and `PrDetailView` tests.
- New tests (test-writer): `RunReviewDropdown.test.tsx`:
  - AC-36: 3 agents, 2 enabled → 2 checked; "disabled" label; sample-0 → "—".
  - AC-37, AC-38.
  - AC-39: fetch mock gets one call to `/review` with `{agentId}`.
  - AC-40: href and label count. AC-41: `onRunsStarted` gets every run id. AC-42: router mock. AC-43. AC-44.
  - AC-45: 409 → message and link. AC-46: 429 → text, selection unchanged.
  - NFR-9: `getByRole("checkbox", { name: /Security.*~/ })`.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown/RunReviewDropdown.tsx" 2>&1 | tail -n 40`
- Done when: the picker renders, both start paths are wired, and typecheck passes.

### S15: Configure run page `/multi-agent`
- Wave: W6 · Package: client · Depends on: S12, S13
- Files: `client/src/app/multi-agent/page.tsx` (create; thin, wraps in `AppShell`, reads nothing itself); `client/src/app/multi-agent/_components/ConfigureRunView/{ConfigureRunView.tsx,useConfigureRun.ts,helpers.ts,constants.ts,styles.ts,index.ts}` (create), plus nested `_components/{PrPicker,AgentEstimateCard,EstimateLine}/` as needed.
- Change:
  - `useActiveRepo()` + `usePulls(repoId)`. The PR list is newest first, as "#number · title" with merged/closed markers (AC-49). Empty → "No pull requests yet" + a link to `/repos/${repoId}/pulls` (AC-50).
  - `?pr=` preselects only if the PR is in the active repo's list (AC-48, EC-19). Selecting a PR sets `?pr` via `useSetSearchParam`.
  - No PR → step 2 placeholder "Pick a pull request first" and a disabled button (AC-47).
  - With a PR: `useAgents()` + `useAgentEstimates(prId)`. One card per agent with a `Checkbox` (label = name + estimate), the estimate "{formatEstimateSeconds} · {formatCost}" or "No past runs — no estimate", and `last_summary` as plain text when non-null (AC-51, AC-52). Enabled agents pre-checked.
  - "Select all" (AC-53).
  - `helpers.ts` holds the pure `estimateLine(checked: AgentRunEstimate[], cap: number) → { timeMs, cost, withoutEstimate } | null`: time = max(max mean, sum ÷ cap); cost = sum of non-null mean costs; agents with `sample_size 0` are excluded and counted (AC-54, AC-55).
  - Fewer than 2 checked → disabled with "Pick at least 2 agents" (AC-56).
  - Run → `useStartMultiAgentRun` → `router.push(/multi-agent/${id})` (AC-57). 409 and other errors are handled as in S14 (AC-45, AC-46).
  - `useLatestMultiAgentRun(prId)` → "View latest multi-agent review" link with a relative time (AC-58).
  - No agents → the `EmptyState` from `runs.page.noAgents` with "Go to Agents" (AC-59).
  - Estimate error → cards without estimates, a "Retry" (refetch) button, and the run button still usable (AC-60).
- Satisfies: AC-45–60, NFR-9, NFR-11.
- Skills (load only if needed): react-architecture; next-best-practices (`useSearchParams` needs a Suspense boundary in the App Router page); react-best-practices.
- Existing tests to keep green: none.
- New tests (test-writer): `ConfigureRunView.test.tsx` covering AC-47–60 and AC-45/46 per the spec Verify hints; `helpers.test.ts` for AC-54 (8.2/7.4/6.9/7.1 s, cap 4 → "≈ 8.2s", $0.20; 6×4 s, cap 4 → "≈ 6.0s") and AC-55.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/app/multi-agent/_components/ConfigureRunView/ConfigureRunView.tsx src/app/multi-agent/_components/ConfigureRunView/helpers.ts 2>&1 | tail -n 40`
- Done when: the page renders all states and typecheck passes.

### S16: Results page `/multi-agent/[multiRunId]`
- Wave: W7 · Package: client · Depends on: S11, S12, S13
- Files: `client/src/app/multi-agent/[multiRunId]/page.tsx` (create; thin); `client/src/app/multi-agent/[multiRunId]/_components/MultiAgentResultsView/{MultiAgentResultsView.tsx,useMultiAgentResults.ts,helpers.ts,constants.ts,styles.ts,index.ts}` and nested `_components/{ResultsHeader,ColumnsView,AgentColumnCard,TabsView,AgentSummaryCard,DisagreeSection,GroupRow}/` (create).
- Change:
  - **Data:**
    - `useMultiAgentRun(id)`. Pending → skeleton columns (AC-87). 404 → "Multi-agent review not found" + a "Configure run" link (AC-88). Other errors → `ErrorState` + Retry, no auto-retry (AC-89).
    - `useRunEvents(runIdsOfQueuedOrRunningColumns)` on mount and after reload (AC-86). Per-column latest message = the last event with `e.runId === col.run_id` (F12).
    - When the stream reports `running=false` after `true`, or a `result`/done arrives for a column, invalidate `multiAgentKeys.run(id)` once (AC-69, NFR-4).
  - **Header (AC-61):** a "Configure run" link (`/multi-agent?pr=<pr_id>`), the title, "{N} selected agents · parallel", "#number · title", and "{N} agents · parallel fan-out · {duration} total · {formatCost(total)}". No "worktrees" text.
  - **View switch:** an `aria-pressed` toggle pair; `?view=tabs|columns` via `useSetSearchParam` (AC-62, NFR-9).
  - **Columns:** request order. Each header has name, status text plus icon, score only when done, duration and `formatCost`. Findings are sorted by severity then file:line, with title and `file:line` (`formatFindingLocation`). Footer: a "View trace — {agent}" button and the count (AC-63).
    - States: Queued (AC-64); Running + an elapsed seconds timer from `started_at` (1 s `setInterval`) + the latest log message (AC-65); Failed + error as plain text (AC-66); Cancelled (AC-67); done with no findings → score + "No findings" (AC-68).
    - Cancel on queued/running → `useCancelRun` for that run id (AC-71).
    - Clicking a finding → `?view=tabs&agent=<run_id>&finding=<id>`; that tab is selected, the card is `defaultExpanded` and focused via a ref (AC-72, NFR-9).
    - Each column scrolls on its own and titles wrap (EC-23).
  - **Tabs:** tablist with arrow keys (kit `Tabs` if it supports it, otherwise roving `tabIndex`; NFR-9). Labels are name + score, or the status text (AC-74). The first tab is the default.
    - Summary card: score, summary (plain text), "View trace — {agent}", duration, cost (AC-75, AC-90).
    - Findings use the shared `FindingCard` with `onAction` → `useFindingAction().mutate({ findingId, action, prId })`, then invalidate `multiAgentKeys.run(id)` (AC-76, AC-77). `EvalCaseAction` renders through FindingCard (AC-78).
    - Below each card, a disabled "Learn" button with `aria-disabled` and a "Coming soon" tooltip. No Reply (AC-79).
  - **Disagree section** (in both modes): groups with `file:line` + title and one cell per take: agent name + (severity badge + title | "did not flag" | the status text), using text plus icons (AC-80, NFR-9). Triage state comes from the take findings (AC-76).
    - "Show only conflicts" is a labelled `Toggle` inside `<label>`, off by default (AC-81; `client/insights.md` "Kit Toggle has no accessible name").
    - Empty conflicts → "Agents agree on every flagged location" (AC-82). No groups → "No findings to compare" (AC-83).
    - "Waiting for {n} agent(s) — groups update as they finish" while any column is queued/running (AC-84).
  - **Drawer:** a single `trace` URL param. Render `<RunTraceDrawer runId agentName prNumber findings={col.findings} running={col.status==='queued'||col.status==='running'} onClose>` from `@/components/run-trace/RunTraceDrawer` only when `trace` matches a column's `run_id` (AC-70, AC-90, AC-96–99). `onClose` removes `trace` and restores focus to the opening button (stored ref; AC-95, NFR-9). The param survives view switches (EC-28).
  - A polite `aria-live` region announces column status changes only (NFR-9). `prefers-reduced-motion` stops the elapsed and ring animations (NFR-9). All LLM text renders as plain text or `Markdown` (C17, NFR-8).
- Satisfies: AC-61–99, AC-100 (consumer side), NFR-4, NFR-8, NFR-9, NFR-11.
- Skills (load only if needed): react-architecture (split ColumnsView/TabsView/DisagreeSection, logic in `useMultiAgentResults` and `helpers.ts`); react-best-practices; next-best-practices.
- Existing tests to keep green: the moved `RunTraceDrawer.test.tsx` and `FindingCard.test.tsx`.
- New tests (test-writer): `MultiAgentResultsView.test.tsx` and component tests covering AC-61–99 per the spec Verify hints. Each AC's Verify hint is the case list, including:
  - AC-65 with fake timers; AC-69 invalidated once; AC-70 drawer props per column;
  - AC-72 focus; AC-76 accepted state in card and group; AC-77 query-client spy;
  - AC-79 `aria-disabled`; AC-80 3 cells; AC-81–84;
  - AC-86 `useRunEvents` subscribed with the running id; AC-88/89; AC-91–99 drawer cases.
  
  Also: NFR-8 (`<img src=x onerror=alert(1)>` title is literal in Columns, Tabs and groups), NFR-9 (roles, names, `aria-pressed`/`aria-selected`, focus returns after Close, reduced-motion), NFR-4, NFR-11. `helpers.test.ts` covers column finding sort and live-message selection.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/multi-agent/[multiRunId]/_components/MultiAgentResultsView/MultiAgentResultsView.tsx" "src/app/multi-agent/[multiRunId]/_components/MultiAgentResultsView/helpers.ts" 2>&1 | tail -n 40`
- Done when: the page renders loading, error, 404, Columns, Tabs, disagree and drawer states, and typecheck passes.

### S17: E2E flow
- Wave: W8 · Package: e2e · Depends on: S10, S14, S15
- Files: `e2e/specs/13-multi-agent.flow.json` (create; format as `e2e/specs/03-agents.flow.json`).
- Change: open `{BASE}/` → click the "Multi-Agent Review" sidebar item → wait for the URL `/multi-agent` → text "Pick a pull request first" (AC-47, AC-85) → select PR #482 → seeded agent names visible + "No past runs — no estimate" (AC-51, AC-52, EC-25) → open the PR #482 page → click "Run review" → "Pick agents to run" with seeded agents as checkboxes (AC-36). **No run is started** (C20).
- Satisfies: AC-36, AC-47, AC-51, AC-52, AC-85 (e2e level), AC-101 (flow 04 still passes).
- Skills (load only if needed): none (e2e is skipped by the routing table).
- Existing tests to keep green: `e2e/specs/04-pr-findings.flow.json`.
- New tests (test-writer): this flow is the test. The implementer may author it because it is a plan step, or leave it to test-writer if the executor prefers; state which in the report.
- Verify: `python3 -m json.tool e2e/specs/13-multi-agent.flow.json > /dev/null && echo ok` (run by the implementer; the full e2e run is `./scripts/e2e.sh`, which needs the stack).
- Done when: the JSON is valid and its steps reference only seeded data.

## Requirements coverage
| Requirement | Step(s) | Test (owner) |
|-------------|---------|--------------|
| AC-1 | S1, S2, S8, S9, S10 | server/test/multi-agent.it.test.ts (it, test-writer) |
| AC-2 | S1, S10 | multi-agent-contracts.test.ts + multi-agent.it.test.ts (test-writer) |
| AC-3, AC-4, AC-5, AC-6, AC-7 | S8, S9, S10 (AC-7 also S4/S5/S6) | multi-agent.it.test.ts (test-writer) |
| AC-8, AC-11, AC-12, AC-13, AC-14, AC-17 | S4, S5 | multi-agent-executor.test.ts (unit, test-writer) |
| AC-9, AC-10 | S3 | multi-agent-config.test.ts (unit, test-writer) |
| AC-15, AC-21, AC-22, AC-27 | S7, S9 | multi-agent-helpers.test.ts (unit, test-writer) |
| AC-16 | S4 | multi-agent.it.test.ts (test-writer) |
| AC-18, AC-19, AC-20, AC-23, AC-24 | S8, S9, S10 | multi-agent.it.test.ts (test-writer) |
| AC-25, AC-26, AC-28 | S8, S9, S10 | multi-agent.it.test.ts (test-writer) |
| AC-29–AC-35, AC-102 | S7 | multi-agent-grouping.test.ts (unit, test-writer) |
| AC-36–AC-46 | S14 (AC-45/46 also S15) | RunReviewDropdown.test.tsx, ConfigureRunView.test.tsx (test-writer); e2e 13 |
| AC-47–AC-60 | S15 | ConfigureRunView.test.tsx + helpers.test.ts (test-writer); e2e 13 |
| AC-61–AC-79 | S16 | MultiAgentResultsView tests (test-writer) |
| AC-80–AC-84 | S16 | DisagreeSection tests (test-writer) |
| AC-85 | S13 | app-shell nav test (test-writer); e2e 13 |
| AC-86–AC-89 | S16 | MultiAgentResultsView tests (test-writer) |
| AC-90–AC-99 | S16 (drawer reused from S11) | MultiAgentResultsView tests (test-writer) |
| AC-100, AC-101 | S11 | moved drawer/TraceBody/FindingCard tests (existing) + import-boundary.test.ts (test-writer); e2e 04 |
| NFR-1 | S5 | multi-agent-executor.test.ts (test-writer) |
| NFR-2 | S7, S10 | grouping benchmark (unit) + timed GET (it), soft (test-writer) |
| NFR-3 | S8, S10 | timed estimates (it), soft (test-writer) |
| NFR-4 | S16 | results tests (test-writer) |
| NFR-5 | S5, S7, S9 | executor call count (test-writer) |
| NFR-6 | S8, S9, S10 | multi-agent.it.test.ts second-workspace cases (test-writer) |
| NFR-7 | S1, S3, S8, S10 | AC-2/4/5/9/10 tests (test-writer) |
| NFR-8 | S16 (S14/S15 plain text) | XSS fixture tests (test-writer) |
| NFR-9 | S14, S15, S16 | role/name/focus tests (test-writer) |
| NFR-10 | S9 | multi-agent-service.test.ts logger spy (test-writer) |
| NFR-11 | S14, S15, S16 | results tests render SeverityBadge/FindingCard/formatCost (test-writer) |
| NFR-12 | S1 | server/test/shared-parity.test.ts (existing) |

## Final verification
- server: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest run --exclude '**/*.it.test.ts' 2>&1 | tail -n 40` · `pnpm exec vitest run .it.test 2>&1 | tail -n 40` (DB code changed; needs Docker; uses testcontainers, **not** the shared dev DB)
- client: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm test 2>&1 | tail -n 40`
- parity: `diff -r server/src/vendor/shared client/src/vendor/shared 2>&1 | tail -n 20` (expect no output)
- boundary: `git diff --name-only $(git merge-base HEAD main)..HEAD -- ci agent-runner mcp reviewer-core 2>&1 | tail -n 5` (expect no output)
- e2e (optional, full stack): `./scripts/e2e.sh 2>&1 | tail -n 40`
(All of the above run once, by plan-verifier's final pass.)

## Execution handoff
- multi-agent: main thread runs `/execute-plan docs/plans/PLAN-04-multi-agent-review.md`. That means:
  1. One `implementer` per wave, given the plan path and wave ID, in this order: W1 → (W2 ∥ W4) → (W3 after W2) → (W5 ∥ W6 ∥ W7 after W4) → W8 after W3, W5 and W6.
  2. Gate 1: `architecture-reviewer` with *Notes for reviewers* ∥ `plan-verifier` in completeness mode, then fix rounds.
  3. Gate 2: `plan-verifier` in final mode with `tests: pending`.
  4. `/security-review` (flagged yes below), then `doc-writer` (server/CLAUDE.md module table + routes, client/CLAUDE.md route map, a `docs/features/multi-agent-review.md` page, `MULTI_AGENT_CONCURRENCY` in the env table).
  
  Afterwards the user runs `test-writer` by hand on the *New tests* lines, then re-runs Gate 2 without `tests: pending`.

## Risks / open questions
- **Shared Postgres, boot reaper (F10).** `server/src/app.ts:82-83` assumes one API instance per DB, but feature-a and feature-b share one Postgres.
  - Restarting either worktree's API fails the other's `running` rows (already true today).
  - After S4, this worktree's reaper also fails feature-b's `queued` rows (feature-b creates none) and its `running` rows.
  - Mitigation: avoid restarting the API while the other worktree has runs in flight. Integration tests use isolated testcontainers.
- **Migration ordering (user decision 2a).** `0018` is generated but **not** applied to the shared dev DB. feature-a and feature-b both branch from `0017_marvelous_ultimo`.
  - Whichever branch merges second must delete its `0018` and re-run `pnpm db:generate` on top of the other.
  - drizzle's migrator skips any migration whose journal `when` is older than the latest one already applied, so applying both branches' `0018` files to one DB in the wrong order silently loses one.
  - Before applying to the shared DB: confirm feature-b's migration state, then run `pnpm db:migrate` once, on the merged sequence.
- **REC8: two extra columns beyond the spec's Module interactions.** These are `agent_runs.multi_agent_position` and `multi_agent_runs.finished_at`, needed for AC-1/AC-63 order and AC-22 wall clock. If the user objects, the fallback is explicit `ran_at` offsets for order plus no wall clock for reaped runs; that changes S2, S4, S7 and S8. Wall clock for a multi-run failed by the reaper is null, because `finished_at` is set by the reaper only when every column is terminal.
- **REC9 changes `completeAgentRun` for single runs too.** A cancelled single run now stays `cancelled` instead of being overwritten when the runner finishes. Its review and findings may still be persisted by the runner, as today. Reviewers should confirm that is acceptable.
- **`POST /runs/:id/cancel` is not workspace-scoped** (`server/src/modules/reviews/routes.ts:115-119`; `service.cancelRun(runId)` takes no workspace). This predates SPEC-04; the results page reuses it unchanged. Flagged, not fixed (out of scope).
- **MCP `get_findings` wording (REC7, not applied).** A queued run of a multi-run reads "Review is being finalized; call get_findings again in ~10s" (`mcp/src/tools/get-findings.ts:47-62`). Harmless; mcp is out of scope.
- **The executor's shared pre-work log fans out to every column** (EC-3). A queued column's live log shows diff and intent lines before it starts. This is expected and documented in the spec.
- **Kit `Tabs` arrow-key support is unverified.** If the kit lacks it, S16 implements roving `tabIndex` locally.
- **Rate-limit test (F9)** needs a non-test `nodeEnv` app; if that is impractical in testcontainers, test-writer should "ask `researcher`" about @fastify/rate-limit test setup.

## Escalate if
- `pnpm db:generate` emits anything other than additive `ADD COLUMN`/`ADD CONSTRAINT`/`CREATE INDEX`, or asks an interactive question.
- Any step would require running `pnpm db:migrate` against the shared dev DB, or touching `ci/`, `agent-runner/`, `mcp/` or `reviewer-core/`.
- Making the capped path work would require changing the sequential `executeRuns` path or the `POST /pulls/:id/review` contract/response.
- Moving the drawer or FindingCard needs anything beyond import-path changes (props, markup, behaviour), or a moved test fails for a non-path reason.
- `shared-parity.test.ts` reports drift outside `contracts/observability.ts`.
- The existing `RunReviewDropdown.test.tsx` cannot be reduced to still-valid cases without rewriting it (leave it to test-writer and report).
- A required ordering or timing fact can't be computed from the S2 schema without another column.

## Notes for reviewers
- **New routes:** 4 routes in `server/src/modules/multi-agent/routes.ts`. Check input validation (`MultiAgentRunRequest`, `IdParams`), workspace scoping on every query (NFR-6), and the rate limit on start (AC-5).
- **SQL:** `pg_advisory_xact_lock(hashtext($prId))` and the window-function estimate query in `multi-agent/repository.ts`. Bound parameters only; there must be no string interpolation into `sql`.
- **Concurrency:** `PQueue` in `run-executor.ts`. Check the guarded `markRunStarted` (queued → running) and `completeAgentRun`'s new `WHERE status IN ('queued','running')` (REC9; also affects single runs).
- **Boot reaper:** now also fails `queued` rows and finalizes `multi_agent_runs.finished_at`; shared-DB caveat in Risks.
- **Prompt/grounding:** unchanged. Each agent still calls `reviewPullRequest()` once; LLM text is never re-fed to a prompt (C9, NFR-5, NFR-8).
- **LLM-written text on new pages:** titles, summaries, last summaries and error messages must render as plain text or `Markdown`; check there is no `dangerouslySetInnerHTML` (NFR-8).
- **Existing gap, not fixed:** `POST /runs/:id/cancel` is not workspace-scoped.
- **Layering:** `multi-agent` reaches reviews only through `reviews/public.ts`. The client results page imports the drawer and FindingCard only from `client/src/components/**` (AC-100).
- security-review: yes
