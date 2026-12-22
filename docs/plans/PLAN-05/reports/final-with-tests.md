# Verification Report: Export to CI (PLAN-05) · final (tests in place)
**Verdict:** VERIFIED_WITH_GAPS · **Base:** HEAD @ a014d60 (all changes uncommitted) · **Items:** 168 (MET 156 · PARTIAL 4 · NOT MET 0 · NOT VERIFIABLE 8 · DEFERRED 0)

Counts are carried forward from gate2-final-2.md and updated for the new tests (tests.md). The suites were fully re-run. This verdict does not allow SPEC-05 to be set to `implemented`.

## Non-MET rows
| ID | Status | Reason |
|----|--------|--------|
| S7.tests, AC-47, AC-48, AC-49 (runner side) | PARTIAL | Accepted gap: the test-writer write scope excludes `agent-runner/**`. The code exists (`manifest.ts` slug check, `run.ts` verdict, `index.ts` `DEVDIGEST_AGENT`), and the 23 existing runner tests pass, but no new test asserts this behaviour. The server-side AC-49 contract is MET. |
| S2.done | NOT VERIFIABLE | `db:migrate` on the shared DB is blocked by user decision (RULES.md). The schema is covered on testcontainers. |
| S5.done, S10.done, S11.done, S12.done, FV10 | NOT VERIFIABLE | The manual smoke test against the dev API is blocked by user decision (RULES.md). |
| FV6, E5 | NOT VERIFIABLE | `pnpm build` in agent-runner is not on the verify allowlist. `dist/index.js` exists, and the `.it` tests that use it pass. |

## Commands re-run
| # | Command | Result | Output tail |
|---|---------|--------|-------------|
| 1 | server typecheck | PASS | clean |
| 2 | server unit (`--exclude '**/*.it.test.ts'`) | PASS | 63 files, 626 tests |
| 4 | server `.it` | PASS | 25 files passed, 2 skipped (non-CI); 122 tests passed, 14 skipped |
| 5 | `ci.it.test.ts` + `ci-refresh.it.test.ts` | PASS | 2 files, 8 tests |
| 6 | agent-runner typecheck + test | PASS | 3 files, 23 tests |
| 7 | client typecheck | PASS | clean |
| 8 | client test | PASS | 77 files, 554 tests |
| 9 | `git diff --no-index --stat` over both vendored shared trees | PASS | no output |

## Scope check
- Touched, not planned: `AgentEditorView.tsx` (the plan said only to check that it accepts `?tab=ci`; editing it is plausible). Docs, CLAUDE.md and retro files came from the doc-writer and close-out.
- Out of scope (pulls, reviews, reviewer-core, mcp, e2e, seed, ConfigTab): untouched.

## Out of plan observations
- Unused ci.json keys: `exportWizard.blockMergeTitle`, `installCardTitle`, `runs.autoRefresh`, `runs.filters.*`.
- `ExportWizardSteps.tsx` hardcodes "(completed)".
