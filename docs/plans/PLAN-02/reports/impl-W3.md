# Implementation Report: PR Brief · W3
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S7 | DONE | client/src/lib/search-params.ts, client/src/lib/hooks/keys.ts, client/src/lib/hooks/brief.ts (new) | Added `withSearchParams` and `useSetSearchParams`. Added `pullKeys.brief`. Added `usePrBrief` (404 gives null, `retry:false`) and `useGenerateBrief` (only a `ready` result is written to the cache). Done-when tests (`search-params.test.ts` cases) → test-writer. |
| S8 | DONE | client/src/components/diff-viewer/{DiffViewer/DiffViewer.tsx, FileCard/FileCard.tsx, FileCard/index.ts, CodeLine/CodeLine.tsx, styles.ts, index.ts} | `DiffViewer` takes an optional `focus` prop, matched to a file by path equality. `FileCard` takes an optional `target`: it opens, calls `scrollIntoView` (smooth only when reduced motion is off; a missing `matchMedia` counts as reduced motion) and focuses the header (`tabIndex=-1`). `CodeLine` takes an optional `highlighted` prop (`aria-current="location"`, `data-highlighted`, `s.highlightRow`). Only non-del, non-hunk lines with `newNo === line` are highlighted. `FileTarget` is exported. FileCard tests → test-writer. |
| S9 | DONE | client/.../DiffTab/{DiffTab.tsx, helpers.ts, styles.ts}, DiffTab/_components/SmartDiffGroups/SmartDiffGroups.tsx, PrDetailView/PrDetailView.tsx, client/messages/en/brief.json | Added the pure `resolveDeepLink`. `DiffTab` reads `file` and `line`, passes `focus` to `DiffViewer` and `SmartDiffGroups`, and shows a dismissible `role="status"` notice when the file isn't in the PR (dismissal resets when the `file` param changes). `SmartDiffGroups` opens the group that contains the focused file. `PrDetailView.setTab` now clears `file` and `line` for any tab other than `diff`. Added i18n keys `deepLink.notInPr` and `deepLink.dismiss`. Tests → test-writer. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | No errors after fixing one issue: I had replaced `setParam` in PrDetailView, but `trace` still uses it, so PrDetailView now has both setters. |
| cd client && pnpm exec vitest related --run <all changed source files> | PASS | `Test Files 32 passed (32)`, `Tests 221 passed (221)` |

## Scope check
- Planned files not touched: `client/src/vendor/shared/*` (W1, not part of this wave).
- Touched but not in wave: `client/src/components/diff-viewer/FileCard/index.ts` and `client/src/components/diff-viewer/index.ts`. I added type-only `FileTarget` exports there so `DiffViewer` and `SmartDiffGroups` can import it. Both files belong to the diff-viewer module the wave already edits.
- Changed by other waves (expected): `client/src/vendor/shared/{contracts/brief.ts,index.ts}` and the server W1 files, all from W1. The git baseline already showed them as modified.

## Deviations / deviation requests
- None. No existing tests were edited.

## Handoff to test-writer
- S7: `withSearchParams` tests (EC-12).
- S8: FileCard tests for AC-47, AC-48, AC-59 and NFR-6.
- S9: `resolveDeepLink` tests (AC-51), DiffTab deep-link and notice tests (AC-47 to AC-49), and the tab-switch test (AC-50).

## Blockers
- None.

## Notes for reviewers
- `FileCard`'s scroll and focus effect also depends on `open`. If a user closes and reopens a card while the URL still targets it, it scrolls and focuses again. This is a minor behaviour choice.
- The `file` and `line` params are only compared to `files[].path`. `line` must match `/^\d{1,7}$/` and be above 0. No selectors are built from either value (C14).

## Insights recorded
- none
