# Implementation Report: PR Brief · W4
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S10 | DONE | `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx` | Optional `hideRiskChips` prop, default false. It skips the risk chips block. The chip-absence test goes to test-writer. |
| S11 | DONE | New: `OverviewTab/_components/BriefCard/{BriefCard.tsx,index.ts,helpers.ts,constants.ts,styles.ts}` and `BriefCard/_components/{BriefHeader,RiskAreaRow,ReviewFocusList}/{<Name>.tsx,index.ts,styles.ts}`. Modified: `client/messages/en/brief.json` | Implements every state in the plan: loading skeleton, GET error with Retry, empty with "Generate brief", generating, failed with "Try again", stale notice, ready with inline error. Ready order is header, Intent (only when ready and non-empty, `hideRiskChips`), Risk areas, Blast radius, Review focus. Deep links go through `useSetSearchParams` with a `preventDefault` click handler. Model text is rendered only as JSX children. Detailed BriefCard assertions and helper tests go to test-writer. |
| S12 | DONE | `OverviewTab/OverviewTab.tsx` | The Intent/Blast grid is replaced by `<BriefCard>`. The Description section is kept. AC-58 needs no hook change. `useInvalidatePrRuns` only invalidates queries, and nothing calls generate. `OverviewTab/styles.ts` was not edited. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| `cd client && pnpm typecheck` | PASS | `$ tsc --noEmit` (no errors) |
| `cd client && pnpm exec vitest related --run <BriefCard.tsx, BriefCard/helpers.ts, IntentCard.tsx, OverviewTab.tsx>` | PASS | `Test Files 1 passed (1)`, `Tests 7 passed (7)` (IntentCard.test.tsx) |

## Scope check
- Planned files not touched: `OverviewTab/styles.ts`. The old `grid` style is now unused there, which is harmless, and the plan's "adjust" was optional. BriefCard has its own `grid` style, also unused.
- Touched but not in wave: none.
- Changed by other waves (expected): the W1–W3 files and `server/src/modules/brief/` were already in the working tree.

## Deviations / deviation requests
- `RiskAreaRow` expand button: the plan names it "Show details: {title}". I set that as its `aria-label`, and the button shows only a chevron icon.
- I added `brief.risks.level.{high,medium,low}` keys so the severity badge reads "High severity" via `risks.severity`.
- The card-level `card.meta` key from the plan is not used. The meta line comes from `formatBriefMeta`.
- No existing tests were edited.

## Handoff to test-writer
- S10: IntentCard test that `hideRiskChips` hides the chip labels.
- S11: `BriefCard/helpers.test.ts` (formatters, `latestCompletedReview`, `focusHref`). `BriefCard.test.tsx` covering AC-29 to AC-46, AC-52 to AC-57 and AC-60, heading order, NFR-3 literal rendering and NFR-6 role/name queries.
- S12: AC-58 (a `useInvalidatePrRuns` run leaves the generate mutation uncalled) and `e2e/specs/13-pr-brief.flow.json`.

## Blockers
- None

## Notes for reviewers
- `BriefHeader` imports the sibling `VerdictBanner` through the relative path `../../../../../VerdictBanner`. This is inside the same route `_components`, which C12 allows.
- The `file`/`line` values are used only to build hrefs and `setParams` updates, with URLSearchParams encoding. They are never used in selectors.
- The "Generating…" status span (`role="status"`) appears only when a stored brief exists. In the empty state, the Generate button itself changes its label.

## Insights recorded
- none
