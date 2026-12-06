# Implementation Report: PR Brief · W1
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S1 | DONE | server/src/vendor/shared/contracts/brief.ts, client/src/vendor/shared/contracts/brief.ts, plus the index header comment in both `index.ts` copies | The two contract copies are identical (diff clean). Added BriefRiskArea, BriefFocusItem, BriefDerivation (no limits, nullable), PrBriefStatus and PrBriefRecord. PrBrief is now `{summary, risk_areas, review_focus}`. Header comments updated. The new contract test (`brief-contracts.test.ts`) → test-writer. |
| S2 | DONE | server/src/db/schema/reviews.ts, server/src/db/migrations/0015_aberrant_justin_hammer.sql, meta/_journal.json, meta/0015_snapshot.json | Added 8 columns to `pr_brief`. `json` is now typed `$type<PrBrief>()`, with `import type { PrBrief } from '@devdigest/shared'`. I read the SQL: exactly 8 `ADD COLUMN` statements, and `head_sha` is a bare NOT NULL, which is safe only if `pr_brief` is empty. I did not query a DB for rows. `git grep` shows nothing writes `pr_brief`, as the plan assumed. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd server && pnpm typecheck | PASS | `tsc --noEmit` with no errors (run before and after generating the migration) |
| cd client && pnpm typecheck | PASS | `tsc --noEmit` with no errors |
| cd server && pnpm db:generate | PASS | `Your SQL migration file ➜ 0015_aberrant_justin_hammer.sql` |
| server vitest related --run --exclude '**/*.it.test.ts' (reviews.ts, brief.ts) | PASS | `Test Files 22 passed (22), Tests 187 passed (187)` |
| client vitest related --run src/vendor/shared/contracts/brief.ts | PASS | `Test Files 5 passed (5), Tests 28 passed (28)` |

I did not run the `*.it.test.ts` suites, because Docker was not used. The schema change affects them, since they run migrations. Plan-verifier covers that.

## Scope check
- Planned files not touched: none.
- Touched but not in wave: `server/src/vendor/shared/index.ts` and `client/src/vendor/shared/index.ts`. S1 asks for the index header comment to be updated in both copies, but the plan's file list omits them. I edited only the header comment line. I did not add exports, because `index.ts` already re-exports `contracts/brief`.
- Generated: `server/src/db/migrations/meta/0015_snapshot.json`, which is part of the plan's `meta/*`.
- Changed by other waves: none. The pre-existing changes are `docs/specs/README.md`, `docs/plans/PLAN-02-pr-brief.md` and `docs/specs/SPEC-02-pr-brief.md`.

## Deviations / deviation requests
- The plan's file list for the `index.ts` header comment edit is incomplete (see Scope check). No existing tests were edited.

## Handoff to test-writer
- S1: `server/test/brief-contracts.test.ts`. `PrBriefRecord` should reject 7 risks, a 401-char summary and an 81-char title. `BriefDerivation` should accept a 120-char title and 12 focus items.
- S2: nothing separate. It is covered by `brief.it.test.ts` in S6.

## Blockers
- None.

## Notes for reviewers
- `PrBrief` was reshaped, dropping `intent`, `blast`, `risks` and `history`. Plan D-B and REC6 allow this. Nothing in `src/` used the old shape, and both typechecks pass.
- Migration 0015 has to be applied manually with `pnpm db:migrate`. It fails on a non-empty `pr_brief` because of the bare `head_sha NOT NULL`.

## Insights recorded
- none
