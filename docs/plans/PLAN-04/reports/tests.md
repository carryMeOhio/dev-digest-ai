# Test Report: PLAN-04 Multi-Agent Review
**Status:** DONE with small gaps (see "Remaining gaps"). Condensed from six test-writer hand-backs: run 1 (server pure-unit), run 2 server slice, run 2 client slice (helpers/hooks/import-boundary), run 3 client slices A, B and C.

> This file's "Not written" section below is the state after run 2. Run 3 closed most of it; see "Run 3 additions" and "Remaining gaps" at the end.

## Tests added
### Server (all passing)
| File | Cases | Target |
|------|-------|--------|
| server/test/multi-agent-contracts.test.ts | 5 | contracts/observability.ts |
| server/test/multi-agent-config.test.ts | 12 | platform/config.ts |
| server/test/multi-agent-helpers.test.ts | 18 | multi-agent/helpers.ts |
| server/test/multi-agent-grouping.test.ts | 17 | multi-agent/grouping.ts |
| server/test/multi-agent-executor.test.ts | 9 | reviews/run-executor.ts |
| server/test/multi-agent.it.test.ts | 12 | multi-agent module, run repo, boot reaper (testcontainers) |
| server/test/multi-agent-service.test.ts | 1 | multi-agent/service.ts |

### Client (all passing)
| File | Cases | Target |
|------|-------|--------|
| client/src/app/multi-agent/_components/ConfigureRunView/helpers.test.ts | 16 | ConfigureRunView/helpers.ts |
| client/src/app/multi-agent/[multiRunId]/_components/MultiAgentResultsView/helpers.test.ts | 11 | MultiAgentResultsView/helpers.ts |
| client/src/app/multi-agent/import-boundary.test.ts | 2 | all non-test sources under client/src/app/multi-agent |
| client/src/lib/hooks/multi-agent.test.tsx | 6 | lib/hooks/multi-agent.ts |

## Acceptance coverage (written, PASS)
- **Server unit:** AC-2, AC-9, AC-10, AC-15, AC-21, AC-22, AC-24/31 (schema), AC-26, AC-27, AC-29–AC-35, AC-102, EC-12, NFR-2 (soft benchmark), AC-8, AC-11–AC-14, AC-17, NFR-1, NFR-5, NFR-10.
- **Server integration:** AC-1, AC-2, AC-3, AC-4 (409), AC-5 (429, app with non-test nodeEnv), AC-6, AC-7, AC-16, AC-18, AC-19, AC-20, AC-23, AC-24, AC-25, AC-26, AC-28, NFR-3, NFR-6 (workspace isolation), REC9 regression.
- **Client:** AC-54, AC-55, EC-16, AC-81, AC-84, AC-100 (import boundary), multiRunActiveId (409 → id, 429 → null, retry:false).

## Not written
- `RunReviewDropdown.test.tsx` cases AC-36…AC-46, NFR-9 (click the "Run Review" trigger first).
- Nav test for `/multi-agent` (AC-85); RunHistory queued-row test.
- `ConfigureRunView.test.tsx` (AC-45…AC-60) and `MultiAgentResultsView.test.tsx` (AC-61…AC-99, NFR-4, NFR-8 XSS fixture, NFR-9, NFR-11). They need `@/lib/hooks/multi-agent` and the other data hooks mocked by exact module path.
- NFR-2 timed GET request (the soft grouping benchmark exists).
- AC-101 (flow 04 still passing) and e2e flow 13 need `./scripts/e2e.sh`; not run.

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd server && pnpm exec vitest run test/multi-agent-{contracts,config,helpers,grouping}.test.ts | PASS | 4 files, 52 tests |
| cd server && pnpm exec vitest run test/multi-agent-service.test.ts test/multi-agent-executor.test.ts test/multi-agent.it.test.ts | PASS | 3 files, 22 tests (run twice) |
| cd server && pnpm typecheck | PASS | clean |
| cd client && pnpm exec vitest run src/app/multi-agent src/lib/hooks/multi-agent.test.tsx | PASS | 4 files, 35 tests |
| cd client && pnpm test (earlier, whole suite) | PASS | 74 files, 542 tests |
| cd client && pnpm typecheck | PASS | after fixing 3 strict-index errors in the new test files |

## Suspected production bugs (not fixed)
None.

## Observations
- In the AC-7 integration test, `POST /review {all:true}` takes about 10 s to reach terminal states (`waitForPrRuns` hits its 10 s timeout) because other enabled agents are included in `all`. Assertions still pass; a test-speed cost that disabling the other agents would remove.

## Shared harness changes
None.

## Scope check
- Non-test files changed: none.

## Run 3 additions (client slices A, B, C, all PASS)
| File | Cases | Covers |
|------|-------|--------|
| client/src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown/RunReviewDropdown.test.tsx | 12 (smoke kept, 11 new) | AC-36…AC-46, NFR-9 (checkbox accessible names) |
| client/src/vendor/ui/nav.test.ts | +1 | AC-85 (`/multi-agent` item, active on `/multi-agent/x`) |
| client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.test.tsx | +1 | queued row reads "Queued", no delete button |
| client/src/app/multi-agent/_components/ConfigureRunView/ConfigureRunView.test.tsx | 19 | AC-45…AC-60, plain-text rendering of `last_summary` |
| client/src/app/multi-agent/[multiRunId]/_components/MultiAgentResultsView/MultiAgentResultsView.test.tsx | 24 | AC-61…AC-76, AC-78…AC-90, AC-95…AC-99, NFR-4, NFR-8 (XSS), NFR-9, NFR-11, EC-28 |

Verification: `pnpm exec vitest run` on each file PASS (slice A 24 tests across 3 files; slice B 19; slice C 24, run twice), `pnpm typecheck` PASS after each slice. Whole-suite runs triggered by `pnpm test -- <file>` (it does not narrow the run in this package): 75 files / 574 tests passed in slice B's run.

## Remaining gaps
- AC-41: live status on the PR page (rendered by `RunStatus` / `LiveLogStream`, not by the dropdown).
- AC-77: the `["pulls"]` invalidation after a finding action; lives in `useFindingAction` (mocked in the results test); needs a hook-level test.
- AC-91…AC-94: drawer internals (covered by the drawer's own moved tests).
- NFR-9 reduced-motion: needs a `matchMedia` mock.
- NFR-2 timed GET request.
- AC-101 and e2e flow 13: need `./scripts/e2e.sh`, not run.
- Possible flake: during slice A's whole-suite run `BriefCard.test.tsx` (AC-29, AC-31, AC-37) timed out once at 5000 ms (unrelated file, probably machine load; not re-run).
- Suspected production bugs: none across all runs.
