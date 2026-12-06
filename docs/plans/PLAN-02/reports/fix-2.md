# Implementation Report: PLAN-02 pr-brief · fix round 1 (AC-50 seam, saved as fix-2)
**Status:** FIXED

## Findings
| Finding | Status | Files changed | Notes |
|---|---|---|---|
| 1. AC-50 (tab switch clears file/line) | FIXED | client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/helpers.ts, .../PrDetailView/PrDetailView.tsx | Added pure `tabUpdates(tab)`. It returns `{ tab }` for `diff`, and `{ tab, file: null, line: null }` for any other tab. `setTab` now calls `setParams(tabUpdates(t))`. Behaviour is unchanged. Tests are not written (→ test-writer). |

## Verification
| Command | Result | Output tail |
|---|---|---|
| cd client && pnpm typecheck | PASS | `tsc --noEmit`, no errors |
| cd client && pnpm exec vitest related --run PrDetailView/helpers.ts PrDetailView/PrDetailView.tsx | PASS | `Test Files 1 passed (1)`, `Tests 6 passed (6)` |

## Scope check
- Planned files not touched: none.
- Touched but not in wave: none.
- Changed by other waves: many pre-existing modified files in the working tree (see the initial git status). I did not touch them.

## Deviations
None.

## Handoff to test-writer
- Add `tabUpdates` cases to `PrDetailView/helpers.test.ts`. `diff` should give `{tab:"diff"}`. `overview`, `findings` and any other tab should give `{tab, file:null, line:null}`.

## Blockers
None.

## Notes for reviewers
None.

## Insights recorded
none
