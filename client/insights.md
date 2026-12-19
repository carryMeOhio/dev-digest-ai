# Client insights

Non-obvious findings from working on `@devdigest/web`. Appended by the `engineering-insights` skill. Read on task start; append on task end. See [`.claude/skills/engineering-insights/rubrics.md`](../.claude/skills/engineering-insights/rubrics.md) for what goes in each section.

## What Works

## What Doesn't Work

### Window-level finding shortcuts fire behind modals
**Date:** 2026-11-22
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:58`

FindingsPanel's j/k/a/d keyboard handler is attached to `window`, so it keeps firing while any modal is open — pressing `a`/`d` would silently accept/dismiss the focused finding behind the dialog. Any modal opened from the panel must gate the handler on its open state (early-return).

### A scaffolded i18n namespace's prefix doesn't mean what it looks like
**Date:** 2026-11-27
**Evidence:** `client/messages/en/conventions.json` (card.acceptAsSkill)

`conventions.json` had `card.acceptAsSkill: "Accept as Skill"` pre-written under the `"card"` object, but it is the PAGE-HEADER button that turns every accepted candidate into one skill — not a per-card action. The per-card accept button needed its own new key (`card.accept`) because none existed. Don't infer a key's scope from its JSON nesting when auditing a scaffolded i18n file; check the feature spec/screenshot for what each string is actually for.

## Codebase Patterns

### PR-list grid: GRID string + COLUMN_KEYS array must update in lockstep
**Date:** 2026-11-22
**Evidence:** `client/src/app/repos/[repoId]/pulls/constants.ts:28`

Adding or removing a column in the PR list requires editing two things in the same order: the `GRID` CSS template (`1fr 132px 92px 60px …`) and the `COLUMN_KEYS` array that feeds the header row's i18n lookup. They are not derived from a single source; a mismatch silently misaligns headers and cells. Also add a matching `list.columns.<key>` entry to every `messages/<locale>/prReview.json`.

### Kit Modal: no Escape handling, header X is labelled "Close"
**Date:** 2026-11-22
**Evidence:** `client/src/vendor/ui/kit/Modal.tsx:58`

`Modal` from `@devdigest/ui` only closes via backdrop click or the header IconBtn — add a local `keydown` Escape listener in the consumer. The header button's accessible name is "Close", so a footer "Close" button makes `getByRole("button", { name: "Close" })` ambiguous in tests; use `getAllByRole` or scope with `within(...)`.

### PR-list popovers must portal: the table card clips overflow
**Date:** 2026-11-22
**Evidence:** `client/src/app/repos/[repoId]/pulls/styles.ts` (tableCard)

`tableCard` has `overflow: hidden`, so an absolutely-positioned popover inside a row is cut off. Render it with `createPortal` to `document.body`, `position: fixed` from the trigger's rect, and cap `maxHeight` to the space on the chosen side (`placePopover` in `_components/FindingsCell/helpers.ts`).

### Mutations that touch findings/reviews must also invalidate ["pulls"]
**Date:** 2026-11-22
**Evidence:** `client/src/lib/hooks/reviews.ts` (useFindingAction)

The PR list's score + FINDINGS counts are derived server-side from reviews and non-dismissed findings. Dismissing a finding or deleting a run/review must invalidate the `["pulls"]` prefix, not just `["reviews", prId]`, or the list shows stale counts until an unrelated refetch.

### Kit Checkbox is a button with role="checkbox"; FormField labels aren't associated
**Date:** 2026-11-26
**Evidence:** `client/src/vendor/ui/kit/Checkbox.tsx:26`

`Checkbox` renders `<button role="checkbox">`, so `querySelector('input[type=checkbox]')` finds nothing. Pass the row's name via `label` to give it an accessible name, then query `getByRole("checkbox", { name })`. `FormField` renders its label as a plain div with no `htmlFor`, so inputs inside it have no accessible name — query the element directly.

### Kit Modal leaves body padding and footer layout to the caller
**Date:** 2026-11-27
**Evidence:** `client/src/vendor/ui/kit/Modal.tsx:60`

The body wrapper is `{ flex: 1, overflow: "auto" }` with no padding, so form fields sit flush against the modal border. The footer is padded but not a flex container, so two buttons render touching. Every modal must wrap its children in `{ padding: 24 }` and its footer buttons in `{ display: "flex", gap: 10, justifyContent: "flex-end" }` — copy `CreateAgentModal/styles.ts` rather than assuming the kit does it.

### Client test wrapper: copy AgentCard.test.tsx; @/test/helpers doesn't exist
**Date:** 2026-11-29
**Evidence:** `client/CLAUDE.md:68`, `client/src/app/agents/_components/AgentCard/AgentCard.test.tsx:1`

`client/CLAUDE.md` shows `import { QueryClientWrapper } from '@/test/helpers'`, but `client/src/test/` only holds `setup.ts` and `smoke.test.tsx`, so that import fails. Build the `QueryClientProvider` + `NextIntlClientProvider` wrapper inline as `AgentCard.test.tsx` does (or add a real helper and fix the CLAUDE.md snippet in the same change).

### Kit Toggle has no accessible name; keep sibling button names distinct
**Date:** 2026-11-29
**Evidence:** `client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx:72`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx:116`

