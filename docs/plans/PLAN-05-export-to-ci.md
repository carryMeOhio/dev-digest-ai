# Development Plan: Export to CI
**Goal:** Let an agent author deploy an agent to GitHub Actions through a four-step wizard that opens a `devdigest/ci` PR (or downloads a zip). CI results are pulled back on Refresh into `agent_runs` (`source='ci'`) and `ci_runs`, and shown on a global CI Runs page and the agent's CI tab. · **Packages:** server (incl. `server/src/vendor/shared`), client (incl. `client/src/vendor/shared`), agent-runner, repo scripts · **Spec:** docs/specs/SPEC-05-export-to-ci.md (Status: approved, input only) · **Plan file:** docs/plans/PLAN-05-export-to-ci.md · **Execution mode:** multi-agent (user decision, 2026-12-19) · **Status:** READY

Report locations for `/execute-plan`: `docs/plans/PLAN-05/reports/` (impl-W1.md … impl-W5.md, gate1-*.md, gate2-final.md, docs.md, tests.md). PLAN-04 belongs to feature-a, so this plan is PLAN-05.

## Decisions (user, 2026-12-19)
- **D1, execution mode:** multi-agent via `/execute-plan`.
- **D2, slugs:** derived from `name` (lowercase, non-alphanumerics → `-`). Skill slugs are de-duplicated inside one agent with `-2`, `-3`. Two agents with the same name in one repo collide; this is accepted as a known limitation of the base (see Risks).
- **D3, CI run status and link:** a valid artifact gives `succeeded` (findings > 0) or `no_findings` (0); a missing or bad artifact gives `failed`. "View" links to the workflow run's `html_url`, not a per-job URL.
- **D4, re-install status:** re-install keeps an existing installation's status, so an `active` row stays `active`. Only a new row starts as `pending`. SPEC-05 AC-28 was updated to match (REC7 changed).
- **D5, migration number:** generate normally; renumber at merge if it clashes with feature-a's migration.

## Requirements review
- **Requirements:** AC-1…AC-90 and NFR-3…NFR-11, using the spec's IDs unchanged. Removed or merged IDs (AC-13, 33, 34, 56, 57, 59, 67, 71, 80, 85, 91, NFR-1, 2, 10, 12) are not planned. Everything in NG-11 stays deferred.
- **Feasibility checks against the code** (the spec is approved, so only these were checked):
  - **F1:** `agent-runner/dist` does not exist in this worktree. Preview and install need `pnpm build` in `agent-runner` first. `ncc` needs `reviewer-core/node_modules` (agent-runner/insights/INSIGHTS.md "What Doesn't Work").
  - **F2:** `CiExportInput.action`/`base` are not used by any module, because `server/src/modules/ci/` does not exist. The plan removes them. Zip is client-side (AC-37) and `base` comes from `repos.default_branch` (EC-6).
  - **F3:** AC-23 needs an adapter change. `commitFiles` always parents on the existing branch head (`server/src/adapters/github/octokit.ts:294-300`). The plan adds an optional `resetToBase` to `CommitFilesPayload`.
  - **F4:** `GitHubClient` has no workflow-run or artifact methods, so two are added (spec "Module interactions"). Only `OctokitGitHubClient` and `MockGitHubClient` implement the interface.
  - **F5:** `yaml` is not a server or client dependency (agent-runner has it). `fflate` is in the server only. The plan adds `yaml` to server and client, and `fflate` to client.
  - **F6:** The kit `Modal` has no `role="dialog"`, no focus trap and no Escape handling (`client/src/vendor/ui/kit/Modal.tsx`, client/insights.md "Kit Modal: no Escape handling"). The wizard supplies these itself.
  - **F7:** `client/src/vendor/ui/nav.ts` has no `ci-runs` item, though `app-shell/helpers.ts:38` and `shell.json:28` do. The plan adds the item.
  - **F8:** `ExportWizardSteps` (`client/src/vendor/ui/ExportWizardSteps.tsx`) lacks `aria-current` and completed text (AC-2). The plan makes a small edit.
  - **F9:** `ci_runs` has no link to `agent_runs`, so after an agent is deleted a CI run can't be tied to a workspace. The plan adds `agent_run_id`, `github_run_id`, `verdict` and `repo`.
- **Assumptions:**
  - `ci_installations` and `ci_runs` are empty everywhere (no code reads or writes them), so adding NOT NULL columns with defaults is safe.
  - The shared vendor trees are byte-identical today (`diff -rq server/src/vendor/shared client/src/vendor/shared` printed nothing).
  - `container.github()` throws `ConfigError` when the token is missing (`server/src/platform/container.ts:166-173`). The service maps that to `github_token_missing`.

## Recommendations
| # | Recommendation | Why | Status |
|---|----------------|-----|--------|
| REC1 | Preview is a separate route, `POST /agents/:id/export-ci/preview`, reusing `CiExportInput` and returning `CiFile[]`. The `workflow` field is ignored there. | One schema covers both calls, and the wizard regenerates on Configure changes (AC-16). No new input contract is needed. | Applied |
| REC2 | Put the whole ingest in a single transaction per workflow run. Insert `agent_runs`, then `ci_runs` with `ON CONFLICT (github_run_id) DO NOTHING RETURNING`. If nothing is returned, roll back. | A unique index plus rollback makes AC-55 atomic when two refreshes overlap, with no lock code. | Applied |
| REC3 | Store the workflow file name on the installation (`workflow_file`). | Refresh must query the workflow that was installed. Re-deriving the slug from the agent name breaks after a rename (EC-35). | Applied |
| REC4 | Dedupe by `github_run_id` already stored, instead of a "newer than last ingested" cursor. | Same result for AC-50, with no cursor state. | Applied |
| REC5 | Share one `CiRunsTable` component between the CI Runs page and the CI tab. Put it in `client/src/components/ci/`. | Both screens show the same columns (AC-61, AC-74). `client/src/components/project-context/` is the precedent for shared components. | Applied |
| REC6 | Resolve the runner bundle path with a constant, `new URL('../../../../agent-runner/dist/index.js', import.meta.url)`, and read it through an injectable function on the service. | Tests can then fake a missing bundle for AC-12 without touching disk. | Applied |
| REC7 | Re-install keeps the existing status (new rows start `pending`); flip to `active` on any ingested run (AC-84). | An active repo shouldn't fall back to "Pending" on re-export. AC-28 updated (D4). | Applied |

## Scope
- **In scope:**
  - Contracts: `eval-ci.ts` and `adapters.ts`, in both vendored copies.
  - Server: schema columns and a migration, a new `modules/ci` module (generate, preview, install, tab data, run list, refresh and ingest), GitHub adapter methods, mock options.
  - agent-runner: `DEVDIGEST_AGENT` manifest selection, artifact verdict and blockers.
  - Scripts: `dev.sh` and `e2e.sh` build the runner.
  - Client: hooks and keys, i18n, nav item, `ExportWizardSteps` accessibility edit, the CI Runs page and shared table, the agent CI tab with Fail CI on, and the wizard with zip and discard-confirm.
- **Out of scope (implementation must not touch):**
  - All of NG-1…NG-11.
  - `server/src/modules/pulls/**`, `server/src/modules/reviews/**` (including run history and the PR list), `multi_agent_runs`, and the PR feed (feature-a, NG-5).
  - `reviewer-core/**`, `mcp/**`, `e2e/**`.
  - The seed.
  - `ConfigTab`'s existing `ci_fail_on` select.
  - Writing new tests (test-writer owns them).

## Context consulted
- `docs/specs/SPEC-05-export-to-ci.md` (full), root `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md`, `agent-runner/CLAUDE.md`, `agent-runner/insights/INSIGHTS.md`, `docs/plans/PLAN-03-user-evals.md` (format, constraints), `.claude/skills/pr-self-review/SKILL.md` (File routing).
- **Server code read:**
  - `db/schema/{ci,runs,agents,skills,repos}.ts`
  - `vendor/shared/contracts/eval-ci.ts:53-163`, `vendor/shared/adapters.ts:98-177`
  - `adapters/github/octokit.ts:270-350`, `adapters/mocks.ts:148-243`
  - `platform/container.ts:60-250`, `modules/index.ts`
  - `modules/_shared/context.ts`, `modules/brief/routes.ts`, `modules/eval/{constants,public,repository}.ts`
  - `modules/agents/repository.ts:88-242`, `modules/reviews/skills.ts`, `app.ts:60-100`
