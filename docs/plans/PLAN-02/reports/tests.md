# Test Report: PLAN-02 PR Brief (plus fix-1 AC-32)
**Status:** PARTIAL · **Mode:** A (plan + reports)

PARTIAL because AC-50 and the e2e flow are not covered. No production bugs were found, and every test I wrote passes.

## Tests added / modified
| File | Cases | Target (path) | Skills applied |
|---|---|---|---|
| server/test/brief-contracts.test.ts (new) | 4 | server/src/vendor/shared/contracts/brief.ts | onion-architecture |
| server/test/brief-ranges.test.ts (new) | 5 | modules/brief/ranges.ts | onion-architecture |
| server/test/brief-grounding.test.ts (new) | 5 | modules/brief/grounding.ts | onion-architecture |
| server/test/brief-prompt.test.ts (new) | 7 | modules/brief/prompt.ts (real tokenizer for NFR-2) | onion-architecture |
| server/test/brief-service.test.ts (new) | 13 | modules/brief/service.ts (fake store, MockLLMProvider, MockRepoIntel) | onion-architecture |
| server/test/brief.it.test.ts (new) | 8 | brief routes, repository, migration (Testcontainers) | onion-architecture, fastify and drizzle patterns (not loaded) |
| server/test/context-run.test.ts (extended) | +3 (14 total) | context/run-context.ts `resolveRepoProjectContext` | onion-architecture |
| client/src/lib/search-params.test.ts (extended) | +2 | `withSearchParams` | react-testing-library |
| `.../BriefCard/helpers.test.ts` (new) | 7 | BriefCard/helpers.ts | react-testing-library |
| `.../BriefCard/BriefCard.test.tsx` (new) | 15 | BriefCard and subcomponents, with real hooks and a mocked `@/lib/api` | react-testing-library |
| `.../IntentCard/IntentCard.test.tsx` (extended) | +1 | `hideRiskChips` | react-testing-library |
| client/src/components/diff-viewer/FileCard/FileCard.test.tsx (new) | 6 | FileCard, CodeLine highlight | react-testing-library |
| `.../DiffTab/helpers.test.ts` (extended) | +4 | `resolveDeepLink` | react-testing-library |
| `.../DiffTab/DiffTab.test.tsx` (extended) | +5; wrapper now also provides the `brief` messages | DiffTab, SmartDiffGroups, DiffViewer deep link | react-testing-library |

`.../` means `client/src/app/repos/[repoId]/pulls/[number]/_components/…`.

## Acceptance coverage
| Req | Requirement | Test (file › name) | Would fail if | Result |
|---|---|---|---|---|
| AC-1, AC-52 | A stored brief parses as `PrBriefRecord`, and GET after POST returns the same record | brief.it › POST persists one row; GET returns the same record | the route response doesn't match the contract | PASS |
| AC-2, AC-3 | `brief_not_found` 404, `pr_not_found` 404, bad id 422 | brief.it › GET 404…; brief-service › get | wrong code or status | PASS |
| AC-4, AC-5 | `stale` flag; GET makes zero LLM calls | brief-service › get; brief.it › second POST | stale ignores head sha, or GET calls the LLM | PASS |
| AC-6 | One `BriefDerivation` call; default `gpt-4.1`; workspace override | brief-service › exactly one call; › override | model not resolved via the feature-model setting | PASS |
| AC-7, AC-8 | Six headings in order; no patch body or hunk-trailing text in the prompt | brief-prompt › headings; › patch bodies never reach; brief-ranges | patch text leaks into the prompt | PASS |
| AC-9, AC-10 | One row replaced on re-POST; row fields match the mock result and head sha | brief.it › POST persists…; › second POST replaces | insert instead of upsert | PASS |
| AC-11 | Repo-level spec union and budget | context-run › resolveRepoProjectContext ×3; brief.it › spec union reaches the prompt | ordering or budget rule broken | PASS |
| AC-12 | A ready intent is reused with no `PrIntentDerivation` call | brief-service › ready intent | the brief triggers a second derivation | PASS (weak: it injects `ensureIntent`, so it shows the intent is used and only one LLM call is made) |
| AC-13 | 409 `brief_in_progress` while a generation runs; lock released afterwards | brief-service › second generate while one is running | no in-flight guard | PASS |
| AC-14 | 11th POST gives 429 | brief.it › 11th POST (needs `NODE_ENV=development`) | route rate limit missing | PASS |
| AC-15..AC-20 | Grounding: drop unknown files, null out-of-range lines, caps 6/8, clips 80/200/400, empty lists | brief-grounding (5 cases) | any clamp or filter missing | PASS |
| AC-21..AC-24 | Intent, blast and spec headings omitted when absent, failed or throwing | brief-service › omits…; brief-prompt › empty optional inputs | the section is rendered anyway, or the failure propagates | PASS |
| AC-25, AC-26, NFR-5 | Failure returns a 200-shape `failed`; the env var name is kept and key material redacted | brief-service › provider failure; › missing key; `redactSecrets` | 5xx, or a secret in the error or log | PASS |
| AC-27, AC-28 | Failure with a stored brief keeps its content and does not upsert; first failure leaves GET at 404 | brief-service; brief.it › failing POST | failure overwrites or deletes the row | PASS |
| AC-29..AC-31, AC-37 | Skeleton with no button while loading; 404 shows Generate brief; POST sent; brief replaces the empty state | BriefCard.test › loading; › 404 | (as named) | PASS |
| AC-32 (fix-1) | While pending, the refresh button is named "Generating…", disabled, with `aria-busy="true"`; also covered for the first-time Generate button | BriefCard.test › while pending…; › first-time generate button | the busy name or `aria-busy` is dropped | PASS |
| AC-33..AC-36, AC-60 | Meta line `$0.014 · 8.2K→1.3K`; verdict banner with counts; none without a review; order Intent, Risk areas, Blast radius, Review focus; intent chips hidden | BriefCard.test › renders stored brief…; › no completed review; helpers.test; IntentCard.test | (as named) | PASS |
| AC-38..AC-46 | Risk rows (title, severity text, path:line, aria-expanded); empty messages; links set `tab`, `file` and `line` in one replace; accessible names; special characters survive | BriefCard.test › risk rows; › clicking…; › focus block; › empty risks | (as named) | PASS |
| AC-47..AC-49, AC-51, AC-59 | Deep link opens the group and card, scrolls, focuses and highlights; unknown or hostile param shows a dismissible notice; unrendered line highlights nothing | DiffTab.test › deep link (5); FileCard.test; DiffTab/helpers.test `resolveDeepLink` | (as named) | PASS |
| AC-50 | Leaving Files changed removes `file` and `line` | — | — | NOT COVERED: the logic is inline in `PrDetailView.setTab` and the view has no render test or seam; testing it needs a heavy mock of the whole view |
| AC-53..AC-58 | Stale notice; failed regeneration keeps the brief with Try again; non-404 load error shows Retry with no auto-retry; review settling refetches reviews and does not POST | BriefCard.test (4 cases) | (as named) | PASS |
| NFR-1, NFR-2, NFR-3, NFR-4, NFR-6, NFR-7, NFR-8 | Soft timed GET; 1,000 files within 12,000 tokens; `INJECTION_GUARD` and untrusted wrapping; cross-workspace 404; reduced motion; log fields; 60 s timeout | brief.it; brief-prompt; brief-service; FileCard.test | (as named) | PASS |
| AC-29 / AC-47 e2e flow | `e2e/specs/13-pr-brief.flow.json` | — | — | NOT COVERED: e2e is outside my write scope |

