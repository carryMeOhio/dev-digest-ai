# Spec: PR Brief | Spec ID: SPEC-02 | Status: implemented
Supersedes: none
Module: cross-package · Packages touched: server, client, @devdigest/shared (server/src/vendor/shared + client/src/vendor/shared) · Designs: images/1.png (Overview → PR Brief), images/2.png (Files changed → reviewer-ordered diff), images/3.png (brief header highlighted), images/4.png (Risk areas + Review focus highlighted), images/5.png (Files changed → file card with expanded finding) · Reuses: Intent (`ensureIntent`, `server/src/modules/intent/service.ts:113`), Smart Diff roles (`classifyPath`, `server/src/platform/path-roles.ts:48`), Blast Radius (SPEC-00, `GET /pulls/:id/blast-radius`), Project Context (SPEC-01, `resolveProjectContext`, `server/src/modules/context/run-context.ts:27`), latest review verdict/score (`GET /pulls/:id/reviews`, `server/src/modules/reviews/routes.ts:140`), `VerdictBanner` + `CircularScore`, feature model `risk_brief` (`server/src/vendor/shared/contracts/platform.ts:58-63`)

## Problem & why
A reviewer opening a PR today has to put together three separate signals by hand: the Intent card (what the PR is for), the Smart Diff on Files changed (which files matter) and the Blast Radius card (what else is affected). Nothing tells them **what could go wrong** or **where to start reading**. The pieces for a consolidated brief are scaffolded but disconnected, which is a recurring pattern in this repo (`server/insights.md`, "scaffolded but disconnected" entries). Specifically:
- the `PrBrief` and `Risk` contracts exist (`server/src/vendor/shared/contracts/brief.ts:113-179`);
- a `pr_brief` table exists with only `pr_id` and `json` (`server/src/db/schema/reviews.ts:76`);
- the `risk_brief` feature model is registered (`platform.ts:58-63`);
- the brief i18n strings exist (`client/messages/en/brief.json`).

There is still no `brief/` server module (`server/src/modules/index.ts:27` mentions it only in a comment), no route, no card and no generate button. There is also no way to jump from the Overview to a specific file on Files changed: the tab is a `?tab` search param (`client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx:52`), and file cards have no DOM id or deep-link param (`client/src/components/diff-viewer/FileCard/FileCard.tsx:34-90`).

(Line references in this section describe the pre-implementation state.)

## Goals / Non-goals
**Goals**
- G-1: One "PR Brief" area on the Overview tab that groups the model summary, Intent, Blast radius, Risk areas and Review focus.
- G-2: Generate Risk areas and Review focus with exactly one LLM call per generation. The call receives only precomputed data (intent, blast summary, diff statistics, changed-line ranges, PR description, attached specs) and never diff code.
- G-3: Persist the brief so a reload shows it without regenerating, and flag it as outdated when the PR head moves.
- G-4: Let the user regenerate the brief on demand.
- G-5: Let the user jump from a Review focus item, or a Risk area file, straight to that file on the Files changed tab.

**Non-goals**
- NG-1: Sending patch text or file contents to the brief model. The model sees changed-line **ranges** only (decision: user, 2026-12-06).
- NG-2: Generating automatically, whether on PR open, on new commits or after a review run. Generation is always a user click, so there is no surprise LLM cost.
- NG-3: Attaching specs to an individual PR. The brief uses the repo-level union of Project Context attachments (decision: user, 2026-12-06).
- NG-4: The "Prior PRs touching these files" block in images/1.png. A `PrHistory` contract exists (`brief.ts:150-163`), but there is no data source. Deferred.
- NG-5: A verdict, findings count or score produced by the brief model. These come only from the latest completed review (decision: user, 2026-12-06).
- NG-6: Exposing the brief through MCP tools, GitHub comments or the CI runner.
- NG-7: Streaming generation progress over SSE. A pending state on the card is enough for one LLM call.
- NG-8: Changing how Intent, Smart Diff or Blast Radius compute their data. The brief reads them and does not change them.

## User stories
- US-1: As a reviewer, I want to see a PR Brief section with a "Generate brief" button on a PR that has no brief yet, so that I can choose when to spend an LLM call on it.
- US-2: As a reviewer, I want the generated brief to open with a short summary of what the PR does, plus the latest review verdict and score when one exists, so that I can get the picture in one glance.
- US-3: As a reviewer, I want a list of specific risk areas, each naming the file it concerns, so that I know what could go wrong before I read code.
- US-4: As a reviewer, I want a "Review focus" list of `file:line` entries, each with a reason, and a click that takes me to that file on Files changed, so that I start reading where it matters.
- US-5: As a reviewer, I want a reload to show the stored brief immediately, and to be told when the PR has changed since it was generated, so that I neither pay twice nor trust stale advice.
- US-6: As a reviewer, I want a refresh button that regenerates the brief, so that I can update it after new commits or attached specs.
- US-7: As a reviewer, I want Intent and Blast radius shown inside the brief when they are available, so that all PR context sits in one place.