- **agent-runner code read:** `src/{index,manifest,artifact,run,skills}.ts`.
- **Client code read:**
  - `lib/repo-context.tsx` (`useActiveRepo`), `lib/hooks/{eval,agents,keys}.ts`
  - `AgentEditor/{AgentEditor.tsx,constants.ts}`, `EvalsTab/useEvalsTab.ts`, `ConfigTab.tsx:105-135`
  - `vendor/ui/{nav.ts,nav.test.ts,ExportWizardSteps.tsx,kit/Modal.tsx}`
  - `messages/en/{ci,agents,shell}.json`, `app/eval/**`
- **Scripts read:** `scripts/{dev,e2e}.sh`.
- **Insights used (by title):**
  - server: "Vendored shared contracts drift…", drizzle-kit NOT NULL entries.
  - client: "Kit Modal: no Escape handling…", "jsdom has no Blob.prototype.arrayBuffer".
  - agent-runner: "pnpm typecheck needs reviewer-core node_modules", "Open Questions: post_as".

## Constraints (must hold)
| # | Constraint | Source |
|---|------------|--------|
| C1 | "Source code dependencies only point inward." Routes call services only. "Route calls `service.get(id)`; the service calls the repository." | onion-architecture §The Dependency Rule; rules/anti-patterns.md §2 (as quoted in PLAN-03 C1) |
| C2 | Repositories are the "**Only** place Drizzle is imported inside a module". Services "depend only on port interfaces via `app.container`". | onion-architecture §Mapping to DevDigest |
| C3 | Zod contracts in `@devdigest/shared` are the single source for request validation and response serialization. "No Drizzle imports. No Fastify imports." | CLAUDE.md §Project overview; onion §Mapping |
| C4 | Both vendored trees must stay equal. Edit the server tree first, then copy each changed file verbatim to `client/src/vendor/shared`. Verify with `diff -rq`. | spec NFR-11; PLAN-03 C5 |
| C5 | Services throw `AppError(code, message, status)` for non-500s. Invalid input is rejected by the route Zod schema (422) before the handler runs. | server/CLAUDE.md §Error handling |
| C6 | Modules are registered statically in `server/src/modules/index.ts`. Each is a Fastify plugin: `routes.ts` → `service.ts` → `repository.ts`. | server/CLAUDE.md §Module structure |
| C7 | After schema edits run `pnpm db:generate`, read the SQL, then `pnpm db:migrate`. Migrations are never applied on boot. Give new NOT NULL columns on existing tables a `.default(...)`. | CLAUDE.md §DB schema; server/insights.md drizzle-kit entries |
| C8 | Secrets only through `SecretsProvider`. Never log or return the token. The workflow references secrets only as `${{ secrets.NAME }}`. | CLAUDE.md; spec NFR-5 |
| C9 | CI routes are workspace-scoped through `getContext(container, req)` (`modules/_shared/context.ts:14`). Out-of-workspace ids return 404. | spec NFR-6 |
| C10 | Zero LLM calls in preview, export and refresh. | spec NFR-9 |
| C11 | agent-runner must keep `groundFindings`, `assemblePrompt` and the deterministic gate untouched. The exit code comes from the gate, never from model output. | agent-runner/CLAUDE.md §Consuming reviewer-core |
| C12 | Client: pages are thin and delegate to `_components/<Name>/`. Hooks are imported from `@/lib/hooks/ci` directly (no barrel). Query keys come only from `lib/hooks/keys.ts`. API access goes through `lib/api.ts`. | client/CLAUDE.md §Data layer; client/insights.md |
| C13 | Kit Modal: add a local Escape `keydown` listener in the consumer. The dialog role, label and focus handling are the wizard's job. | client/insights.md "Kit Modal: no Escape handling…" |
| C14 | User-facing copy goes in `client/messages/en/*.json`, not inline. | client/CLAUDE.md |
| C15 | Untrusted text (agent names, statuses, URLs, GitHub messages) renders as React text. Render a link only when the URL starts with `https://github.com/`. | spec NFR-3 |
| C16 | In unit tests, `Uint8Array` assertions are used for zip (jsdom has no `Blob.prototype.arrayBuffer`). | client/insights.md |
| C17 | Any test importing `server/test/helpers/pg.ts` must be named `*.it.test.ts`. | CLAUDE.md §Testing conventions |

## Reuse
- `server/src/vendor/shared/contracts/eval-ci.ts:57-163`: `CiFile`, `AgentManifest`, `CiExportInput`, `CiExport`, `CiRun`, `CiResultArtifact`. Extended in S1.
- `server/src/vendor/shared/adapters.ts:155-163`: `commitFiles`, `openPullRequest`, `findOpenPr`, used in S5.
- `server/src/modules/reviews/skills.ts:8-10` `activeSkills(links)`: used in S4 so only enabled skills ship (AC-6).
- `server/src/modules/agents/repository.ts:88,228` `getById`, `linkedSkills`: via `container.agentsRepo` (`container.ts:101`), S4/S5.
- `server/src/modules/repos/repository.ts:24` `findByFullName(ws, fullName)`: same query pattern, written locally in the ci repository (S5). Don't import another module's repository.
- `server/src/modules/_shared/{context.ts,schemas.ts}`: `getContext`, `IdParams`, S5.
- `server/src/modules/eval/repository.ts` (constructor takes `Db`, imports `* as t from '../../db/schema.js'`): pattern for S5.
- `server/src/adapters/mocks.ts:148-243` `MockGitHubClient` (`committed`, `openedPrs`): extended in S3.
- `server/src/platform/container.ts:166` `github()`: S5.
- `agent-runner/src/run.ts`, `manifest.ts`, `artifact.ts`, `index.ts`: extended in S8.
- Client: `lib/repo-context.tsx:58` `useActiveRepo`, `lib/hooks/agents.ts:62` `useUpdateAgent`, `lib/hooks/eval.ts` (hook style), `lib/format.ts:7` `formatCost`, `vendor/ui/ExportWizardSteps.tsx`, `vendor/ui/kit/Modal.tsx`, `ConfigTab.tsx:118` (Fail CI on options and labels), `EvalsTab/useEvalsTab.ts` (tab orchestration pattern).

## Waves
| Wave | Steps | Package(s) | Depends on | Parallel with | Files (union) |
|------|-------|------------|------------|---------------|---------------|
| W1 | S1, S2 | server shared contracts + client vendor copy, DB | — | — | `server/src/vendor/shared/{contracts/eval-ci.ts,adapters.ts}`, `client/src/vendor/shared/{contracts/eval-ci.ts,adapters.ts}`, `server/src/db/schema/ci.ts`, `server/src/db/migrations/0018_*.sql` (+ `meta/`) |
| W2 | S3, S4, S5, S6 | server | W1 | W3, W4 | `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts`, `server/src/modules/ci/{constants,generate,repository,service,ingest,routes}.ts`, `server/src/modules/index.ts`, `server/package.json` (+ lockfile) |
| W3 | S7, S8 | agent-runner, scripts | W1 | W2, W4 | `agent-runner/src/{manifest,artifact,run,index}.ts`, `scripts/dev.sh`, `scripts/e2e.sh` |
| W4 | S9, S10 | client | W1 | W2, W3 | `client/src/lib/hooks/{ci.ts,keys.ts}`, `client/messages/en/ci.json`, `client/src/vendor/ui/{nav.ts,ExportWizardSteps.tsx}`, `client/src/components/ci/CiRunsTable/**`, `client/src/app/ci-runs/**` |
| W5 | S11, S12 | client | W4 | W2, W3 | `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts,_components/CiTab/**}`, `client/messages/en/ci.json`, `client/package.json` (+ lockfile) |

Parallel waves (W2, W3, W4) share no file. W4 and W5 are sequential because both edit `ci.json`. W5 may only import from `components/ci/**` and `lib/hooks/ci.ts`. If either needs a change, escalate. `agent-runner` imports contracts from the server copy by alias, so W3 waits for W1 only.

