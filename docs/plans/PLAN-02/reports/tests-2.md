# Test Report: PLAN-02 fix-2, tabUpdates(tab)
**Status:** DONE · **Mode:** A (plan + report, narrowed scope)

## Tests added / modified
| File | Cases | Target (path) | Skills applied |
|------|-------|---------------|----------------|
| client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/helpers.test.ts | 4 new (`describe("tabUpdates")`: 1 for diff, 3 via it.each) | PrDetailView/helpers.ts `tabUpdates` | none loaded (pure function test, no RTL needed) |

## Acceptance coverage
| Req | Requirement | Test | Would fail if | Result |
|-----|-------------|------|---------------|--------|
| R1 | AC-50: the diff tab keeps file/line | helpers.test.ts › tabUpdates › keeps file/line untouched when switching to the diff tab | `diff` also returned `file: null`/`line: null`, which would wipe the deep-link | PASS |
| R2 | AC-50: leaving Files changed removes `file` and `line` | helpers.test.ts › tabUpdates › clears file and line when leaving Files changed for overview / findings / anything-else | a non-diff tab omitted `file`/`line` (the keys would stay in the URL) | PASS |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| `cd client && pnpm exec vitest run PrDetailView/helpers` | PASS | `helpers.test.ts (10 tests)`, `Test Files 1 passed (1)`, `Tests 10 passed (10)` |
| `cd client && pnpm typecheck` | PASS | `tsc --noEmit` with no errors |

## Suspected production bugs (not fixed)
None

## Shared harness changes
None

## Scope check
- Non-test files changed: none. I did not run `git status --porcelain` for a before/after comparison. The only file I edited was the test file above.
- The guard hook blocked my first attempt, which used shell redirection (`cat >>`). I then redid the edits with the Edit tool, which succeeded.

## Blockers / requests
None

## Insights recorded
none
