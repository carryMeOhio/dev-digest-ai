# Server insights

Non-obvious findings from working on `@devdigest/api`. Appended by the `engineering-insights` skill. Read on task start; append on task end. See [`.claude/skills/engineering-insights/rubrics.md`](../.claude/skills/engineering-insights/rubrics.md) for what goes in each section.

## What Works

### Check a CI artifact's size before downloading it
**Date:** 2026-12-19
**Evidence:** `server/src/adapters/github/octokit.ts:401`, `server/src/adapters/github/octokit.ts:409`

Check `size_in_bytes` before the download, then filter `unzipSync` by each entry's `originalSize`. Oversized and zip-bomb artifacts are rejected in memory, with nothing written to disk.

## What Doesn't Work

### multi_agent_runs is declared but never written
**Date:** 2026-11-22
**Evidence:** `server/src/db/schema/runs.ts:41`

The `multi_agent_runs` table and the `agent_runs.multi_agent_run_id` concept are declared for a future milestone but no code writes to them, and `agent_runs` has no FK linking back. Treat the table as absent when aggregating cross-agent data — group by (`pr_id`, `agent_id`) on `agent_runs` directly. Adding a proper batch ID is a pending refactor, not a quick workaround.

> **Superseded 2026-12-19:** SPEC-04 now writes `multi_agent_runs`, and `agent_runs.multi_agent_run_id` is a real nullable FK (migration `0018`). Aggregate cross-agent data through `multi_agent_run_id` (see `server/src/modules/multi-agent/`), not by grouping on (`pr_id`, `agent_id`).

### PR-list score from the single newest review masks failing agents
**Date:** 2026-11-22
**Evidence:** `server/src/modules/pulls/status.ts` (worstLatestScoreByPr)

A multi-agent run writes one review per agent, often within the same second. Picking the newest review per PR shows whichever agent finished last (e.g. a 100 from Performance hiding two 0s). Aggregate per agent first (latest review per `agent_id`), then take the MIN score — the worst agent gates the PR.

### Never wrap skill bodies in wrapUntrusted
**Date:** 2026-11-26
**Evidence:** `server/src/modules/reviews/run-executor.ts:444`

A skill body is an instruction the user vetted and switched on, so it is joined into `## Skills / rules` raw. Wrapping it in `<untrusted>` makes it inert: INJECTION_GUARD tells the model everything inside those delimiters is data to analyse and never an instruction to follow, so a "hardened" skill is a skill the model ignores. The safety boundary is human vetting instead — `SkillsService.create` forces `enabled: false` for any non-manual source, so an upload can never switch itself on.

### A `done` agent_run does not yet have a run_traces row
**Date:** 2026-11-27
**Evidence:** `server/src/modules/reviews/run-executor.ts:261`, `server/src/modules/reviews/run-executor.ts:307`

`runOneAgent` calls `completeAgentRun` (status → `done`) and only afterwards `saveRunTrace`, so for a moment a terminal run has no trace row. `waitForPrRuns` (`server/test/helpers/runs.ts`) returns on status alone, so a test that reads `run_traces` straight after it is racy: it passes in isolation and fails under a loaded parallel suite with `Cannot read properties of undefined (reading 'trace')`. Poll for the trace row itself. The UI is unaffected because it waits for the SSE completion event, which fires after the save.

### Auditing reviewer-core type changes with production callers only misses server tests
**Date:** 2026-12-06
**Evidence:** `reviewer-core/src/prompt.ts:33`, `server/test/prompt-callers.test.ts:20`, `server/test/prompt-structured.test.ts:19`

When an exported reviewer-core type changes shape (e.g. `PromptParts.specs` went `string[]` → `{ path, content }[]`), a caller audit over `server/src` misses `server/test/*` fixtures that build prompts directly; they crash at runtime (`reading 'replaceAll'` inside `wrapUntrusted`) and still typecheck if the fixture is loosely typed. `vitest related` run inside reviewer-core never reaches server tests that import it through the path alias, so grep `server/test` as well and run the server tests that import `platform/prompt` before calling the change done.