## Steps

### S1: Contracts (both vendored copies)
- Wave: W1 · Package: server/src/vendor/shared → client/src/vendor/shared · Depends on: —
- Files: `server/src/vendor/shared/contracts/eval-ci.ts` (modify, `:57-163`), `server/src/vendor/shared/adapters.ts` (modify, `:128-177`). Then copy both files verbatim to `client/src/vendor/shared/`.
- Change, in `eval-ci.ts`:
  - Keep `CiTarget` (still used by `CiInstallation.target_type`). Add `CiTrigger = z.enum(['opened','synchronize','reopened'])`, `CiPostAs = z.enum(['github_review','pr_comment','none'])` and `CiInstallationStatus = z.enum(['pending','active'])`.
  - `CiExportInput = { repo: string.min(1) ("owner/name"), target: z.literal('gha').default('gha'), post_as: CiPostAs.default('github_review'), triggers: z.array(CiTrigger).min(1).default(['opened','synchronize']), workflow: z.string().max(65536).optional() }`. Remove `action` and `base`. Keep the `CiExportInputBody` export. Unknown keys are stripped, which satisfies AC-26.
  - `CiInstallation`: add `status`, `agent_version: int`, `triggers: CiTrigger[]`, `post_as`, `last_run_status: string|null`, `last_run_at: string|null`.
  - `CiRun`: add `verdict: Verdict.nullish()` (import `Verdict` from `./findings`) and `repo: string.nullish()`. Keep every existing field.
  - `CiResultArtifact`: add optional `verdict: Verdict.nullish()` and `blockers: int.nullish()` (NFR-11).
  - New: `CiTabData = { installations: CiInstallation[], runs: CiRun[] }`, `CiRefreshResult = { ingested: int }`, `CiErrorCode = z.enum(['runner_bundle_missing','provider_not_supported','github_token_missing','github_error'])`.
- Change, in `adapters.ts`:
  - `CommitFilesPayload.resetToBase?: boolean`, documented as "parent the commit on `base`'s head even if `branch` exists".
  - `WorkflowRunSummary = { id: number; url: string; conclusion: string|null; ranAt: string; prNumber: number|null }` and `RunArtifactResult = { kind:'ok'; text:string } | { kind:'missing' } | { kind:'too_large' }`.
  - `GitHubClient.listWorkflowRuns(repo: RepoRef, workflowFile: string): Promise<WorkflowRunSummary[]>`. It returns completed runs only, newest first, at most 30.
  - `GitHubClient.getRunArtifact(repo: RepoRef, runId: number, name: string, opts: { maxBytes: number }): Promise<RunArtifactResult>`.
- Satisfies: AC-14, AC-16, AC-22, AC-23, AC-26, AC-27, AC-49, AC-50, AC-70, AC-84, NFR-11, EC-24, EC-25.
- Skills (load only if needed): zod §schemas, typescript-expert (only if inference breaks).
- Existing tests to keep green: `server/test/contracts.test.ts`.
- New tests (test-writer): `server/test/ci-contracts.test.ts`:
  - **AC-27:** `target:"circle"` is rejected, and a 65 KB workflow is rejected.
  - **AC-26:** unknown keys are stripped.
  - **AC-49 / NFR-11:** a version-1 artifact parses, and one with `verdict` and `blockers` parses.
  - **AC-14:** the default triggers are `['opened','synchronize']`.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm typecheck 2>&1 | tail -n 30` · `diff -rq server/src/vendor/shared client/src/vendor/shared` (must print nothing) · `cd agent-runner && pnpm typecheck 2>&1 | tail -n 30`. The typechecks fail until the `GitHubClient` implementers get the new methods in S3. Expect only that error at this point, and note it in the report.
- Done when: the vendor diff is empty, and `git grep -n "resetToBase\|CiTabData" -- server/src/vendor/shared client/src/vendor/shared` finds the fields in both copies.

### S2: DB schema and migration
- Wave: W1 · Package: server · Depends on: S1 (none for code, ordering only)
- Files: `server/src/db/schema/ci.ts` (modify), generated `server/src/db/migrations/0018_*.sql` and `meta/`.
- Change:
  - `ci_installations`: add `status` (`text enum pending|active`, notNull, default `'pending'`), `agentVersion` (`integer`, notNull, default 1), `triggers` (`jsonb $type<string[]>`, notNull, default `['opened','synchronize']`), `postAs` (`text`, notNull, default `'github_review'`), `workflowFile` (`text`, notNull, default `''`). Add a `uniqueIndex('ci_installations_uq').on(agentId, repo, targetType)`. Switch the table to the `(t) => ({...})` form.
  - `ci_runs`: add `agentRunId` (`uuid`, references `agentRuns.id`, `onDelete: 'cascade'`, import from `./runs`), `githubRunId` (`text`), `verdict` (`text`), `repo` (`text`). Add `uniqueIndex('ci_runs_github_run_uq').on(githubRunId)` (AC-55) and `index('ci_runs_agent_run_idx').on(agentRunId)`.
  - Run `cd server && pnpm db:generate`. Read the generated SQL. All new NOT NULL columns have defaults, so it should be plain `ADD COLUMN` statements. If drizzle-kit asks an interactive rename question, stop and escalate. Then `pnpm db:migrate`.
  - Do not touch `agent_runs` (no schema change, spec table).
- Satisfies: AC-28, AC-54, AC-55, AC-84.
- Skills (load only if needed): drizzle-orm-patterns §Best Practices, postgresql-table-design.
- Existing tests to keep green: `server/test/eval-migration.it.test.ts`, the `*.it.test.ts` smoke tests. Docker is needed, and they self-skip without it.
- New tests (test-writer): `server/test/ci-schema.it.test.ts`: the upsert key allows one row per (agent, repo, target), and a duplicate `github_run_id` insert is rejected.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest related --run src/db/schema/ci.ts 2>&1 | tail -n 40` (no `--exclude`, because this is a schema change; Docker needed).
- Done when: `pnpm db:migrate` applies cleanly on the shared Postgres, and the migration SQL contains only the `ADD COLUMN`, `CREATE UNIQUE INDEX` and `CREATE INDEX` statements above.

### S3: GitHub adapter methods and mock options
- Wave: W2 · Package: server · Depends on: S1
- Files: `server/src/adapters/github/octokit.ts` (modify), `server/src/adapters/mocks.ts` (modify, `MockGitHubClient`).
- Change:
  - **`commitFiles`:** when `payload.resetToBase` is true, read the base head and use it as the parent even if the branch exists. Keep the existing `updateRef` with `force: true` for an existing branch. Otherwise behave exactly as today.
  - **`listWorkflowRuns`:** `actions.listWorkflowRuns({ owner, repo, workflow_id: workflowFile, status: 'completed', per_page: 30 })`, mapped to `WorkflowRunSummary` (`ranAt = run_started_at ?? created_at`, `prNumber = pull_requests[0]?.number ?? null`).
  - **`getRunArtifact`:**
    - `actions.listWorkflowRunArtifacts` finds the artifact by name. Missing or `expired` returns `{kind:'missing'}`.
    - `size_in_bytes > maxBytes` returns `{kind:'too_large'}` without downloading.
    - Otherwise `actions.downloadArtifact({ archive_format: 'zip' })`, then `fflate.unzipSync` with `filter: (f) => f.originalSize <= maxBytes`. Return the text of `devdigest-result.json`, or `missing` if the zip has no such entry.
    - Use the same `withRetry`/`withTimeout` wrappers as the other methods.
  - **`MockGitHubClient`:** add optional `MockGitHubOptions` fields:
    - `openPr?: { url: string } | null` (overrides `findOpenPr`)
    - `commitError?: Error`
    - `prError?: Error`
    - `workflowRuns?: WorkflowRunSummary[]`
    - `artifacts?: Record<number, RunArtifactResult>`
    - `listRunsError?: Error`
    - Methods record calls (`workflowRunQueries`, `artifactFetches`) and throw the configured errors.
    - With no options the mock behaves as before.
