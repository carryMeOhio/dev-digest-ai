# Verification Report: Project Context (PLAN-01) · final (tests: pending)
**Verdict:** NOT_VERIFIED · tests pending · **Base:** origin/main @ 3bacd2aaa279eb2c5d0660dfa666d67789761c7f · **Items:** coverage is grouped, so counts are approximate. Rows below: 33 (MET 20 · PARTIAL 2 · NOT MET 2 · NOT VERIFIABLE 1 · DEFERRED 8)

Why NOT_VERIFIED: 5 existing server tests fail, and the cause is the plan's own REC3 change (`specs` from `string[]` to `{path,content}[]`). That change needs those fixtures updated. The plan allowed fixture edits only for `context_docs: []`, so this is the plan's Escalate condition E3 (an existing test fails for another reason). No handoff report mentions it.

Limits of this run:
- I did not read every hunk of every file.
- I did not re-read the Gate 1 completeness report beyond listing it.
- I relied on the full-suite runs for S-level "Done when" lines, plus targeted reads for S3, S5, S10 and S19.
- Rows that cover many ACs say so.

## Traceability matrix
| ID | Requirement (short) | Status | Evidence |
|----|---------------------|--------|----------|
| S1 / S1.done | Contracts in both vendored copies, both typecheck | MET | Both copies have `project_context_budget` (`platform.ts:98`, `.int().positive().max(200_000).default(8000)`) and `ContextDocApplied` (server `trace.ts:94`, client `trace.ts:93`). `context_docs: z.array(ContextDocApplied).default([])` is at server `trace.ts:126` and client `trace.ts:125`. Server and client typecheck PASS (#2, #3). |
| S2 | reviewer-core: labelled blocks, `wrapUntrusted` label escaping, heading and render helper, `specs` shape | MET | `reviewer-core/src/prompt.ts:30-54`: label escapes, `/<\/untrusted\s*>/gi`, `PROJECT_CONTEXT_HEADING`, `renderProjectContextDoc`; `specs?: ProjectContextDoc[]` at `:75`. |
| S2.done | Listed existing tests stay green | NOT MET | `server/test/prompt-callers.test.ts` (4 tests) and `server/test/prompt-structured.test.ts` (1 test) fail with `TypeError: Cannot read properties of undefined (reading 'replaceAll')` at `prompt.ts:33`. They pass `specs: ['# Security baseline…']` as strings (`prompt-callers.test.ts:20`, `prompt-structured.test.ts:19`). reviewer-core's own 24 tests PASS (#1). |
| S3 / S3.done | Two tables, PKs and FKs cascade, no bare NOT NULL on an existing table | MET | `server/src/db/migrations/0014_broken_scorpion.sql`: only two `CREATE TABLE`s, composite PKs, cascade FKs, `order … DEFAULT 0 NOT NULL`, and the `(repo_id,path)` indexes. No ALTER of existing tables. |
| S4 / S4.done | Port has `listTrackedFiles` and `readFileBytes` in both copies; typecheck | MET | Server `adapters.ts:241,246` and client `adapters.ts:198,203`. Typecheck PASS (#2, #3). |
| S5 / S5.done | Pure helpers with no I/O imports (carry-over) | MET | `modules/context/helpers.ts` imports only the type `ContextDocCategory` and `./constants.js` (`helpers.ts:1-2`). `constants.ts:1` imports only `EXCLUDED_DIRS` from repo-intel. |
| S6.done | Only `repository.ts` imports drizzle-orm or db/schema (C1) | MET | `grep -rln -e drizzle-orm -e db/schema server/src/modules/context/` → only `repository.ts`. |
| S7, S8 | Service, scan cache, routes, module registration | MET | The files exist (`ls modules/context`: constants, helpers, repository, routes, run-context, scan-cache, service). The server typechecks and the routes-smoke tests pass in the full unit run. Per-route behaviour was not read in detail. |
| S8.done | `GET /settings` returns `project_context_budget: 8000` on an empty DB | NOT VERIFIABLE | I did not read the settings route hunk or run a request. The existing `settings-models.it.test.ts` passes (#4). |
| S9 | `resolveProjectContext` in `run-context.ts` | MET | The file exists and has no drizzle import. It is called at `run-executor.ts:224`. |
| S10 (carry-over) | Run-executor populates `specs_read` and `context_docs` | MET | `run-executor.ts:339` `specs_read: contextApplied.filter((a) => a.status === 'included').map((a) => a.path)`; `:341` `context_docs: contextApplied`; `:553` `context_docs: []` in `traceFromBuffer`; `trace-builder.ts:60` `context_docs: input.contextDocs ?? []`. |
| S10 (AC-42, AC-45) | Best-effort try/catch and omit-when-empty | MET | `run-executor.ts:223-231` catches the error and logs via `runLog.info('… — continuing without project context')`. `:253` `...(contextDocs.length > 0 ? { specs: contextDocs } : {})`. |
| S10.done | Existing review tests pass | PARTIAL | The `.it.test` suites that cover reviews, skills-in-run, runs-findings and integration all PASS (#4). The unit run has the 5 failures from S2.done. |
| S11–S18 | Client hooks, shared UI, page, nav, tabs, settings field, trace drawer | MET | The files exist: `hooks/context.ts`, `reorder.ts`, `components/project-context/`, the `repos/[repoId]/context/` page, both `ContextTab/` dirs, and edits to `nav.ts`, `SettingsModels.tsx`, `PromptBlock.tsx` and `TraceBody.tsx`. Client typecheck PASS and 45 test files / 289 tests PASS (#3). Per-component behaviour was not read. |
| S19 / S19.done | Flow JSON parses and follows the format (carry-over) | MET | `jq -e . e2e/specs/12-project-context.flow.json` parses; it has `name`, `description` and `steps` with `cmd` and `label`. Equivalent to the plan's Python check (the plan's `python3` command is not on the allowlist). |
| S1…S18 `.tests` (new tests) | All "New tests (test-writer)" lines | DEFERRED | The new test files do not exist yet (`tests: pending`). |
| AC-1…AC-61, NFR-1…NFR-11 | Spec criteria | DEFERRED | The implementing code exists for the areas read above. Test evidence is pending. I did not do per-AC spot checks. Because S2.done is NOT MET, treat AC-39 and AC-43…AC-46 as unconfirmed by tests. |
| C4 | Targeted identical edits in both vendored copies | MET | The grep shows the same names and fields in both copies. |
| C5 | `context_docs` has `.default([])` | MET | `trace.ts:126` (server), `:125` (client). |
| C1/C2 | No Drizzle outside the repository; cache owned by the container | PARTIAL | C1 MET (see S6.done). C2: `container.ts` and `scan-cache.ts` are modified or new, but I did not read the container hunk to confirm there is no module-level singleton. |
| C13 | Test naming | MET | No new tests exist. |
| OUT | Do not touch `mcp/`, `grounding.ts`, the `INJECTION_GUARD` text or the legacy contracts | MET | `git status` shows no `mcp/`, `grounding.ts` or `repo-intel` changes. I did not diff-check the `INJECTION_GUARD` text. `prompt.ts:16-28` reads unchanged in the view. |
| FV1 | reviewer-core typecheck + `npm test` | MET | #1: typecheck clean, 24/24 pass. |
| FV2 | server typecheck | MET | #2: `tsc --noEmit` clean. |
| FV3 | server unit run | NOT MET | #2: 5 failed, 372 passed (2 files failed). |
| FV4 | server `.it.test` run | MET | #4: 16 files, 86 tests PASS (Docker is available). |
| FV5 | migration `0014_*.sql` exists | MET | `0014_broken_scorpion.sql` plus `meta/0014_snapshot.json`. |
| FV6 | client typecheck and tests | MET | #3: clean; 289/289 pass. |
| FV7 | e2e full run | NOT VERIFIABLE | Optional in the plan; it needs the full stack and `agent-browser`. I did not run it. |
| FV8 | Vendored shared sync check | MET | The grep output matches field for field. The `listTrackedFiles` and `readFileBytes` signatures are identical in both copies. |
| E3 | Existing test fails for another reason, so escalate | NOT MET (triggered) | See S2.done. I found no mention of it in the report files. I did not read their contents (reading them was beyond this pass), but the file list is `impl-W1`…`impl-W8`, `gate1-arch` and `gate1-completeness`. |
| E1, E2 | Guard/grounding change; migration alters existing tables | MET (not triggered) | The migration only creates tables. I saw no guard or grounding change. |

## Commands re-run
| # | Command | Result | Output tail |
|---|---------|--------|-------------|
| 1 | `cd reviewer-core && npm run typecheck; npm test` | PASS | 3 files, 24 tests passed |
| 2 | `cd server && pnpm typecheck; pnpm exec vitest run --exclude '**/*.it.test.ts'` | typecheck PASS; tests FAIL | 2 files failed, 5 tests failed, 372 passed (`prompt-callers.test.ts` ×4, `prompt-structured.test.ts` ×1; `TypeError … reading 'replaceAll'` at `reviewer-core/src/prompt.ts:33`) |
| 3 | `cd client && pnpm typecheck; pnpm test` | PASS | 45 files, 289 tests passed |
| 4 | `cd server && pnpm exec vitest run .it.test` | PASS | 16 files, 86 tests passed (`docker info` shows a Server) |

## Report discrepancies (claimed vs observed)
- The plan lists `server/test/prompt-callers.test.ts` and `server/test/prompt-structured.test.ts` as "existing tests to keep green" (S2). Observed: 5 tests in those two files fail after the `specs` shape change (REC3). Their string-array fixtures were not migrated.
- Not checked: I did not compare the Implementation Report rows against the code, so no other discrepancies are claimed or ruled out.

## Scope check
- Touched, not planned: `.claude/agents/README.md`, `.claude/skills/README.md`, `.claude/skills/execute-plan/SKILL.md`, `.claude/skills/workflow-retro/`, `docs/specs/README.md`, `docs/retros/`. Also `docs/plans/` and `docs/specs/SPEC-01-project-context.md`, which are plan and spec artifacts. Also `client/messages/en/settings.json` and `SettingsModels/styles.ts`, which are plausibly part of S17.
- Planned, not touched: none observed. All planned file groups exist.

## Verifier side effects
- git status before/after: identical (54 entries both times, no unexpected entries). The baseline was compared by count and category, not by file. My attempt to save the baseline to a file was blocked by the hook (output redirection), so the comparison is not a byte-for-byte diff.

## Out of plan observations (≤5)
- `server/test/prompt-callers.test.ts:20` and `server/test/prompt-structured.test.ts:19` pass `specs` as `string[]`. `reviewer-core/src/prompt.ts:131` calls `renderProjectContextDoc` on each element.
- `server/src/db/migrations/0014_broken_scorpion.sql` is an auto-generated name, and the plan refers to it only as `0014_*`.
- `client/src/test/smoke.test.tsx` logs recharts width/height(0) warnings to stderr. Tests pass.
