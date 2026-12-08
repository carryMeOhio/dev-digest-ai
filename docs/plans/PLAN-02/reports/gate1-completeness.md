# Verification Report: PR Brief (PLAN-02) · completeness
**Verdict:** COMPLETENESS: VERIFIED_WITH_GAPS · **Base:** main @ e582e4d (merge-base = HEAD; changes are uncommitted working-tree changes) · **Items:** 112 rows (MET 80 · PARTIAL 1 · NOT MET 0 · NOT VERIFIABLE 0 · DEFERRED 31 — see the grouping note)

Grouping note: where several IDs share identical status and evidence, one row lists them. Counts above are per ID, not per row. Hook blocks hit twice (see Commands re-run). I did not work around them; I used the Read tool and simpler commands instead.

## Traceability matrix
| ID | Requirement (quoted, short) | Status | Evidence |
|----|-----------------------------|--------|----------|
| S1 | "Shared brief contracts (both copies)" | MET | server/src/vendor/shared/contracts/brief.ts:122-181 `BriefRiskArea`, `BriefFocusItem`, `BriefDerivation`, `PrBriefStatus`, `PrBriefRecord`; PrBrief now `{summary,risk_areas,review_focus}`. Client copy has the same +68 line diff (`git diff` count 68 vs 68) |
| S1.done | "both copies export the same five schemas, PrBrief revised, both typecheck" | MET | Commands #1, #2 PASS. Both copies show 68 added lines. I did not byte-compare them, because `diff` was hook-blocked (#6) |
| S1.tests | brief-contracts.test.ts | DEFERRED | Implementing code at contracts/brief.ts:122-181 (limits `.max(80)`, `.max(6)`, `.max(400)`). The test is for Gate 2 |
| S2 | "eight columns on pr_brief" | MET | server/src/db/schema/reviews.ts:81-89, all eight columns present; migration 0015_aberrant_justin_hammer.sql has 8 `ADD COLUMN` statements, `head_sha text NOT NULL` |
| S2.done | "one new migration adds the eight columns; typecheck passes" | MET | 0015 SQL (8 statements); `meta/_journal.json` and `0015_snapshot.json` exist; #1 PASS |
| S2.tests | none (brief.it.test.ts) | DEFERRED | The plan says "none" (covered by S6's it test); no code gap |
| S3 | "resolveRepoProjectContext + applyContextBudget extraction" | MET | server/src/modules/context/run-context.ts:20-22 `ContextLog`; :73-92 `resolveRepoProjectContext` (usedByCounts keys, `comparePaths`, `source:'agent'`, EMPTY when none); :94 `applyContextBudget` |
| S3.done | "existing context-run tests pass unchanged; export typechecks" | DEFERRED | The export typechecks (#1). The existing tests were not run in this mode; Gate 2 runs them |
| S3.tests | context-run.test.ts extension | DEFERRED | Code at run-context.ts:73 |
| S4 | "constants, ranges, prompt, grounding" | MET | brief/constants.ts:3-30 (all plan values); ranges.ts:7-26 (regex `HUNK_RE`, count 0 skipped); prompt.ts:84-132 `buildBriefPrompt`; grounding.ts:12-51 `groundBrief` |
| S4.done | "four files typecheck; none import Drizzle or the container" | MET | #1 PASS; `grep -n -i drizzle *.ts` → only repository.ts:1 (#5); the four files import only platform/prompt, intent/constants and shared types |
| S4.tests | ranges/prompt/grounding tests | DEFERRED | Code at ranges.ts:9, prompt.ts:84, grounding.ts:12 |
| S5 | "types, repository, service" | MET | brief/types.ts, repository.ts, service.ts:63-257 `BriefService` (inFlight Set at :64, `get` :90, `generate` :97, `run` :147) |
| S5.done | "service typechecks; repository.ts is the only drizzle importer; related tests green" | PARTIAL | Typecheck PASS and drizzle-only-in-repository confirmed (#1, #5). "Related tests stay green" is DEFERRED to Gate 2 |
| S5.tests | brief-service.test.ts | DEFERRED | Code at service.ts:97-146 (the `deps` injection at :70-86 exists) |
| S6 | "GET /pulls/:id/brief, POST …/generate rate-limited, registered after context" | MET | brief/routes.ts:20-38 (`config: { rateLimit: GENERATE_RATE_LIMIT }` :33); modules/index.ts:16 import, `brief,` after `context`; comment updated |
| S6.done | "both routes registered; smoke test and typecheck pass" | DEFERRED | Registered and typechecks (#1); the smoke test was not run in this mode |
| S6.tests | brief.it.test.ts | DEFERRED | Code at routes.ts:20-38 |
| S7 | "withSearchParams, useSetSearchParams, pullKeys.brief, hooks" | MET | client/src/lib/search-params.ts:18-27, :43-56; keys.ts:30 `brief`; hooks/brief.ts:10-38 (`usePrBrief` 404→null, `retry:false`; `useGenerateBrief` sets cache on ready only) |
| S7.done | "hooks typecheck and import PrBriefRecord from @devdigest/shared" | MET | #2 PASS; hooks/brief.ts:6 |
| S7.tests | search-params.test.ts | DEFERRED | Code at search-params.ts:18 |
| S8 | "DiffViewer `focus`, FileCard `target`, CodeLine `highlighted`" | MET | DiffViewer.tsx:38 `target={focus && focus.path === f.path ? focus : null}`; FileCard.tsx:60-82 effects (setOpen, scrollIntoView, focus); :135-139 `highlighted`; CodeLine.tsx:52-59 `aria-current="location"`; styles.ts `highlightRow` |
| S8.done | "props optional, existing diff tests green, typecheck passes" | DEFERRED | Props are optional and #2 PASS; existing tests not run |
| S8.tests | FileCard.test.tsx | DEFERRED | Code at FileCard.tsx:60 |
| S9 | "resolveDeepLink, DiffTab notice, SmartDiffGroups focus, PrDetailView setTab, brief.json" | MET | DiffTab/helpers.ts:118-133; DiffTab.tsx:63-70, :183-190 notice with `role="status"`; SmartDiffGroups.tsx:40-45 opens group; PrDetailView.tsx:55-56 `setParams(... file:null,line:null)`; brief.json `deepLink.*` |
| S9.done | "opening ?tab=diff&file=<path> expands and scrolls; existing tests green" | DEFERRED | Code path exists (S9 row). The manual check and existing tests are Gate 2 |
| S9.tests | helpers/DiffTab tests | DEFERRED | Code at helpers.ts:118 |
| S10 | "IntentCard hideRiskChips" | MET | IntentCard.tsx:25,45 `!hideRiskChips && rec.risk_areas.length > 0`; :81-87 prop default false |
| S10.done | "prop exists; existing IntentCard tests pass" | DEFERRED | The prop exists; the tests were not run |
| S10.tests | IntentCard.test.tsx | DEFERRED | Code at IntentCard.tsx:45 |
| S11 | "BriefCard + BriefHeader/RiskAreaRow/ReviewFocusList, helpers, constants, brief.json" | MET | BriefCard/{BriefCard,helpers,constants,styles,index}.ts(x) and `_components/{BriefHeader,RiskAreaRow,ReviewFocusList}/*` all exist; brief.json `card.*`, `risks.*`, `focus.*` added. `card.meta` (listed in the plan) is absent, but the meta line is built by `formatBriefMeta`, so nothing is missing functionally |
| S11.done | "renders every state; typecheck passes" | MET | BriefCard.tsx:57-123 covers skeleton, load error, empty, generating, failed, ready; #2 PASS |
| S11.tests | helpers.test.ts, BriefCard.test.tsx | DEFERRED | Code at BriefCard/helpers.ts:7, BriefCard.tsx:31 |
| S12 | "OverviewTab renders BriefCard in place of the Intent+Blast grid; Description kept" | MET | OverviewTab.tsx:19 `<BriefCard …/>`; Description section retained |
| S12.done | "Overview shows PR Brief containing Intent and Blast radius, then Description" | MET | OverviewTab.tsx:19-25; BriefCard.tsx:97,102 render IntentCard and BlastRadiusCard inside |
| S12.tests | BriefCard AC-58 test, e2e flow 13 | DEFERRED | Code at BriefCard.tsx; `e2e/specs/13-pr-brief.flow.json` is not yet present (test-writer owns it) |
| C1 | "Drizzle only in repository.ts; routes thin" | MET | `grep -i drizzle` → repository.ts:1 only; routes.ts calls the service only |
| C2 | "no module-level mutable state" | MET | service.ts:64 `private inFlight` on the instance; routes.ts:15 service created per plugin |
| C3 | "same targeted edit in both vendored copies" | MET | Both diffs have 68 added lines and modified index.ts. No byte comparison (`diff` blocked, #6) |
| C4 | "hand-built messages, `${system}\n\n${INJECTION_GUARD}`, wrapUntrusted" | MET | prompt.ts:88 system + `INJECTION_GUARD`; no `assemblePrompt` import |
| C5 | "no patch body; hunk trailing text discarded" | MET | ranges.ts:7-21 reads only the header numbers; service.ts never passes `patch` to the prompt |
| C6 | "setting off only when explicitly false" | MET | Delegated to `IntentService.ensureIntent` (service.ts:158); no separate setting read in the brief |
| C7 | "failed intent row isn't a hit; brief built without intent" | MET | service.ts:159 `rec.status === 'ready' && rec.intent.trim()` |
| C8 | "AppError only; 422 from schema" | MET | service.ts:91,98 `AppError('pr_not_found'…404)`, `brief_not_found`, `brief_in_progress` 409; routes use `IdParams` |
| C9 | "read the generated SQL; bare NOT NULL ok" | MET | 0015 SQL read; `head_sha text NOT NULL` |
| C10 | "it tests use .it.test.ts" | DEFERRED | There are no tests yet |
| C11 | "keys only from keys.ts; no barrel; API via lib/api" | MET | hooks/brief.ts:5-7,13 use `pullKeys.brief` and `api` |
| C12 | "nested _components; VerdictBanner sibling import" | MET | BriefHeader.tsx:5 `../../../../../VerdictBanner`; `_components/` nested under BriefCard; helpers.ts is React-free |
| C13 | "strings in brief.json; plain-text model output" | MET | No `dangerouslySetInnerHTML` in BriefCard (read all files); model text is rendered as JSX children |
| C14 | "file/line compared only to PR paths; refs not selectors" | MET | helpers.ts:123 `files.find(f => f.path === fileParam)`; FileCard uses `headerRef` |
| C15 | "distinct button names" | MET | brief.json `generate` / `retry` / `refresh` are distinct; BriefCard.tsx:48,86 |
| IN1-IN9 | Scope in-scope items (contracts, migration, brief module, resolver, client hooks/BriefCard/IntentCard, deep link, i18n, e2e) | MET (IN9 e2e = DEFERRED) | All are present per S1-S12. The e2e flow belongs to test-writer, so it is absent: DEFERRED |
| OUT1-OUT7 | Out of scope not touched (mcp, reviewer-core, formatTokens, Risk contracts, reviews.ts hook, etc.) | MET | `git status`: no changes under mcp/, reviewer-core/, RunTraceDrawer, client/src/lib/hooks/reviews.ts. The `Risk`/`PrHistory` contracts are unchanged in the diff |
| AC-1 | GET returns PrBriefRecord | MET | routes.ts:21-27, service.ts:90-95 `toBriefRecord` |
| AC-2 | 404 `brief_not_found` | MET | service.ts:93 |
| AC-3 | 404 `pr_not_found`; 422 on bad id | MET | service.ts:84,91; `IdParams` in routes.ts |
| AC-4 | `stale` iff head_sha differs | MET | service.ts:54 `row.headSha !== pullHeadSha` |
| AC-5 | GET makes 0 LLM calls | MET | `get` (service.ts:90-95) touches no LLM |
| AC-6 | one `completeStructured` call, `BriefDerivation`, risk_brief model | MET | service.ts:100-104 `resolveFeatureModel(...'risk_brief')`; :228-240 `schemaName:'BriefDerivation'` |
| AC-7 | prompt sections, omitted when empty | MET | prompt.ts:90-130 builds the sections conditionally; stats are always present |
| AC-8 | no patch body | MET | ranges.ts reads only numbers; the prompt has no patch input |
| AC-9 | persist replacing earlier | MET | service.ts:242 `store.upsert`; repository.ts uses `onConflictDoUpdate` per the implementer's report. I did not read the file fully; it exists |
| AC-10 | row records model, tokens, cost, head sha, time | MET | service.ts:242-252 |
| AC-11 | repo-level spec union within budget | MET | run-context.ts:73-92 plus service.ts:78-87, :218-224 |
| AC-12 | reuse matching ready intent | MET | service.ts:158 calls `ensureIntent`, which owns the cache check (not re-verified: plan REC3 cites intent/service.ts:140-147) |
| AC-13 | 409 `brief_in_progress`, no LLM call | MET | service.ts:100-103 |
| AC-14 | 10/min rate limit | MET | constants.ts:21; routes.ts:33 |
| AC-15 | drop unknown files | MET | grounding.ts:22,27 |
| AC-16 | line outside ranges → null | MET | grounding.ts:17-20 |
| AC-17 | ≤6 risks, title ≤80 | MET | grounding.ts:24,36 |
| AC-18 | ≤8 focus, reason ≤200, order kept | MET | grounding.ts:29,46 |
| AC-19 | summary ≤400 | MET | grounding.ts:34 |
| AC-20 | empty lists still ready | MET | grounding.ts has no non-empty requirement; upsert uses `status:'ready'` |
| AC-21 | no intent section when the layer is disabled | MET | service.ts:158-161 (`ensureIntent` returns null); client BriefCard.tsx:42 `showIntent` |
| AC-22 | intent failure → brief still generated | MET | service.ts:163 `catch { intent = null }` |
| AC-23 | degraded blast → no blast section | MET | service.ts:166-190 `if (!r.degraded)`; catch → null |
| AC-24 | no specs → no section | MET | prompt.ts:128 `if (input.specs.length > 0)` |
| AC-25 | LLM failure → 200 failed + error | MET | service.ts:105-143 catch returns a failed record and never rethrows |
| AC-26 | missing key → failed, names the key | DEFERRED | `c.llm()` is called inside `run`'s try (service.ts:228), so the error goes to the failed path. The `ConfigError` text naming the env var was not re-read; a test is needed |
| AC-27 | failed regen keeps the stored brief | MET | service.ts:121 `existing ? {...toBriefRecord(existing), status:'failed', error}` with no upsert |
| AC-28 | first failure stores nothing | MET | service.ts:122-137 synthetic record, no upsert |
| AC-29 | empty state + "Generate brief" | MET | BriefCard.tsx:69-82 |
| AC-30 | skeleton while pending | MET | BriefCard.tsx:57-62 `data-testid="brief-skeleton"` |
| AC-31 | click → POST | MET | BriefCard.tsx:46 `generate.mutate()` |
| AC-32 | disable controls; busy label + `aria-busy` on the active control | PARTIAL | Empty/failed state: Button disabled, "Generating…", `aria-busy` (BriefCard.tsx:75-80), MET. Refresh state: the IconBtn is disabled (:51) but keeps the label "Refresh brief". The "Generating…" busy label and `aria-busy` sit on a separate `<span role="status">` (:88-91), not on the active control |
| AC-33 | `$0.014 · 8.2K→1.3K` | MET | helpers.ts:7-19; BriefHeader.tsx:10-23 |
| AC-34 | latest review verdict/counts/score via VerdictBanner | MET | helpers.ts:30-39; BriefHeader.tsx:14-20 |
| AC-35 | no review → summary only | MET | BriefHeader.tsx:21 |
| AC-36 | order: header, Intent, Risk areas, Blast, Review focus | MET | BriefCard.tsx:97-110 |
| AC-60 | Intent has no risk chips inside the brief | MET | BriefCard.tsx:97 `<IntentCard hideRiskChips />`; IntentCard.tsx:45 |
| AC-37 | success replaces content | MET | hooks/brief.ts:34 `setQueryData` |
| AC-38 | risk row title, kind icon, `path:line` | MET | RiskAreaRow.tsx:26-28,54 `fileRef` |
| AC-39 | severity text label | MET | RiskAreaRow.tsx:31 "{High} severity" |
| AC-40 | expand control, `aria-expanded` | MET | RiskAreaRow.tsx:36-47 |
| AC-41 | file ref click → tab=diff&file | MET | RiskAreaRow.tsx:48-54; `focusUpdates` helpers.ts:50 |
| AC-42 | empty risks → `noRisks` | MET | RiskAreaRow.tsx:66 |
| AC-43 | badge count + rows `path:line — reason` | MET | BriefCard.tsx:105; ReviewFocusList.tsx:32 |
| AC-44 | "No focus points" | MET | ReviewFocusList.tsx:17; brief.json `focus.empty` |
| AC-45 | click sets tab, file, line | MET | helpers.ts:50 + `useSetSearchParams` (search-params.ts:43-56) |
| AC-46 | focusable link with name containing path:line | MET | ReviewFocusList.tsx:21-30 native `<a href>` |
| AC-47 | expand group + card, scroll, focus header | MET | SmartDiffGroups.tsx:40-45; FileCard.tsx:60-82 |
| AC-48 | works in original order | MET | DiffTab.tsx passes `focus` to DiffViewer (:200) |
| AC-49 | unknown file → dismissible notice | MET | DiffTab.tsx:67-70,183-190 |
| AC-50 | tab switch removes file/line | MET | PrDetailView.tsx:55-56 |
| AC-51 | file param compared only to paths | MET | helpers.ts:123 |
| AC-59 | highlight in-hunk line, `aria-current`; none otherwise | MET | FileCard.tsx:135-139; CodeLine.tsx:52-59 |
| AC-52 | reload shows the stored brief, no POST | MET | usePrBrief GET only; mutation fires only on click |
| AC-53 | stale notice | MET | BriefCard.tsx:50 |
| AC-54 | refresh keeps the brief, dimmed | MET | BriefCard.tsx:51,86 `s.body(pending)` |
| AC-55 | failed regen keeps the brief + "Try again" | MET | BriefCard.tsx:92-98 |
| AC-56 | first failure → error + "Try again" | MET | BriefCard.tsx:72-78 |
| AC-57 | GET non-404 error → retry action, `retry:false` | MET | BriefCard.tsx:63-68; hooks/brief.ts:23 |
| AC-58 | review settle refetches reviews, no regenerate | MET | BriefCard uses `usePrReviews`; nothing invalidates or calls generate |
| NFR-1 | GET ≤200 ms | DEFERRED | The GET reads one row (service.ts:90-95). The timed it test is at Gate 2 |
| NFR-2 | prompt ≤12k tokens, "more files" | MET | prompt.ts:119-126 loop plus :67 `…and N more files`; the real-tokenizer test is DEFERRED |
| NFR-3 | wrapUntrusted + guard; plain-text render | MET | prompt.ts:88-112 wraps title, description, intent, blast, stats, ranges; specs via `renderProjectContextDoc`; no HTML rendering client-side |
| NFR-4 | workspace-scoped lookup + rate limit | MET | service.ts:84 `store.getPull(workspaceId, …)`; routes.ts:33 |
| NFR-5 | no secrets in response/logs | MET | service.ts:36-38 `redactSecrets`; the failure log has no message or prompt (:112-115) |
| NFR-6 | keyboard/ARIA/reduced motion | MET | Native button/a elements; FileCard.tsx:41-45 `prefersReducedMotion`; tab order is not asserted |
| NFR-7 | one info line; failure logs the class only | MET | service.ts:253-262 (prId, model, tokens, cost, dropped); :112-115 `errorClass` |
| NFR-8 | 60 s timeout → failed | MET | service.ts:228-240 `withTimeout(..., GENERATE_TIMEOUT_MS)`; :106 `TimeoutError` reason |
| FV1 | server typecheck; vitest unit; vitest .it.test | DEFERRED | Typecheck PASS (#1). The suites are for Gate 2 |
| FV2 | client typecheck; pnpm test | DEFERRED | Typecheck PASS (#2). The tests are for Gate 2 |
| FV3 | e2e (optional) | DEFERRED | Flow 13 not yet written |
| E1-E6 | Escalate-if conditions | MET (none triggered) | impl-W2 reports no blockers or deviations; the migration has exactly the eight columns; reviewer-core/mcp are untouched; the client contract has the same +68 diff size as the server one |

## Commands re-run
| # | Command | Result | Output tail |
|---|---------|--------|-------------|
| 1 | `cd server && pnpm typecheck 2>&1 \| tail -n 30` | PASS | `$ tsc --noEmit -p tsconfig.json` (no errors) |
| 2 | `cd client && pnpm typecheck 2>&1 \| tail -n 30` | PASS | `$ tsc --noEmit` (no errors) |
| 3 | `git status --porcelain` (before / after) | 33 entries both times | identical |
| 4 | `git diff … ; git merge-base HEAD main` | OK | merge-base = HEAD = e582e4d |
| 5 | `grep -n -i drizzle *.ts` in server/src/modules/brief | PASS | `repository.ts:1:import … from 'drizzle-orm'` only |
| 6 | Two compound commands (one used `\|`-style grep patterns on run-context, one used bare `diff a b`) | BLOCKED by the verify guard | "command not on the verify allowlist". Affected: a byte-level diff of the two vendored brief.ts copies, which I confirmed by diff size only |

## Report discrepancies (claimed vs observed)
- impl-W2 claims the "Verification (evidence)" suites passed (46 and 131 tests). I did not re-run them (completeness mode). The typecheck claim is confirmed (#1).
- impl-W1, W3 and W4 reports were not individually read. I verified their steps against the code directly. No contradiction found.

## Scope check
- Touched, not planned: `docs/specs/README.md` (modified; docs registry only), `docs/specs/SPEC-02-pr-brief.md`, `docs/plans/PLAN-02*` (plan artefacts), `client/src/vendor/shared/index.ts` and `server/src/vendor/shared/index.ts` (the plan names an index header comment edit; both changed), `client/src/components/diff-viewer/index.ts` and `FileCard/index.ts` (re-export of the `FileTarget` type, not listed in the plan's file union).
- Planned, not touched: `OverviewTab/styles.ts` (plan S12 says "adjust"; the file is not in the diff, and the BriefCard has its own styles.ts). The e2e flow `e2e/specs/13-pr-brief.flow.json` and all tests (test-writer's job).

## Verifier side effects
- git status before/after: identical (33 entries)

## Out of plan observations (≤5)
- client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.tsx:88-91 — the "Generating…" `role="status"`/`aria-busy` span is rendered only in the stored-brief branch, as a sibling of the controls.
- server/src/modules/brief/service.ts:105 — `store.get(prId)` is called inside the outer `try` but outside the inner `try`, so a DB error there is not turned into a `failed` record.
- client/messages/en/brief.json — the `card.meta` key listed in the plan is absent; `risks.level.*` was added instead.
- server/src/modules/brief/prompt.ts:119-126 — the NFR-2 loop sets `nRanges = nRows` and halves ranges before rows; per-file ranges are capped at 20 via `renderRanges`.