## Verification (evidence)
| Command | Result | Output tail |
|---|---|---|
| `cd server && pnpm typecheck` | PASS | `tsc --noEmit` with no errors |
| `cd server && pnpm exec vitest run test/brief.it.test.ts test/brief-service.test.ts test/brief-prompt.test.ts test/brief-grounding.test.ts test/brief-ranges.test.ts test/brief-contracts.test.ts test/context-run.test.ts` (second run, Docker available) | PASS | `Test Files 7 passed (7) · Tests 56 passed (56)` |
| `cd client && pnpm typecheck` | PASS | `tsc --noEmit` with no errors |
| `cd client && pnpm exec vitest run BriefCard FileCard DiffTab IntentCard search-params` | PASS | `Test Files 10 passed (10) · Tests 98 passed (98)` |
| `cd client && pnpm test -- <file>` (earlier mistaken run, which runs the whole client suite) | PASS | `Test Files 55 passed (55) · Tests 357 passed (357)` |

`brief.it.test.ts` passed on both runs. The first run was by itself, with 8 tests passing. The second was the 56-test run above.

## Suspected production bugs (not fixed)
None.

## Shared harness changes
None. The `DiffTab.test.tsx` wrapper now provides the `brief` messages. This is local to that file.

## Scope check
- I changed only test files (the list is in the table above).
- `server/test/blast-radius-map.test.ts` shows as modified, but that was the implementer's import-path edit from fix-1. I did not touch it.
- The baseline snapshot was lost because a shell redirection was blocked by the guard hook. The scope check therefore relies on `git status` filtered to test files.
- I accidentally overwrote the existing `client/src/lib/search-params.test.ts` with a `Write`. I restored the original three `withSearchParam` cases and appended my two. `git diff` now shows only additions.

## Blockers / requests
- AC-50 needs either a testable seam (for example, exporting a pure `tabUpdates(tab)` helper from `PrDetailView/helpers.ts`) or an e2e check.
- e2e flow `e2e/specs/13-pr-brief.flow.json` is not written. It needs the e2e owner, since `e2e/**` is outside my write scope. Per the plan, check `textTransform` before writing any `--text` steps.
- The AC-14 test runs the app with `NODE_ENV=development`, because the global rate-limit plugin is only registered outside the `test` env. A route-level `rateLimit` config therefore has no effect under `NODE_ENV=test`. This is worth a note in `server/insights.md`.

## Insights recorded
none. I did not invoke `engineering-insights`. Candidate entries for the caller:
- the AC-14 rate-limit note above;
- `pnpm test -- <file>` in `client/` runs the whole suite, so use `pnpm exec vitest run <pattern>`;
- the guard hook blocks heredocs and shell redirection, so use the Write and Edit tools.
