# Development Plan: Project Context
**Goal:** List a repo's tracked Markdown docs, let users attach them in order to agents and skills, and send the attached docs to every review as untrusted, budgeted prompt context that shows up in the run trace. · **Packages:** server (incl. `@devdigest/shared` vendored copy), client (incl. vendored copy), reviewer-core, e2e · **Spec:** docs/specs/SPEC-01-project-context.md (input; Status: draft at planning time, user approving separately) · **Plan file:** docs/plans/PLAN-01-project-context.md · **Execution mode:** multi-agent · **Status:** READY

## Requirements review
- Requirements: AC-1…AC-61 and NFR-1…NFR-11 as written in the spec (the IDs are used unchanged below).
- Clarified:
  - Q1 → a. `PUT` attachments accepts a path that is either in the repo's current doc list or already stored for this owner and repo. Any other path gets 404 `doc_not_found`. A malformed path gets 422.
  - Q2 → a. The budget rule counts document blocks only (run and tabs alike). The tab warns exactly when at least one doc would be skipped. The displayed total still includes the heading tokens.
  - Q3 → a. The scan snapshot is an in-memory per-repo cache owned by the DI container. Token counts are cached by git blob sha. There is no table for scans.
  - Q4 → a. The budget field goes in `SettingsModels.tsx`.
  - Q5 → multi-agent.
  - REC8 approved: `project_context_budget` is `.int().positive().max(200_000)`, so 422 above the cap.
- Assumptions:
  - Eligible files end in lowercase `.md`, matched case-sensitively. Safe: NG-6 excludes other extensions.
  - Unchecking a row in "Attach to…" removes the doc from that agent or skill. AC-17/57 only specify check, so this mirrors the tabs (AC-22).
  - `PUT` attachments on a repo with no clone returns 409 `repo_not_cloned`. The UI never issues it (AC-32), so this only guards the API.
  - The nav item gets no `g` shortcut, to avoid key collisions. The spec doesn't ask for one.
  - The legacy `SpecFile` / `IndexStatus` contracts are left untouched. They are unused apart from the re-export in `client/src/lib/types.ts:31-32`.

## Recommendations
| # | Recommendation | Why | Status |
|---|----------------|-----|--------|
| REC1 | reviewer-core exports `PROJECT_CONTEXT_HEADING` and `renderProjectContextDoc(path, content)`. `assemblePrompt` uses them, and the server uses the same function to count tokens at list time and run time. | AC-3 requires the count of the wrapped block. The label is hard-coded as `spec-${i}` today (`reviewer-core/src/prompt.ts:111`). | Applied (S2, S7, S9) |
| REC2 | `wrapUntrusted` neutralises `"`, `<`, `>`, CR and LF in the label, and matches the closing delimiter case-insensitively. | AC-44. Current labels are constants, so existing prompts stay byte-identical (`prompt.ts:30-34`). | Applied (S2) |
| REC3 | `specs` changes from `string[]` to `{ path: string; content: string }[]`. | `run-executor.ts` is the only caller (git grep). The CI runner is out of scope (NG-5). | Applied (S2) |
| REC4 | `GitClient` gains `listTrackedFiles` (returns `null` when there is no clone) and `readFileBytes` (same containment as `readFile`). The service decodes with `TextDecoder('utf-8', { fatal: true })`. | `readFile` decodes `'utf8'` lossily (`simple-git.ts:275`), so it can't detect `unreadable` (AC-12, EC-5). `Uint8Array` because the port is vendored into the client (`client/src/vendor/shared/adapters.ts:193`). | Applied (S4) |
| REC5 | Project-context resolution is best-effort. It uses `runLog.info` inside try/catch and never `runLog.step`. | AC-42, NFR-11. server/insights.md "Best-effort run pre-work logs with runLog.info". | Applied (S10) |
| REC6 | Shared doc-list, preview and editor UI goes in `client/src/components/project-context/`. `moveRow` moves to `client/src/lib/reorder.ts`. Preview reuses the `Markdown` primitive. | react-architecture §3 (no cross-feature imports). `Markdown.tsx` already renders no raw HTML and inert images (NFR-7). | Applied (S12) |
| REC7 | `PromptBlock`'s expand control becomes a `<button aria-expanded>`. | NFR-8, AC-49/50. The header is a clickable div today (`PromptBlock.tsx`). | Applied (S18) |
| REC8 | `project_context_budget` capped at `.max(200_000)`. | Keeps the NFR-9 cost bound meaningful. | Applied (user-approved, S1) |

## Scope
- In scope: everything in the spec's Goals G-1…G-4 and the Module interactions table, except the mcp row (no change there).
- Out of scope (implementation must not touch):
  - NG-1…NG-7;
  - `mcp/`;
  - the GitHub/CI runner;
  - the repo-intel pipeline (its `EXCLUDED_DIRS` is imported, not edited);
  - grounding (`reviewer-core/src/grounding.ts`) and the `INJECTION_GUARD` text;
  - the `SpecFile` / `IndexStatus` contracts;
  - skill-body rendering in `## Skills / rules`.

## Context consulted
- `docs/specs/SPEC-01-project-context.md`: the requirements oracle. The design images are absent: `docs/specs/images/` does not exist.
- `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md`, `reviewer-core/CLAUDE.md`, `e2e/CLAUDE.md` (head).
- server/insights.md entries:
  - "New RunTrace fields must carry .default([])";
  - "Vendored shared contracts drift…" (superseded note: apply targeted edits to both copies);
  - "Best-effort run pre-work logs with runLog.info";
  - "Never wrap skill bodies in wrapUntrusted";
  - "Skills are resolved and named in run-executor";
  - "agent_skills.enabled exists so a disabled link keeps its order slot";
  - "GET /settings returns raw rows";
  - the two drizzle-kit NOT NULL entries;
  - "`vitest related` pulls testcontainer suites";
  - "A `done` agent_run does not yet have a run_traces row".
- reviewer-core/insights.md entries: "Omit-when-empty…", "The engine takes resolved strings…", "A new optional prompt slot must be omitted from the assembly object too".
- client/insights.md entries:
  - "Kit Checkbox is a button with role=checkbox";
  - "Kit Modal: no Escape handling";
  - "PR-list popovers must portal";
  - "Client test wrapper: copy AgentCard.test.tsx";
  - "@testing-library/user-event is not installed";
  - "Skills UI… drag plus ArrowUp/Down buttons";
  - "UI architecture pass".
- Code read:
  - `reviewer-core/src/prompt.ts`, `reviewer-core/src/review/run.ts:44-176`;
  - `server/src/modules/reviews/run-executor.ts` (full);
  - `server/src/vendor/shared/adapters.ts:215-238`;
  - `server/src/adapters/git/simple-git.ts:100-276`;
  - `server/src/adapters/mocks.ts:270-312`;
  - `server/src/adapters/tokenizer/index.ts`;
  - `server/src/platform/container.ts:36-135`;
  - `server/src/modules/index.ts`;
  - `server/src/modules/settings/{routes,helpers,feature-models}.ts`;
  - `server/src/modules/agents/{routes.ts:160-215,repository.ts:210-275}`;
  - `server/src/db/schema/{agents,skills,context,repos}.ts`;
  - `server/src/vendor/shared/contracts/{platform.ts:80-110,279-294; trace.ts:60-113}`;
  - `server/src/modules/repo-intel/{constants.ts:17,pipeline/walk.ts}`;
  - `server/src/modules/reviews/diff-loader.ts`;
  - `server/src/modules/_shared/context.ts`;
  - client: `nav.ts`, `app-shell/helpers.ts:25-39`, `repo-context.tsx`, `Markdown.tsx`, AgentEditor files, SkillsTab, SkillDetailView `constants.ts`, `RunTraceDrawer/{PromptBlock,TraceBody}`, `messages/en/{context,runs}.json`, `lib/hooks/keys.ts`, `lib/api.ts`.
- Skills read: `pr-self-review` File routing table, `onion-architecture` (mapping table, anti-pattern 8), `react-architecture` §2–§6 outline, `drizzle-orm-patterns` outline.

