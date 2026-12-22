# Verification Report: Export to CI (PLAN-05) · final (tests: pending, re-run after fix round 1)
**Verdict:** VERIFIED_WITH_GAPS · tests pending (94 DEFERRED) · **Base:** HEAD @ a014d60 (uncommitted worktree) · **Items:** 168 (MET 66 · PARTIAL 0 · NOT MET 0 · NOT VERIFIABLE 8 · DEFERRED 94). This is carried forward from gate2-final.md except for the rows re-checked below.

This verdict never lets doc-writer set SPEC-05 to `implemented`, because of the 94 DEFERRED and 8 NOT VERIFIABLE items.

## Rows changed since gate2-final.md (all now MET)
| ID | Evidence |
|----|----------|
| AC-17 | ci.json:98 `regenNote` matches exactly |
| AC-18 | ci.json:79 `blockMergeDesc` matches the spec verbatim; ExportWizard.tsx:191 renders only it |
| AC-19 | ExportWizard.tsx:207 PR option with "(recommended)"; ci.json:101 zip note "…and add them manually."; count at :215 |
| AC-21 | ci.json:106 `docsLink` "GitHub Action setup docs" |
| AC-64 | CiRunsView.tsx:40-43 renders its own "Try again" button |
| AC-75 | CiTab.tsx:45-48 renders "Try again" |
| AC-70 | CiTab.tsx:74-78 status icons, with the text kept |
| AC-76 | ci.json:131 `failOnHint`. The main thread confirmed it matches the SPEC-05 text exactly. |
| S11, S12 | All copy deviations resolved |
| FV3 | server `.it`: 24 files, 126/126 passed, including eval-runs.it.test.ts. The earlier latency failure did not reproduce. |

## NOT VERIFIABLE (8, unchanged)
- S2.done (`db:migrate`), S5.done, S10.done, S11.done, S12.done and FV10 (manual smoke): BLOCKED by user decision (RULES.md).
- FV6 and E5 (`pnpm build` in agent-runner): blocked by the verify allowlist. Typecheck and the 23 tests pass.

## DEFERRED (94, unchanged)
- Every New-tests line and every test-based AC/NFR. The new copy also has no tests yet.

## Commands re-run
| # | Command | Result |
|---|---------|--------|
| 1 | server typecheck | PASS |
| 2 | server unit tests | PASS, 57 files / 580 tests |
| 3 | server `.it` tests | PASS, 24 files / 126 tests |
| 4–5 | agent-runner typecheck and tests | PASS, 23 tests |
| 6–7 | client typecheck and tests | PASS, 70 files / 507 tests |
| 8 | `git diff --no-index --stat` over both vendored trees | PASS (empty) |

## Out-of-plan observations
- Unused ci.json keys: `exportWizard.blockMergeTitle`, `installCardTitle`, `runs.autoRefresh`, `runs.filters.*`.
- ExportWizardSteps.tsx hardcodes "(completed)".
- mcp has no installed dependencies in this worktree.
