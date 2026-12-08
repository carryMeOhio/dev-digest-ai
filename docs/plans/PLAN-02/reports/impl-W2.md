# Implementation Report: PR Brief · W2
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S3 | DONE | server/src/modules/context/run-context.ts | Budget loop moved into non-exported `applyContextBudget`. `resolveProjectContext` keeps its signature and log lines. Added `ContextLog` and exported `resolveRepoProjectContext`, which takes the `usedByCounts` keys sorted with `comparePaths` as `agent` entries. New tests → test-writer. |
| S4 | DONE | server/src/modules/brief/{constants,ranges,prompt,grounding}.ts | Pure files with no Drizzle or container imports. `ranges.ts` reads only `@@` header numbers. `prompt.ts` wraps every untrusted block and puts `INJECTION_GUARD` in the system message. It enforces the NFR-2 bound: 300-row cap, 20 ranges per file, then it halves the range rows and then the stats rows until within 12,000 tokens. Specs are appended after that and aren't counted. `grounding.ts` implements AC-15 to AC-20. Tests → test-writer. |
| S5 | DONE | server/src/modules/brief/{types,repository,service}.ts | `BriefStore` port, `BriefRepository` (the only Drizzle import in `brief/`) and `BriefService`. The in-flight set lives on the service instance. Failures are never persisted and never rethrown. Secret redaction is applied to error text, and the failure log has no prompt text. The call is wrapped in `withTimeout(60s)` and also passes `timeoutMs`. Tests → test-writer. |
| S6 | DONE | server/src/modules/brief/routes.ts, server/src/modules/index.ts | `GET /pulls/:id/brief` and `POST /pulls/:id/brief/generate` (rate-limited), registered as `brief` after `context`. The comment in `index.ts` was also updated. Tests → test-writer. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd server && pnpm typecheck | PASS | `$ tsc --noEmit -p tsconfig.json` with no errors |
| cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/context/run-context.ts src/modules/brief/{ranges,prompt,grounding,service,routes}.ts src/modules/index.ts | PASS | `Test Files 5 passed (5)`, `Tests 46 passed (46)`. This includes `context-run.test.ts` (11) and `routes-smoke.test.ts`. |
| cd server && pnpm exec vitest related --run src/modules/brief/service.ts src/modules/brief/repository.ts (no exclude) | PASS | `Test Files 20 passed (20)`, `Tests 131 passed (131)`. Docker was available, so the integration tests ran. |
| grep for drizzle in src/modules/brief, excluding repository.ts | PASS | no matches |

## Scope check
- Planned files not touched: none.
- Touched but not in wave: none.
- Changed by other waves (expected):
  - W1: the shared contracts, `db/schema/reviews.ts`, and the `0015` migration and meta files.
  - W3 (client): `client/src/lib/*`, `client/src/lib/hooks/{brief,keys}.ts`, the `diff-viewer` files, the DiffTab, SmartDiffGroups and PrDetailView files, and `client/messages/en/brief.json`.

## Deviations / deviation requests
- None. No existing tests were edited.
- Design choices within the plan:
  - `BriefLog` takes `(obj: object, msg?)`, and `req.log` satisfied it at typecheck.
  - `generate` reads the existing row before the try block, so a failure can return the stored content (AC-27).

## Handoff to test-writer
- S3: extend `context-run.test.ts` for `resolveRepoProjectContext`. The `ContextRepository` mock needs `usedByCounts`.
- S4: `brief-ranges.test.ts`, `brief-prompt.test.ts` and `brief-grounding.test.ts`.
- S5: `brief-service.test.ts` (via the `deps` injection).
- S6: `brief.it.test.ts`.

## Blockers
- None.

## Notes for reviewers
- `service.ts` `redactSecrets` regex covers `sk-…` (so also `sk-ant-…` and `sk-or-…`) and `gh[pousr]_…`.
- `BriefService` calls `IntentService.ensureIntent`, `resolveRepoProjectContext` and `toBlastRadiusResponse` across modules, as `run-executor.ts` does.
- `GET` and `POST` look up the PR scoped to the workspace (NFR-4). A missing PR gives `pr_not_found` (404).
- The AC-13 in-flight guard is in-process only.

## Insights recorded
- none