`Toggle` takes no `aria-label`, so wrap it in a `<label>` with the title text to give it a name. On IntentCard, the failed-state button reads "Try again" rather than "Refresh" so `getByRole("button", { name })` doesn't clash with the header icon button "Refresh intent".

### OverviewTab grid uses auto-fill so a lone card stays half width
**Date:** 2026-11-29
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/styles.ts:8`

`repeat(auto-fill, minmax(min(100%, 420px), 1fr))` collapses to one column on narrow screens and reserves the right slot for the future Blast Radius card. `auto-fit` would stretch the single Intent card to full width.

### Kit ErrorState hardcodes "Retry"
**Date:** 2026-12-19
**Evidence:** `client/src/vendor/ui/primitives/ErrorState.tsx:5`, `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/_components/ExportWizard/ExportWizard.tsx:110`

The vendored `ErrorState` label is fixed to "Retry". When a spec requires other wording (SPEC-05 says "Try again"), render a local button with the i18n string instead of editing the kit.

## Tool & Library Notes

### Number.toPrecision(n) switches to scientific notation below ~1e-6
**Date:** 2026-11-22
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/helpers.ts`

`(1.23e-7).toPrecision(3)` returns `"1.23e-7"`, which is unfit for a user-facing badge. Guard numeric formatters by testing `/e/i` on the output and falling back to `toFixed(n).replace(/0+$/, "")` for the ultra-tiny branch. `parseFloat(toPrecision(3)).toString()` is also useful to strip trailing zeros (`"0.0120" → "0.012"`).

### jsdom has no Blob.prototype.arrayBuffer
**Date:** 2026-11-26
**Evidence:** `client/src/test/setup.ts:11`

jsdom 25 implements Blob/File but not `arrayBuffer()`, so any file-upload flow reading an uploaded file silently never calls its handler under test. Polyfilled via FileReader in the shared setup. Also note `getByDisplayValue` normalizes whitespace and so cannot match a multi-line textarea — assert on `element.value`.

### @testing-library/user-event is not installed
**Date:** 2026-11-29
**Evidence:** `client/package.json:28`

Only `@testing-library/react` and `jest-dom` are dependencies, so `import userEvent from '@testing-library/user-event'` fails to resolve. Existing tests use `fireEvent`; adding user-event is a dependency change that needs explicit approval (the implementer and test-writer guards block `pnpm add`).

### pnpm.overrides: lockfile must be regenerated with pnpm 10; local pnpm 12 ignores them
**Date:** 2026-12-02
**Evidence:** `client/package.json:40`, `.github/workflows/client.yml:35`