- Satisfies: AC-22, AC-23, AC-32, AC-50, AC-52, AC-58, NFR-8.
- Skills (load only if needed): onion-architecture §adapters.
- Existing tests to keep green: `server/test/adapters.test.ts`.
- New tests (test-writer): `server/test/ci-github-adapter.test.ts`, with a fake Octokit:
  - **AC-23:** `resetToBase` parents on the base head.
  - **NFR-8:** nothing is written to a ref if `createCommit` fails.
  - **AC-52:** artifact missing, too large and unzip-ok cases.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/adapters/github/octokit.ts src/adapters/mocks.ts 2>&1 | tail -n 40`
- Done when: server typecheck is clean again (both `GitHubClient` implementers satisfy the interface).

### S4: Generator and constants (pure)
- Wave: W2 · Package: server · Depends on: S1
- Files: `server/src/modules/ci/constants.ts` (create), `server/src/modules/ci/generate.ts` (create), `server/package.json` (add `yaml` to dependencies; install with `pnpm install --config.strict-dep-builds=false`).
- Change:
  - **`constants.ts`:** `GENERATOR_VERSION = '1'`, `CI_BRANCH = 'devdigest/ci'`, `PR_TITLE = 'Add DevDigest CI review'`, `MAX_WORKFLOW_BYTES = 65536`, `MAX_ARTIFACT_BYTES = 1_048_576`, `RUNNER_BUNDLE_URL = new URL('../../../../agent-runner/dist/index.js', import.meta.url)`, the build-command string `cd agent-runner && pnpm build`, and the `CiErrorCode` literals.
  - **`generate.ts`:** exports `slugify(name)` and `generateFiles(input): CiFile[]`.
    - The input is `{ agent: AgentRow, skills: {name, body}[] (already filtered by activeSkills), runnerBundle: string, triggers, postAs }`.
    - Output is exactly 5 + n files. Only the workflow has `editable: true`; all others are `editable: false`.
      - `.devdigest/agents/<slug>.yaml`: `yaml.stringify` of an object `{ name, provider, model, system_prompt, skills: [skill slugs], strategy, ci_fail_on }`. It must round-trip through `AgentManifest.safeParse` (AC-7).
      - `.devdigest/skills/<skill-slug>.md`: the raw body. Skill slugs are de-duplicated with `-2`, `-3`.
      - `.devdigest/memory.jsonl` with `contents: ""`.
      - `.devdigest/runner/index.js` with the bundle text.
      - `.github/workflows/devdigest-review-<slug>.yml`.
    - **Workflow:** a comment header first (`# Generated by DevDigest CI export v<GENERATOR_VERSION> · agent: <slug> · agent-version: <n>`), then `yaml.stringify` of an object. No hand-templated YAML.
      - `on: { pull_request: { types: triggers } }`.
      - `permissions: { contents: read, 'pull-requests': write }`.
      - One job `review` with `if: github.event.pull_request.head.repo.full_name == github.repository` (AC-41) and `runs-on: ubuntu-latest`.
      - Steps:
        1. `actions/checkout@v4` with `ref: ${{ github.event.pull_request.base.sha }}` (AC-42).
        2. A review step guarded by `if: hashFiles('.devdigest/runner/index.js') != ''` running `node .devdigest/runner/index.js`, with env `OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}`, `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, `PR_NUMBER: ${{ github.event.pull_request.number }}`, `DEVDIGEST_POST_AS`, `DEVDIGEST_AGENT: <slug>`.
        3. A complementary step `if: hashFiles('.devdigest/runner/index.js') == ''` that runs `echo "::notice::DevDigest runner not on base commit yet; skipping review"` (AC-43).
        4. `actions/upload-artifact@v4`, `if: always()`, `name: devdigest-result`, `path: devdigest-result.json`, `if-no-files-found: ignore` (AC-45).
      - The workflow never contains `pull_request_target` or any `uses:` outside `actions/` (AC-38, AC-40).
  - No secret values are read anywhere in this file.
- Satisfies: AC-6, AC-7, AC-8, AC-16, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, NFR-4, NFR-5.
- Skills (load only if needed): none: Constraints C3, C8 cover it.
- Existing tests to keep green: none.
- New tests (test-writer): `server/test/ci-generate.test.ts`:
  - **AC-6:** 2 enabled skills and 1 disabled skill give the 6 expected paths, and only the workflow is editable.
  - **AC-7:** a hostile system prompt round-trips byte-for-byte, and the manifest passes `AgentManifest.safeParse`.
  - **AC-8:** `memory.jsonl` is empty.
  - **AC-16:** `types` and the post-mode env follow the input.
  - **AC-38 to AC-46:** parsed-YAML assertions, one per criterion.
  - **NFR-5:** sentinel secrets never appear in any file.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/ci/generate.ts 2>&1 | tail -n 40`
- Done when: typecheck is clean, and `yaml` is declared in `server/package.json`.

### S5: Repository, service (preview, install, tab data, run list) and routes
- Wave: W2 · Package: server · Depends on: S2, S3, S4
- Files: `server/src/modules/ci/repository.ts` (create), `server/src/modules/ci/service.ts` (create), `server/src/modules/ci/routes.ts` (create), `server/src/modules/index.ts` (modify: one import plus a `ci` entry).
- Change:
  - **Repository** (`CiRepository(db)`, the only place Drizzle is imported):
    - `findRepoByFullName(ws, fullName)`
    - `upsertInstallation({agentId, repo, workflowFile, agentVersion, triggers, postAs})`: insert with `status='pending'`; `onConflictDoUpdate` on the unique key sets `installedAt=now()` and the new values but leaves `status` unchanged (D4).
    - `listInstallations(ws, agentId)`: joined to `agents` for the workspace check, with the last `ci_runs` status and `ran_at` per installation.
    - `listRuns(ws, {agentId?, limit})`: from `ci_runs` joined to `agent_runs` (workspace filter) and left-joined to `agents` (agent name) and `ci_installations`. Ordered by `ran_at` desc.
  - **Service** (`CiService(container)`, dependencies via the container, `CiRepository` built from `container.db`). Common guard: load the agent via `container.agentsRepo.getById(ws, id)` (404 `agent_not_found`), the repo via `findRepoByFullName` (404 `repo_not_found`), and throw 422 `provider_not_supported` if `agent.provider !== 'openrouter'`, before any GitHub call.
    - `preview(ws, agentId, input)`: guard, then read the bundle through an injectable `readRunnerBundle()` (constructor param, default `fs.readFileSync(RUNNER_BUNDLE_URL)`). A missing file throws `AppError('runner_bundle_missing', 'Runner bundle not built. Run: cd agent-runner && pnpm build', 500)`. Return `generateFiles(...)`. No GitHub call and no DB write.
    - `install(ws, agentId, input)`:
      1. Run the preview steps.
      2. If `input.workflow` is set, check it is ≤ 64 KB and `yaml.parse` succeeds, else `AppError('invalid_workflow', …, 422)`. Replace only the workflow file's contents with it (AC-26).
      3. Get the client with `container.github()`, mapping `ConfigError` to `AppError('github_token_missing', 'GITHUB_TOKEN is not configured. Add it in Settings', 400)` (key name only, never a value).
      4. In one try/catch, call `findOpenPr(CI_BRANCH)`, then `commitFiles({branch: CI_BRANCH, base: repo.defaultBranch, message: PR_TITLE, files, resetToBase: !existingPr})`, then `openPullRequest({title: PR_TITLE, head: CI_BRANCH, base: repo.defaultBranch, body})` only when there was no open PR. Any thrown error becomes `AppError('github_error', <original message>, 502)` and no DB row is written (AC-32).
      5. Upsert the installation row (`workflowFile` = the workflow path, `agentVersion = agent.version`, triggers, post_as).
      6. Return `CiExport { installation, files, pr_url }`.
    - `tab(ws, agentId)` returns `CiTabData` (installations plus the 20 latest runs for the agent). `runs(ws)` returns `CiRun[]` (latest 100).
    - Responses and logs never include the token (C8).
  - **Routes:**
    - `POST /agents/:id/export-ci/preview`: body `CiExportInput`, response `z.array(CiFile)`.
    - `POST /agents/:id/export-ci`: body `CiExportInput`, response `CiExport`.
    - `GET /agents/:id/ci`: response `CiTabData`.
    - `GET /ci/runs`: response `z.array(CiRun)`.
    - All use `getContext` and `IdParams`. Register `ci` in `modules/index.ts`. Follow `modules/brief/routes.ts` for the plugin shape. No rate limit.
