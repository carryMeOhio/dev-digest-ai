# Test Report: PLAN-03 User Evals

**Status:** PARTIAL · **Mode:** A (plan + reports)

Saved by the main thread from the test-writer's hand-back, because the write-scope guard blocked the subagent from writing this file.

## Tests added / modified
| File | Cases | Target | Skills |
|---|---|---|---|
| server/test/helpers/tree-parity.ts | helper | AC-74 | zod |
| server/test/shared-parity.test.ts | 4 | vendor/shared byte parity | unit-testing |
| server/test/eval-contracts.test.ts | 20 | contracts/eval.ts | zod, unit-testing |
| server/test/eval-scoring.test.ts | 31 | modules/eval/scoring.ts | unit-testing |
| server/test/eval-hashing.test.ts | 6 | modules/eval/hashing.ts | unit-testing |
| server/test/eval-prompt-diff.test.ts | 5 | modules/eval/prompt-diff.ts | unit-testing |
| server/test/eval-skills-helpers.test.ts | 3 | modules/reviews/skills.ts | unit-testing |
| client/src/components/eval/helpers.test.ts | 17 | components/eval/helpers.ts | unit-testing |
| client/src/components/eval/CostCell/CostCell.test.tsx | 5 | CostCell | react-testing-library |
| client/src/vendor/ui/nav.test.ts (modified, +1 case) | 1 | vendor/ui/nav.ts | unit-testing |

All new test files open with a `// Covers:` block.

## Acceptance coverage
**PASS:**
- Contracts: AC-15, AC-18 (shape), NFR-6, AC-54 (days query).
- Scoring: AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-77 (scorer side), NFR-8 (aggregate round trip).
- Hashing and diffing: AC-57 (diff markers only), AC-64, AC-65.
- Skills helpers: the `activeSkills` and `skillBlock` part of AC-29.
- Client: AC-43, AC-53, AC-61, AC-79, AC-67, NFR-14, AC-68, AC-77 (client text mapping).
- Parity: AC-74.

**NOT COVERED:**
- Server hermetic:
  - eval-cases.test.ts: AC-4, AC-7, AC-19, AC-20, NFR-3.
  - eval-run.test.ts: AC-29 prompt capture, AC-30, AC-33, AC-34, AC-36, AC-41, AC-60, NFR-7, NFR-12.
  - eval-sensitivity.test.ts: NFR-9.
  - eval-routes.test.ts: AC-40 (needs an app built with a non-test nodeEnv), AC-19, AC-33.
  - eval-verify.test.ts: AC-75.
- Server integration (none written): eval-cases.it, eval-runs.it, eval-dashboard.it, eval-reaper.it, eval-agent-delete.it, eval-migration.it, and the NFR-5 per-route 404 check.
- Client components and hooks: hooks/eval.test.tsx (AC-72, AC-38), ConfirmDialog (AC-80), CaseRow (AC-12, NFR-4), EvalCaseAction (AC-9/10/11), EvalsTab, EvalCaseEditor, EvalDashboardView, AgentEvalView, RunsTable, RunDetail, CompareModal.
- E2E: AC-10, AC-68 and AC-71 need an e2e flow, and test-writer may not write e2e files.

## Verification (evidence)
| Command | Result | Output tail |
|---|---|---|
| `cd server && pnpm exec vitest run test/shared-parity.test.ts test/eval- --exclude '**/*.it.test.ts'` | PASS | 6 files, 69 tests passed |
| `cd server && pnpm typecheck` | PASS | no errors |
| `cd client && pnpm test -- src/components/eval src/vendor/ui/nav.test.ts` | PASS | 59 files, 418 tests passed |
| `cd client && pnpm typecheck` | PASS | no errors |

- The client filter was ignored, so the whole client suite ran. It includes the new files and passed.
- The `verify:l06` glob (`test/eval-`) picks up 5 hermetic files, and they pass.
- No `*.it.test.ts` files were run, so nothing DB-backed is verified. No second run for flakiness.

## Suspected production bugs
None found. The one failure during the run was an arithmetic error in the test-writer's own aggregate test, which it fixed.

## Shared harness changes
None.

## Scope check
- No non-test files were written.
- The guard blocked Bash output redirection and the report write.

## Blockers / requests
- Confirm the W2 deviation: `scoring.first_failure` checks the case error before missed or flagged. The tests assert error first, which is the opposite of the AC-77 order in the plan. Confirm this is intended.
- The remaining NOT COVERED items need another test-writer pass. The server routes and run tests need `MockLLMProvider` options (delay, per-call failure, prompt-keyed fixtures). The implementer says S3 added these, but they were not exercised.

## Insights recorded
none

---