```mermaid
stateDiagram-v2
    [*] --> loading: Overview opens
    loading --> empty: GET 404 brief_not_found
    loading --> ready: GET 200 status ready
    loading --> loadError: GET fails (non-404)
    empty --> generating: click "Generate brief"
    generating --> ready: POST 200 ready
    generating --> failed: POST failed (no previous brief)
    ready --> stale: head_sha differs from PR head
    ready --> regenerating: click refresh
    stale --> regenerating: click refresh
    regenerating --> ready: POST 200 ready
    regenerating --> ready_with_error: POST failed (previous brief kept)
    failed --> generating: click "Try again"
```

## Acceptance criteria (EARS)

### API: read (US-5)
- AC-1 [Event] (US-5): WHEN a client calls `GET /pulls/:id/brief` for a PR that has a stored brief, the API shall return 200 with a `PrBriefRecord` holding the summary, risk areas, review focus, model, tokens in, tokens out, cost in USD, the head SHA used and the generation time.
  Verify: it — seed a `pr_brief` row → GET returns 200 and the body parses with `PrBriefRecord`.
  Verified by: server/test/brief.it.test.ts:98
- AC-2 [Unwanted] (US-1): IF no brief has been stored for the PR, THEN the API shall return 404 with error code `brief_not_found`.
  Verify: it — PR with no brief row → 404, `error: "brief_not_found"`.
  Verified by: server/test/brief.it.test.ts:85, server/test/brief-service.test.ts:86
- AC-3 [Unwanted] (US-5): IF the PR id does not exist, THEN the brief routes shall return 404 `pr_not_found`. A malformed id shall get 422 from schema validation before the handler runs.
  Verify: it — random UUID → 404; `abc` → 422.
  Verified by: server/test/brief.it.test.ts:85, server/test/brief-service.test.ts:86
- AC-4 [Event] (US-5): WHEN the API returns a stored brief, it shall include `stale: true` exactly when the brief's head SHA differs from the PR's current `headSha`.
  Verify: unit — service with a brief at SHA `a` and PR head `b` → `stale: true`; equal SHAs → `stale: false`.
  Verified by: server/test/brief-service.test.ts:78, server/test/brief.it.test.ts:116
- AC-5 [Ubiquitous] (US-5): `GET /pulls/:id/brief` shall make zero LLM calls.
  Verify: unit — `MockLLMProvider` call count is 0 after a GET.
  Verified by: server/test/brief-service.test.ts:78

### API: generate (US-1, US-6)
- AC-6 [Event] (US-1, US-6): WHEN a client calls `POST /pulls/:id/brief/generate`, the API shall make exactly one structured LLM call (`completeStructured`, schema name `BriefDerivation`) with the provider and model resolved for feature model `risk_brief`.
  Verify: unit — `MockLLMProvider.structuredBySchema.BriefDerivation` fixture; assert one call, and that the model equals the workspace override when one is set, otherwise the `risk_brief` default.
  Verified by: server/test/brief-service.test.ts:97, server/test/brief-service.test.ts:121
- AC-7 [Ubiquitous] (US-1): The brief prompt shall contain exactly these input sections, each omitted when empty:
  - PR title and description, with HTML comments stripped and capped at 4,000 characters (the same treatment as intent, `server/src/modules/intent/constants.ts:8`);
  - the intent sentence and its in-scope / out-of-scope lists;
  - the blast-radius summary and counts (symbols, callers, endpoints, crons) plus the impacted endpoint and cron names;
  - diff statistics: total files, additions and deletions, and per-file path, role (`SmartDiffRole`), additions and deletions;
  - per-file changed-line ranges (new-file side) taken from hunk headers;
  - the attached specifications (AC-11).
  Verify: unit — capture the messages sent to `MockLLMProvider` and assert each section heading is present for a full fixture and absent for an empty one.
  Verified by: server/test/brief-prompt.test.ts:26
- AC-8 [Ubiquitous] (US-1): The brief prompt shall contain no patch body lines (no line starting with `+`, `-` or a space taken from a `pr_files.patch` hunk).
  Verify: unit — fixture patch containing the marker string `SECRET_DIFF_LINE` → the marker does not appear in any message sent to the LLM.
  Verified by: server/test/brief-prompt.test.ts:40
- AC-9 [Event] (US-1): WHEN generation succeeds, the API shall persist the brief for the PR, replacing any earlier one, and return 200 with the new `PrBriefRecord` (`status: "ready"`).
  Verify: it — POST twice with different mock outputs → one row per PR; GET returns the second.
  Verified by: server/test/brief.it.test.ts:98, server/test/brief.it.test.ts:116
- AC-10 [Ubiquitous] (US-2): The stored brief shall record the model name, tokens in, tokens out, cost in USD (null when pricing is unknown), the PR head SHA at generation time, and the generation timestamp.
  Verify: it — the row fields equal the mock `StructuredResult` values and the PR's `headSha`.
  Verified by: server/test/brief.it.test.ts:98, server/test/brief-service.test.ts:97