- Satisfies: AC-5, AC-6, AC-12, AC-22 to AC-32, AC-61 (list), AC-69/70/74 (data), AC-90, NFR-5, NFR-6, NFR-8, NFR-9.
- Skills (load only if needed): fastify-best-practices §routes, onion-architecture §services.
- Existing tests to keep green: `server/test/routes-smoke.test.ts`, `server/test/contracts.test.ts`.
- New tests (test-writer):
  - `server/test/ci-service.test.ts`, with a mocked repository and `MockGitHubClient`:
    - **AC-12:** `runner_bundle_missing` with the build command in the message.
    - **AC-23:** `resetToBase` is true when `findOpenPr` is null.
    - **AC-25:** every commit targets `devdigest/ci`.
    - **AC-27:** invalid YAML and an oversized workflow give 422 with no GitHub call.
    - **AC-31:** `github_token_missing` names `GITHUB_TOKEN` and leaks no value.
    - **AC-32:** table test for `commitError` and `prError`, with no row written.
    - **NFR-9:** zero `MockLLMProvider` calls.
  - `server/test/ci.it.test.ts`:
    - **AC-5:** preview makes no GitHub write and no row.
    - **AC-22 / AC-24:** one commit with `base = repos.default_branch`, and the PR is reused on a second install.
    - **AC-28:** one row after two installs, with the stored version; an `active` row stays `active` on re-install.
    - **AC-90:** `provider_not_supported` for an `openai` agent.
    - **NFR-6:** a second workspace's ids give 404 and make no GitHub call.
    - **AC-61:** 110 runs seeded, the list returns 100 newest first.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest related --run src/modules/ci/repository.ts src/modules/ci/service.ts src/modules/ci/routes.ts src/modules/index.ts 2>&1 | tail -n 40` (no `--exclude`, because `repository.ts` is touched; Docker needed).
- Done when: with `agent-runner/dist` built, `POST …/export-ci/preview` against the dev API returns 6 files for a seeded agent with 1 skill, and server typecheck is clean.

### S6: Ingest and refresh
- Wave: W2 · Package: server · Depends on: S5
- Files: `server/src/modules/ci/ingest.ts` (create), `server/src/modules/ci/repository.ts` (modify: ingest queries), `server/src/modules/ci/service.ts` (modify: `refresh`), `server/src/modules/ci/routes.ts` (modify: one route).
- Change:
  - **`ingest.ts`:** pure `toIngestRecord(run: WorkflowRunSummary, artifact: RunArtifactResult, installation)` returning a discriminated result.
    - `ok`: `CiResultArtifact.safeParse(JSON.parse(text))` passes. The record carries findings, cost, duration, blockers, verdict and the status `succeeded` or `no_findings`.
    - `failed`: with a reason, one of `artifact_missing`, `artifact_too_large`, `artifact_invalid` (bad JSON or failed schema). Findings and cost are null.
    - Only parsed artifact values are persisted (AC-51). The artifact's `agent` field is ignored (AC-60).
  - **Repository:**
    - `existingRunIds(ids)`
    - `listGhaInstallations(ws)` (target `gha`, joined to `agents` for the workspace)
    - `ingestRun(tx-in-one-call, {installation, run, record})`. In one transaction: insert `agent_runs` with `source:'ci'`, `prId:null`, `model:null`, the installation's workspace and agent, status `done` or `failed` and `error` = reason. Insert `ci_runs` (`agentRunId`, `ciInstallationId`, `prNumber`, `githubRunId`, `githubUrl`, `repo`, `verdict`, `status`, `findingsCount`, `costUsd`, `ranAt`, `source:'ci'`) with `onConflictDoNothing({target: githubRunId}).returning()`. If nothing is returned, roll back (REC2). Then set the installation to `active` where it was `pending` (AC-84).
  - **Service `refresh(ws)`:**
    - Get the client (same `github_token_missing` mapping as S5).
    - For each installation: `listWorkflowRuns(repo, workflowFile)`, drop ids already stored, process the rest oldest first, calling `getRunArtifact(..., {maxBytes: MAX_ARTIFACT_BYTES})`, then `toIngestRecord`, then `ingestRun`.
    - Any GitHub error stops the refresh and rethrows as `AppError('github_error', msg, 502)`. Runs already stored stay (AC-58).
    - Return `{ ingested }`.
    - Zero LLM calls.
  - **Route:** `POST /ci/runs/refresh`, response `CiRefreshResult`.
- Satisfies: AC-49 (server side), AC-50 to AC-55, AC-58, AC-60, AC-84, EC-9, EC-10, EC-15, EC-21.
- Skills (load only if needed): drizzle-orm-patterns §transactions.
- Existing tests to keep green: S5's tests, `server/test/routes-smoke.test.ts`.
- New tests (test-writer):
  - `server/test/ci-ingest.test.ts`:
    - **AC-50:** 3 completed runs with 1 stored means 2 artifact fetches.
    - **AC-51:** a fixture with `findings_count: "7"` is rejected.
    - **AC-52:** four failure cases (no artifact, 2 MB, bad JSON, schema-invalid) give four `failed` records, and a following valid run still ingests.
    - **AC-58:** an error on the 2nd installation keeps the 1st installation's runs.
    - **AC-60:** an artifact `agent` name is ignored.
  - `server/test/ci-refresh.it.test.ts`:
    - **AC-53:** `agent_runs` has `source='ci'`, `model IS NULL`, `pr_id IS NULL`, and `GET /pulls/:id/runs` plus the PR list `cost_usd` for seeded PR #482 are unchanged.
    - **AC-54:** the `ci_runs` link.
    - **AC-55:** two concurrent refreshes give one row per run.
    - **AC-84:** the installation flips to `active`.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest related --run src/modules/ci/ingest.ts src/modules/ci/repository.ts src/modules/ci/service.ts src/modules/ci/routes.ts 2>&1 | tail -n 40` (Docker needed).
- Done when: with `MockGitHubClient` fixtures, the refresh route returns `{ ingested: 2 }` and the rows appear in `GET /ci/runs`.

### S7: agent-runner: manifest by slug, artifact verdict and blockers
- Wave: W3 · Package: agent-runner · Depends on: S1
- Files: `agent-runner/src/manifest.ts` (modify, `loadManifest` at `:79-83`), `agent-runner/src/run.ts` (modify), `agent-runner/src/artifact.ts` (modify), `agent-runner/src/index.ts` (modify).
- Change:
  - **`manifest.ts`:** `loadManifest(devdigestDir, deps, slug?)`. With a `slug`, validate it against `/^[a-z0-9][a-z0-9-]*$/` (no path traversal) and load only `<devdigestDir>/agents/<slug>.yaml`. If the file is absent, throw `RunnerError` naming `.devdigest/agents/<slug>.yaml`. Without a slug, behave exactly as today.
  - **`run.ts`:** add `agentSlug?: string` to `RunCiDeps` and pass it to `loadManifest`. Build the artifact with `blockers` (already computed) and `verdict`, mapped deterministically from the gate payload's `event` (`REQUEST_CHANGES` to `request_changes`, `APPROVE` to `approve`, `COMMENT` to `comment`). Verify the field name by reading `toReviewPayload` in `reviewer-core/src` first. Never use the model's verdict. Do not touch grounding or the prompt (C11).
  - **`artifact.ts`:** accept and emit the two optional fields (still validated by `CiResultArtifact`).
  - **`index.ts`:** `agentSlug: env.DEVDIGEST_AGENT || undefined`. `DEVDIGEST_POST_AS` is already read (`:25-33`); do not change it.
  - An absent manifest keeps exit code 1, `posted: null`, no artifact (already the hard-fail path).