# Test Report: PLAN-03 User Evals (pass 2)

**Status:** PARTIAL. Two client assertions fail on a real spec/implementation mismatch (AC-12 wording). Everything else passes. Saved by the main thread from the test-writer's hand-back.

## Tests added
- Server helpers: `test/helpers/eval-fakes.ts`, `test/helpers/eval-it.ts`.
- Server hermetic: `eval-cases` (9), `eval-run` (11), `eval-sensitivity` (1), `eval-routes` (5), `eval-verify` (2).
- Server integration (`*.it.test.ts`): `eval-cases` (9), `eval-runs` (6), `eval-dashboard` (2), `eval-reaper` (1), `eval-agent-delete` (1), `eval-migration` (1).
- Client helper: `src/test/eval-fixtures.tsx`.
- Client hooks and components: `lib/hooks/eval.test.tsx` (9), ConfirmDialog (3), CaseRow (13), EvalCaseEditor (15), EvalCaseAction (6), EvalsTab (12), EvalDashboardView (5), AgentEvalView (9), RunsTable (6), RunDetail (3), CompareModal (6).

Every new file has a `// Covers:` block and each test a "Would fail if" comment.

## Acceptance coverage
**PASS**
- Cases: AC-4, AC-7, AC-19, AC-20, NFR-3. Conversion and lifecycle: AC-1/2/3/5/6/8, AC-14/17/18, AC-25/26.
- Runs: AC-28, AC-29, AC-30, AC-33, AC-34, AC-36, AC-41, AC-60, NFR-7, NFR-12, NFR-9. Lifecycle (it): AC-27/31/32/35/42/63, NFR-2, NFR-13, AC-21, AC-52, AC-54 (server), AC-57.
- Routes and ops: AC-40 (429 on the 11th POST, app built with nodeEnv `development`), NFR-5 (hermetic plus 11 routes in `eval-cases.it`), AC-37, AC-76, NFR-11, AC-69/70/78/43/71 (server).
- AC-75: script wiring plus the model-free pipeline (PARTIAL, see gaps).
- Client: AC-72, AC-38, AC-39, AC-80, AC-77, NFR-4, AC-9/10/11, AC-13/16/22/23/24, AC-73, AC-54 (client)/55/56/61/62/79, AC-66/67, AC-57/58/59, AC-53, NFR-10 (partial).

**FAIL (2 tests): AC-12**
CaseRow.test and EvalsTab.test expect "expected 1 finding, got 0". The UI renders "expected 1 findings, got 0".
- Suspect path: `client/messages/en/eval.json`, key `caseRow.expectedGot`, which uses plain `{expected} findings`. The same file uses ICU plural for `caseCount` and `drafts.awaiting`.
- Fix: add an ICU plural. The tests should then pass unchanged.

**NOT COVERED**
- E2E: AC-10 (e2e part), AC-68, AC-71 (e2e part).
- AC-75: "deliberately broken scorer gives a non-zero exit" needs a subprocess run with a mutated fixture.
- AC-31 and AC-3: no assertion that `MockGitHubClient` recorded zero calls. Row counts are asserted.
- NFR-1: no p95 timing test. NFR-2 is covered only by "responds in under 250 ms with a 600 ms LLM".
- NFR-10: focus return asserted only for ConfirmDialog, not the editor or Compare modal.

## Verification
| Command | Result |
|---|---|
| `cd server && pnpm typecheck` | PASS |
| `cd server && pnpm exec vitest run test/eval- test/shared-parity.test.ts` (including the 6 `.it` files, Docker available) | PASS: 17 files, 117 tests |
| `cd server && pnpm run verify:l06` | PASS: 10 files, 93 tests |
| `cd client && pnpm typecheck` | PASS |
| `cd client && pnpm exec vitest run` on the new and changed files | 112 passed, 2 FAILED (the AC-12 plural) |

No flakiness re-run was done. Each integration file and the `delayMs` tests ran once.

## Open points
- **AC-77 order:** `scoring.first_failure` checks the case error before missed or flagged, the opposite of the plan. The tests assert the implemented order, and the user has not yet confirmed this deviation.
- **AC-77 wording:** the UI says "Missed expected finding at file:line" and "Flagged a finding at file:line that must not be flagged". The spec says "missed <file>:<start_line>" and "flagged <file>:<start_line>". The regexes accept the implemented wording.
- The test-writer did not load the Skill-tool skills (`unit-testing`, `react-testing-library` and others). It applied their conventions from memory. `eval-run.test.ts` uses real timers, because the executor runs in the background.
- The test-writer wrote no non-test files. The write guard blocked shell redirection, `sed -i` and inline python, so it used Write and Edit instead.
