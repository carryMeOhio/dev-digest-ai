# Verification Report: Export to CI (PLAN-05) · final (tests: pending)
**Verdict:** VERIFIED_WITH_GAPS · tests pending (94 DEFERRED) · **Base:** HEAD @ a014d60 (uncommitted worktree) · **Items:** 168 (MET 54 · PARTIAL 12 · NOT MET 0 · NOT VERIFIABLE 8 · DEFERRED 94)

This verdict never lets doc-writer set SPEC-05 to `implemented`.

## PARTIAL rows
| ID | Requirement | Evidence |
|----|-------------|----------|
| S11 | Agent CI tab | Structurally complete. Copy deviates (see AC-69/70/75/76): the microcopy differs, the retry label is "Retry", and run status has no icon. |
| S12 | Export wizard | All four steps, dialog semantics, Escape, confirm and zip are implemented. Copy deviates (AC-17/18/19/21). |
| S7.done | Runner tests and build | 23 tests passed. `pnpm build` was blocked by the hook; dist exists but its freshness is unproven. |
| AC-17 | Note "Changing these options regenerates the workflow and replaces your edits." | ci.json `regenNote` has the same meaning with different text. |
| AC-18 | Exact hint, with no "Requires a GitHub App" | The GitHub App text is gone, but the hint lacks "exits non-zero" and "No GitHub App needed". |
| AC-19 | PR option labelled "recommended", with title and count; zip note "add them manually" | ExportWizard.tsx:206-219: no "recommended" label on the PR option. |
| AC-21 | Link text "GitHub Action setup docs" | The attributes are correct; the text is "How to add Actions secrets". |
| AC-64 | CI Runs error state with "Try again" | Kit `ErrorState` says "Retry" (ErrorState.tsx:54); `runs.retry` is unused. |
| AC-75 | CI tab error with "Try again" | Same kit `ErrorState` ("Retry"). |
| AC-70 | Status text with an icon | CiTab.tsx:60-65 has text but no icon. |
| AC-76 | Fail CI on microcopy | ci.json `failOnHint` text differs from the spec. |
| FV3 | Server integration tests | 125 passed, 1 failed: `eval-runs.it.test.ts:59`, a latency assertion (485 ms vs < 250 ms) under parallel load. The file passes alone (6/6). The file and the eval module are untouched by this change. Judged unrelated and load-sensitive. |

## NOT VERIFIABLE
- S2.done (`db:migrate`), S5.done, S10.done, S11.done, S12.done and FV10 (manual smoke): BLOCKED by user decision (RULES.md).
- FV6 and E5 (`pnpm build` in agent-runner): the build was blocked by the verify allowlist.

## MET (summary)
- S1–S10 code; S1.done, S3.done, S4.done, S8.done and S9.done; C1–C15; IN and OUT scope; NFR-11.
- FV1: server typecheck. FV2: server unit tests, 580/580. FV4 and FV5: agent-runner typecheck and 23 tests. FV7 and FV8: client typecheck and 507/507. FV9: vendored trees equal.
- reviewer-core typecheck clean.
- Other `agent_runs` readers filter by `prId` and are unaffected.

## DEFERRED
- Every New-tests line (S1–S12) and every test-based AC/NFR: AC-1…12, 14–16, 20, 22–32, 35–55, 58, 60–63, 65, 66, 68, 69, 72–74, 77–79, 81–90, NFR-3…9, C16 and C17. The code is present; the tests don't exist yet.

## Commands re-run
| # | Command | Result |
|---|---------|--------|
| 1 | server typecheck | PASS |
| 2 | server unit tests | PASS, 57 files / 580 tests |
| 3 | server `.it` tests | 1 FAIL (eval-runs.it.test.ts:59 latency), 125 passed |
| 4 | `eval-runs.it.test.ts` alone | PASS, 6/6 |
| 5 | agent-runner typecheck and tests | PASS, 23 tests |
| 6 | client typecheck and tests | PASS, 70 files / 507 tests |
| 7 | reviewer-core typecheck | PASS |
| 8 | mcp typecheck | FAIL (environment: mcp has no node_modules; not touched) |
| 9 | `git diff --no-index --stat` over both vendored trees | PASS (empty) |

## Out-of-plan observations
- "(completed)" is hardcoded in ExportWizardSteps.tsx rather than taken from messages.
- Unused ci.json keys: `runs.retry`, `runs.autoRefresh`, `runs.filters.*`, `exportWizard.installCardTitle`.
- `invalid_workflow` (422) is thrown after `prepare()`, but still before any GitHub call.
- mcp has no installed dependencies in this worktree.