- AC-11 [Ubiquitous] (US-1): The specifications input shall be the deduplicated union of Project Context documents attached for this repo to any agent of the workspace, directly or through a skill whose global and per-agent toggles are both enabled. Documents shall be added in path order until the workspace project-context token budget is reached (`server/src/modules/context/run-context.ts:62`).
  Verify: it — agent A attaches `docs/a.md`, agent B attaches `docs/a.md` and `docs/b.md`, a disabled skill attaches `docs/c.md` → the prompt contains `a` and `b` once each and no `c`; with a budget below `b`'s size, only `a` is included.
  Verified by: server/test/brief.it.test.ts:164
- AC-12 [Event] (US-1): WHEN generation runs, the API shall reuse the stored intent if it is `ready` and its input hash matches, and call `ensureIntent` otherwise. It shall not call the intent LLM a second time when a matching ready intent exists.
  Verify: unit — ready intent with a matching hash → the intent derivation mock is never called; only the `BriefDerivation` call happens.
  Verified by: server/test/brief-service.test.ts:127
- AC-13 [Unwanted] (US-6): IF a generation for the same PR is already in progress, THEN the API shall return 409 `brief_in_progress` without making an LLM call.
  Verify: unit — the first POST blocks on a deferred mock; a second POST → 409 and the mock call count stays 1.
  Verified by: server/test/brief-service.test.ts:156
- AC-14 [Unwanted] (US-6): IF a client sends more than 10 generate requests per minute, THEN the API shall reject the excess with 429 (the same limit as `POST /pulls/:id/intent/refresh`, `server/src/modules/intent/routes.ts:34`).
  Verify: it — 11 POSTs within a minute → the 11th returns 429.
  Verified by: server/test/brief.it.test.ts:180

### Grounding (US-3, US-4)
- AC-15 [Unwanted] (US-3, US-4): IF a risk area or review focus item cites a file path that is not among the PR's changed files, THEN the API shall drop that item before persisting.
  Verify: unit — mock output citing `src/ghost.ts` → absent from the stored brief; items citing real files are kept.
  Verified by: server/test/brief-grounding.test.ts:29
- AC-16 [Unwanted] (US-3, US-4): IF a cited line falls outside every changed-line range of the cited file, THEN the API shall store the item with its file and no line.
  Verify: unit — file with range 40–52 and item line 99 → stored `line: null`; line 45 → kept.
  Verified by: server/test/brief-grounding.test.ts:38
- AC-17 [Ubiquitous] (US-3): The stored brief shall hold at most 6 risk areas, each with a title of at most 80 characters, an explanation, a severity (`RiskSeverity`: high / medium / low), a kind (`IntentRiskKind`), one file path and an optional line.
  Verify: unit — mock output with 9 risks and a 120-char title → 6 stored, title clamped to 80.
  Verified by: server/test/brief-grounding.test.ts:46
- AC-18 [Ubiquitous] (US-4): The stored brief shall hold at most 8 review focus items, each with a file path, an optional line and a reason of at most 200 characters, in the order the model returned them.
  Verify: unit — 12 items → first 8 stored in order; long reason clamped.
  Verified by: server/test/brief-grounding.test.ts:55
- AC-19 [Ubiquitous] (US-2): The stored summary shall be at most 400 characters.
  Verify: unit — 1,000-char summary → stored length 400.
  Verified by: server/test/brief-grounding.test.ts:64
- AC-20 [Unwanted] (US-3, US-4): IF grounding drops every risk area or every focus item, THEN the API shall still store the brief with the empty list or lists, and with `status: "ready"`.
  Verify: unit — all items cite unknown files → `risk_areas: []`, `review_focus: []`, status ready.
  Verified by: server/test/brief-grounding.test.ts:64

### Degradation (US-7)
- AC-21 [Optional] (US-7): WHERE the intent layer is disabled for the workspace (`intent_layer_enabled === false`), the API shall generate the brief without the intent section, and the card shall not render the Intent section.
  Verify: unit — setting off → prompt has no intent heading; card test with no intent → no Intent heading.
  Verified by: server/test/brief-service.test.ts:137, server/test/brief-prompt.test.ts:33, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:187
- AC-22 [Unwanted] (US-7): IF intent derivation fails during generation, THEN the API shall generate the brief without the intent section instead of failing.
  Verify: unit — intent mock throws → `BriefDerivation` is still called; status ready.
  Verified by: server/test/brief-service.test.ts:137
- AC-23 [Optional] (US-7): WHERE `REPO_INTEL_ENABLED` is false or the repo is not indexed, the API shall generate the brief without blast-radius data, and the Blast radius section shall show its existing degraded/unindexed notice (SPEC-00).
  Verify: unit — `repoIntel.getBlastRadius` returns degraded → prompt has no blast heading; status ready.
  Verified by: server/test/brief-service.test.ts:137, server/test/brief-prompt.test.ts:33
- AC-24 [Event] (US-1): WHEN the repo has no attached Project Context documents, the API shall omit the specifications section from the prompt.
  Verify: unit — no attachments → no specs heading.
  Verified by: server/test/brief-service.test.ts:137, server/test/brief-prompt.test.ts:33

