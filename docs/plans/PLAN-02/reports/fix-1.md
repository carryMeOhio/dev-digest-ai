# Implementation Report: PR Brief · fix round 1
**Status:** FIXED

## Findings
| Finding | Status | Files changed | Notes |
|---|---|---|---|
| AC-32 BriefCard.tsx:53 | FIXED | client/.../BriefCard/BriefCard.tsx | The refresh IconBtn's label is now `t("card.generating")` while pending, else `card.refresh`. IconBtn already sets `aria-busy` when disabled, so the control now has the busy name, `disabled` and `aria-busy`. The separate role=status span is unchanged. The name differs from the other buttons, so it stays distinct (C15). |
| S7 brief/service.ts:9 (intent) | FIXED | server/src/modules/intent/public.ts (new), server/src/modules/brief/service.ts | The new `public.ts` re-exports `IntentService` and `stripHtmlComments`. Brief imports from `../intent/public.js`. |
| S7 brief/service.ts:10 (blast map) | FIXED | server/src/platform/blast-radius-map.ts (moved from modules/blast-radius/map.ts), modules/blast-radius/service.ts, modules/brief/service.ts, server/test/blast-radius-map.test.ts | Promoted the mapper to `platform/`. I fixed its `repo-intel/types` import path. Both services import it from platform. I edited an existing test's import path only, because the move required it. |

## Verification
| Command | Result | Output tail |
|---|---|---|
| cd server && pnpm typecheck | PASS | no errors |
| server vitest related --run --exclude '**/*.it.test.ts' (platform/blast-radius-map.ts, intent/public.ts, brief/service.ts, blast-radius/service.ts) | PASS | `Test Files 6 passed (6) Tests 52 passed (52)` |
| cd client && pnpm typecheck | PASS | no errors |
| client vitest related --run BriefCard.tsx | NO TESTS | `No test files found`. No tests import BriefCard yet; test-writer owns them. |

## Scope check
- Planned files not touched: none relevant.
- Touched but not in wave: `server/test/blast-radius-map.test.ts`, import path only, forced by the planned move. `intent/public.ts` is new, as the finding suggested.
- Changed by other waves: none.

## Deviations
- I moved `blast-radius/map.ts` with plain `mv`, not git, so git will show a delete plus an untracked file until staged.
- I did not touch the `context/run-context` import in brief/service.ts. It was not in the findings.

## Handoff to test-writer
- AC-32: assert that the refresh button's accessible name is "Generating…" and that it is disabled with `aria-busy` while the mutation is pending.

## Blockers
None

## Notes for reviewers
- `platform/blast-radius-map.ts` still imports the type `BlastResult` from `modules/repo-intel/types` (type-only). That is a platform-to-module type edge. Re-check it against the architecture rules.

## Insights recorded
none
