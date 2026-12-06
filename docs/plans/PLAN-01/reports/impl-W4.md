# Implementation Report: Project Context · W4
**Status:** DONE (server typecheck still shows 3 errors, all in W5 files; see Blockers)

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S5 | DONE | server/src/modules/context/{constants,helpers}.ts | Pure helpers, no I/O. `EXCLUDED_SEGMENTS` is built from the repo-intel `EXCLUDED_DIRS`. Tests → test-writer. |
| S6 | DONE | server/src/modules/context/repository.ts | Only file in the module that imports drizzle. It has every method the plan lists. I also added `budgetSetting(ws)` so the service doesn't touch drizzle (C1). |
| S7 | DONE | server/src/modules/context/{scan-cache,service}.ts, server/src/platform/container.ts, server/src/platform/prompt.ts | The cache is a lazy `container.contextScanCache` getter, with a `ContainerOverrides.contextScanCache` override. `platform/prompt.ts` re-exports `PROJECT_CONTEXT_HEADING`, `renderProjectContextDoc` and `ProjectContextDoc`. Tests → test-writer. |
| S8 | DONE | server/src/modules/context/routes.ts, server/src/modules/index.ts, server/src/modules/settings/routes.ts | Registered all 7 routes. GET and PUT `/settings` apply the budget default through a `withBudgetDefault` helper. |

Decisions in the service:
- Unknown repo, agent or skill gives 404 (`repo_not_found`, `agent_not_found`, `skill_not_found`) before any write.
- A PUT on an uncloned repo gives 409 `repo_not_cloned`.
- A path outside the doc list and the owner's stored paths gives 404 `doc_not_found`.

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd server && pnpm typecheck | 3 errors, all in W5 files (see Blockers). Nothing in W4 files. | `run-executor.ts(295,13)`, `run-executor.ts(516,5)`, `trace-builder.ts(41,9)`: TS2741 `context_docs` missing |
| cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/context/{helpers,service,scan-cache,routes}.ts src/modules/settings/routes.ts src/modules/index.ts src/platform/container.ts | PASS | `Test Files 3 passed (3)`, `Tests 24 passed (24)`; includes routes-smoke (module registered) |

I did not run the `.it.test.ts` suites. W4 changed no db schema, migration or integration-tested file.

## Scope check
- Planned files not touched: none. The plan's S5-S8 file list was `constants`, `helpers`, `repository`, `scan-cache`, `service`, `routes`, `modules/index.ts`, `platform/{container,prompt}.ts` and `settings/routes.ts`. All were created or edited.
- Touched but not in wave: none.
- Changed by other waves (expected): W1 vendored contracts, W2 reviewer-core, W3 schema, migration 0014, adapters, mocks, and the W6/W7 client files (`client/messages/en/context.json`, `client/src/vendor/ui/nav.ts`, `client/src/components/project-context/`, `client/src/app/repos/[repoId]/context/`, hooks).

## Deviations / deviation requests
- No existing tests edited.
- Added the repository method `budgetSetting` (above). The plan's S6 list doesn't include it.

## Handoff to test-writer
- S5: `context-helpers.test.ts`.
- S7: `context-service.test.ts`.
- S8: `context-routes.test.ts` and `context.it.test.ts`.

## Blockers
- None for W4. The remaining typecheck errors are the `context_docs` field that W1 made required in `RunTrace`. S10 (W5) fixes them in `run-executor.ts` at lines 295 and 516 and in `trace-builder.ts` at line 41.

## Notes for reviewers
- `GET /repos/:id/context/docs/content?path=` input flow: `ContextDocPath` (422) → allow-list against the snapshot (404 `doc_not_found`) → `readFileBytes`, which enforces containment.
- `ContextScanCache` is container-owned, not module-level state (C2). The cache is keyed by repo id only. The service always checks the repo's workspace first, so a foreign repo id never reaches it.
- The token count cache is keyed by git blob sha.

## Insights recorded
- none