### Failure (US-1, US-6)
- AC-25 [Unwanted] (US-1): IF the LLM call fails, times out, or returns output that still fails `BriefDerivation` validation after repair, THEN the API shall return 200 with `status: "failed"` and a non-empty `error` reason, and shall not throw a 5xx.
  Verify: unit — mock throws / returns invalid JSON → 200, status failed, error set.
  Verified by: server/test/brief-service.test.ts:180, server/test/brief.it.test.ts:132
- AC-26 [Unwanted] (US-1): IF no API key is configured for the resolved provider, THEN the API shall return `status: "failed"` with an error naming the missing provider key, without revealing any secret value.
  Verify: unit — `SecretsProvider` mock with no key → error mentions the provider; the response contains no key material.
  Verified by: server/test/brief-service.test.ts:202
- AC-27 [Unwanted] (US-6): IF a regeneration fails while a ready brief is already stored, THEN the API shall keep the stored brief's content unchanged and return it with `status: "failed"` and the error.
  Verify: it — stored ready brief, then a failing POST → GET still returns the earlier summary and items.
  Verified by: server/test/brief.it.test.ts:132, server/test/brief-service.test.ts:193
  (Resolves, for the brief, the open question in `server/insights.md` "Should a failed intent refresh overwrite a previous ready intent?")
- AC-28 [Unwanted] (US-1): IF the first-ever generation for a PR fails, THEN the API shall store no brief, so a later GET still returns 404 `brief_not_found`.
  Verify: it — failing POST on a PR with no brief → GET 404.
  Verified by: server/test/brief.it.test.ts:132, server/test/brief-service.test.ts:180

### Card: empty, generating, ready (US-1, US-2, US-7)
- AC-29 [Event] (US-1): WHEN the Overview tab opens and the brief GET returns 404, the PR Brief section shall show a short explanation and a "Generate brief" button.
  Verify: unit — hook mocked with null → button by role and name; e2e — seeded PR #482 has no brief → the button is visible (see D-3).
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:132 (unit only; the e2e half is an accepted follow-up, flow `e2e/specs/13-pr-brief.flow.json` not written, see docs/features/pr-brief.md)
- AC-30 [State] (US-1): WHILE the brief GET is pending, the PR Brief section shall show a skeleton.
  Verify: unit — pending query → skeleton test id present, no button.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:125
- AC-31 [Event] (US-1): WHEN the user clicks "Generate brief", the card shall send `POST /pulls/:id/brief/generate`.
  Verify: unit — click → mutation called once with the PR id.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:132
- AC-32 [State] (US-1, US-6): WHILE a generation request is pending, the card shall disable the generate and refresh controls and give the active control a busy label ("Generating…") with `aria-busy="true"`.
  Verify: unit — pending mutation → button disabled, busy label.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:267, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:283
- AC-33 [Event] (US-2): WHEN a ready brief is available, the brief header shall show the summary and the generation cost and tokens formatted as `$0.014 · 8.2K→1.3K` (cost to 3 decimals; tokens with one decimal and an uppercase K at or above 1,000).
  Verify: unit — formatter table: 8,200/1,300 → `8.2K→1.3K`; 950/120 → `950→120`; null cost → cost omitted.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/helpers.test.ts:19, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:168
- AC-34 [Event] (US-2): WHEN the PR has at least one completed review, the brief header shall show that latest review's verdict, findings count, blocker count and score (reusing `VerdictBanner`/`CircularScore`).
  Verify: unit — reviews hook with a `request_changes` review, score 61, 6 findings, 2 blockers → label, "6 findings · 2 blockers" and the score ring show 61.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/helpers.test.ts:33, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:168
- AC-35 [Event] (US-2): WHEN the PR has no completed review, the brief header shall show the summary without a verdict, counts or score ring.
  Verify: unit — empty reviews → no score ring and no verdict label.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/helpers.test.ts:33, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:187
- AC-36 [Event] (US-7): WHEN a ready brief is shown, the PR Brief section shall render the Intent block (when intent data exists) and the Blast radius block (reusing `IntentCard` and `BlastRadiusCard`) inside the brief area, followed by Review focus, as laid out in images/1.png.
  Verify: unit — card test with all data → headings in order: brief header, Intent, Risk areas, Blast radius, Review focus.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:168
- AC-60 [Ubiquitous] (US-3, US-7): Inside the PR Brief, the Intent block shall not render the intent's own label-only risk chips. The brief's Risk areas take their place (Q-2).
  Verify: unit — brief card with an intent that has `risk_areas` → the intent chip labels are absent and the brief Risk areas rows are present.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.test.tsx:108, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:168
- AC-37 [Event] (US-1): WHEN a generation succeeds, the card shall replace the empty or old content with the new brief without a page reload.
  Verify: unit — mutation resolves → query data set, summary rendered.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:132

### Card: Risk areas (US-3)
- AC-38 [Ubiquitous] (US-3): Each Risk areas row shall show the risk title, a kind icon, and the file as `path` or `path:line`.
  Verify: unit — fixture risk with line → text `src/middleware/ratelimit.ts:12`; without line → path only.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:198