### Cancel state lives in the DB, not in the RunBus
**Date:** 2026-12-19
**Evidence:** `server/src/platform/sse.ts:72`, `server/src/modules/reviews/repository/run.repo.ts:180`, `server/src/modules/reviews/repository/run.repo.ts:223`

- `RunBus.complete()` deletes the cancel flag, and `cancelRun` calls it straight after the DB update, so a queued run can't be skipped by checking `runBus.isCancelled`. Starting a queued run is a guarded `UPDATE … WHERE status='queued'` (`markRunStarted`); zero rows means skip.
- `completeAgentRun` only updates rows still `queued`/`running`. Without that guard a run cancelled while executing is later overwritten with `done`/`failed`; this also applies to single runs.

### Worktrees sharing one Postgres: the boot reaper and migration numbers collide
**Date:** 2026-12-19
**Evidence:** `server/src/app.ts:72`, `server/src/modules/reviews/repository/run.repo.ts:131`, `server/src/db/migrations/0018_tearful_mentor.sql`

- The boot reaper assumes one API instance per DB and fails every `queued`/`running` row, so starting the API in one worktree fails the other worktree's in-flight runs.
- Two branches that each generate `0018` from `0017` can't both be applied blindly: drizzle's migrator skips a migration whose `when` timestamp is older than the latest applied one, so the wrong order silently drops one. The branch that merges second regenerates its migration.

## Codebase Patterns

### PR-list cost aggregation: sum latest completed run per distinct agent
**Date:** 2026-11-22
**Evidence:** `server/src/modules/pulls/routes.ts:132`

For each PR, pick the latest `status='done'` run per distinct `agent_id`, then sum their `cost_usd`. If any contributing run has `cost_usd = null`, the PR aggregate is null — don't silently under-report. This mirrors how the list's `score` is derived (latest review per PR), and is the pragmatic stand-in until `multi_agent_runs` becomes the batch primitive.

> **Superseded 2026-11-22:** the list's `score` is no longer "latest review per PR" — it is now latest review per agent, then the minimum (`worstLatestScoreByPr`), matching this per-agent cost rule.

> **Superseded 2026-11-22 (cost):** PR-list `cost_usd` is now the TOTAL over ALL agent runs on the PR (every agent, every re-run) — `totalRunCostByPr` in `server/src/modules/pulls/status.ts`. Runs with no recorded cost (failed/cancelled/running store null) add nothing; a `done` run with unknown cost still makes the total null. Score and findings remain per-agent-latest; cost deliberately does not, because re-runs are real spend.

### Vendored shared contracts drift on comments, not fields — check fields, not files
**Date:** 2026-11-22
**Evidence:** `server/src/vendor/shared/contracts/trace.ts`

`server/src/vendor/shared` and `client/src/vendor/shared` are kept in sync by hand. Running `diff -r` between them is noisy because pre-existing comment drift accumulates (e.g. internal task IDs trimmed on one side). After schema edits, verify sync with `grep -n <new_field_name>` on both copies — field parity is the invariant, byte-for-byte parity isn't.

> **Superseded 2026-11-26:** Field parity is NOT the invariant either — the client copy is missing whole exports (`AgentVersionConfig`, `AgentVersion`), not just comments. Never blanket-copy one side over the other; apply the same targeted edit to both files.

### Skills are resolved and named in run-executor, never in reviewer-core
**Date:** 2026-11-26
**Evidence:** `server/src/modules/reviews/run-executor.ts:444`

`resolveSkills` applies BOTH gates (`skills.enabled` globally and `agent_skills.enabled` per agent), prefixes each body with `### Skill: <name>`, counts tokens via `container.tokenizer`, and emits one log line per skill. The engine stays pure — it takes resolved strings and knows nothing about skill records. Add skill-shaped logic here, not in `reviewer-core/src/prompt.ts`.

### agent_skills.enabled exists so a disabled link keeps its order slot
**Date:** 2026-11-26
**Evidence:** `server/src/db/migrations/0011_mysterious_jackal.sql:1`

