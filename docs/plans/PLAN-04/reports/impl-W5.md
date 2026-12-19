# Implementation Report: Multi-Agent Review · W5
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S14 | DONE | `client/src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown/{RunReviewDropdown.tsx,constants.ts,styles.ts,helpers.ts}`, existing `RunReviewDropdown.test.tsx` (mocks only) | `RunReviewDropdown` is now a checkbox picker with its own popover; same export name and props. `index.ts` and `PrDetailHeader.tsx` unchanged. |

What S14 does:
- Enabled agents start checked; label `name · ~8.2s` or `name · —` (no estimate), plus ` · disabled`. Estimates from `useAgentEstimates`.
- Clear unchecks all. Run button disabled at 0; "Run Review" at 1; "Run multi-agent review (N)" at 2+.
- 1 checked → `useRunReview({agentId})`; 2+ → `useStartMultiAgentRun`. Both call `onRunStart`, `onRunsStarted(runIds)`, `onRunSettled`.
- After multi start: "Open results" link to `/multi-agent/<id>`. "Configure agents…" → `/multi-agent?pr=<prId>`. No agents → "No agents yet — create one" link to `/agents`, no checkboxes.
- 409 `multi_run_active` → `runs.page.alreadyRunning` + "View it" link; other errors show `err.message`; selection kept.
- Merged PR warning at top of popover.

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | no errors |
| vitest related RunReviewDropdown.tsx | PASS | 1 file / 1 test |

## Scope check
- Planned files not touched: `index.ts`, `PrDetailHeader.tsx` (no change needed).
- Touched but not in wave: existing `RunReviewDropdown.test.tsx` (see Deviations).
- Changed by other waves (expected): W1, W2, W4 (and W3/W6/W7 in progress).

## Deviations
- Edited existing `RunReviewDropdown.test.tsx`: added `vi.mock("@/lib/hooks/multi-agent")` and a `runs` messages namespace so the smoke test still works. Nothing deleted.
- Trigger label stays "Run Review" (W5 may not edit message files).

## Handoff to test-writer
- `RunReviewDropdown.test.tsx` cases AC-36…AC-46 and NFR-9. Popover opens on trigger click, so tests must click "Run Review" first.

## Blockers
- None.

## Notes for reviewers
- All API/error text rendered as plain React text.
- Popover is absolutely positioned in the header, closes on outside `mousedown`, no Escape handling (like kit `Dropdown`).
- Selection state is `null` until touched, so enabled agents are checked once loaded; no effect-based sync.

## Insights recorded
- none