- AC-39 [Ubiquitous] (US-3): Each risk row shall convey severity with a text label or accessible name, not by colour alone.
  Verify: unit — the row exposes "high severity" (visible or `aria-label`).
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:198
- AC-40 [Event] (US-3): WHEN the user activates a risk row's expand control, the row shall reveal the risk explanation and set `aria-expanded="true"`.
  Verify: unit — click chevron → explanation visible, `aria-expanded` true.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:198
- AC-41 [Event] (US-3): WHEN the user activates a risk row's file reference, the PR page shall navigate to that file on Files changed, as in AC-45.
  Verify: unit — click → `?tab=diff&file=<path>` set.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:214
- AC-42 [Event] (US-3): WHEN the brief has no risk areas, the Risk areas block shall show the existing `noRisks` message (`client/messages/en/brief.json`).
  Verify: unit — empty list → message text.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:247

### Card: Review focus (US-4)
- AC-43 [Ubiquitous] (US-4): The Review focus block shall show a count badge and one row per item, formatted `path:line — reason` (or `path — reason` with no line), in stored order.
  Verify: unit — 4 items → badge "4", rows in order.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:237
- AC-44 [Event] (US-4): WHEN the brief has no review focus items, the Review focus block shall show a "No focus points" message instead of the list.
  Verify: unit — empty list → message.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:247
- AC-45 [Event] (US-4): WHEN the user activates a Review focus item, the PR page shall set `tab=diff` and `file=<path>` (plus `line=<n>` when present) in the URL and show the Files changed tab.
  Verify: unit — click → `useSetSearchParam` / router called with those params; the diff tab renders.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:214
- AC-46 [Ubiquitous] (US-4): Each Review focus item shall be a keyboard-focusable link or button whose accessible name includes the file path and line.
  Verify: unit — `getByRole("link", { name: /src\/config.ts:12/ })`; Tab reaches it.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:214

### Files changed deep link (US-4)
- AC-47 [Event] (US-4): WHEN Files changed opens with `file=<path>` matching a changed file, the tab shall expand that file's smart-order group and file card, scroll the card into view and move keyboard focus to the card header.
  Verify: unit — DiffTab with `?file=src/config.ts` and the boilerplate group collapsed → group open, card expanded, `scrollIntoView` called, header focused; e2e — open `/repos/<id>/pulls/482?tab=diff&file=<seeded path>` → that card is expanded and in the viewport.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:203, client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.test.ts:216, client/src/components/diff-viewer/FileCard/FileCard.test.tsx:58 (unit only; e2e half is an accepted follow-up, flow 13 not written)
- AC-48 [Event] (US-4): WHEN Files changed opens with `file=<path>` in original order (`order=original`), the tab shall expand and scroll to that file card the same way.
  Verify: unit — `?order=original&file=…` → card expanded, `scrollIntoView` called.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:233
- AC-49 [Unwanted] (US-4): IF `file=<path>` matches no file of the PR, THEN Files changed shall render normally and show a dismissible "File no longer in this PR" notice.
  Verify: unit — `?file=src/ghost.ts` → notice shown, no error boundary, the list still renders.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:247, client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.test.ts:216
- AC-50 [Event] (US-4): WHEN the user switches tabs away from Files changed, the PR page shall remove the `file` and `line` params, so returning to the tab does not scroll again.
  Verify: unit — switch to Overview → URL has no `file` param.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/helpers.test.ts:48 (`tabUpdates`)
- AC-51 [Ubiquitous] (US-4): The `file` param shall only be compared to the PR's own changed-file paths and shall never be used to build a request URL or a DOM selector.
  Verify: unit — `?file=` containing `"]` and `../` → no exception, the notice from AC-49 is shown.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:247, client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.test.ts:216
- AC-59 [Event] (US-4): WHEN Files changed opens with `file=<path>` and `line=<n>`, and line `n` is inside a rendered hunk of that file, the tab shall highlight that line row and set `aria-current="location"` on it. A line outside the rendered hunks shall get no highlight and no extra hunk expansion (Q-1).
  Verify: unit — `?file=src/config.ts&line=12` with line 12 rendered → that row has the highlight class and `aria-current`; `line=999` → no row highlighted, card still expanded.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:240, client/src/components/diff-viewer/FileCard/FileCard.test.tsx:74

### Reload, staleness and refresh (US-5, US-6)
- AC-52 [Event] (US-5): WHEN the user reloads a PR page whose brief is stored, the card shall render the stored brief from `GET /pulls/:id/brief` without sending a generate request.
  Verify: unit — hook returns data → no mutation call; it — GET after POST returns the same record.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:168, server/test/brief.it.test.ts:98
- AC-53 [State] (US-5): WHILE the stored brief has `stale: true`, the card shall show an "Outdated: new commits since this brief was generated" notice next to the refresh control.
  Verify: unit — stale fixture → notice text present; non-stale → absent.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:254
- AC-54 [Event] (US-6): WHEN the user clicks the brief refresh button, the card shall send `POST /pulls/:id/brief/generate` and keep showing the current brief, dimmed, until the response arrives.
  Verify: unit — click refresh → mutation called; old summary still in the document while pending.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:267