- Satisfies: AC-47, AC-48, AC-49, EC-2, EC-12, EC-35.
- Skills (load only if needed): none: Constraints C3, C11 cover it.
- Existing tests to keep green: `agent-runner/src/run.test.ts`, `manifest.test.ts`, `diff.test.ts`.
- New tests (test-writer):
  - `agent-runner/src/manifest.test.ts`:
    - **AC-48:** two manifests plus `DEVDIGEST_AGENT=security-reviewer` loads the right one.
    - `missing` returns `exitCode 1` and `posted null`, with the path in the error.
    - Unset slug keeps the single-manifest behaviour.
    - A traversal slug is rejected.
  - `agent-runner/src/run.test.ts`: a `main()` env test per `DEVDIGEST_POST_AS` value (**AC-47**).
  - `agent-runner/src/artifact.test.ts`: **AC-49** the artifact includes `verdict` and `blockers`.
- Verify: `cd agent-runner && pnpm typecheck 2>&1 | tail -n 30` · `cd agent-runner && pnpm exec vitest related --run src/manifest.ts src/run.ts src/artifact.ts src/index.ts 2>&1 | tail -n 40`
- Done when: typecheck and the existing runner tests pass, and `pnpm build` produces `agent-runner/dist/index.js`.

### S8: Scripts build the runner before the API
- Wave: W3 · Package: scripts · Depends on: —
- Files: `scripts/dev.sh` (modify, near the install loop at `:73` and the API start at `:105`), `scripts/e2e.sh` (modify, near `:110` and the API start at `:134`).
- Change: add `agent-runner` to each script's dependency install, and add `(cd agent-runner && pnpm build)` before the `server` start. Also install `reviewer-core` deps if that is not already done, since `ncc` resolves from `reviewer-core/node_modules` (F1). Keep `set -e` semantics so a build failure stops the script.
- Satisfies: AC-83, EC-11.
- Skills (load only if needed): none.
- Existing tests to keep green: none.
- New tests (test-writer): `server/test/scripts-runner-build.test.ts`: read both scripts and assert that `pnpm build` in `agent-runner` appears before the API start command in each (**AC-83**).
- Verify: `bash -n scripts/dev.sh && bash -n scripts/e2e.sh && echo ok 2>&1 | tail -n 5` · `git grep -n "agent-runner" scripts/dev.sh scripts/e2e.sh 2>&1 | tail -n 10`
- Done when: both scripts parse and the `agent-runner` build line precedes the API start line in each.

### S9: Client plumbing: hooks, keys, nav, i18n runs section, wizard steps a11y
- Wave: W4 · Package: client · Depends on: S1
- Files: `client/src/lib/hooks/ci.ts` (create), `client/src/lib/hooks/keys.ts` (modify: add `ciKeys`), `client/src/vendor/ui/nav.ts` (modify), `client/src/vendor/ui/ExportWizardSteps.tsx` (modify), `client/messages/en/ci.json` (modify: `runs.*` and `page.*` strings only).
- Change:
  - **Hooks** (style of `lib/hooks/eval.ts`; `retry: false` on queries):
    - `useCiTab(agentId)`: `GET /agents/:id/ci`.
    - `useCiRuns()`: `GET /ci/runs`.
    - `useRefreshCiRuns()`: `POST /ci/runs/refresh`, invalidates `ciKeys.all`.
    - `usePreviewCi(agentId)`: a mutation, `POST …/export-ci/preview`, returning `CiFile[]`.
    - `useInstallCi(agentId)`: a mutation, `POST …/export-ci`, invalidating the agent's `ciKeys.tab`.
    - Add `ciKeys = { all, tab(agentId), runs }` to `keys.ts`.
  - **Nav:** add `{ key: "ci-runs", label: "CI Runs", icon: <existing icon from vendor/ui/icons.tsx>, href: "/ci-runs" }` to a group (after "Eval Dashboard" in SKILLS LAB, or WORKSPACE, which ever keeps `nav.test.ts` green). `activeKeyFor("/ci-runs")` already returns `"ci-runs"`.
  - **ExportWizardSteps:** add `aria-current="step"` on the current step and a visually hidden "completed" label on earlier steps (AC-2). Keep the visual output unchanged.
  - **ci.json:** add the keys the CI Runs page needs (`table.verdict`, `table.repository`, `table.agent`, `table.duration`, `deletedAgent`, `retry`, `loadError`). Do not remove existing keys.
- Satisfies: AC-2, AC-61 to AC-66 (data layer), NFR-7.
- Skills (load only if needed): react-architecture §data layer.
- Existing tests to keep green: `client/src/vendor/ui/nav.test.ts`, `client/src/test/smoke.test.tsx`, `client/src/lib/hooks/eval.test.tsx`.
- New tests (test-writer): `client/src/lib/hooks/ci.test.tsx` (hooks use `retry:false`, install invalidates the tab key); `nav.test.ts` addition for the CI Runs item; a step-indicator test for `aria-current`.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm exec vitest related --run src/lib/hooks/ci.ts src/lib/hooks/keys.ts src/vendor/ui/nav.ts src/vendor/ui/ExportWizardSteps.tsx 2>&1 | tail -n 40`
- Done when: typecheck is clean and the existing nav test still passes.

### S10: CI Runs page and shared table
- Wave: W4 · Package: client · Depends on: S9
- Files: `client/src/components/ci/CiRunsTable/CiRunsTable.tsx` (create, plus `index.ts`), `client/src/app/ci-runs/page.tsx` (create, thin), `client/src/app/ci-runs/_components/CiRunsView/{CiRunsView.tsx,index.ts}` (create).
- Change:
  - **`CiRunsTable`:** props `{ runs: CiRun[]; showAgent: boolean }`. Columns: timestamp, PR (link to `https://github.com/<repo>/pull/<n>` only when `repo` is a plain `owner/name`), repository, agent (omitted when `showAgent` is false; a null agent shows "Deleted agent"), verdict, findings, cost (`formatCost`), duration, and a "View" link. Null values show "—". The View link is an anchor only if `github_url` starts with `https://github.com/`, else plain text (C15). Status shown as text, never colour only. Everything renders as React text.
  - **`CiRunsView`:** title and subtitle from `ci.json` `runs.*`, a Refresh button (disabled "Refreshing…" while `useRefreshCiRuns` is pending), the refresh error message under it (AC-65), the empty state ("No CI runs yet" plus its body), and an error state with "Try again" (AC-64). The list is already newest-first from the API. No filters and no auto-refresh (NG-9). Remove or leave unused the scaffolded filter and `autoRefresh` keys; do not render them.
  - **`page.tsx`:** thin, renders `CiRunsView`.
