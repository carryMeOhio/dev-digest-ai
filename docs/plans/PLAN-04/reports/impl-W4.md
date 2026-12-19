# Implementation Report: Multi-Agent Review · W4
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S11 | DONE | `git mv` RunTraceDrawer → `client/src/components/run-trace/RunTraceDrawer/`; FindingCard (+EvalCaseAction) → `client/src/components/findings/FindingCard/`. Import fixes in `PrDetailView.tsx`, `FindingsPanel.tsx`, `InlineFindings.tsx`, `FindingsSection.tsx`; messages-json import depth fixed in `RunTraceDrawer.test.tsx`, `TraceBody.test.tsx`, `FindingCard.test.tsx`. `lib/format.ts` gained `formatFindingLocation`; `pulls/helpers.ts` re-exports it. | No remaining imports of the old `_components/RunTraceDrawer|FindingCard` paths. `ConventionCard.tsx` and `useEvalsTab.ts` needed no change. |
| S12 | DONE | `client/src/lib/hooks/keys.ts` (`multiAgentKeys`), `client/src/lib/hooks/multi-agent.ts` (new), `client/src/lib/format.ts` (`formatEstimateSeconds`) | Hooks: `useStartMultiAgentRun(prId)`, `useMultiAgentRun(id)` (`retry:false`, polls 3s while running), `useLatestMultiAgentRun`, `useAgentEstimates`, `useInvalidateMultiAgentRun`, `multiRunActiveId`. |
| S13 | DONE | `client/src/vendor/ui/nav.ts` (GLOBAL section, `/multi-agent`), `client/messages/en/runs.json` (`page.*` extended), `client/messages/en/prReview.json` (`runReview.*` extended, `runStatus.queued`), `RunHistory.tsx` (Queued badge; delete hidden for queued) | |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | no errors |
| client vitest related (moved files, format, hooks, nav, PrDetailView, RunHistory, helpers) | first run 1 failed / 398 passed | `RunReviewDropdown.test.tsx` expected "Run Review"; label reverted |
| client vitest related messages/en/prReview.json RunReviewDropdown.tsx | PASS | 14 files / 91 tests |

## Scope check
- Planned files not touched: only conditional ones that needed no change.
- Touched but not in wave: none.
- Changed by other waves (expected): server files from W1/W2 (and W3 in progress).

## Deviations
- `runReview.runReview` label kept "Run Review" (existing test asserts it); W5 may change it if needed.
- Existing tests unedited except relative messages import depth in 3 moved tests.

## Handoff to test-writer
- S11: `client/src/app/multi-agent/import-boundary.test.ts` (AC-100).
- S12: `client/src/lib/hooks/multi-agent.test.tsx` (`multiRunActiveId`: 409 → id, 429 → null; `retry:false`).
- S13: nav test (href `/multi-agent`, active on `/multi-agent/x`); RunHistory queued-row test.

## Blockers
- None.

## Notes for reviewers
- `useMultiAgentRun` polls every 3s while `status === "running"` (not in plan).
- `formatFindingLocation` now takes a structural type.
- New i18n keys under `runs.json` `page.*` use nested names (`column.*`, `disagree.*`, `viewMode.*`); W5/W6/W7 should use these. `page.noAgents` still exists (AC-59). Scaffold keys `page.view.columns|tabs` remain alongside `viewMode.*`.

## Insights recorded
- none