- Editing `pnpm.overrides` without regenerating the lockfile fails CI's `--frozen-lockfile` with `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`. Regenerate with CI's major: `npx pnpm@10 install --lockfile-only` (a plain pnpm 10 install aborts with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` over a pnpm-12 `node_modules`).
- pnpm 12 no longer reads the `pnpm` field in `package.json`, so `pnpm test`/`typecheck` and `./scripts/e2e.sh` (web start) fail locally with `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN`. Workaround: run `npx vitest run`/`npx tsc --noEmit` directly, or put a `pnpm` → `npx -y pnpm@10` shim first on `PATH`. Durable fix (not done): move overrides to `pnpm-workspace.yaml`.

> **Superseded 2026-12-02:** The overrides now live in `client/pnpm-workspace.yaml` and the `pnpm` field is gone from `package.json`. `pnpm install --frozen-lockfile --lockfile-only` passes unchanged on both pnpm 10 (CI) and pnpm 12, so `pnpm test`/`typecheck` and `./scripts/e2e.sh` run locally without the shim. When changing overrides, edit the yaml and regenerate the lockfile with pnpm 10.

### Mermaid labels from repo data: entity-escape with `#` first, generate node ids
**Date:** 2026-12-02
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/helpers.ts:5`, `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/helpers.ts:18`

Symbol names, file paths and endpoint strings are untrusted and `MermaidDiagram` injects the SVG with `innerHTML`. Quote every label and escape with mermaid entity codes (`#quot; #lt; #gt; #96; #124; #35;`), doing `#` first because every code starts with `#`; turn newlines into spaces; cap the length before escaping so an entity is never cut in half; use generated ids (`n0`, `n1`), never text-derived ones. `mermaid-parse.test.ts` pins that hostile labels still pass `mermaid.parse` on 11.17.2.

### `pnpm test -- <file>` runs the whole suite; the kit has no checkbox menu or arrow-key tabs
**Date:** 2026-12-19
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown/RunReviewDropdown.tsx`, `client/src/app/multi-agent/[multiRunId]/_components/TabsView/TabsView.tsx`

- `pnpm test -- <file>` does not narrow the run in `client/` (about 3.5 minutes for every file). Use `pnpm exec vitest run <pattern>` for one file.
- The kit `Dropdown` items are click-to-act, so a checkbox picker needs its own popover (see `RunReviewDropdown`).
- The kit `Tabs` has no arrow-key support; `TabsView` keeps a local roving `tabIndex` and moves it on ArrowLeft/ArrowRight.

## Recurring Errors & Fixes

## Session Notes

### 2026-11-22 — Run Cost Badge: one util + one component reused across 3 screens
**Date:** 2026-11-22
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunCostBadge/RunCostBadge.tsx`

Feature added COST to the PR list column, the RunHistory timeline row, and the TraceBody Stats section. (Superseded 2026-11-25: `RunCostBadge` moved to `pulls/_components/` and `formatCost` to `lib/format.ts` — a parent route must not import a child route's private `_components`.) Spec rules in `formatCost`: null / undefined / exactly 0 → em-dash `—`; otherwise 3 sig figs (`$0.012`, `$1.23`); never `$0.00`.

### 2026-11-22 — Per-run severity counters + filter + modal
**Date:** 2026-11-22
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx`

SeverityCounters (pill = filter button + sibling ⓘ button) and SeverityFindingsModal live next to FindingsPanel, which owns the single-select `severity` + `detailsFor` state per run. Counts come from all findings (`countBySeverity`) so they stay fixed when hide-low is on; only `visibleFindings(findings, hideLow, severity)` drives the list. Shared fixtures: `FindingsPanel/fixtures.test-data.ts` (name avoids the `*.test.ts` glob).

### 2026-11-25 — UI architecture pass (react-architecture skill)
**Date:** 2026-11-25
**Evidence:** `client/src/lib/hooks/keys.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/`

- Every `page.tsx` is a thin entry that reads params and renders one `_components/<X>View`. Orchestration goes in a colocated hook (e.g. `usePrDetailData`), and pure derivations go in `helpers.ts` with tests.
- Query keys come only from `lib/hooks/keys.ts`. The factory arrays are byte-identical to the old literals (`["pulls", repoId]`, `["pr-runs", prId]`, …), so prefix invalidation such as `pullKeys.lists` (`["pulls"]`) still matches. Keep it that way when adding keys.
- `vi.mock` must use the same specifier style the component imports. After the barrel was removed, tests mock `@/lib/hooks/<domain>`, not `@/lib/hooks`.
- Code shared by sibling routes goes up to the nearest common route: `formatFindingLocation` lives in `pulls/helpers.ts` and `RunCostBadge` in `pulls/_components/`. It goes to `lib/` only when domain-agnostic, like `formatCost`.

### 2026-11-26 — Skills UI: /skills page, agent Skills tab, trace token strip
**Date:** 2026-11-26
**Evidence:** `client/src/app/skills/_components/SkillsListView/SkillsListView.tsx:1`

Import is two calls on purpose: `POST /skills/import/preview` parses and writes nothing, then a normal create saves it disabled. Reordering uses native HTML5 drag plus ArrowUp/Down buttons — the buttons are the keyboard path and the only thing testable under jsdom, where drag events don't fire. Two pre-existing i18n strings were factually wrong and were corrected: skills are not "delimiter-wrapped", and they are not "appended below" the system message (they go in the user message under `## Skills / rules`).

### 2026-11-27 — Conventions page: ConventionsView/ConventionCard/CreateConventionSkillModal
**Date:** 2026-11-27
**Evidence:** `client/src/app/repos/[repoId]/conventions/_components/ConventionCard/ConventionCard.tsx`

Followed the `pulls` list pattern (`useActiveRepo` + `useRepoNotFound` + `<RepoNotFound/>` guard) for the repo-scoped page. `PercentProgress` (`client/src/vendor/ui/primitives/ProgressBar.tsx`) already renders the "label … pct%" + bar-beneath layout the mockup wanted for the confidence meter — no new component needed. `githubBlobUrl(repoFullName, sha, path)` works fine with a repo's `default_branch` in the `sha` slot (it's just a git ref in the URL path, not literally a commit sha), so evidence-file links don't need a PR head sha.

## Open Questions