- Satisfies: AC-61, AC-62, AC-63, AC-64, AC-65, AC-66, NFR-3, EC-16.
- Skills (load only if needed): react-architecture §10, react-best-practices.
- Existing tests to keep green: none directly affected.
- New tests (test-writer): `client/src/components/ci/CiRunsTable/CiRunsTable.test.tsx` and `client/src/app/ci-runs/_components/CiRunsView/CiRunsView.test.tsx`:
  - **AC-61:** rows in order with all columns.
  - **AC-62:** empty state.
  - **AC-63:** refreshing button.
  - **AC-64:** error plus "Try again".
  - **AC-65:** refresh error message.
  - **AC-66:** "—" and "Deleted agent".
  - **NFR-3:** `javascript:alert(1)` renders no anchor, and `<img>` in an agent name renders literally.
  - Use the client test wrapper from client/insights.md ("copy AgentCard.test.tsx").
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm exec vitest related --run src/components/ci/CiRunsTable/CiRunsTable.tsx src/app/ci-runs/_components/CiRunsView/CiRunsView.tsx 2>&1 | tail -n 40`
- Done when: `/ci-runs` renders the empty state against the dev API (web on 3010, API on 3011).

### S11: Agent CI tab: installations, Fail CI on, run list
- Wave: W5 · Package: client · Depends on: S9, S10
- Files: `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx` (modify), `…/AgentEditor/constants.ts` (modify: add `{ key: "ci", labelKey: "editor.tabs.ci", icon: <existing icon> }`; the `agents.json` label `tabs.ci` already exists), `…/AgentEditor/_components/CiTab/{CiTab.tsx,useCiTab.ts,index.ts}` (create), `client/messages/en/ci.json` (modify: `ciTab.*` strings), and a check that `AgentEditorView.tsx` accepts `?tab=ci`.
- Change:
  - **`useCiTab(agent)`** (orchestration, pattern of `useEvalsTab.ts`): reads `useCiTab` data (S9; import it under another name in the file, or name this one `useCiTabState`), `useActiveRepo()`, `useUpdateAgent()`, and the wizard open state, which holds `mode: "add" | "update"`.
  - **`CiTab`:**
    - Heading "CI deployment" and a badge "Active in N repos" (N counts installations with status `active`), hidden with zero installations. The empty text "Not deployed to CI yet" is shown instead.
    - Buttons "Update CI config" (disabled with zero installations) and "Add to CI". "Add to CI" is disabled with "Connect a repository first" when there is no repo.
    - Installation rows: repo, a "GitHub Actions" badge, status text ("Pending — no runs yet", or "Active" plus the last run status with an icon and relative time), and `v<agent_version>`.
    - A dashed "+ Add repository" row that opens the same wizard.
    - The Fail CI on `radiogroup` named "Fail CI on" with Critical, Warning + and Never, plus a fourth "Any" option only when the stored value is `any` (AC-78). Include the microcopy. It saves through `useUpdateAgent` with `{ ci_fail_on }`; on error it reverts to the previous value and shows an error (AC-79).
    - `CiRunsTable` with `showAgent={false}` for the agent's runs (20 rows max).
    - One error state with "Try again" if the tab data fails (AC-75).
  - Do not edit `ConfigTab`'s existing `ci_fail_on` select. Both write the same `agents.ci_fail_on`.
- Satisfies: AC-68, AC-69, AC-70, AC-72, AC-73, AC-74, AC-75, AC-76, AC-77, AC-78, AC-79, AC-82, AC-87, NFR-7 (status text).
- Skills (load only if needed): react-architecture §10, react-best-practices.
- Existing tests to keep green: `AgentEditor.test.tsx`, `ConfigTab` tests, `AgentEditorView` tests.
- New tests (test-writer): `…/CiTab/CiTab.test.tsx`:
  - **AC-68:** `tab="ci"` renders the panel.
  - **AC-69:** "Active in 2 repos" with 2 active and 1 pending installation.
  - **AC-70:** active and pending row text.
  - **AC-73:** empty state.
  - **AC-74:** 25 runs give 20 rows and no agent column.
  - **AC-75:** error and retry.
  - **AC-76 to AC-79:** the radiogroup, request body `{ ci_fail_on: "warning" }`, the "Any" option only when stored, and revert on failure.
  - **AC-82 / AC-87:** disabled states.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm exec vitest related --run src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx src/app/agents/[id]/_components/AgentEditor/_components/CiTab/CiTab.tsx 2>&1 | tail -n 40`
- Done when: `/agents/<id>?tab=ci` renders against the dev API.

### S12: Export wizard, with zip fallback and discard confirm
- Wave: W5 · Package: client · Depends on: S11
- Files: `…/AgentEditor/_components/CiTab/_components/ExportWizard/{ExportWizard.tsx,useExportWizard.ts,helpers.ts,index.ts}` (create), `client/messages/en/ci.json` (modify: `exportWizard.*`), `client/package.json` (add `yaml` and `fflate` dependencies; install with `pnpm install --config.strict-dep-builds=false`). Keep all four steps' markup in `ExportWizard.tsx`, and split a `Steps.tsx` only if it exceeds about 300 lines.
- Change:
  - **Shell:** wrap the kit `Modal` content in a `div role="dialog" aria-modal="true" aria-label="Export to CI"` (F6). Add a consumer-side Escape `keydown` listener, a minimal Tab trap, focus moved into the dialog on open, and focus returned to the opener on close (NFR-7). `onClose` for the X, the backdrop and Escape goes through one guarded close. If the workflow was edited, `window.confirm` (or a small inline confirm) asks first, and cancelling keeps the dialog open with the edits (AC-88). Use `ExportWizardSteps` for the stepper.
  - **Target:** GitHub Actions radio checked and labelled "recommended". CircleCI, Jenkins and Generic CLI are shown as "coming soon" with Continue disabled when selected. A non-`openrouter` provider shows the OpenRouter-only message with Continue disabled. The repo is `useActiveRepo().activeRepo.fullName` and is displayed (AC-86).
  - **Preview:** calls `usePreviewCi` on entry. A file list with a path header and a viewer. Only the workflow viewer is editable and has the "editable" badge (AC-9). The text is parsed with `yaml.parse` on every edit; a parse error shows "YAML error" text and disables Continue (AC-10). A failure shows "Try again" with no auto-retry (AC-11).
  - **Configure:** trigger chips as named checkboxes, with `opened` and `synchronize` on and `reopened` off by default (AC-14). Fewer than one selected shows "Select at least one trigger" and disables Continue (AC-15). Post-as is a radio group (GitHub review recommended). Show the regeneration note (AC-17) and the block-merges hint from the corrected `ci.json` copy; fix `exportWizard.blockMergeDesc` so no text says "Requires a GitHub App" (AC-18). A change to triggers or post-as calls preview again, replaces the file list and resets the workflow edit. Update mode prefills triggers and post-as from the repo's installation (AC-81).
  - **Install:** two radio options.
    - "Open a PR with these files": the repo, the title "Add DevDigest CI review" and the count (the length of the preview list).
    - "Copy files as a zip", with the note "add them manually".
    - Show the secret note (`OPENROUTER_API_KEY` to add; `GITHUB_TOKEN` is automatic). The copy button is named "Copy secret name", writes `OPENROUTER_API_KEY` to the clipboard and announces "Copied" in `role="status"` (AC-89). The docs link goes to `https://docs.github.com/…` with `target="_blank"` and `rel="noopener noreferrer"` (AC-21).
    - PR install: `useInstallCi` with `{ repo, target:'gha', post_as, triggers, workflow: <edited text> }`. While pending the button reads "Installing…" and is disabled, with Back and close still enabled (AC-29). Success shows a "View pull request" link to `pr_url` (AC-30). Failure shows the API message with "Try again" and keeps every selection and edit (AC-35).
    - Zip: `helpers.buildZip(files): Uint8Array` via `fflate.zipSync`, named `devdigest-ci-<agent-slug>.zip`, containing the previewed files with the edited workflow, then a download through a Blob URL. It fires no API call (AC-36, AC-37).
  - Pure logic (YAML check, zip build, trigger toggling, the dirty check) lives in `helpers.ts`. All copy is in `ci.json` (C14).