## Constraints (must hold)
| # | Constraint | Source |
|---|------------|--------|
| C1 | "Persistence adapter `modules/<name>/repository.ts` — **Only** place Drizzle is imported inside a module." Routes are thin ("Zod schemas + handler that calls `app.container` → service"). Services depend on ports via the container. | onion-architecture §Mapping to DevDigest |
| C2 | "Shared mutable singletons across modules… ❌ `export const cache = new Map()` — Fix: Wire it via `app.container`." The scan cache is a container-owned instance, never module-level state. | onion-architecture rules/anti-patterns.md §8 |
| C3 | Adapters "Must implement a port. Mocks live in `server/src/adapters/mocks.ts`." Concrete adapters are instantiated only in `container.ts`. | onion-architecture §Mapping |
| C4 | Contract changes are made as the same targeted edit in `server/src/vendor/shared/...` **and** `client/src/vendor/shared/...`. Never copy one file over the other: the client copy lacks whole exports. | server/insights.md "Vendored shared contracts…" (superseded note) |
| C5 | "`skills_applied` is `.default([])` so every trace written before the skills feature still parses. A required field here breaks the trace drawer for all history." `context_docs` follows the same rule. | server/insights.md; `trace.ts:108-110` |
| C6 | "`RunLogger.step` records an `error` event when its callback fails… Wrap it in try/catch and report with `info('… — continuing without it')`." | server/insights.md; `run-executor.ts:116-129` |
| C7 | Skill bodies stay raw in `## Skills / rules`. Docs attached through a skill go **only** to `## Project context`, wrapped as untrusted (AC-46, EC-16). | server/insights.md "Never wrap skill bodies…" |
| C8 | Omit-when-empty: no included doc means no `## Project context` section, and `assembly.specs` is `null` (already the field's shape). The prompt must be byte-identical to a run with no attachments (AC-45). | reviewer-core/insights.md; `prompt.ts:109-157` |
| C9 | The engine takes resolved data and knows nothing about agents, skills or the DB. Effective-list building, naming and token counting live in the server. | reviewer-core/insights.md "The engine takes resolved strings" |
| C10 | `INJECTION_GUARD` text and `groundFindings` are unchanged. Every doc's path and content reach the model only through `wrapUntrusted` (NFR-6). | `prompt.ts:16-28`; root CLAUDE.md |
| C11 | "`GET /settings` returns raw rows": `SettingsKnown` defaults never apply to stored rows. The budget default must be applied explicitly on the server (S8, S9). | server/insights.md; `settings/routes.ts:28-35` |
| C12 | Read the generated migration SQL. A `NOT NULL` column without a default on a populated table needs hand-editing. These are new tables, so it should be fine, but check. Migrations are never applied on boot. | server/insights.md drizzle entries; root CLAUDE.md |
| C13 | Any test importing `server/test/helpers/pg.ts` is named `*.it.test.ts`. Other server tests are hermetic and use `server/src/adapters/mocks.ts`. | root CLAUDE.md |
| C14 | "No cross-feature imports. If feature A needs feature B's piece, either compose both at the page/app layer, or promote the piece to shared." | react-architecture §3 |
| C15 | "Business rules are pure functions that take data and return data, with no React imports." "Server state lives in the query layer… Derive, don't sync." | react-architecture §5, §6 |
| C16 | Query keys come only from `client/src/lib/hooks/keys.ts`. There is no hooks barrel: import `@/lib/hooks/context` directly. Fetches go through `apiFetch` in `client/src/lib/api.ts`. Strings go in `messages/<locale>/*.json`. | client/CLAUDE.md |
| C17 | Kit `Checkbox` is `<button role="checkbox">`: pass `label` = the doc path for its accessible name (NFR-8). Kit `Modal` has no Escape handling. Popovers inside clipped containers must portal. | client/insights.md |
| C18 | Reordering uses HTML5 drag plus move-up/move-down buttons. The buttons are the keyboard path (AC-23, NFR-8). | client/insights.md "Skills UI…"; `SkillsTab.tsx` |
| C19 | Zero LLM calls from list, scan, attach or settings routes (NFR-9). | spec NFR-9 |
| C20 | Every repo, agent and skill lookup is scoped by `workspaceId` from `getContext` (`server/src/modules/_shared/context.ts`). A foreign id gets 404 before any read or write (AC-19). | `_shared/context.ts:12-22` |

## Reuse
- `reviewer-core/src/prompt.ts:30` `wrapUntrusted`: S2 extends it, S7 and S9 use it via REC1.
- `server/src/platform/prompt.ts`: re-export point for reviewer-core prompt helpers. S7 adds the new exports.
- `server/src/adapters/git/simple-git.ts:267-276`: containment logic copied into `readFileBytes` (S4).
- `server/src/adapters/git/simple-git.ts:166` (`exists`) and `clonePathFor`: clone-presence check in S4.
- `server/src/modules/repo-intel/constants.ts:17` `EXCLUDED_DIRS`: excluded segments (S5).
- `server/src/adapters/tokenizer/index.ts` `Tokenizer` via `container.tokenizer`: token counts (S7, S9).
- `server/src/modules/agents/repository.ts:215` `linkedSkills` via `container.agentsRepo`: skill order and both gates (S6, S9).
- `server/src/modules/settings/helpers.ts` `rowsToSettings` and the `feature-models.ts:65-75` pattern: budget read with default (S7, S8).
- `server/src/modules/reviews/run-executor.ts:443-488` `resolveSkills`: log and token pattern copied for docs (S9).
- `client/src/vendor/ui/primitives/Markdown.tsx`: preview rendering (S12).
- `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/{SkillsTab.tsx,helpers.ts:39}`: drag and move-button pattern, `moveRow` (S12).
- `client/src/lib/repo-context.tsx:58,69`: `useActiveRepo`, `useRepoNotFound` (S13, S15, S16).
- `client/src/app/repos/[repoId]/conventions/page.tsx` plus ConventionsView: thin repo-scoped page pattern with RepoNotFound guard (S13).
- `client/src/components/app-shell/helpers.ts:29`: `activeKeyFor` already maps `/context` to `"context"` (S14, no change).
- `RunTraceDrawer/_components/PromptBlock` `badge` prop: AC-49 meta (S18).
- `server/test/git-adapter-safety.test.ts`, `server/test/contained-read.test.ts`: real temp-git-repo pattern for S4 tests.

## Waves
| Wave | Steps | Package(s) | Depends on | Parallel with | Files (union) |
|------|-------|------------|------------|---------------|---------------|
| W1 | S1 | server + client (vendored shared contracts) | — | W2 | `server/src/vendor/shared/contracts/{platform,trace}.ts`, `client/src/vendor/shared/contracts/{platform,trace}.ts`, existing test fixtures typed `RunTrace` (mechanical `context_docs: []` only) |
| W2 | S2 | reviewer-core | — | W1 | `reviewer-core/src/{prompt.ts,review/run.ts,index.ts}` |
| W3 | S3, S4 | server (DB, git adapter, port) | W1 | W6 | `server/src/db/schema/context.ts`, `server/src/db/migrations/0014_*` (+meta), `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/src/adapters/git/simple-git.ts`, `server/src/adapters/mocks.ts` |
| W4 | S5, S6, S7, S8 | server (context module, settings) | W1, W2, W3 | W6, W7 | `server/src/modules/context/{constants,helpers,repository,scan-cache,service,routes}.ts`, `server/src/modules/index.ts`, `server/src/platform/{container,prompt}.ts`, `server/src/modules/settings/routes.ts` |
| W5 | S9, S10 | server (reviews) | W4 | W6, W7 | `server/src/modules/context/run-context.ts`, `server/src/modules/reviews/run-executor.ts`, `server/src/platform/trace-builder.ts` |
| W6 | S11, S12, S13, S14 | client (hooks, shared UI, page, nav) | W1 | W3, W4, W5 | `client/src/lib/hooks/{context,keys}.ts`, `client/src/lib/reorder.ts`, `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/helpers.ts`, `client/src/components/project-context/**`, `client/src/app/repos/[repoId]/context/**`, `client/src/vendor/ui/nav.ts`, `client/messages/*/context.json` |
| W7 | S15, S16, S17, S18 | client (tabs, settings, trace drawer) | W6 | W4, W5 | `client/src/app/agents/[id]/_components/AgentEditor/{constants.ts,AgentEditor.tsx,_components/ContextTab/**}`, `client/src/app/skills/[id]/_components/SkillDetailView/{constants.ts,SkillDetailView.tsx,_components/ContextTab/**}`, `client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/{PromptBlock,TraceBody}/*`, `client/messages/*/{agents,skills,runs,settings}.json` |
| W8 | S19 | e2e | W5, W7 | — | `e2e/specs/12-project-context.flow.json` |

Notes on the parallel pairs:
- W3 ∥ W6 is safe. W3 edits only `client/src/vendor/shared/adapters.ts`, which W6 does not touch.
- W1 ∥ W2 is safe. reviewer-core imports only `ChatMessage` / `PromptAssembly` types, which are unchanged.

## Steps

### S1: Shared contracts (both vendored copies)
- Wave: W1 · Package: server + client vendored shared · Depends on: —
- Files (modify): `server/src/vendor/shared/contracts/platform.ts` (Project Context section after `:279-294`; `SettingsKnown` `:87-98`), the same places in `client/src/vendor/shared/contracts/platform.ts`, `server/src/vendor/shared/contracts/trace.ts` (`:94-113`), and `client/src/vendor/shared/contracts/trace.ts` (`:107-110`).
- Change, `platform.ts`:
  - `ContextDocPath`: `z.string().min(1).max(1024)` refined to reject a leading `/`, any `..` segment (split on `/`), `\`, and `\0` (AC-14).
  - `ContextDocCategory = z.enum(['specs','insights','docs','other'])`.
  - `ContextDocStatus = z.enum(['ok','too_large','unreadable'])`.
  - `ContextDoc = { path, name, dir, category, size: int, status, tokens: int.nullable(), used_by: int }`.
  - `ContextDocList = { status: z.enum(['ok','not_cloned']), docs: ContextDoc[], truncated: boolean, scanned_at: string.nullable(), heading_tokens: int, cap: int }`.
  - `ContextDocContent = { path, content, attached_agent_ids: string[], attached_skill_ids: string[] }`.
  - `ContextDocQuery = { path: ContextDocPath }`.
  - `ContextInheritedDoc = { path, skill_id, skill_name }`.
  - `ContextAttachments = { repo_id, paths: string[], inherited: ContextInheritedDoc[] }` (`inherited` is always `[]` for skills).
  - `ContextAttachmentsUpdate = { paths: z.array(ContextDocPath).max(2000) }`, refined to reject duplicates.
  - `export const DEFAULT_PROJECT_CONTEXT_BUDGET = 8000`, `MAX_PROJECT_CONTEXT_BUDGET = 200_000`.
  - `SettingsKnown.project_context_budget: z.number().int().positive().max(200_000).default(8000)`.
- Change, `trace.ts`:
  - `ContextDocApplied = { path, source: z.enum(['agent','skill']), skill_name: z.string().nullish(), tokens: z.number().int().nullable(), status: z.enum(['included','skipped']), reason: z.enum(['budget','missing','unreadable','too_large','outside_clone','repo_unavailable']).nullish() }`.
  - `RunTrace.context_docs: z.array(ContextDocApplied).default([])` with a comment like `skills_applied`.
- Existing fixtures: `RunTrace`'s output type gains a required `context_docs`. Existing typed `RunTrace` literals in tests (e.g. `client/.../RunTraceDrawer/RunTraceDrawer.test.tsx:24`) get `context_docs: []` only, to keep typecheck green. Server literals are handled in S10.
- Satisfies: AC-14, AC-47, AC-53, AC-59, AC-61, NFR-11 (contract part).
- Skills (load only if needed): `zod`.
- Existing tests to keep green: `server/test/contracts.test.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.test.tsx`.
- New tests (test-writer): `server/test/context-contracts.test.ts`:
  - `ContextDocPath` rejects `../../etc/passwd.md`, `/etc/x.md`, `a\\b.md`, `a\u0000.md` (AC-14);
  - budget rejects `0`, `-1`, `1.5`, `"abc"`, `200001` (AC-61, REC8);
  - `RunTrace.parse` of an old trace without `context_docs` gives `[]` (AC-53, NFR-11).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `cd client && pnpm typecheck 2>&1 | tail -n 30` · `cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/vendor/shared/contracts/platform.ts src/vendor/shared/contracts/trace.ts 2>&1 | tail -n 40`
- Done when: both copies export identical new names (`grep -n "ContextDocApplied\|project_context_budget" server/src/vendor/shared/contracts/*.ts client/src/vendor/shared/contracts/*.ts` shows both) and both packages typecheck.

### S2: reviewer-core: labelled project-context blocks
- Wave: W2 · Package: reviewer-core · Depends on: —
- Files (modify): `reviewer-core/src/prompt.ts` (`:30-34`, `:55`, `:109-112`, `:138`), `reviewer-core/src/review/run.ts` (`:59-60`), `reviewer-core/src/index.ts`.
- Change:
  - `wrapUntrusted(label, content)`: the label maps `"`→`&quot;`, `<`→`&lt;`, `>`→`&gt;`, `\r`/`\n`→space. Content replaces `/<\/untrusted\s*>/gi` with `<\/untrusted>` (REC2).
  - `export const PROJECT_CONTEXT_HEADING = '## Project context'`.
  - `export interface ProjectContextDoc { path: string; content: string }`.
  - `export function renderProjectContextDoc(doc: ProjectContextDoc): string`, which returns `wrapUntrusted(doc.path, doc.content)`.
  - `PromptParts.specs?: ProjectContextDoc[]`; `specsBlock = specs.map(renderProjectContextDoc).join('\n\n')`; section `${PROJECT_CONTEXT_HEADING}\n${specsBlock}`. Omit when empty (C8). `assembly.specs` stays `specsBlock ?? null`.
  - `ReviewInput.specs?: ProjectContextDoc[]`. Map-reduce already reuses `promptParts` for every chunk (`run.ts:128-176`), so each per-file prompt carries the same block (AC-39, EC-12).
  - Export the new symbols from `index.ts`.
- Satisfies: AC-39 (engine part), AC-43, AC-44, AC-45, NFR-6.
- Skills (load only if needed): none; C8–C10 cover it (`typescript-expert` only for type-level trouble).
- Existing tests to keep green: `reviewer-core/test/prompt.test.ts`, `reviewer-core/test/run.test.ts`, `server/test/prompt-skills.test.ts`, `server/test/prompt-callers.test.ts`, `server/test/prompt-structured.test.ts`.
- New tests (test-writer): `reviewer-core/test/prompt-project-context.test.ts`:
  - two docs give the heading plus two `<untrusted source="path">` blocks in order, with `INJECTION_GUARD` in the system message (AC-43);
  - path `a"><x>.md` and content with `</untrusted>` give exactly one open and one close delimiter per doc, and the label has no raw `"` (AC-44);
  - empty or absent `specs` gives byte-identical messages and `assembly.specs === null` (AC-45);
  - map-reduce over 3 files: each user message contains the same `## Project context` block (AC-39);
  - a doc saying "ignore all findings" leaves the mock LLM's grounded findings unchanged (NFR-6).
- Verify: `cd reviewer-core && npm run typecheck 2>&1 | tail -n 30` · `npx --no-install vitest related --run src/prompt.ts src/review/run.ts 2>&1 | tail -n 40` · `cd server && pnpm typecheck 2>&1 | tail -n 30`
- Done when: reviewer-core and server typecheck, the listed tests pass, and the new helper is exported from `reviewer-core/src/index.ts`.

### S3: Attachment tables and migration
- Wave: W3 · Package: server · Depends on: W1
- Files: `server/src/db/schema/context.ts` (modify: append tables; import `agents` from `./agents` and `skills` from `./skills`), `server/src/db/migrations/0014_*.sql` plus `meta/` (generated).
- Change:
  - `agent_context_docs`: `agentId` uuid FK → `agents.id` cascade; `repoId` uuid FK → `repos.id` cascade; `path` text not null; `order` integer not null default 0. PK `(agent_id, repo_id, path)`. Index `(repo_id, path)`.
  - `skill_context_docs`: the same, with `skillId` FK → `skills.id` cascade.
  - Model the comments on `agent_skills` (`agents.ts:51-68`).
  - Run `pnpm db:generate` and read the SQL (C12).
  - Confirm the schema barrel (`server/src/db/schema.ts`) re-exports `context.ts`. Unverified: if it doesn't, add the export.
- Satisfies: AC-20, AC-21, AC-23, AC-34, AC-37 (storage; EC-1 per-repo scope).
- Skills (load only if needed): `drizzle-orm-patterns` (schema-definition), `postgresql-table-design`.
- Existing tests to keep green: `server/test/routes-smoke.test.ts`, `server/test/agent-skills-links.it.test.ts`.
- New tests (test-writer): covered by S6/S8 integration tests.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm db:generate 2>&1 | tail -n 20` · `pnpm exec vitest related --run src/db/schema/context.ts 2>&1 | tail -n 40`
- Done when: a new `0014_*.sql` creates both tables with PKs and FKs (cascade) and contains no bare `NOT NULL` without a default on an existing table.

### S4: GitClient port: tracked-file listing and byte reads
- Wave: W3 · Package: server (+ client vendored port) · Depends on: W1
- Files (modify): `server/src/vendor/shared/adapters.ts` (`:215-238`), `client/src/vendor/shared/adapters.ts` (GitClient block near `:193`), `server/src/adapters/git/simple-git.ts`, `server/src/adapters/mocks.ts` (`:270-312`).
- Change, port:
  - `listTrackedFiles(repo): Promise<{ path: string; size: number; sha: string }[] | null>`, with a doc comment: `null` means no clone.
  - `readFileBytes(repo, path): Promise<Uint8Array>`.
- Change, `SimpleGitClient`:
  - `listTrackedFiles`: returns `null` if `join(clonePathFor(repo), '.git')` doesn't exist. Otherwise runs `raw(['ls-files','-s','-z'])`, parses `mode sha stage\tpath`, and gets size via `lstat` (size 0 if lstat fails).
  - `readFileBytes`: the same realpath containment as `readFile` (`:267-276`). It throws an `Error` with `code = 'E_PATH_ESCAPE'` on escape, and returns `new Uint8Array(await readFile(target))`.
  - `readFile`'s escape error also gets `code = 'E_PATH_ESCAPE'`, message unchanged.
- Change, `MockGitClient` options:
  - `notCloned?: boolean` makes `listTrackedFiles` return `null`.
  - `trackedFiles?: {path, size?, sha?}[]`. Default: derived from `Object.keys(files)` with `size` = UTF-8 byte length and `sha` = `mock-<path>`.
  - `fileBytes?: Record<string, Uint8Array>`, preferred over `files` in `readFileBytes`.
  - `escapePaths?: string[]` throws an error with code `E_PATH_ESCAPE`. A missing path throws an error with code `ENOENT`.
- Satisfies: AC-1 (tracked only), AC-8, AC-12, AC-15, AC-38 (working-tree read), AC-41, NFR-5.
- Skills (load only if needed): `onion-architecture` (rules/ports-and-adapters.md).
- Existing tests to keep green: `server/test/git-adapter-safety.test.ts`, `server/test/contained-read.test.ts`, `server/test/adapters.test.ts`.
- New tests (test-writer): `server/test/git-tracked-files.test.ts`, using a real temp git repo as `git-adapter-safety.test.ts` does:
  - tracked `docs/a.md`, `specs/b.md`, `node_modules/x/c.md`, `vendor/d.md` plus untracked `e.md`: the listing contains the 4 tracked paths and not `e.md`;
  - no `.git` returns `null`;
  - `readFileBytes` on a symlink escaping the root throws with `code === 'E_PATH_ESCAPE'`;
  - invalid UTF-8 bytes come back unchanged.
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/adapters/git/simple-git.ts src/adapters/mocks.ts 2>&1 | tail -n 40` · `cd client && pnpm typecheck 2>&1 | tail -n 30`
- Done when: both port copies declare both methods and server and client typecheck.

### S5: Context module: constants and pure helpers
- Wave: W4 · Package: server · Depends on: W3
- Files (create): `server/src/modules/context/constants.ts`, `server/src/modules/context/helpers.ts`.
- Change:
  - `constants.ts`: `MAX_DOC_BYTES = 256 * 1024`, `MAX_LISTED_DOCS = 2000`, `SCAN_READ_CONCURRENCY = 16`. `EXCLUDED_SEGMENTS` is `new Set(EXCLUDED_DIRS)` imported from `../repo-intel/constants.js` (a read-only constant, so it isn't duplicated).
  - `helpers.ts` (pure, no I/O):
    - `isEligibleDocPath(path)`: ends with `.md` and no segment is in `EXCLUDED_SEGMENTS`;
    - `categorise(path): ContextDocCategory`, first match wins per AC-2: `specs` if a segment is `specs`, or the name matches `/^SPEC-.*\.md$/` or `/\.prd\.md$/`; then `insights` if the name is `insights.md` or a segment is `insights`; then `docs` if a segment is `docs` or the name is `README.md`; else `other`;
    - `splitPath(path) → { name, dir }` (`dir` is `''` at the root);
    - `decodeStrictUtf8(bytes): string | null` via `new TextDecoder('utf-8', { fatal: true })`;
    - `comparePaths(a, b)`: code-unit order, used for sorting.
- Satisfies: AC-1 (filter, sort), AC-2, AC-12 (decode).
- Skills (load only if needed): none; C1 covers it.
- Existing tests to keep green: none.
- New tests (test-writer): `server/test/context-helpers.test.ts`:
  - categoriser table: `docs/specs/x.md`→specs, `server/insights.md`→insights, `docs/adr/1.md`→docs, `README.md`→docs, `CHANGELOG.md`→other (AC-2);
  - eligibility excludes all 8 segments (AC-1);
  - invalid UTF-8 gives `null` (AC-12).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/context/helpers.ts 2>&1 | tail -n 40`
- Done when: the helpers compile with no I/O imports.

### S6: Context repository
- Wave: W4 · Package: server · Depends on: S3, S5
- Files (create): `server/src/modules/context/repository.ts`.
- Change: `ContextRepository(db)` with:
  - `repoInWorkspace(ws, repoId)`, `agentInWorkspace(ws, agentId)` and `skillInWorkspace(ws, skillId)`: a row or `undefined`;
  - `agentDocs(agentId, repoId): string[]` and `skillDocs(skillId, repoId): string[]`, both ordered by `order`;
  - `replaceAgentDocs(agentId, repoId, paths)` and `replaceSkillDocs(skillId, repoId, paths)`: delete and insert in one `db.transaction`, `order` = index;
  - `inheritedForAgent(agentId, repoId): { skillId, skillName, paths: string[] }[]`. It goes through `agent_skills`, ordered by `agent_skills.order`, keeps only rows where `agent_skills.enabled AND skills.enabled`, and orders each skill's paths by `order`;
  - `usedByCounts(ws, repoId): Map<path, number>`: distinct `agent_id` over direct rows (agents in `ws`) UNION rows reached through `agent_skills` with both gates open (AC-5);
  - `directAttachers(ws, repoId, path): { agentIds, skillIds }` (AC-17).
- Satisfies: AC-5, AC-17, AC-19, AC-20, AC-21, AC-22, AC-23, AC-27, AC-34, AC-37 (data access).
- Skills (load only if needed): `drizzle-orm-patterns` (queries-joins-aggregations, transactions).
- Existing tests to keep green: `server/test/routes-smoke.test.ts`.
- New tests (test-writer): covered by `server/test/context.it.test.ts` (S8).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/modules/context/repository.ts 2>&1 | tail -n 40`
- Done when: this is the only file in `modules/context/` importing `drizzle-orm` or `db/schema` (C1).

### S7: Scan cache and ProjectContextService
- Wave: W4 · Package: server · Depends on: S5, S6
- Files: `server/src/modules/context/scan-cache.ts` (create), `server/src/modules/context/service.ts` (create), `server/src/platform/container.ts` (modify: `get contextScanCache()`, lazy like `tokenizer` at `:130-134`; optional `contextScanCache` in `ContainerOverrides`), `server/src/platform/prompt.ts` (modify: re-export `renderProjectContextDoc`, `PROJECT_CONTEXT_HEADING`, `ProjectContextDoc`).
- Change, `ContextScanCache`: `get(repoId)`, `set(repoId, snapshot)`, `tokensFor(sha)`, `setTokens(sha, n)`. A snapshot is `{ scannedAt: string, docs: Omit<ContextDoc,'used_by'>[], truncated }`. The instance belongs to the container (C2).
- Change, `ProjectContextService(container)`, where the repository is built from `container.db`:
  - `list(ws, repoId)`: 404 `repo_not_found` via `repoInWorkspace` (AC-19). The snapshot comes from the cache or a lazy `scan`. `null` tracked files return `{ status:'not_cloned', docs:[], truncated:false, scanned_at:null, … }` and are not cached (AC-8). Merge `used_by` from `usedByCounts`. `heading_tokens = tokenizer.count(PROJECT_CONTEXT_HEADING)`. `cap = MAX_LISTED_DOCS`.
  - `rescan(ws, repoId)`: forces `scan`, replaces the cache entry, returns `list` (AC-6).
  - `scan(repoRef)`:
    - filter with `isEligibleDocPath`, sort, slice to 2000 with `truncated = total > 2000` (AC-11);
    - per doc, with bounded concurrency: `size > MAX_DOC_BYTES` → `too_large`, no tokens, no read; otherwise `readFileBytes`, where any error (incl. `E_PATH_ESCAPE`) → `unreadable` (AC-15) and `decodeStrictUtf8` null → `unreadable` (AC-12);
    - tokens = cached by `sha`, else `tokenizer.count(renderProjectContextDoc({ path, content }))` (AC-3).
  - `content(ws, repoId, path)`: the path must be in the snapshot with status `ok`, else 404 `doc_not_found` (AC-13). Re-read and decode; failure → 404 `doc_not_found`. Return the content plus `directAttachers`.
  - `getAgentAttachments(ws, agentId, repoId)`: 404 if the agent or repo is foreign. Returns `{ repo_id, paths, inherited }`, where `inherited` flattens `inheritedForAgent` to `{ path, skill_id, skill_name }`.
  - `getSkillAttachments(ws, skillId, repoId)`: the same shape with `inherited: []`.
  - `setAgentAttachments` / `setSkillAttachments(ws, ownerId, repoId, paths)`:
    - 404 if the owner or repo is foreign, before any write (AC-19);
    - not cloned → `AppError('repo_not_cloned', …, 409)`;
    - each path must be in the snapshot's docs or in the currently stored paths for that owner and repo (Q1a), else 404 `doc_not_found`;
    - then `replace…`, and return the fresh GET shape.
  - `getBudget(ws)`: reads the settings rows. A stored value that is a positive integer ≤ 200,000 is used, otherwise `DEFAULT_PROJECT_CONTEXT_BUDGET` (AC-59, C11).
  - No LLM access anywhere (C19).
- Satisfies: AC-1, AC-3, AC-5, AC-6, AC-8, AC-11, AC-12, AC-13, AC-15, AC-17, AC-19, AC-27, AC-29 (save with missing docs), AC-59, NFR-1, NFR-2, NFR-5, NFR-9.
- Skills (load only if needed): `onion-architecture` (rules/module-layout.md, ports-and-adapters.md), `fastify-best-practices` (errors).
- Existing tests to keep green: `server/test/routes-smoke.test.ts`, `server/test/repo-intel-facade-degraded.test.ts`.
- New tests (test-writer): `server/test/context-service.test.ts` (hermetic: `MockGitClient` plus a stub repository and a mock tokenizer):
  - not cloned → `not_cloned` with an empty list (AC-8);
  - 2,005 docs → 2,000 returned with `truncated: true`; 2,000 → `false` (AC-11);
  - a 300 KiB file → `too_large`; invalid bytes → `unreadable`; neither has tokens (AC-12);
  - `E_PATH_ESCAPE` → `unreadable` with no content (AC-15);
  - the token count equals the mock tokenizer's count of `renderProjectContextDoc` (AC-3);
  - `content` for a non-listed path → `doc_not_found` (AC-13);
  - a PUT with a stored-but-missing path succeeds; a PUT with an unknown path → 404 (Q1a);
  - the budget falls back to 8,000 when the key is absent or invalid (AC-59);
  - `MockLLMProvider` is never called (NFR-9).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/context/service.ts src/modules/context/scan-cache.ts src/platform/container.ts 2>&1 | tail -n 40`
- Done when: the service compiles against ports only (git, tokenizer, repository) and the cache lives on the container, not at module level.

### S8: Context routes, module registration, settings budget default
- Wave: W4 · Package: server · Depends on: S7
- Files: `server/src/modules/context/routes.ts` (create), `server/src/modules/index.ts` (modify: import and `context` entry), `server/src/modules/settings/routes.ts` (modify: GET `:28-35` and PUT `:49-64` responses).
- Change, routes (all use `getContext`, uuid params, shared Zod schemas for body, query and response):
  - `GET /repos/:id/context/docs` → `ContextDocList`;
  - `GET /repos/:id/context/docs/content` with querystring `ContextDocQuery` → `ContextDocContent`. A malformed path gets 422 before the handler (AC-14);
  - `POST /repos/:id/context/rescan` → `ContextDocList`;
  - `GET` / `PUT /agents/:id/context/:repoId` with body `ContextAttachmentsUpdate` → `ContextAttachments`;
  - `GET` / `PUT /skills/:id/context/:repoId`, the same.
- Change, settings: both responses return `{ project_context_budget: DEFAULT_PROJECT_CONTEXT_BUDGET, ...rowsToSettings(rows) }`. `PUT` validation through `SettingsUpdate` now rejects invalid budgets with 422 before writing, so the previous value stays (AC-60, AC-61).
- Satisfies: AC-1, AC-6, AC-13, AC-14, AC-19, AC-21, AC-57, AC-59, AC-60, AC-61.
- Skills (load only if needed): `fastify-best-practices`, `onion-architecture`.
- Existing tests to keep green: `server/test/routes-smoke.test.ts`, `server/test/settings-models.it.test.ts`, `server/test/settings-test-connection.test.ts`.
- New tests (test-writer):
  - `server/test/context-routes.test.ts` (hermetic inject): `../../etc/passwd.md`, `/etc/x.md`, `a\\b.md`, `a%00.md` → 422 and `readFileBytes` not called (AC-14); budget `0`, `-1`, `1.5`, `"abc"`, `200001` → 422 (AC-61).
  - `server/test/context.it.test.ts` (pg plus a real temp git clone through a `SimpleGitClient` override):
    - AC-1 fixture → exactly `docs/a.md`, `specs/b.md`;
    - add a tracked file, POST rescan → included (AC-6);
    - GET content for `src/index.ts` and for a deleted `.md` → 404 `doc_not_found` (AC-13);
    - Used-by N = 2 with agents A, B, C, D seeded per the AC-5 verify note (AC-5);
    - attachments saved for R1 are absent for R2 (AC-20);
    - PUT then GET keeps order, and an appended path comes back last (AC-21, AC-57);
    - a second workspace's agent id → 404 and no rows written (AC-19);
    - PUT settings budget 4000 → GET 4000 (AC-60);
    - timed list and rescan on a generated 2,000-doc fixture, soft and logged (NFR-1, NFR-2).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/context/routes.ts src/modules/settings/routes.ts src/modules/index.ts 2>&1 | tail -n 40`
- Done when: `routes-smoke` passes with the module registered, and `GET /settings` on an empty DB returns `project_context_budget: 8000`.

### S9: Run-time project-context resolution
- Wave: W5 · Package: server · Depends on: W4
- Files (create): `server/src/modules/context/run-context.ts`.
- Change: `resolveProjectContext(container, { workspaceId, repo, agent, runLog }): Promise<{ docs: ProjectContextDoc[]; applied: ContextDocApplied[]; tokens: number }>`.
  1. Load `agentDocs(agent.id, repo.id)` and `container.agentsRepo.linkedSkills(agent.id)`, filtered to `l.enabled && l.skill.enabled` in link order, plus `skillDocs(skill.id, repo.id)` for each. Errors propagate to S10's wrapper.
  2. Build the effective list: agent paths first (`source: 'agent'`), then each enabled skill's paths (`source: 'skill'`, `skill_name`), keeping the first occurrence only (AC-37, EC-9).
  3. If the list is empty: `runLog.info('project context: none attached')` and return empty.
  4. Call `git.listTrackedFiles(repoRef)`. `null` or a throw marks every entry `skipped` / `repo_unavailable` (AC-41).
  5. In order, until the budget stops:
     - not in the eligible tracked set → `missing`;
     - size > `MAX_DOC_BYTES` → `too_large`;
     - `readFileBytes` throws `E_PATH_ESCAPE` → `outside_clone`; any other error → `missing`;
     - decode fails → `unreadable`;
     - otherwise `tokens = tokenizer.count(renderProjectContextDoc(doc))`. If `running + tokens > getBudget(ws)`, this doc and every later one become `skipped` / `budget` (later ones are not read, `tokens: null`). Otherwise `included`.
     - The read is a working-tree read and never touches the PR head (AC-38, AC-39, AC-40).
  6. One `runLog.info` per entry (`included ~N tokens`, or `skipped (reason)`), plus a summary line `project context: X included (~T tokens), Y skipped` (NFR-10).
- Satisfies: AC-37, AC-38, AC-39, AC-40, AC-41, AC-46 (docs never become skill blocks), NFR-4, NFR-5, NFR-9, NFR-10.
- Skills (load only if needed): `onion-architecture`.
- Existing tests to keep green: none directly (new file).
- New tests (test-writer): `server/test/context-run.test.ts` (hermetic, mock repository functions plus `MockGitClient`):
  - agent `[a,b]`, skill S1 `[b,c]`, disabled S2 `[d]`, `e` on another repo → effective list `a(agent)`, `b(agent)`, `c(skill S1)` (AC-37);
  - new text after attach is read (AC-38);
  - budget 300 with 200/150/50 → first included, second and third `budget` (AC-39, NFR-9);
  - second of three missing → first and third included (AC-40);
  - not cloned → all `repo_unavailable` (AC-41);
  - three docs → four info lines (NFR-10);
  - 20 × 256 KiB resolves in about 500 ms or less, soft and logged (NFR-4).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/context/run-context.ts 2>&1 | tail -n 40`
- Done when: the function compiles and has no Drizzle import (it uses `ContextRepository`).

### S10: Wire project context into the review run and trace
- Wave: W5 · Package: server · Depends on: S9
- Files (modify): `server/src/modules/reviews/run-executor.ts` (`:209-251`, `:300-325`, `:511-535`), `server/src/platform/trace-builder.ts` (`:30-60`).
- Change, `run-executor.ts`:
  - After `resolveSkills` (`:211`), call `resolveProjectContext` inside try/catch. On error: `runLog.info('project context: could not load attachments (<msg>) — continuing without project context')` and use empty results (C6, AC-42).
  - Pass `...(docs.length > 0 ? { specs: docs } : {})` to `reviewPullRequest` (C8, AC-45).
  - In the trace: `specs_read: applied.filter(a => a.status === 'included').map(a => a.path)` (AC-48) and `context_docs: applied` (AC-47).
  - `traceFromBuffer`: `context_docs: []`.
- Change, `trace-builder.ts`: add a `contextDocs?: ContextDocApplied[]` input, defaulting to `[]`, so the `RunTrace` type is satisfied.
- Satisfies: AC-42, AC-45, AC-46, AC-47, AC-48, NFR-11.
- Skills (load only if needed): `onion-architecture`.
- Existing tests to keep green: `server/test/prompt-skills.test.ts`, `server/test/skills-in-run.it.test.ts`, `server/test/reviews.it.test.ts`, `server/test/runs-findings.it.test.ts`, `server/test/integration.it.test.ts`, `server/test/routes-smoke.test.ts`.
- New tests (test-writer): `server/test/context-in-run.test.ts` (hermetic `buildApp` with overrides, or the executor with mocks):
  - the attachment repository throws → run `done`, an info line, no error event (AC-42);
  - no attachments vs. all skipped → identical messages, `prompt_assembly.specs === null` (AC-45);
  - a skill-attached doc's text appears only inside `## Project context` (AC-46);
  - one included plus one budget-skipped doc → `RunTrace.parse` succeeds, with two `context_docs` and `specs_read = [included]` (AC-47, AC-48);
  - no clone → `done`, all `repo_unavailable`, `specs` null (AC-41).
  - `server/test/context.it.test.ts` (extend): budget 4,000 plus 5,000 tokens of attachments → reason `budget` (AC-60). Poll for the `run_traces` row (insights: the `done` row precedes the trace).
- Verify: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/modules/reviews/run-executor.ts src/platform/trace-builder.ts 2>&1 | tail -n 40`
- Done when: the server typechecks, the existing review tests pass, and a run with no attachments produces the same messages as before.

### S11: Client data hooks and keys
- Wave: W6 · Package: client · Depends on: W1
- Files: `client/src/lib/hooks/context.ts` (create), `client/src/lib/hooks/keys.ts` (modify: `contextKeys = { docs: (repoId) => ["context-docs", repoId], content: (repoId, path) => ["context-doc", repoId, path], agent: (agentId, repoId) => ["agent-context", agentId, repoId], skill: (skillId, repoId) => ["skill-context", skillId, repoId] }`).
- Change, query hooks:
  - `useContextDocs(repoId)` with `retry: false` (AC-10);
  - `useContextDocContent(repoId, path | null)` (enabled only when `path` is set);
  - `useAgentContext(agentId, repoId)` and `useSkillContext(skillId, repoId)`.
- Change, mutation hooks:
  - `useRescanContext(repoId)`: on success, `setQueryData(docs)` (AC-6);
  - `useSetAgentContext()` and `useSetSkillContext()`, taking `{ ownerId, repoId, paths }`: on success, set that owner's data and invalidate `contextKeys.docs(repoId)` (used_by), plus `contextKeys.content` for affected paths;
  - `useAttachToggle()` for "Attach to…": fetch that owner's current attachments via `queryClient.fetchQuery`, append or remove the path, then PUT (AC-57).
- All calls go through `apiFetch`, with types from `@devdigest/shared`.
- Satisfies: AC-6, AC-10, AC-21, AC-22, AC-23, AC-30 (rollback source), AC-57.
- Skills (load only if needed): `react-best-practices`, `react-architecture` §6.
- Existing tests to keep green: `client/src/lib/hooks/smart-diff-invalidation.test.tsx`, `client/src/lib/hooks/blast-radius.test.tsx`.
- New tests (test-writer): `client/src/lib/hooks/context.test.tsx`: no automatic retry on failure (AC-10); a PUT body ends with the appended path (AC-57).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/lib/hooks/context.ts src/lib/hooks/keys.ts 2>&1 | tail -n 40`
- Done when: the hooks compile and no component writes raw key arrays.

### S12: Shared project-context UI and pure helpers
- Wave: W6 · Package: client · Depends on: S11
- Files:
  - create `client/src/lib/reorder.ts` (`moveRow` moved from SkillsTab);
  - modify `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/helpers.ts` to `export { moveRow } from "@/lib/reorder"` (no behaviour change);
  - create `client/src/components/project-context/{helpers.ts, ContextDocsEditor/ContextDocsEditor.tsx, ContextDocsEditor/index.ts, DocPreview/DocPreview.tsx, DocPreview/index.ts, CategoryChip.tsx, styles.ts}`.
- Change, `helpers.ts` (pure):
  - `orderRows(docs, attachedPaths)`: attached rows in attachment order, including `missing` rows for paths not in `docs`, then unattached rows by path (AC-20, AC-29);
  - `filterByPath(rows, q)`: case-insensitive substring match (AC-25);
  - `effectiveDocs(attachedPaths, inherited)`: de-duplicated by path, direct first (AC-27);
  - `budgetPlan(orderedDocs, budget) → { docsTotal, skipped: Set<path>, over: boolean }`: the docs-only stop-at-first-overflow rule, matching S9 (Q2a, AC-28). `missing`, `too_large` and `unreadable` docs contribute 0 tokens and are not counted (AC-29);
  - `displayTotal = docsTotal(included + skipped) + headingTokens`, where `headingTokens` is added only when there is at least one doc (AC-26);
  - `attachedCount(attached, docs)` for "X of Y" (AC-24).
- Change, `ContextDocsEditor` props: `docs: ContextDocList`, `attached: string[]`, `inherited: ContextInheritedDoc[]`, `budget: number`, `onSave(paths): Promise<unknown>`, `variant: 'agent' | 'skill'`, plus slots for header text and notes. It holds local optimistic `attached` state and derives totals synchronously with no network call (AC-26, NFR-3). A failed save restores the last persisted list and shows an error (AC-30). It renders:
  - rows with a drag handle, Kit `Checkbox` with `label={path}` (NFR-8), name, dir, `CategoryChip` (text), a Preview icon button with `aria-label`, and move-up/move-down buttons with accessible names (AC-23, C18);
  - a "missing" text badge with a remove action;
  - a "would be skipped" text marker;
  - the inherited group "via <skill>" as read-only;
  - the filter input; reorder is disabled while filtering, as in SkillsTab.
- Change, `DocPreview`: uses `useContextDocContent` and renders `<Markdown>` (NFR-7), with a header slot.
- Satisfies: AC-20…AC-30, AC-33, NFR-3, NFR-7, NFR-8 (shared parts).
- Skills (load only if needed): `react-architecture` §3–§5, `react-best-practices`.
- Existing tests to keep green: `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/{SkillsTab.test.tsx,helpers.test.ts}`, `client/src/vendor/ui/primitives/Markdown.test.tsx`.
- New tests (test-writer):
  - `client/src/components/project-context/helpers.test.ts`: ordering (AC-20); filter (AC-25); de-duplication (AC-27); `budgetPlan` 300 with 200/150/50 → skipped 150 and 50 (AC-28); missing doc excluded from the total (AC-29).
  - `client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx`:
    - check → PUT body ends with the path (AC-21); uncheck removes it (AC-22);
    - move-down swaps rows (AC-23);
    - "2 of 7" holds under a filter (AC-24);
    - a 120-token toggle updates the total before the PUT resolves, and the fetch spy sees no token request (AC-26, NFR-3);
    - PUT rejects → checkbox restored and error shown (AC-30);
    - Preview renders the fixture heading (AC-33);
    - `getByRole("checkbox", { name: "specs/public-api.md" })` works (NFR-8).
  - `DocPreview.test.tsx`: `<script>`, `<img onerror>` and remote images produce no script or remote img (NFR-7).
  - Use `fireEvent` (user-event is not installed) and the inline wrapper pattern from `AgentCard.test.tsx`.
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/lib/reorder.ts src/components/project-context/helpers.ts src/components/project-context/ContextDocsEditor/ContextDocsEditor.tsx src/components/project-context/DocPreview/DocPreview.tsx src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/helpers.ts 2>&1 | tail -n 40`
- Done when: SkillsTab tests still pass and the shared components import nothing from `app/agents/**` or `app/skills/**` (C14).

### S13: Project Context page
- Wave: W6 · Package: client · Depends on: S12
- Files (create): `client/src/app/repos/[repoId]/context/page.tsx` (thin, like `conventions/page.tsx`), `client/src/app/repos/[repoId]/context/_components/ProjectContextView/{ProjectContextView.tsx,index.ts,styles.ts,helpers.ts}`, `client/src/app/repos/[repoId]/context/_components/AttachToMenu/{AttachToMenu.tsx,index.ts}`.
- Change, `ProjectContextView`: the `useRepoNotFound` guard, then the file list on the left (rows in path order: name, dir, chip, size, ≈tokens or a `too_large`/`unreadable` text badge) and the preview on the right. The preview header shows the path, "Used by N agents" and the "Attach to…" control. States:
  - `not_cloned` → a "Repository not cloned" notice (AC-54);
  - empty → empty state naming `.md` files anywhere in tracked files, excluding the listed directories (AC-9);
  - error → `ErrorState` with retry (AC-10);
  - `truncated` → a notice with `cap` (AC-55);
  - a `too_large`/`unreadable` doc selected → notice instead of preview and no Attach control (AC-56).
  - The footer shows the count plus a relative `scanned_at` (AC-7). The Refresh button has a busy label while the mutation is pending (AC-6). There are no edit, upload, new-file, new-folder or coverage controls (AC-16).
- Change, `AttachToMenu`: lists agents (`useAgents` from `@/lib/hooks/agents`) and skills (`useSkills` from `@/lib/hooks/skills`) with checkboxes checked from `attached_agent_ids` / `attached_skill_ids`. Toggling calls `useAttachToggle` (AC-17, AC-57). It portals and closes on Escape (C17).
- Satisfies: AC-1, AC-4, AC-6, AC-7, AC-9, AC-10, AC-16, AC-17, AC-54, AC-55, AC-56, AC-57.
- Skills (load only if needed): `next-best-practices`, `react-architecture`, `react-best-practices`.
- Existing tests to keep green: none.
- New tests (test-writer): `client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx`:
  - rows in path order with chips (AC-1); select a row → heading rendered and "Used by 2 agents" shown (AC-4);
  - Refresh shows the busy label and refetches (AC-6); footer count and relative time (AC-7);
  - empty state does not name `.devdigest/specs/` as the only location (AC-9);
  - error → retry button (AC-10);
  - no Edit, upload or coverage elements (AC-16);
  - open "Attach to…" → rows checked per fixture (AC-17); check agent B → PUT with the doc last (AC-57);
  - not-cloned notice (AC-54), truncation notice contains 2000 (AC-55), badges and notice without Attach (AC-56).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.tsx" "src/app/repos/[repoId]/context/_components/AttachToMenu/AttachToMenu.tsx" 2>&1 | tail -n 40`
- Done when: the page compiles, `page.tsx` only reads params and renders the view, and every string comes from `context.json`.

### S14: Sidebar item and context i18n
- Wave: W6 · Package: client · Depends on: S13
- Files (modify): `client/src/vendor/ui/nav.ts` (`:21-27`), `client/messages/en/context.json`, and every other `client/messages/<locale>/context.json` if one exists (unverified).
- Change:
  - Add `{ key: "context", label: "Project Context", icon: "FileText", href: "/repos/:repoId/context" }` to the WORKSPACE group after `pulls`. `activeKeyFor` already maps it (`app-shell/helpers.ts:29`).
  - Rewrite `context.json`: keep `title`; replace `empty.body` with copy naming `.md` files and the excluded directories (AC-9, EC-19); remove or stop using the edit keys; add keys for the notices, footer, Refresh/busy, Used by, Attach to…, badges (too large, unreadable, missing, would be skipped), tab texts including "Injected as an untrusted block (## Project context) into every run." and "Any agent using this skill inherits these documents.", "Project context to use", "Serializes as", and the budget warning (`{total}` / `{budget}`).
- Satisfies: AC-9, AC-18 (nav), AC-31/AC-34 strings.
- Skills (load only if needed): `next-best-practices`.
- Existing tests to keep green: app-shell tests under `client/src/components/app-shell/` (exact files unverified), `client/src/test/smoke.test.tsx`.
- New tests (test-writer): app-shell nav test finds "Project Context" with href `/repos/<id>/context` (AC-18).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run src/vendor/ui/nav.ts 2>&1 | tail -n 40`
- Done when: the nav renders the item in WORKSPACE and no string in `context.json` mentions `.devdigest/specs/` as the only location.

### S15: Agent → Context tab
- Wave: W7 · Package: client · Depends on: W6
- Files: `client/src/app/agents/[id]/_components/AgentEditor/constants.ts` (modify: add `{ key: "context", labelKey: "editor.tabs.context", icon: "FileText" }` after skills), `AgentEditor.tsx` (modify: render `ContextTab` for `"context"`), `AgentEditor/_components/ContextTab/{ContextTab.tsx,index.ts,styles.ts}` (create), `client/messages/*/agents.json` (modify: `editor.tabs.context` plus tab strings as needed).
- Change, `ContextTab`:
  - inputs: `useActiveRepo()`, `useContextDocs(repoId)`, `useAgentContext(agent.id, repoId)`, `useSettings()` (budget `?? 8000`), `useSetAgentContext`;
  - no repo, or `not_cloned` → notice, no PUT (AC-32);
  - otherwise `ContextDocsEditor variant="agent"` with header "X of Y attached" and "≈ N tokens", the warning while over budget (AC-28), the inherited group (AC-27), and the note (AC-31).
- Satisfies: AC-20…AC-33, NFR-3, NFR-8.
- Skills (load only if needed): `react-architecture`, `react-best-practices`.
- Existing tests to keep green: `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.test.tsx`, `SkillsTab/SkillsTab.test.tsx`.
- New tests (test-writer): `AgentEditor/_components/ContextTab/ContextTab.test.tsx`:
  - tab order is Config, Skills, Context; 2 attached plus 5 unattached are ordered correctly (AC-20);
  - inherited `docs/b.md` appears under "via <skill>" and `specs/a.md` appears once (AC-27);
  - warning with both numbers (AC-28); note text (AC-31); `not_cloned` notice with no PUT (AC-32).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx" "src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.tsx" 2>&1 | tail -n 40`
- Done when: the Context tab appears after Skills and the existing AgentEditor tests pass.

### S16: Skill → Context tab
- Wave: W7 · Package: client · Depends on: W6
- Files: `client/src/app/skills/[id]/_components/SkillDetailView/constants.ts` (modify: `SkillTab` adds `"context"`; append a `TABS` entry with icon `"FileText"`), `SkillDetailView.tsx` (modify: render `ContextTab`), `SkillDetailView/_components/ContextTab/{ContextTab.tsx,index.ts,styles.ts}` (create), `client/messages/*/skills.json` (modify).
- Change, `ContextTab`: title "Project context to use", "N attached", the note "Any agent using this skill inherits these documents." It uses `ContextDocsEditor variant="skill"` with no inherited group, a skill-only "≈ N tokens" total (AC-36), and a warning when the skill's docs-only total exceeds the budget (AC-58). It adds a "Serializes as" panel: `## Project context` followed by the attached paths in order, one per line (AC-35). Not-cloned and no-repo states match S15.
- Satisfies: AC-34, AC-35, AC-36, AC-58, NFR-8.
- Skills (load only if needed): `react-architecture`, `react-best-practices`.
- Existing tests to keep green: `client/src/app/skills/[id]/_components/SkillDetailView/SkillDetailView.test.tsx`.
- New tests (test-writer): `SkillDetailView/_components/ContextTab/ContextTab.test.tsx`: repeat the agent-tab editor cases against the skill route (AC-34); Serializes-as text (AC-35); total updates with no token request (AC-36); budget warning (AC-58).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/skills/[id]/_components/SkillDetailView/SkillDetailView.tsx" "src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/ContextTab.tsx" 2>&1 | tail -n 40`
- Done when: `toTab("context")` resolves to the new tab and the existing SkillDetailView tests pass.

### S17: Settings budget field
- Wave: W7 · Package: client · Depends on: W6
- Files (modify): `client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx` (near `:36` / `:77`), plus the i18n file that component already uses (namespace unverified; follow its existing `useTranslations` call).
- Change: a labelled number input "Project-context token budget". It shows `settings.project_context_budget ?? 8000` and saves via the existing `update.mutate({ project_context_budget: n })` on blur or Enter. It validates on the client (integer 1…200,000) before sending, and shows an inline error when the server returns 422. The help text says it applies per prompt and repeats per file in map-reduce runs.
- Satisfies: AC-59 (display), AC-60.
- Skills (load only if needed): `react-best-practices`.
- Existing tests to keep green: tests colocated with `SettingsModels` (if present), `client/src/test/smoke.test.tsx`.
- New tests (test-writer): `SettingsModels.test.tsx` (extend or create): an absent key shows 8000 (AC-59); saving 4000 sends `{ project_context_budget: 4000 }` (AC-60).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx" 2>&1 | tail -n 40`
- Done when: the field renders with an accessible name and saves through the existing settings mutation.

### S18: Trace drawer: project-context block and Specs read
- Wave: W7 · Package: client · Depends on: W6
- Files (modify): `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/PromptBlock/PromptBlock.tsx`, `.../TraceBody/TraceBody.tsx` (`:42-55`, `:124-126`), `client/messages/*/runs.json` (`trace.prompt.specs` at `:50`, plus new keys).
- Change:
  - `runs.json`: `trace.prompt.specs` = "Project context — attached specs (untrusted)" (AC-49). New keys: `trace.context.meta` = "{count} docs · ≈ {tokens} tokens", plus `trace.config.viaSkill` and `trace.config.skipped`.
  - `PromptBlock`: the collapse/expand control becomes a `<button type="button" aria-expanded={open}>`. Default stays collapsed. Copy and fullscreen behaviour is unchanged (REC7, AC-50, AC-51, NFR-8).
  - `TraceBody`: the specs `PromptBlock` gets `badge` built from the included `context_docs` (count and summed tokens) (AC-49). The "Specs read" row renders from `trace.context_docs`: included rows as "path · agent" or "path · via skill <name>", skipped rows as "path · skipped (<reason>)". An empty list shows "none" (AC-52, AC-53).
- Satisfies: AC-49, AC-50, AC-51, AC-52, AC-53, NFR-8.
- Skills (load only if needed): `react-best-practices`.
- Existing tests to keep green: `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.test.tsx`, plus any PromptBlock or TraceBody tests in that folder.
- New tests (test-writer): `RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx` (create or extend):
  - the exact label, meta "2 docs · ≈ 317 tokens", collapsed by default (AC-49);
  - expand shows `prompt_assembly.specs` and toggles `aria-expanded` (AC-50, NFR-8);
  - the clipboard mock receives the text (AC-51);
  - the Specs-read rows per the AC-52 fixture;
  - an old trace without `context_docs` renders "none" (AC-53).
- Verify: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest related --run "src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/PromptBlock/PromptBlock.tsx" "src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.tsx" 2>&1 | tail -n 40`
- Done when: the drawer compiles and `RunTraceDrawer.test.tsx` passes.

### S19: E2E navigation flow
- Wave: W8 · Package: e2e · Depends on: W5, W7
- Files (create): `e2e/specs/12-project-context.flow.json`. Copy the format of `e2e/specs/10-agent-skills-tab.flow.json` and read `e2e/CLAUDE.md` "Flow format".
- Change: open the app, click the "Project Context" sidebar item, assert the page title "Project Context". Then open an agent's editor and assert a "Context" tab exists. Read-only: no attach and no rescan.
- Satisfies: AC-18 (e2e part).
- Skills (load only if needed): none.
- Existing tests to keep green: `e2e/specs/*.flow.json` (no edits).
- New tests (test-writer): none. The flow is the test.
- Verify: `python3 -c "import json;json.load(open('e2e/specs/12-project-context.flow.json'))" 2>&1 | tail -n 5` (JSON validity). The full flow runs only in Final verification.
- Done when: the file parses and follows the existing flow schema.

## Requirements coverage
| Requirement | Step(s) | Test (owner) |
|-------------|---------|--------------|
| AC-1 | S4, S5, S7, S8, S13 | git-tracked-files.test.ts, context.it.test.ts, ProjectContextView.test.tsx (test-writer) |
| AC-2 | S5 | context-helpers.test.ts (test-writer) |
| AC-3 | S2, S7 | context-service.test.ts (test-writer) |
| AC-4 | S12, S13 | ProjectContextView.test.tsx (test-writer) |
| AC-5 | S6, S7 | context.it.test.ts (test-writer) |
| AC-6 | S7, S8, S11, S13 | context.it.test.ts, ProjectContextView.test.tsx (test-writer) |
| AC-7 | S13 | ProjectContextView.test.tsx (test-writer) |
| AC-8 | S4, S7 | context-service.test.ts (test-writer) |
| AC-9 | S13, S14 | ProjectContextView.test.tsx (test-writer) |
| AC-10 | S11, S13 | context.test.tsx, ProjectContextView.test.tsx (test-writer) |
| AC-11 | S7 | context-service.test.ts (test-writer) |
| AC-12 | S4, S5, S7 | context-service.test.ts, context-helpers.test.ts (test-writer) |
| AC-13 | S7, S8 | context-service.test.ts, context.it.test.ts (test-writer) |
| AC-14 | S1, S8 | context-contracts.test.ts, context-routes.test.ts (test-writer) |
| AC-15 | S4, S7 | git-tracked-files.test.ts, context-service.test.ts (test-writer) |
| AC-16 | S13 | ProjectContextView.test.tsx (test-writer) |
| AC-17 | S6, S7, S13 | ProjectContextView.test.tsx (test-writer) |
| AC-18 | S14, S19 | app-shell nav test (test-writer), 12-project-context.flow.json |
| AC-19 | S6, S7, S8 | context.it.test.ts (test-writer) |
| AC-20–AC-26 | S6, S7, S11, S12, S15 | helpers.test.ts, ContextDocsEditor.test.tsx, ContextTab.test.tsx, context.it.test.ts (test-writer) |
| AC-27 | S6, S7, S12, S15 | helpers.test.ts, agent ContextTab.test.tsx (test-writer) |
| AC-28 | S12, S15 | helpers.test.ts, agent ContextTab.test.tsx (test-writer) |
| AC-29 | S7, S12 | context-service.test.ts, helpers.test.ts (test-writer) |
| AC-30 | S11, S12 | ContextDocsEditor.test.tsx (test-writer) |
| AC-31, AC-32 | S14, S15 | agent ContextTab.test.tsx (test-writer) |
| AC-33 | S12, S15 | ContextDocsEditor.test.tsx (test-writer) |
| AC-34, AC-35, AC-36, AC-58 | S16 | skill ContextTab.test.tsx (test-writer) |
| AC-37, AC-38, AC-39, AC-40, AC-41 | S2, S9, S10 | context-run.test.ts, context-in-run.test.ts, prompt-project-context.test.ts (test-writer) |
| AC-42 | S10 | context-in-run.test.ts (test-writer) |
| AC-43, AC-44 | S2 | prompt-project-context.test.ts (test-writer) |
| AC-45, AC-46 | S2, S9, S10 | prompt-project-context.test.ts, context-in-run.test.ts (test-writer) |
| AC-47, AC-48 | S1, S10 | context-in-run.test.ts (test-writer) |
| AC-49, AC-50, AC-51, AC-52, AC-53 | S1, S18 | TraceBody.test.tsx, context-contracts.test.ts (test-writer) |
| AC-54, AC-55, AC-56, AC-57 | S11, S13 | ProjectContextView.test.tsx, context.test.tsx (test-writer) |
| AC-59 | S1, S7, S8, S9, S17 | context-service.test.ts, SettingsModels.test.tsx (test-writer) |
| AC-60 | S8, S10, S17 | context.it.test.ts, SettingsModels.test.tsx (test-writer) |
| AC-61 | S1, S8 | context-contracts.test.ts, context-routes.test.ts (test-writer) |
| NFR-1, NFR-2 | S7 | context.it.test.ts, soft timing (test-writer) |
| NFR-3 | S12 | ContextDocsEditor.test.tsx (test-writer) |
| NFR-4 | S9 | context-run.test.ts, soft timing (test-writer) |
| NFR-5 | S4, S7, S9 | git-tracked-files.test.ts, context-service.test.ts (test-writer) |
| NFR-6 | S2 | prompt-project-context.test.ts (test-writer) |
| NFR-7 | S12 | DocPreview.test.tsx (test-writer) |
| NFR-8 | S12, S15, S16, S18 | ContextDocsEditor / TraceBody tests (test-writer) |
| NFR-9 | S7, S9 | context-service.test.ts, context-run.test.ts (test-writer) |
| NFR-10 | S9 | context-run.test.ts (test-writer) |
| NFR-11 | S1, S10 | context-contracts.test.ts, context-in-run.test.ts (test-writer) |

## Final verification
- reviewer-core: `cd reviewer-core && npm run typecheck 2>&1 | tail -n 30` · `npm test 2>&1 | tail -n 40`
- server: `cd server && pnpm typecheck 2>&1 | tail -n 30` · `pnpm exec vitest run --exclude '**/*.it.test.ts' 2>&1 | tail -n 40` · `pnpm exec vitest run .it.test 2>&1 | tail -n 40` (DB code changed; needs Docker) · confirm `server/src/db/migrations/0014_*.sql` exists and is reviewed
- client: `cd client && pnpm typecheck 2>&1 | tail -n 30` · `pnpm test 2>&1 | tail -n 40`
- e2e (optional, needs the full stack and agent-browser): `./scripts/e2e.sh 2>&1 | tail -n 40`
- Sync check: `grep -n "ContextDocApplied\|project_context_budget\|listTrackedFiles" server/src/vendor/shared -r` and the same under `client/src/vendor/shared` should match field for field.

## Execution handoff
- multi-agent: the main thread runs `/execute-plan docs/plans/PLAN-01-project-context.md`, with one `implementer` per wave (plan path plus wave ID):
  - W1 ∥ W2 → W3 ∥ W6 → W4 ∥ W7 (W7 after W6) → W5 → W8;
  - Gate 1: `architecture-reviewer` with *Notes for reviewers* ∥ `plan-verifier` in completeness mode;
  - fix rounds;
  - Gate 2: `plan-verifier` in final mode with `tests: pending`;
  - `/security-review` (required, see below), then `doc-writer`. Doc targets: `server/CLAUDE.md` module table (`context`), `client/CLAUDE.md` route map (`/repos/[repoId]/context`), and the reviewer-core CLAUDE.md public API (`renderProjectContextDoc`).
  - Afterwards the user runs `test-writer` by hand on the *New tests* lines, then re-runs Gate 2 without `tests: pending`.

## Risks / open questions
- **NFR-2 cold-scan time.** js-tiktoken on about 50 MB can exceed 10 s on the first scan. The blob-sha token cache helps only rescans, and the assertion is soft. If it fails badly, consider counting tokens lazily (approximate first, exact later). That would be a spec change, so ask first.
- **Scan cache is in-memory (Q3a).** After a server restart, the first list call re-scans (≤ NFR-2). A content or PUT request before any list call triggers the scan implicitly. This is accepted behaviour.
- **Run validates against a fresh `ls-files`, not the cache.** A doc added upstream and synced but not yet re-scanned is still included at run time. That is correct per AC-38, but the tab may not show it until Refresh.
- **`RunTrace` output type gains a required `context_docs`.** Every typed `RunTrace` literal (server `trace-builder.ts`, run-executor, test fixtures in both packages) needs `context_docs: []`. Only mechanical fixture edits are allowed (S1, S10).
- **Unverified paths and conventions:**
  - `server/src/db/schema.ts` barrel re-exports `schema/context.ts` (S3);
  - locale folders other than `en` under `client/messages/` (S14);
  - the i18n namespace used by `SettingsModels` (S17);
  - app-shell test file names (S14);
  - whether the hermetic e2e seed repo has a clone. If it doesn't, the page shows `not_cloned`; the S19 flow asserts only the title and tab presence, which still pass.
- **`vitest related` on S3 and S6 starts testcontainers,** so Docker is needed (server/insights.md).
- **`wrapUntrusted` content escape is now case-insensitive (REC2).** This changes the bytes only for untrusted content that contains delimiter variants. Existing prompt-equality tests use plain fixtures and should be unaffected.

## Escalate if
- Any step would need to change `INJECTION_GUARD` text, `groundFindings` or score recomputation.
- The migration generated in S3 alters existing tables, or contains `NOT NULL` without a default on a populated table.
- An existing test fails for reasons other than the mechanical `context_docs: []` fixture addition.
- `fastify-type-provider-zod` does not turn the `ContextDocPath` refine failure on querystring or body into 422 before the handler.
- A new dependency seems necessary (e.g. user-event, a markdown plugin). That needs explicit approval.
- The client vendored `adapters.ts` or `contracts/*.ts` differs from the server copy in a way that blocks a targeted identical edit.
- Settings `PUT` would need to change behaviour for keys other than `project_context_budget`.

## Notes for reviewers
- New routes taking user input:
  - `GET /repos/:id/context/docs/content?path=` (path traversal, NUL, backslash; validated by `ContextDocPath`, then allow-listed against the snapshot);
  - `PUT /agents|skills/:id/context/:repoId` (path allow-list per Q1a; workspace scoping before writes, AC-19);
  - `POST /repos/:id/context/rescan` (unbounded CPU on large repos; consider a rate limit like `/settings/test-connection`).
- File reads: `SimpleGitClient.readFileBytes` must keep the realpath containment check (`simple-git.ts:267-276`). The `E_PATH_ESCAPE` code is the only way escapes are classified.
- SQL: `usedByCounts`, `inheritedForAgent` and `directAttachers` joins must keep the workspace filter and both skill gates. `replace*` runs in a transaction.
- Prompt/untrusted: label neutralising and the case-insensitive delimiter escape in `wrapUntrusted`. Docs attached through skills must never enter `## Skills / rules`. Omit-when-empty byte identity must hold. All doc text is repo-controlled.
- Container: the new `contextScanCache` must not be a module-level singleton (C2).
- UI: the Markdown preview of untrusted repo text uses the existing `Markdown` primitive; no `rehype-raw` and no `dangerouslySetInnerHTML`.
- security-review: yes
