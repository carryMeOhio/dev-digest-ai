# Verification Report: PR Brief · final (tests: pending)
**Verdict:** VERIFIED · tests pending (81 DEFERRED) · **Base:** main (origin/main not resolvable, fell back to `main`) @ e582e4d · **Items:** 147 (MET 66 · PARTIAL 0 · NOT MET 0 · NOT VERIFIABLE 0 · DEFERRED 81)

This verdict never lets `doc-writer` set SPEC-02 to `implemented`. Rows are grouped by ID range where the evidence is the same. The count above is by individual ID.

## Traceability matrix
| ID | Requirement (quoted, short) | Status | Evidence |
|----|-----------------------------|--------|----------|
| S1 | Shared brief contracts in both vendored copies | MET | server/src/vendor/shared/contracts/brief.ts:122-181 adds BriefRiskArea, BriefFocusItem, BriefDerivation (no limits), PrBriefStatus, PrBriefRecord (.max 6/8/400), and PrBrief is now `{summary,risk_areas,review_focus}`. The client copy has the identical +73/-… diffstat (`git diff --no-index --stat`). `index.ts` header edited in both. |
| S2 | `pr_brief` columns and migration | MET | server/src/db/schema/reviews.ts:78-90 has all 8 columns plus `$type<PrBrief>`. 0015_aberrant_justin_hammer.sql has 8 ADD COLUMN statements (bare `head_sha NOT NULL`, as planned). |
| S3 | Repo-level project-context resolver | MET | run-context.ts: `applyContextBudget` extracted. `resolveRepoProjectContext` builds paths from `usedByCounts` keys sorted by `comparePaths`, with `agent` entries, and returns EMPTY when there are none. |
| S4 | Pure core: constants, ranges, prompt, grounding | MET | brief/constants.ts; ranges.ts:7 `HUNK_RE` reads header numbers only; prompt.ts:88 `${SYSTEM}\n\n${INJECTION_GUARD}`; prompt.ts:119-126 token-bound loop; grounding.ts:12 `groundBrief`. |
| S5 | Repository and service | MET | repository.ts is the only drizzle import (`grep -l drizzle` → repository.ts only). service.ts: `inFlight` Set (:61), `withTimeout` 60s (:228), `redactSecrets` (:33), failure returns stored or synthetic record without upsert (:119-134), `finally` clears the set (:136). |
| S6 | Routes and registration | MET | brief/routes.ts GET `/pulls/:id/brief` and POST `/pulls/:id/brief/generate` with `config.rateLimit: GENERATE_RATE_LIMIT`; modules/index.ts registers `brief` after `context`. |
| S7 | Client data layer | MET | search-params.ts `withSearchParams` and `useSetSearchParams`; keys.ts `pullKeys.brief`; hooks/brief.ts (404 → null, `retry:false`, `setQueryData` only when `status==="ready"`). |
| S8 | DiffViewer deep-link target | MET | DiffViewer `focus` prop, FileCard `target`/`headerRef`/`tabIndex={-1}`/scrollIntoView/focus, `prefersReducedMotion`, CodeLine `highlighted` (`aria-current="location"`), styles `highlightRow`. |
| S9 | Files changed reads `file`/`line`; tab switch clears them | MET | DiffTab/helpers.ts `resolveDeepLink` (compares to `files[].path` only, line `/^\d{1,7}$/`); DiffTab.tsx `role="status"` notice with dismiss; SmartDiffGroups effect opens the group; PrDetailView.tsx `setTab` clears `file`/`line` unless the tab is `diff`; brief.json `deepLink.*`. |
| S10 | IntentCard `hideRiskChips` | MET | IntentCard.tsx `hideRiskChips` default false; chips guarded by `!hideRiskChips`. |
| S11 | BriefCard | MET | BriefCard.tsx and `_components/{BriefHeader,RiskAreaRow(+List),ReviewFocusList}` exist with helpers.ts, constants.ts, styles.ts. All states are implemented: skeleton :58-64, load error with Retry :65, empty with Generate :72, pending, failed with "Try again", stale notice :52. brief.json `card`/`risks`/`focus`. |
| S12 | OverviewTab integration | MET | OverviewTab.tsx replaces the Intent + Blast grid with `<BriefCard …/>` and keeps Description. `OverviewTab/styles.ts` was not touched. The plan says the grid "can reuse" `s.grid`, so this is not required. |
| S1.done-S12.done | Each step's *Done when* | MET | Both typechecks pass (#1, #2). S1: both copies export the same new schemas. S2: one migration with 8 columns. S4/S5: only `repository.ts` imports drizzle. S3/S10/S12: existing context-run, IntentCard and smoke tests pass (#3, #5). S9: the existing DiffTab tests pass (#5). |
| S1.tests-S12.tests | *New tests (test-writer)* | DEFERRED (tests pending) | absent: `ls server/test \| grep -i brief` → none; no BriefCard, FileCard or `13-pr-brief.flow.json` tests. The implementing code is present, see S1-S12. |
| C1 | Drizzle only in repository; routes thin | MET | brief/routes.ts has no drizzle import and only calls the service; repository.ts:1 is the only drizzle import. |
| C2 | No module-level mutable state | MET | service.ts:61 `private inFlight = new Set` is an instance field; the service is created once per plugin (routes.ts). |
| C3 | Same targeted edit in both contract copies | MET | Both diffs have the same size and the same content on the server side; no whole-file copy. |
| C4 | Hand-built messages; no `assemblePrompt` | MET | prompt.ts:88 system + `INJECTION_GUARD`; wrapUntrusted at :91-112. |
| C5 | No patch body or trailing hunk text | MET | ranges.ts:7-21 reads only the captured numbers; the prompt takes only `ranges` numbers from `rows`. |
| C6 | Setting off only when explicitly false | MET | The intent-layer check is delegated to `ensureIntent` (service.ts:70); the brief does not read the setting itself. |
| C7 | Failed intent row is not a hit | MET | service.ts:168 uses intent only when `status==='ready' && intent.trim()`. |
| C8 | `AppError` only | MET | service.ts:86,93,100 `AppError`. |
| C9 | Generated SQL read | MET | 0015 SQL as listed in S2; `pr_brief` had no writers before this change. |
| C10 | Test naming | MET | No new tests were written yet; `test/blast-radius-map.test.ts` only had its import path changed. |
| C11 | Keys from keys.ts; hooks from the domain file | MET | hooks/brief.ts:11 `pullKeys.brief`; BriefCard imports `@/lib/hooks/brief`. |
| C12 | Colocation; no import of a child route's private `_components` | MET | BriefHeader imports `../../../../../VerdictBanner` (a sibling in `[number]/_components`, allowed). Typecheck passes. |
| C13 | i18n strings; no HTML | MET | brief.json; `git grep dangerouslySetInnerHTML` in BriefCard → 0 hits (no output). |
| C14 | `file`/`line` compared to PR paths only | MET | helpers.ts `files.find(f => f.path === fileParam)`; the DOM is targeted by ref. |
| C15 | Distinct sibling button names | MET | "Generate brief", "Try again", "Refresh brief" (`IconBtn` label), "Retry" for a load error. |
| IN1-IN9 | Contracts; DB; brief module; resolver; client hooks/keys/setter/BriefCard/IntentCard; deep link; i18n; e2e flow (test-writer) | MET (IN9 e2e flow: see S12.tests, DEFERRED) | See S1-S12. IN9 is the e2e flow, which is test-writer's and is counted under S12.tests. |
| OUT1-OUT7 | NG-1…NG-8; mcp/reviewer-core; intent/smart-diff/blast compute; `formatTokens`; Risk/Risks/PrHistory; auto-generation; `hooks/reviews.ts` | MET | `git status` shows no change under mcp/, reviewer-core/, `hooks/reviews.ts` or RunTraceDrawer. The blast mapper was only moved (see Scope check). Risk/Risks/PrHistory schemas are unchanged in the diff. No auto-generation: `generate` is called only from click handlers (BriefCard.tsx:47). |
| AC-1 | GET returns PrBriefRecord | DEFERRED | routes.ts GET, `toBriefRecord` service.ts:36 |
| AC-2 | 404 `brief_not_found` | DEFERRED | service.ts:93 |
| AC-3 | 404 `pr_not_found`; 422 on a malformed id | DEFERRED | service.ts:86; routes.ts `params: IdParams` |
| AC-4 | `stale` when the head SHA differs | DEFERRED | service.ts:50 `row.headSha !== pullHeadSha` |
| AC-5 | GET makes zero LLM calls | DEFERRED | service.ts:90-95 has no LLM call |
| AC-6 | One `BriefDerivation` call using `risk_brief` | DEFERRED | service.ts:107,228-232 |
| AC-7 | Prompt sections | DEFERRED | prompt.ts:93-129; headings in constants.ts |
| AC-8 | No patch body | DEFERRED | ranges.ts; prompt takes numbers only |
| AC-9 | Upsert replaces the earlier brief | DEFERRED | service.ts:243; repository `onConflictDoUpdate` |
| AC-10 | Metadata stored | DEFERRED | service.ts:243-253 |
| AC-11 | Spec union and budget | DEFERRED | run-context.ts `resolveRepoProjectContext`; service.ts:73 |
| AC-12 | Reuse a ready intent | DEFERRED | service.ts:167 `ensureIntent` |
| AC-13 | 409 `brief_in_progress` | DEFERRED | service.ts:99-102 |
| AC-14 | 429 after 10 per minute | DEFERRED | routes.ts `config.rateLimit`; constants.ts `{max:10}` |
| AC-15 | Drop unknown files | DEFERRED | grounding.ts:22,27 |
| AC-16 | Line outside every range → null | DEFERRED | grounding.ts:17-20 |
| AC-17 | At most 6 risks; title ≤ 80 | DEFERRED | grounding.ts:24,36 |
| AC-18 | At most 8 focus items; reason ≤ 200 | DEFERRED | grounding.ts:29,46 |
| AC-19 | Summary ≤ 400 | DEFERRED | grounding.ts:34 |
| AC-20 | Empty lists allowed | DEFERRED | grounding.ts:22-31 stores empty arrays; status ready |
| AC-21 | Intent off → no intent section | DEFERRED | service.ts:168; BriefCard.tsx:44 `showIntent` |
| AC-22 | Intent throws → still generates | DEFERRED | service.ts:171 |
| AC-23 | Degraded blast → no blast section | DEFERRED | service.ts:184 `!r.degraded` |
| AC-24 | No specs → no specs heading | DEFERRED | prompt.ts:128 |
| AC-25 | Failure → 200 `failed`, no 5xx | DEFERRED | service.ts:110-134 never rethrows |
| AC-26 | Missing key → failed, names the key | DEFERRED | `c.llm()` is inside the try, service.ts:227; `redactSecrets` |
| AC-27 | Failed regeneration keeps the stored brief | DEFERRED | service.ts:119 |
| AC-28 | First failure stores nothing | DEFERRED | service.ts:120-134 has no upsert on failure |
| AC-29 | Empty state with "Generate brief" | DEFERRED | BriefCard.tsx:72-89 |
| AC-30 | Skeleton while loading | DEFERRED | BriefCard.tsx:58-64 |
| AC-31 | Click sends POST | DEFERRED | BriefCard.tsx:47,78-86 |
| AC-32 | Disabled with busy label and `aria-busy` | DEFERRED | BriefCard.tsx:53,79-85 |
| AC-33 | Cost/token format | DEFERRED | helpers.ts:4-18; BriefHeader.tsx |
| AC-34 | Latest review verdict, counts, score | DEFERRED | helpers.ts `latestCompletedReview`; BriefHeader `VerdictBanner` |
| AC-35 | No review → summary only | DEFERRED | BriefHeader.tsx |
| AC-36 | Section order | DEFERRED | BriefCard.tsx:106-118 |
| AC-37 | New brief without reload | DEFERRED | hooks/brief.ts `onSuccess` `setQueryData` |
| AC-38 | Risk row title, icon, file ref | DEFERRED | RiskAreaRow.tsx |
| AC-39 | Severity as text | DEFERRED | RiskAreaRow.tsx `t("severity")` |
| AC-40 | Expand reveals the explanation | DEFERRED | RiskAreaRow.tsx `aria-expanded` |
| AC-41 | File ref navigates | DEFERRED | RiskAreaRow.tsx `onOpen` → `focusUpdates` |
| AC-42 | Empty risks message | DEFERRED | RiskAreaList `noRisks` |
| AC-43 | Review focus badge and rows | DEFERRED | BriefCard.tsx:114; ReviewFocusList.tsx |
| AC-44 | Empty focus message | DEFERRED | ReviewFocusList.tsx:21 |
| AC-45 | Focus item sets `tab`, `file`, `line` | DEFERRED | helpers.ts `focusUpdates`; `useSetSearchParams` |
| AC-46 | Keyboard-focusable link with name | DEFERRED | ReviewFocusList.tsx `<a href>` |
| AC-47 | Deep-link expand, scroll, focus | DEFERRED | SmartDiffGroups effect; FileCard effects |
| AC-48 | Same in original order | DEFERRED | DiffTab.tsx passes `focus` to `DiffViewer` |
| AC-49 | Missing file → dismissible notice | DEFERRED | DiffTab.tsx `role="status"` |
| AC-50 | Tab switch clears `file`/`line` | DEFERRED | PrDetailView.tsx `setTab` |
| AC-51 | `file` compared to PR paths only | DEFERRED | `resolveDeepLink` |
| AC-52 | Reload renders the stored brief | DEFERRED | BriefCard uses `usePrBrief`; generate is called only on click |
| AC-53 | Stale notice | DEFERRED | BriefCard.tsx:52 |
| AC-54 | Dimmed content while pending | DEFERRED | BriefCard.tsx:92 `s.body(pending)` |
| AC-55 | Failed regeneration keeps the brief and shows "Try again" | DEFERRED | BriefCard.tsx:98-105 |
| AC-56 | First failure shows the reason and "Try again" | DEFERRED | BriefCard.tsx:75,85 |
| AC-57 | GET error shows Retry; `retry:false` | DEFERRED | BriefCard.tsx:65-71; hooks/brief.ts `retry:false` |
| AC-58 | Review settle refetches reviews without regenerating | DEFERRED | `generate` is called only from click handlers; no new invalidation code was added |
| AC-59 | Line highlight and `aria-current` | DEFERRED | FileCard.tsx `highlighted`; CodeLine.tsx |
| AC-60 | Intent chips hidden inside the brief | DEFERRED | BriefCard.tsx:107; IntentCard.tsx |
| NFR-1 | GET ≤ 200 ms | DEFERRED | Single-row GET, service.ts:90-95; the timed test is pending |
| NFR-2 | Prompt ≤ 12,000 tokens | DEFERRED | prompt.ts:118-126, constants.ts |
| NFR-3 | `wrapUntrusted`, `INJECTION_GUARD`, plain-text render | DEFERRED | prompt.ts:88-112; no `dangerouslySetInnerHTML` in BriefCard |
| NFR-4 | Workspace-scoped lookup | DEFERRED | service.ts:85 `getPull(workspaceId, …)` |
| NFR-5 | No secrets in errors | DEFERRED | service.ts:33,114 |
| NFR-6 | Accessible controls | DEFERRED | Native `button`/`a`; `aria-expanded`; FileCard reduced motion |
| NFR-7 | Logging fields | DEFERRED | service.ts:115-118,254-263 |
| NFR-8 | 60 s limit | DEFERRED | service.ts:228-240, constants.ts |
| FV1 | `cd server && pnpm typecheck` | MET | PASS (#1) |
| FV2 | `pnpm exec vitest run --exclude '**/*.it.test.ts'` | MET | PASS: 41 files, 445 tests (#3) |
| FV3 | `pnpm exec vitest run .it.test` | MET | PASS: 17 files, 98 tests (#5); `docker info` succeeded |
| FV4 | `cd client && pnpm typecheck` | MET | PASS (#2) |
| FV5 | `cd client && pnpm test` | MET | PASS: 54 files, 351 tests (#4) |
| FV6 | `./scripts/e2e.sh` (optional, after flow 13) | DEFERRED | absent: `13-pr-brief.flow.json` has not been written, and the script is not on the verify allowlist |
| E1-E6 | *Escalate if* conditions | MET | Not triggered, per the reports and observations: the migration has exactly 8 columns; no change in reviewer-core or to the intent/smart-diff/blast computation (the mapper was only relocated); the client and server contract copies match in diffstat; the context-run tests pass (#3); no package or dependency change; the prompt is bounded by NFR-2 logic. |

## Commands re-run
| # | Command | Result | Output tail |
|---|---------|--------|-------------|
| 1 | `cd server && pnpm typecheck` | PASS | `tsc --noEmit -p tsconfig.json`, no errors |
| 2 | `cd client && pnpm typecheck` | PASS | `tsc --noEmit`, no errors |
| 3 | `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'` | PASS | Test Files 41 passed; Tests 445 passed |
| 4 | `cd client && pnpm test` | PASS | Test Files 54 passed; Tests 351 passed (the act() and recharts stderr lines are pre-existing noise) |
| 5 | `cd server && pnpm exec vitest run .it.test` | PASS | Test Files 17 passed; Tests 98 passed |
| 6 | `docker info` | PASS | Docker daemon reachable |

Commands the guard blocked (not worked around): output redirection to the scratchpad, `md5sum`, `cut`, `diff`, and grep patterns containing `|` or `[…]` regexes. They only affected convenience checks. The git status baseline was compared by line count and content instead.

## Report discrepancies (claimed vs observed)
- fix-1.md claims the blast mapper move was done with plain `mv`; observed: git shows `D blast-radius/map.ts` plus untracked `platform/blast-radius-map.ts`, as stated. No other discrepancy found. The W2 report's counts (46 and 131 tests) were not re-run, because the full suites cover them.

## Scope check
- Touched, not planned:
  - `server/src/platform/blast-radius-map.ts` (moved from `modules/blast-radius/map.ts`, deleted there);
  - `server/src/modules/blast-radius/service.ts` (import path only);
  - `server/test/blast-radius-map.test.ts` (import path only);
  - `server/src/modules/intent/public.ts` (new re-export);
  - `docs/specs/README.md` (SPEC-02 registry row);
  - `server/src/db/migrations/meta/*` (generated, planned);
  - `docs/plans/PLAN-02/**` (reports).
  All of these follow the Gate 1 findings (fix-1.md).
- Planned, not touched: `OverviewTab/styles.ts` (optional per the plan). Every test file in the *New tests* lines is absent (tests pending): `server/test/brief-*.test.ts`, `brief.it.test.ts`, the `context-run.test.ts` extension, `FileCard.test.tsx`, the BriefCard tests, the DiffTab/IntentCard/search-params test additions and `e2e/specs/13-pr-brief.flow.json`.

## Verifier side effects
- git status before/after: identical (38 entries in both; the same files).

## Out of plan observations (≤5)
- server/src/platform/blast-radius-map.ts:2 — a platform file imports the type `BlastResult` from `../modules/repo-intel/types.js` (type-only).
- server/src/modules/brief/prompt.ts:122 — the token bound counts `system + user` before the specs section is appended; specs are added after the loop at :128-130 and are not counted.
- server/src/modules/brief/service.ts:33 — `redactSecrets` matches `sk-…` (8 or more characters) and `gh[pousr]_…` only.
- client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/styles.ts — `s.grid` is no longer referenced by OverviewTab.tsx.