- AC-55 [Unwanted] (US-6): IF a regeneration returns `status: "failed"` while a brief is shown, THEN the card shall keep the previous brief and show an inline error with a "Try again" action.
  Verify: unit — failed response with old content → old summary plus error and "Try again" button.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:293
- AC-56 [Unwanted] (US-1): IF the first generation fails, THEN the card shall show the error reason and a "Try again" button in place of "Generate brief".
  Verify: unit — failed mutation with no data → error text plus button named "Try again" (distinct from "Refresh brief", following `client/insights.md` on the IntentCard failed state).
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:143
- AC-57 [Unwanted] (US-5): IF the brief GET fails with a status other than 404, THEN the card shall show a load error with a retry action and shall not retry automatically.
  Verify: unit — 500 → retry button; the hook is configured with `retry: false`.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:153
- AC-58 [Event] (US-2): WHEN a review run for the PR settles, the client shall refetch the latest-review data shown in the brief header, but shall not regenerate the brief.
  Verify: unit — `useInvalidatePrRuns` (`client/src/lib/hooks/reviews.ts:53-70`) invalidates reviews; the generate mutation is not called.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:302

## Edge cases
- EC-1: A PR with 0 changed files (detail not fetched yet, so `pr_files` is empty) → AC-20 (empty lists) plus AC-7 (stats section shows 0). The Overview loads the PR detail first (source: SPEC-00 EC-1).
- EC-2: A PR whose files are all boilerplate (lockfiles only) → AC-7 sends roles. The model may return no risks → AC-42, AC-44.
- EC-3: A very long PR description → AC-7 cap of 4,000 characters (source: `server/src/modules/intent/constants.ts:8`).
- EC-4: A binary or renamed file with no hunks has no changed-line ranges, so any line cited for it is removed → AC-16.
- EC-5: A file cited in the brief is removed by a later commit → AC-53 (stale notice) and AC-49 (deep-link notice).
- EC-6: The blast caller list is capped and the facade can report `degraded: false` on a partial index → AC-7 sends `truncated` with the counts, so the model sees partial data as partial (source: insights: server/insights.md#Blast radius: the caller cap is global and the facade doesn't flag a partial index).
- EC-7: Two browser tabs click Generate at once → AC-13 (409, one LLM call).
- EC-8: A review completes while the Overview is open → AC-58.
- EC-9: The attached specs exceed the project-context budget → AC-11 truncation in path order.
- EC-10: A failed intent row exists from an earlier refresh. A failed row never counts as a cache hit (source: insights: server/insights.md#intent cache hash…) → AC-12 re-derives, AC-22 degrades.
- EC-11: Model output contains markup or prompt-like text in reasons or titles → NFR-3 (rendered as text).
- EC-12: A path contains characters that are special in URLs (`#`, `?`, spaces) → AC-45 encodes the param, AC-51 compares the decoded value.
- EC-13: The PR is closed or merged after generation → the brief stays readable; NG-2 means it never regenerates on its own.

## Non-functional
- NFR-1 [performance]: `GET /pulls/:id/brief` shall respond in ≤ 200 ms p95 on a developer laptop, because it reads one row and makes no LLM or GitHub call.
  Verify: it — timed GET in `brief.it.test.ts` (soft assertion, logged).
  Verified by: server/test/brief.it.test.ts:193
- NFR-2 [LLM token cost]: The assembled brief prompt, excluding specs, shall be at most 12,000 tokens (counted with the server tokenizer). Per-file rows beyond the first 300 files shall be summarised as a count.
  Verify: unit — a 1,000-file fixture → prompt token count ≤ 12,000 plus the specs budget; the "N more files" line is present.
  Verified by: server/test/brief-prompt.test.ts:70
- NFR-3 [security — OWASP A03 Injection / LLM01 prompt injection]: The PR title and description, intent text, spec documents, file paths, symbol and endpoint names shall each be wrapped with `wrapUntrusted`, and the system message shall include `INJECTION_GUARD` (`server/src/platform/prompt.ts`). Model output (summary, titles, explanations, reasons) shall be rendered as plain React text, never as HTML or Markdown.
  Verify: unit — prompt test asserts that `INJECTION_GUARD` and the untrusted delimiters are present; card test with `<img src=x onerror=…>` in a reason → rendered literally, no `img` element.
  Verified by: server/test/brief-prompt.test.ts:50, client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/BriefCard.test.tsx:237
- NFR-4 [security — OWASP A01 / A05]: The brief routes shall reach PRs only through the existing workspace-scoped PR lookup, and the generate route shall be rate-limited (AC-14).
  Verify: it — PR id from another workspace → 404.
  Verified by: server/test/brief.it.test.ts:153
- NFR-5 [security — secrets]: No secret value (API key, `GITHUB_TOKEN`, or text matching the provider key format) shall appear in the brief response, the stored row or the logs.
  Verify: unit — AC-26 fixture, plus a log capture that contains no key.
  Verified by: server/test/brief-service.test.ts:202
- NFR-6 [a11y — WCAG 2.2 AA]: Every control in the brief (Generate, refresh, risk expand, risk file link, focus items) shall be reachable by keyboard in visual order, have an accessible name, and show a visible focus ring. Severity and stale state shall have text cues. The deep-link scroll shall respect `prefers-reduced-motion` (no smooth scroll).
  Verify: unit — role queries for each control; tab order matches DOM order; with a reduced-motion mock, `scrollIntoView` is called without `behavior: "smooth"`.
- NFR-7 [observability]: Each generation shall log one info line with the PR id, model, tokens in → out, cost, and the number of items dropped by grounding. A failure shall log the error class without prompt content.
  Verify: unit — logger spy shows the fields; the failure path does not contain prompt text.
  Verified by: server/test/brief-service.test.ts:97, server/test/brief-service.test.ts:180
- NFR-8 [reliability]: Generation shall time out after 60 s and be reported as `status: "failed"` with a timeout reason (AC-25).
  Verify: unit — fake timers plus a hanging mock → failed after 60 s.
  Verified by: server/test/brief-service.test.ts:215

## Inputs (provenance)
| Input | Source tag | Notes |
|-------|-----------|-------|
| PR title, body, head SHA, additions/deletions/files count | [deterministic: `pull_requests` table] | body is GitHub text, untrusted |
| per-file path, additions, deletions | [deterministic: `pr_files` table] | |
| per-file changed-line ranges | [deterministic: hunk headers of `pr_files.patch`] | ranges only, no patch body (AC-8) |
| file role (core/tests/wiring/docs/boilerplate) | [reused: Smart Diff `classifyPath`] | |
| intent sentence, in/out of scope | [llm: review_intent] via `ensureIntent` | untrusted |
| blast summary, counts, endpoints, crons | [reused: L04 blast-radius] | names from repo, untrusted |
| attached spec documents | [reused: SPEC-01 Project Context] | repo files, untrusted |
| summary, risk areas, review focus | [llm: risk_brief] | untrusted; grounded (AC-15–AC-20) |
| verdict, findings, blockers, score | [reused: latest review, `GET /pulls/:id/reviews`] | not generated by the brief |
| generate / refresh click | [user: PR Brief card] | |
| `file`, `line` URL params | [user: URL / focus-item click] | validated against PR files (AC-51) |

## Untrusted inputs
- PR title and description (GitHub, any author): could contain prompt injection → wrapped with `wrapUntrusted` under `INJECTION_GUARD` (NFR-3); capped (AC-7).
- Spec documents and repo-derived names (paths, symbols, endpoints, crons): repository content → wrapped as data (NFR-3), within budget (AC-11).
- Intent text: LLM output from an earlier call → wrapped as data (NFR-3).
- Brief model output: could cite non-existent files or lines, or carry markup → grounding gate (AC-15, AC-16), length clamps (AC-17–AC-19), Zod `BriefDerivation` validation with repair (AC-25), plain-text rendering (NFR-3).
- `file` / `line` URL params: user-controlled → compared only to the PR's own paths, never used as a selector or URL (AC-51).

## Module interactions
| Module | Interaction | Contract / surface | Change? |
|--------|-------------|--------------------|---------|
| server | new `brief` module (routes, service, repository) registered in `server/src/modules/index.ts` | `GET /pulls/:id/brief`, `POST /pulls/:id/brief/generate` | new |
| server (db) | `pr_brief` gains columns for status, error, model, tokens, cost, head SHA and generation time, through a migration (`server/src/db/schema/reviews.ts:76`) | `pr_brief` table | changed |
| server (intent) | brief calls `ensureIntent` / reads `pr_intent` | `ensureIntent` | read-only |
| server (blast-radius, smart-diff) | brief reads the blast result and file roles | `repoIntel.getBlastRadius`, `classifyPath` | read-only |
| server (context) | brief resolves the repo-level union of attached docs within budget | Project Context resolution (SPEC-01) | changed (repo-level variant, no agent) |
| server (settings) | resolves the model | `resolveFeatureModel(…, 'risk_brief')` | read-only |
| @devdigest/shared | new response and LLM output schemas; `PrBrief` composition revised (history removed; risk areas, review focus and summary added) | `PrBriefRecord`, `BriefDerivation`, `BriefRiskArea`, `BriefFocusItem` in `contracts/brief.ts` (both vendored copies) | new / changed |
| client (hooks) | brief query and generate mutation; `pullKeys.brief` | `usePrBrief`, `useGenerateBrief` in `client/src/lib/hooks/brief.ts` | new |
| client (Overview) | PR Brief card wrapping `IntentCard`, `BlastRadiusCard`, header via `VerdictBanner`/`CircularScore` | `OverviewTab` | changed |
| client (Files changed) | `file`/`line` deep-link params; programmatic expand of group and card; scroll and focus | `DiffTab`, `SmartDiffGroups`, `FileCard`, `DiffViewer` | changed |
| client (i18n) | new strings (generate, generating, outdated, focus, not-in-PR notice) | `client/messages/en/brief.json` | changed |
| reviewer-core | none (prompt built by hand with `wrapUntrusted` + `INJECTION_GUARD`, per `server/insights.md` on non-review LLM calls) | — | read-only |
| mcp | none | — | none (NG-6) |
| e2e | new flow for the empty brief state and the `?file=` deep link on seeded PR #482 | `e2e/specs/*.flow.json` | new flow |

## Traceability
| US | AC / NFR | EC | Verify (level) | Design ref |
|----|----------|----|----------------|------------|
| US-1 | AC-2, AC-6, AC-7, AC-8, AC-9, AC-11, AC-12, AC-24, AC-25, AC-26, AC-28, AC-29, AC-30, AC-31, AC-32, AC-37, AC-56, NFR-2, NFR-3, NFR-5, NFR-7, NFR-8 | EC-1, EC-3, EC-9, EC-10 | unit, it, e2e | images/1.png (empty state not in design, D-3) |
| US-2 | AC-10, AC-19, AC-33, AC-34, AC-35, AC-58 | EC-8 | unit, it | images/3.png: header, score ring, cost |
| US-3 | AC-15, AC-16, AC-17, AC-20, AC-38, AC-60, AC-39, AC-40, AC-41, AC-42, NFR-6 | EC-2, EC-4, EC-11 | unit | images/4.png: Risk areas |
| US-4 | AC-15, AC-16, AC-18, AC-20, AC-43, AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-59, NFR-6 | EC-4, EC-5, EC-12 | unit, e2e | images/4.png: Review focus; images/2.png, images/5.png: Files changed |
| US-5 | AC-1, AC-3, AC-4, AC-5, AC-52, AC-53, AC-57, NFR-1, NFR-4 | EC-5, EC-13 | unit, it | — (stale notice not in design, D-4) |
| US-6 | AC-13, AC-14, AC-27, AC-32, AC-54, AC-55 | EC-7 | unit, it | images/1.png: refresh icon |
| US-7 | AC-21, AC-22, AC-23, AC-36, AC-60 | EC-6 | unit | images/1.png: Intent, Blast radius |

## Design review
| # | Screen / element | Finding | Kind | Decision |
|---|------------------|---------|------|----------|
| D-1 | images/1, 3: header "Request changes · 6 findings · 2 blockers · 61" | A single LLM call that doesn't read code can't produce findings or a score | consistency | Accepted → AC-34, AC-35 (from latest review; NG-5) |
| D-2 | images/1, 3: "$0.014 8.2K→1.3K" | Existing `formatTokens` gives lowercase `12k→1.5k` (`…/RunTraceDrawer/helpers.ts:26`), which doesn't match the design | consistency | Accepted → AC-33 |
| D-3 | images/1: whole card | No "Generate brief" empty state is designed | missing state | Accepted → AC-29 |
| D-4 | images/1: whole card | No loading, generating, failed or outdated states are designed | missing state | Accepted → AC-30, AC-32, AC-53, AC-55, AC-56, AC-57 |
| D-5 | images/1, 4: Risk areas inside the Intent block | The intent already has label-only risk chips (`IntentRiskArea`, `brief.ts:20-24`); showing both would duplicate them | consistency | Accepted → AC-60 (Q-2 resolved: replace inside the brief) |
| D-6 | images/4: Risk row chevron | Expand behaviour isn't specified | interaction | Accepted → AC-40 |
| D-7 | images/4: risk file `ratelimit.ts:12-18` (a range) | The design shows line ranges; the contract stores one line | edge case | Accepted → AC-17 (one line; the range is a later improvement) |
| D-8 | images/1: Review focus rows | Rows look like plain text; their clickability isn't visible | a11y / UX improvement | Accepted → AC-46, NFR-6 (rendered as links) |
| D-9 | images/2, 5: Files changed | Groups and cards start collapsed (`SmartDiffGroups.tsx:31`), so a deep link would land on a hidden file | edge case | Accepted → AC-47, AC-48 |
| D-10 | images/2: Smart / Original order toggle | The deep link must work in both orders | interaction | Accepted → AC-48 |
| D-11 | images/1: "Prior PRs touching these files" | No data source | missing data | Rejected: NG-4 |
| D-12 | images/1: Blast radius Tree/Graph | Unchanged from SPEC-00 | consistency | Accepted → AC-36 (reused as is) |
| D-13 | images/5: expanded finding on a file | Findings come from review runs, not from the brief | consistency | Rejected: out of scope (existing feature) |
| D-14 | Card | Severity shown by colour (red/orange icons) | a11y | Accepted → AC-39, NFR-6 |
| D-15 | Focus item click | Should the exact line also be scrolled to and highlighted? | UX improvement | Accepted → AC-59 (Q-1 resolved: option a) |

## [NEEDS CLARIFICATION]
None. Resolved by the user on 2026-12-06:
- ~~Q-1~~ resolved: option a). Scroll to the file card (AC-47), and highlight the line only when it is inside a rendered hunk → AC-59.
- ~~Q-2~~ resolved: option a). The brief's Risk areas replace the intent's label-only risk chips inside the brief; the standalone `IntentCard` is unchanged elsewhere → AC-60.