- Satisfies: AC-1 to AC-4, AC-9 to AC-11, AC-14 to AC-21, AC-29, AC-30, AC-35 to AC-37, AC-72, AC-81, AC-86, AC-88, AC-89, NFR-7.
- Skills (load only if needed): react-architecture §5 §10, react-best-practices.
- Existing tests to keep green: `CiTab` tests from S11 and `AgentEditor.test.tsx`.
- New tests (test-writer): `…/ExportWizard/ExportWizard.test.tsx`, `helpers.test.ts`:
  - **AC-1 / AC-2:** dialog name, `aria-current`, "recommended".
  - **AC-3 / AC-4:** disabled Continue.
  - **AC-9 / AC-10:** header and file contents, YAML error.
  - **AC-11:** one request only on failure.
  - **AC-14 / AC-15 / AC-17 / AC-18:** defaults, message, note and hint, and no "Requires a GitHub App" text anywhere.
  - **AC-19 to AC-21:** the card text with count `6`, the secret note and the docs link attributes.
  - **AC-29 / AC-30 / AC-35:** installing state, success link, failure with preserved edits.
  - **AC-36:** zip entries equal the preview paths, asserted on a `Uint8Array` (C16).
  - **AC-37:** no request fired on zip.
  - **AC-88:** Escape with edits prompts, cancel keeps the edits.
  - **AC-89:** clipboard and "Copied" status.
  - **NFR-7:** focus returns to the opener.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm exec vitest related --run src/app/agents/[id]/_components/AgentEditor/_components/CiTab/_components/ExportWizard/ExportWizard.tsx src/app/agents/[id]/_components/AgentEditor/_components/CiTab/_components/ExportWizard/helpers.ts 2>&1 | tail -n 40`
- Done when: the wizard opens from "Add to CI" and the Install step shows the PR and zip options against the dev API (API 3011, web 3010).

## Requirements coverage
| Requirement | Step(s) | Test (owner) |
|-------------|---------|--------------|
| AC-1…AC-4, AC-86, AC-87, NFR-7 | S9, S11, S12 | `ExportWizard.test.tsx`, `CiTab.test.tsx` (unit, test-writer) |
| AC-5, AC-6, AC-7, AC-8 | S4, S5 | `ci-generate.test.ts`, `ci.it.test.ts` |
| AC-9, AC-10, AC-11, AC-88 | S12 | `ExportWizard.test.tsx` |
| AC-12, AC-90 | S5 | `ci-service.test.ts`, `ci.it.test.ts` |
| AC-83 | S8 | `scripts-runner-build.test.ts` |
| AC-14…AC-18 | S1, S4, S12 | `ci-contracts.test.ts`, `ci-generate.test.ts`, `ExportWizard.test.tsx` |
| AC-19…AC-21, AC-89 | S12 | `ExportWizard.test.tsx` |
| AC-22…AC-28, AC-31, AC-32, NFR-5, NFR-6, NFR-8, NFR-9 | S1, S3, S5 | `ci-service.test.ts`, `ci-github-adapter.test.ts`, `ci.it.test.ts` |
| AC-29, AC-30, AC-35 | S12 | `ExportWizard.test.tsx` |
| AC-36, AC-37 | S12 | `ExportWizard.test.tsx` (Uint8Array) |
| AC-38…AC-46, NFR-4 | S4 | `ci-generate.test.ts` |
| AC-47, AC-48, AC-49 | S1, S7 | `agent-runner/src/*.test.ts` |
| AC-50…AC-55, AC-58, AC-60, AC-84, NFR-11 | S1, S2, S6 | `ci-ingest.test.ts`, `ci-refresh.it.test.ts`, `ci-schema.it.test.ts` |
| AC-61…AC-66, NFR-3 | S5, S9, S10 | `CiRunsTable.test.tsx`, `CiRunsView.test.tsx`, `ci.it.test.ts` |
| AC-68…AC-70, AC-72…AC-75, AC-81, AC-82 | S11, S12 | `CiTab.test.tsx`, `ExportWizard.test.tsx` |
| AC-76…AC-79 | S11 | `CiTab.test.tsx` (the server persists `ci_fail_on` via the existing `PUT /agents/:id`) |

## Final verification
Run once, by plan-verifier's final pass.
- **server:** `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts' 2>&1 | tail -n 40` · `cd server && pnpm exec vitest run .it.test 2>&1 | tail -n 40` (DB code changed; needs Docker).
- **agent-runner:** `cd agent-runner && pnpm typecheck 2>&1 | tail -n 30` · `cd agent-runner && pnpm test 2>&1 | tail -n 40` · `cd agent-runner && pnpm build 2>&1 | tail -n 10`
- **client:** `cd client && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm test 2>&1 | tail -n 40`
- **contracts:** `diff -rq server/src/vendor/shared client/src/vendor/shared` must print nothing.
- **Manual smoke (this worktree):**
  1. `cd server && pnpm db:migrate`.
  2. `cd agent-runner && pnpm install --config.strict-dep-builds=false && pnpm build`.
  3. Start the API with `API_PORT=3011 WEB_PORT=3010 pnpm dev` in `server`.
  4. Start the web app with `cd client && NEXT_PUBLIC_API_BASE=http://localhost:3011 pnpm dev -p 3010`.
  5. Open `/agents/<id>?tab=ci` and `/ci-runs`. Do not use `./scripts/dev.sh` here. Postgres is shared on 5432.

## Execution handoff
- multi-agent: the main thread runs `/execute-plan docs/plans/PLAN-05-export-to-ci.md`: one `implementer` per wave (W1, then W2 ∥ W3 ∥ W4 in parallel, then W5), reports in `docs/plans/PLAN-05/reports/`. Gate 1 is `architecture-reviewer` (with *Notes for reviewers*) ∥ `plan-verifier` mode completeness, then fix rounds, then Gate 2 (`plan-verifier` mode final, `tests: pending`), `/security-review`, and `doc-writer`. Afterwards the user runs `test-writer` by hand on the *New tests* lines, then re-runs Gate 2 without `tests: pending`.

## Risks / open questions
- **Slug collisions.** Two agents with the same name in one repo produce the same workflow and manifest paths, so the second overwrites the first. Not handled in this base. Proposed fix: a short id suffix on the slug. It is a small change to `slugify` if the user wants it.
- **Migration number clash** with feature-a's parallel branch (both may emit `0018_*`). Renumber at merge.
- **Other `agent_runs` readers.** AC-53 only guards the PR surfaces (`pr_id` is null). Other readers, such as agent stats or agent cards, may count `source='ci'` rows. The implementer should `git grep agentRuns server/src` in S6, report any reader without a `source` or `pr_id` filter, and not edit feature-a surfaces (`modules/pulls/**`, `modules/reviews/**`).
- **Status and URL** (D3, accepted): `succeeded` or `no_findings` derives from the findings count, and "View" opens the workflow run URL, not a job URL.
- **Classic PAT without the `workflow` scope** can't create `.github/workflows/*` (EC-3). GitHub's message is surfaced via `github_error`.
- **Ingest of untrusted artifacts:** zip bombs are mitigated by the `maxBytes` check on `size_in_bytes` plus the `unzipSync` filter on `originalSize`. Flagged for review.
- **External question:** whether `actions.listWorkflowRuns` filtered by a workflow file name returns `pull_requests` for fork-origin runs is unverified. Fork jobs are skipped by the workflow anyway. Ask `researcher` if `prNumber` turns out empty in practice. The artifact's `pr_number` is the fallback.
- **New dependencies:** `yaml` (server, client) and `fflate` (client) change the lockfiles. Install with `pnpm install --config.strict-dep-builds=false`.
- Instruction-like text in repo files was not found beyond the system prompts and skills the spec already treats as data.

## Escalate if
- `pnpm db:generate` asks an interactive rename or drop question, or emits a bare `ADD COLUMN … NOT NULL` without a default.
- Making the CI Runs or CI tab work would require editing `modules/pulls/**`, `modules/reviews/**`, `multi_agent_runs` or the PR feed.
- `diff -rq` between the two vendored shared trees can't be made empty.
- `reviewer-core` would need a change (grounding, `INJECTION_GUARD`, `toReviewPayload`) to produce the artifact `verdict`. Stop; this belongs in a spec discussion.
- The ncc bundle fails to build, or contains runtime `@devdigest/*` imports (agent-runner CLAUDE.md "Do Not Touch").
- A step needs a file outside its wave's file list, or two parallel waves would touch the same file.

## Notes for reviewers
- **New routes** (`POST /agents/:id/export-ci`, `…/export-ci/preview`, `GET /agents/:id/ci`, `GET /ci/runs`, `POST /ci/runs/refresh`): check workspace scoping (NFR-6), that the 422 checks and the provider check run before any GitHub call, and that no error path echoes the token.
- **Install writes to a user's repo:** confirm every `commitFiles` targets only `devdigest/ci`, the default branch is never written (AC-25), and only the workflow accepts user text (AC-26).
- **Generated workflow trust boundary:** `pull_request` only, base-commit checkout, fork skip, `actions/*` only, and secrets only as `${{ secrets.* }}`.
- **Artifact ingest** is a trust boundary: `CiResultArtifact` validation, size caps, the unzip filter, and agent attribution from the installation only. The unique index plus rollback makes ingest safe under concurrent refreshes.
- **agent-runner** ships to other repos' CI: `DEVDIGEST_AGENT` is validated as a slug (no path traversal), and the gate and exit code stay deterministic.
- **Client:** the wizard supplies dialog semantics the kit Modal lacks; links render only for `https://github.com/` URLs; the client-side zip and YAML parse handle user text.
- security-review: yes (input handling, an artifact trust boundary, a user-supplied workflow committed to a repo, secrets references)