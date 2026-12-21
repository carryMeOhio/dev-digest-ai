# Implementation Report: PLAN-05 Export to CI · W4
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S9 | DONE | client/src/lib/hooks/ci.ts (new), client/src/lib/hooks/keys.ts, client/src/vendor/ui/nav.ts, client/src/vendor/ui/ExportWizardSteps.tsx, client/messages/en/ci.json | Hooks: useCiTab, useCiRuns, useRefreshCiRuns, usePreviewCi, useInstallCi (all queries use retry:false). `ciKeys = { all, tab(agentId), runs() }`. Nav item `ci-runs` ("CI Runs", icon Activity, /ci-runs) added after Eval Dashboard in SKILLS LAB. ExportWizardSteps now has `aria-current="step"` on the current step and visually hidden "(completed)" text on earlier steps. ci.json additions: runs.table.{verdict,repository,agent,duration}, runs.deletedAgent, runs.retry, runs.loadError, runs.refreshError. New tests (hooks, nav, aria-current) → test-writer. |
| S10 | DONE | client/src/components/ci/CiRunsTable/{CiRunsTable.tsx,index.ts}, client/src/app/ci-runs/page.tsx, client/src/app/ci-runs/_components/CiRunsView/{CiRunsView.tsx,index.ts} | Table props `{runs, showAgent}`. PR and View links are anchors only for https://github.com/ URLs; the PR link also needs a plain owner/name repo. Null values show "—" and a null agent shows "Deleted agent". CiRunsView has a Refresh button (pending shows "Refreshing…"), a role=alert refresh error, an empty state, and an ErrorState with retry. New tests → test-writer. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | `$ tsc --noEmit` (no errors) |
| cd client && pnpm exec vitest related --run src/lib/hooks/ci.ts src/lib/hooks/keys.ts src/vendor/ui/nav.ts src/vendor/ui/ExportWizardSteps.tsx src/components/ci/CiRunsTable/CiRunsTable.tsx src/app/ci-runs/_components/CiRunsView/CiRunsView.tsx | PASS | `Test Files 53 passed (53)`, `Tests 377 passed (377)` |

The "Done when" for S10 (`/ci-runs` renders the empty state against the dev API) was not checked in a browser. It also needs W2's `/ci/runs` route. I confirmed only that the plan specifies `GET /ci/runs` returns a `CiRun[]`.

## Scope check
- Planned files not touched: none. The `index.ts` files were created too.
- Touched but not in wave: none.
- Changed by other waves (expected): `client/src/vendor/shared/*` (W1). The server and agent-runner changes belong to W2 and W3.

## Deviations / deviation requests
- None. I edited no existing tests.
- The `runs.retry` key was added as the plan says, but it is unused. The ErrorState from `@devdigest/ui` supplies its own retry label, which I did not confirm reads "Try again". The test-writer's AC-64 test should check this.
- Unused scaffolded keys (`filters`, `autoRefresh`) were left in ci.json and are not rendered.

## Handoff to test-writer
- S9: `client/src/lib/hooks/ci.test.tsx`, a nav test for the CI Runs item, and an `aria-current` test for ExportWizardSteps.
- S10: CiRunsTable.test.tsx and CiRunsView.test.tsx covering AC-61 to AC-66 and NFR-3.

## Blockers
- None.

## Notes for reviewers
- ExportWizardSteps: the hidden "(completed)" text is hardcoded English in a shared vendor UI file. It is not routed through i18n.
- The hidden span uses `position:absolute` and the step wrapper has no `position:relative`, so the clipped 1px box may anchor to an ancestor.
- CiRunsTable renders `r.verdict` as raw enum text (no i18n mapping).
- CiRunsView uses a plain `<button>` for Refresh. I did not check for a kit Button.

## Insights recorded
- none
