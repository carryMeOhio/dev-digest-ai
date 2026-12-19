# Implementation Report: PLAN-05 Export to CI · fix round 1 (Gate 2 copy gaps)
**Status:** FIXED

## Findings
| Finding | Status | Files changed | Notes |
|---|---|---|---|
| AC-17 regenNote | FIXED | client/messages/en/ci.json | The text is now exactly "Changing these options regenerates the workflow and replaces your edits." |
| AC-18 blockMergeDesc | FIXED | ci.json, ExportWizard.tsx | The key now holds the full hint. The wizard renders only `blockMergeDesc`, with no bold title prefix, so the rendered text equals the spec. The `blockMergeTitle` key is now unused. |
| AC-19 | FIXED | ExportWizard.tsx, ci.json | The PR option now reads "Open a PR with these files (recommended)", the same inline style as the GitHub Actions target. The zip note now reads "...add them manually." |
| AC-21 | FIXED | ci.json | `docsLink` is now "GitHub Action setup docs". The anchor attributes are unchanged. |
| AC-64 | FIXED | CiRunsView.tsx | The vendor `ErrorState` has no label prop and hardcodes "Retry", and the vendor kit was left unchanged. The view now renders `ErrorState` without `onRetry`, followed by its own `Button` labelled `t("runs.retry")`, which is "Try again". |
| AC-75 | FIXED | CiTab.tsx | Same approach as AC-64, using `ciTab.retry` ("Try again"). |
| AC-70 | FIXED | CiTab.tsx | Each installation row now shows an icon before the status text: `Icon.CheckCircle`, `Icon.XCircle` or `Icon.Clock`, chosen from `last_run_status`. The status text stays as well. |
| AC-76 failOnHint | FIXED | ci.json | The text is now "Exit non-zero when a finding at or above this severity lands. Pair with a required status check to block merges." |

## Verification (evidence)
| Command | Result | Output tail |
|---|---|---|
| cd client && pnpm typecheck | PASS | `$ tsc --noEmit` (no errors) |
| cd client && pnpm exec vitest related --run CiTab.tsx ExportWizard.tsx CiRunsView.tsx | PASS | `Test Files 1 passed (1)`, `Tests 1 passed (1)` |

## Scope check
- Planned files not touched: none.
- Touched but not in wave: none. All edits are in the plan's client CI files and `ci.json`.

## Deviations
- None. The vendor `ErrorState` and existing tests were not edited.

## Handoff to test-writer
- Assert the new copy: "Try again", the regen note, the block-merge hint, the docs link text and the "(recommended)" suffix.
- No tests currently cover the retry buttons or the status icon.

## Notes for reviewers
- `ciTab.statusIcon` maps `last_run_status` values (succeeded, success, no_findings, failed, error) to icons. Any other value falls back to the Clock icon.
- `exportWizard.blockMergeTitle` is now unused.