Unchecking a skill in the agent's Skills tab sets `enabled=false` and keeps the row; only unlinking drops it. Without the column, uncheck→recheck silently moves the skill to the end of the prompt — a behaviour change the user never asked for. Pinned by `test/agent-skills-links.it.test.ts`.

### Reviewer prompts carry the role; the rules live in skills
**Date:** 2026-11-26
**Evidence:** `server/src/db/seed-prompts.ts:255`

`TEST_QUALITY_REVIEWER_PROMPT` and `API_CONTRACT_REVIEWER_PROMPT` deliberately omit the checklists they review by — those are seeded skills. Duplicating a rule into the prompt makes the skills-off control experiment measure nothing. Test: if you'd want a second agent to apply the rule, or want to switch it off to see its effect, it is a skill.

### INJECTION_GUARD is usable outside assemblePrompt for non-review LLM calls
**Date:** 2026-11-27
**Evidence:** `reviewer-core/src/prompt.ts:16`, `server/src/modules/conventions/prompt.ts`

`INJECTION_GUARD` was a private const, only reachable via `assemblePrompt()`, which requires a `diff` field and renders a `## Diff to review` section — a poor fit for a feature with no diff (e.g. conventions' two-call file-selection/extraction dialogue). It is now exported from `reviewer-core`'s index and re-exported from `server/src/platform/prompt.ts`. For a non-review structured call, build messages by hand: `${system}\n\n${INJECTION_GUARD}`, with `wrapUntrusted()` around each untrusted block.

### MockRepoIntel is the entry point for ContainerOverrides.repoIntel in tests
**Date:** 2026-11-27
**Evidence:** `server/src/adapters/mocks.ts` (MockRepoIntel)

No test had injected a `RepoIntel` override before; each facade method must return its documented degraded-empty shape (`{ degraded: true, reason: 'no_data' }` for object-returning methods, `[]` for array-returning ones) or TypeScript won't accept it as `RepoIntel`. `MockRepoIntel` stubs every method that way and exposes `conventionSamples` as the one configurable knob (also backs `getTopFilesByRank`) — extend it with more options rather than hand-rolling a new partial mock per test file.

### Check for an already-wired-but-unexposed field before extending a service's create()
**Date:** 2026-11-27
**Evidence:** `server/src/modules/skills/service.ts` (CreateSkillInput)

`SkillsRepository.insert` and the `skills` table already supported `evidenceFiles`, but `SkillsService.CreateSkillInput`/`create()` never passed it through — the conventions feature needed it and only had to add the one missing hop. Before adding a new column or threading a new value through a module you don't own, check whether the repository/table already carries it and only the service type is the gap.

### Best-effort run pre-work logs with runLog.info in a try/catch, never runLog.step
**Date:** 2026-11-29
**Evidence:** `server/src/modules/reviews/run-executor.ts:116`, `server/src/platform/run-logger.ts:88`

`RunLogger.step` records an `error` event when its callback fails, and shared pre-work logs are fanned out into every agent's Live Log and persisted trace. A failing optional step (intent) would therefore show up as a run error in every agent. Wrap it in try/catch and report with `info("… — continuing without it")`.

### GET /settings returns raw rows: read a new boolean key as `!== false` at every call site
**Date:** 2026-11-29
**Evidence:** `server/src/modules/settings/feature-models.ts:72`, `server/src/vendor/shared/contracts/platform.ts:94`

The `.default(true)` on `SettingsKnown` never applies to rows read from the `settings` table, so an absent `intent_layer_enabled` is `undefined`, not `true`. Treat only an explicit `false` as off, on the server (`isIntentLayerEnabled`) and on the client toggle.

### Intent cache: key excludes fetched issue/doc contents, and a `failed` row never counts as a hit
**Date:** 2026-11-29
**Evidence:** `server/src/modules/intent/service.ts:126`, `server/src/modules/intent/service.ts:138`

The input hash covers title, body, branch, head SHA, paths, commit subjects, model and prompt version, but not linked issue or doc bodies, so editing those needs a manual Refresh (`force`). Only `status === 'ready'` rows with a matching hash short-circuit; a `failed` row is always re-derived.

### The seed only writes PR #482 (and its pr_intent row) when the PR is absent
**Date:** 2026-11-29
**Evidence:** `server/src/db/seed.ts:106`, `server/src/db/seed.ts:128`

Both the new body (`Closes #471`, plan path) and the seeded Intent card live inside `if (!pr)`. Re-running `pnpm db:seed` against an existing dev DB changes nothing, so the card stays empty until the DB is recreated or the PR row is removed.

### Blast radius: the caller cap is global and the facade doesn't flag a partial index
**Date:** 2026-12-02
**Evidence:** `server/src/modules/repo-intel/service.ts:387`, `server/src/modules/repo-intel/service.ts:391`

- `MAX_CALLERS_PER_SYMBOL` (20) is applied as one `callers.slice(...)` over the whole rank-sorted list, not per symbol, so a changed symbol whose callers all rank low can show 0 callers. `BlastResult.truncated` (`callers.length > cap`) was added so consumers can say so; infer nothing from `length === 20`.
- The persistent path returns `degraded: false` even when the index is `partial`, and `BFS_DEPTH` is not used (blast is one hop). "Partial index" must come from `GET /repos/:id/index-state`; the UI and the MCP tool both read it separately.

### Rows inserted in one transaction share `now()`: keep request order in a column
**Date:** 2026-12-19
**Evidence:** `server/src/db/schema/runs.ts`, `server/src/modules/multi-agent/repository.ts:93`

`defaultNow()` is the transaction start time, so every `agent_runs` row created together by `createWithRuns` gets the same `ran_at`. The order the reviewer picked the agents in is stored in `agent_runs.multi_agent_position`; sort columns by it, never by `ran_at`.

### The CI integration tests skip silently without the runner bundle
**Date:** 2026-12-19
**Evidence:** `server/test/ci.it.test.ts:12`

`ci.it.test.ts` skips itself unless `agent-runner/dist/index.js` exists, because the export service reads that bundle. Run `cd agent-runner && pnpm build` first; otherwise a green run proves nothing about export.

## Tool & Library Notes

### Drizzle text(col, { enum }) emits plain text — no CHECK constraint
**Date:** 2026-11-26
**Evidence:** `server/src/db/migrations/0000_init.sql:316`

`skills.source` is `"source" text NOT NULL` in SQL; the enum is a TypeScript-level constraint only. Adding `'imported_file'` needed no migration, just the three TS locations (`db/schema/skills.ts` plus both vendored `contracts/knowledge.ts` copies). Check the emitted SQL before assuming an enum widening needs a migration.

### New RunTrace fields must carry .default([]) or old traces fail to parse
**Date:** 2026-11-26
**Evidence:** `server/src/vendor/shared/contracts/trace.ts:95`

`run_traces` holds one jsonb document per run and `buildRunTrace` validates on write, but reads re-parse persisted documents. `skills_applied` is `.default([])` so every trace written before the skills feature still parses. A required field here breaks the trace drawer for all history.

### drizzle-kit emits `ADD COLUMN … NOT NULL` with no default, which fails on any populated table
**Date:** 2026-11-27
**Evidence:** `server/src/db/migrations/0012_cheerful_ma_gnuci.sql:1`

Adding a required column to a table that already has rows makes `pnpm db:generate` produce a bare `ADD COLUMN "x" text NOT NULL`, which Postgres rejects. It looks fine in a fresh testcontainers DB (empty tables), so only a real dev DB catches it. Hand-edit the generated SQL: add the column nullable, backfill (e.g. `UPDATE … FROM` the parent row), then `ALTER COLUMN … SET NOT NULL`. Keep the schema file as `.notNull()`; only the migration SQL changes.

### drizzle-kit only emits a bare NOT NULL when the column has no default
**Date:** 2026-11-29
**Evidence:** `server/src/db/migrations/0013_sloppy_zarek.sql:2`

A column declared `.notNull().default(...)` generates `ADD COLUMN … DEFAULT … NOT NULL`, which Postgres backfills on a populated table, so no hand-edit is needed. The nullable → backfill → `SET NOT NULL` dance from the 0012 entry applies only to required columns with no default. Always read the generated SQL either way.

### GitHub issues.get also returns pull requests
**Date:** 2026-11-29
**Evidence:** `server/src/adapters/github/octokit.ts:148`, `server/src/adapters/github/octokit.ts:382`

A bare `#N` in a PR body can point at another PR, and the issues endpoint happily returns it. `getIssue` now sets `is_pull_request` from `res.data.pull_request`, and `resolveLinkedIssue` skips those. Check that flag before treating a fetched "issue" as a ticket.

### getIndexState ignores REPO_INTEL_ENABLED, so "disabled" is indistinguishable from "unindexed"
**Date:** 2026-12-02
**Evidence:** `server/src/modules/repo-intel/service.ts:190`, `server/src/modules/repo-intel/service.ts:225`

With the flag off and no persisted row, `getIndexState` returns `degraded` / `no_data`, and `getBlastRadius` falls through to the ripgrep path with `reason: 'no_data'`. `flag_off` therefore never reaches a client; the Blast Radius card's "disabled" notice (`indexNotice` in `BlastRadiusCard/helpers.ts`) and the MCP "repo intelligence is off" status are unreachable until one of these endpoints reports the flag.

### `vitest related` pulls testcontainer suites through the app-level smoke tests
**Date:** 2026-12-05
**Evidence:** `server/test/routes-smoke.test.ts`, `server/vitest.config.ts:14`

`pnpm exec vitest related --run src/modules/blast-radius/service.ts` selected 19 files (46 s) including `*.it.test.ts`, because tests that call `buildApp()` import every module. Always add `--exclude '**/*.it.test.ts'` for narrow checks unless DB code changed (→ 4 files, 2 s). In non-TTY runs the default reporter is already compact, so `--reporter=dot` saves nothing; bound output with `| tail -n N`.

### `@fastify/rate-limit` is only registered outside the test env
**Date:** 2026-12-19
**Evidence:** `server/src/app.ts:118`, `server/test/multi-agent.it.test.ts`

A per-route `config: { rateLimit }` does nothing in an app built with the default `nodeEnv: 'test'`, so a 429 test passes or fails for the wrong reason. Build the app with a non-test `nodeEnv` (the multi-agent AC-5 test uses `production` and an unknown PR id so the requests 404 cheaply).

### Drizzle can skip a migration from a parallel branch
**Date:** 2026-12-19
**Evidence:** `server/src/db/migrations/meta/_journal.json`

Drizzle's migrator skips any migration whose timestamp is older than the last one applied. Two worktrees that each generate `0018` against one shared Postgres can therefore lose one of them silently. Renumber or regenerate at merge, and never apply a feature branch's migration to the shared dev DB.

## Recurring Errors & Fixes

## Session Notes

### 2026-11-22 — Run Cost Badge: cost_usd restored on agent_runs; wired through 3 routes
**Date:** 2026-11-22
**Evidence:** `server/src/db/migrations/0010_hesitant_texas_twister.sql`

`cost_usd` (double precision, nullable) was previously dropped in migration `0009_complex_runaways.sql`; migration `0010` restores it. Data was already flowing in `ReviewOutcome` (`reviewer-core`) and in OpenRouter's native `usage.cost` — the gap was pure persistence + serialization. Changes: `completeAgentRun`, `listRunsForPull`, `run-executor.ts` destructure, `RunStats`/`RunSummary`/`PrMeta` contracts, `/pulls` aggregation block.

### 2026-11-26 — Skills (M2): the feature was 60% built and disconnected
**Date:** 2026-11-26
**Evidence:** `server/src/modules/reviews/run-executor.ts:215`

The `skills`/`skill_versions`/`agent_skills` tables shipped in `0000_init.sql`, the Zod contracts existed, `GET/POST /agents/:id/skills` was fully implemented, `assemblePrompt` had a `skills` slot, the trace drawer rendered a skills `PromptBlock`, and `messages/en/skills.json` was complete. The only broken wire was run-executor never passing `skills:`. Survey existing scaffolding in this repo before building — several other milestones (conventions, memory, eval) are scaffolded the same way.

### 2026-11-27 — Conventions Extractor: another scaffolded milestone wired end to end
**Date:** 2026-11-27
**Evidence:** `server/src/modules/conventions/service.ts`

As predicted by the Skills (M2) entry above: the `conventions` table, the `ConventionCandidate` contract (both vendored copies), the `conventions` feature-model entry, `repoIntel.getConventionSamples`, the i18n file, and the sidebar's active-key match were all already in place — only the module itself (routes/service/repository/prompt/helpers) was missing. Built the two-call LLM dialogue (`ConventionFileSelection` → `ConventionExtraction`, the exact schema names `MockLLMProvider.structuredBySchema` already documented) plus a grounding gate and a dedupe-against-accepted step. Product decisions fixed during planning: Reject always deletes the row (pending or accepted); re-scan deletes pending rows, keeps accepted ones, and drops any newly-grounded candidate whose (normalized rule, evidence_path) matches an already-accepted row, so re-scanning can't reintroduce something the user already accepted under a new id.

### 2026-11-29 — Intent Layer: a fourth scaffolded milestone, wired end to end
**Date:** 2026-11-29
**Evidence:** `server/src/modules/intent/service.ts`

Already in place: the `pr_intent` table, the `Intent` contract, the `review_intent` feature model and an `INJECTION_GUARD` that mentions derived intent. Missing: risk areas, confidence, sources and cost columns, a GitHub file-content method, and the whole module. Decisions: fetch GitHub issues only (Jira/Linear are listed, never fetched); read same-repo docs at the PR head SHA; confidence comes from a deterministic rubric that the model's self-report can only lower; the default model is `gpt-4.1-mini`.

## Open Questions

### Should a failed intent refresh overwrite a previous ready intent?
**Date:** 2026-11-29
**Evidence:** `server/src/modules/intent/service.ts:165`

Today a failed derivation upserts an empty `failed` row over the last good one. Reviews are unaffected, but the card loses the earlier result. Consider keeping the last ready content and storing only status and error alongside it.

### Should GET /settings validate a stored project-context budget the way runs do?
**Date:** 2026-12-06
**Evidence:** `server/src/modules/settings/routes.ts:27`, `server/src/modules/context/service.ts:224`

`withBudgetDefault` only fills `project_context_budget` when it is `undefined`/`null`, so an invalid stored value (written before the Zod cap, or edited directly in the DB) is returned to the Context tabs as-is, while `getBudget` falls back to 8,000 for review runs. The tab's budget warning and the run's actual skip point can then disagree. PUT rejects bad values with 422, so this needs a bad row to surface; share one sanitising helper if it ever matters.

### Should run-context read the budget without constructing ProjectContextService?
**Date:** 2026-12-06
**Evidence:** `server/src/modules/context/run-context.ts:62`

`resolveProjectContext` does `new ProjectContextService(container).getBudget(ws)` on every review run just to reuse the 8,000 fallback. It is cheap (the scan cache lives on the container, not the service), but it couples run pre-work to the whole HTTP-facing service. If the service grows constructor work, move the budget rule into `modules/context/helpers.ts` (pure) plus `ContextRepository.budgetSetting`, and call those from both places.

### Should refresh drop CI runs whose PR head repo differs from the target repo?
**Date:** 2026-12-19
**Evidence:** `server/src/adapters/github/octokit.ts:376`

With the `pull_request` trigger, a fork PR runs its own copy of the workflow, so it can remove the fork guard and upload a schema-valid but fake `devdigest-result`. It gets no secrets, so the impact is limited to misleading counts, cost and verdict in CI Runs. Filtering by head repo during refresh would close it.
