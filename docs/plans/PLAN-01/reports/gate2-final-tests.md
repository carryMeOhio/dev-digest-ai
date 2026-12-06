# Verification Report: Project Context (PLAN-01) · final
**Verdict:** VERIFIED_WITH_GAPS · **Base:** origin/main @ 3bacd2aaa279eb2c5d0660dfa666d67789761c7f (merge-base = HEAD; all work is uncommitted working tree + untracked files) · **Items:** 172 (MET 167 · PARTIAL 4 · NOT MET 0 · NOT VERIFIABLE 1 · DEFERRED 0)

All full suites pass in my runs. Nothing is NOT MET. There are four gaps. Three are tests the spec or plan named that don't exist: the AC-42 executor-level test, the AC-6 integration rescan, and the `context-in-run.test.ts` file. The fourth is the e2e run, which the hook doesn't allow.

## Traceability matrix
| ID | Requirement (quoted, short) | Status | Evidence |
|----|-----------------------------|--------|----------|
| S1 | "Shared contracts (both vendored copies)" | MET | server+client `contracts/platform.ts:299-377` identical names (`ContextDocPath`…`ContextAttachmentsUpdate`, `DEFAULT/MAX_PROJECT_CONTEXT_BUDGET`); `trace.ts:94/93 ContextDocApplied`, `:126/125 context_docs: z.array(ContextDocApplied).default([])` |
| S1.done | "both copies export identical new names… both typecheck" | MET | grep (#7) shows both copies; server+client typecheck clean (#2, #3) |
| S1.tests | context-contracts.test.ts cases | MET | server/test/context-contracts.test.ts 15 tests PASS (#2) |
| S2 | "wrapUntrusted neutralises label; PROJECT_CONTEXT_HEADING; renderProjectContextDoc; specs: ProjectContextDoc[]" | MET | reviewer-core/src/prompt.ts:30-54 `.replaceAll('"','&quot;')…replace(/<\/untrusted\s*>/gi…)`; review/run.ts:60 `specs?: ProjectContextDoc[]`; index.ts:19-21 exports |
| S2.done | "typecheck, listed tests pass, helper exported" | MET | #1 typecheck clean, 29/29; server prompt-callers/structured/skills PASS (#2) |
| S2.tests | prompt-project-context.test.ts (5 cases) | MET | reviewer-core/test/prompt-project-context.test.ts:9-79, 5 PASS (#1) |
| S3 | "agent_context_docs / skill_context_docs, PK, FK cascade, index" | MET | server/src/db/schema/context.ts:137-172; 0014_broken_scorpion.sql CREATE TABLE ×2 + FKs `ON DELETE cascade` + 2 indexes |
| S3.done | "0014 creates both tables… no bare NOT NULL on existing table" | MET | migration only CREATEs new tables; no ALTER of existing columns (read in full) |
| S3.tests | "covered by S6/S8 integration tests" | MET | context.it.test.ts 12 PASS (#5) |
| S4 | "listTrackedFiles / readFileBytes; E_PATH_ESCAPE; mock options" | MET | simple-git.ts `containedTarget` sets `code: 'E_PATH_ESCAPE'`, `listTrackedFiles` returns null without `.git`, `ls-files -s -z`; mocks.ts `notCloned/trackedFiles/fileBytes/escapePaths`, ENOENT code |
| S4.done | "both port copies declare both methods; typecheck" | MET | server adapters.ts:241,246; client adapters.ts:198,203; #2/#3 clean |
| S4.tests | git-tracked-files.test.ts | MET | 4 tests PASS (#2) |
| S5 | "constants + pure helpers" | MET | modules/context/constants.ts `MAX_DOC_BYTES = 256 * 1024`, `EXCLUDED_SEGMENTS = new Set(EXCLUDED_DIRS)`; helpers.ts categorise/isEligibleDocPath/decodeStrictUtf8 (fatal) |
| S5.done | "helpers compile with no I/O imports" | MET | helpers.ts imports only a type and `./constants.js` |
| S5.tests | context-helpers.test.ts | MET | 11 PASS (#2) |
| S6 | "ContextRepository methods" | MET | repository.ts:9-168 (all listed methods, `db.transaction` in replace*, both gates in inherited/usedBy) |
| S6.done | "only file in modules/context importing drizzle/db schema" | MET | `grep -rln drizzle-orm\|db/schema modules/context` → repository.ts only |
| S6.tests | covered by context.it | MET | #5 |
| S7 | "ContextScanCache + ProjectContextService + container getter + prompt re-exports" | MET | scan-cache.ts:13 class; container.ts:141-144 lazy `get contextScanCache()`, override :56; platform/prompt.ts re-exports; service.ts:46-229 |
| S7.done | "compiles against ports; cache on container" | MET | service.ts:65 `this.container.contextScanCache`; no module-level instance (grep `new Map` hits are class fields/locals) |
| S7.tests | context-service.test.ts cases | MET | 16 PASS (#6), incl. budget fallback it.each :170, Q1a :149, NFR-9 :182 |
| S8 | "routes, module registration, settings default" | MET | context/routes.ts:29-104 (6 routes, Zod schemas); modules/index.ts:15,44; settings/routes.ts `withBudgetDefault` on GET and PUT |
| S8.done | "routes-smoke passes; GET /settings empty → 8000" | MET | routes-smoke 6 PASS (#2); context.it.test.ts:209 asserts 8000, PASS (#5) |
| S8.tests | context-routes + context.it cases | PARTIAL | All listed cases are present except "add a tracked file, POST rescan → included (AC-6)". absent: context.it.test.ts:225 only times the rescan. |
| S9 | "resolveProjectContext" | MET | run-context.ts:27-135 (effective list :50-55, repo_unavailable :89, budget stop :120-123, info per entry + summary :131) |
| S9.done | "compiles, no Drizzle import" | MET | run-context.ts imports ContextRepository only; #2 clean |
| S9.tests | context-run.test.ts | MET | 11 PASS (#6) |
| S10 | "try/catch resolve, pass specs conditionally, trace specs_read/context_docs" | MET | run-executor.ts diff: try/catch with `runLog.info('… — continuing without project context')`; `...(contextDocs.length > 0 ? { specs: contextDocs } : {})`; `specs_read: contextApplied.filter(...included)`; fallback `context_docs: []`; trace-builder.ts `context_docs: input.contextDocs ?? []` |
| S10.done | "typecheck, existing review tests pass" | MET | reviews/skills-in-run/runs-findings/integration .it PASS (#5); unit 445 PASS (#2) |
| S10.tests | "server/test/context-in-run.test.ts" (5 cases) + context.it extension | PARTIAL | The file is absent (`find server/test -name 'context-in-run*'` → none). context.it.test.ts:245-317 covers AC-41/45/46/47/48/60. The AC-42 case (the repository throws, so the run is `done` with an info line) is absent. |
| S11 | "hooks + contextKeys" | MET | lib/hooks/keys.ts `contextKeys`; hooks/context.ts:18-125 (retry:false :24, setQueryData :65, fetchQuery :129) |
| S11.done | "no component writes raw key arrays" | MET | absent: grep for "context-doc"/"agent-context"/"skill-context" outside keys.ts and tests → 0 hits |
| S11.tests | context.test.tsx | MET | 3 PASS (#3) |
| S12 | "reorder.ts, shared project-context UI" | MET | lib/reorder.ts `moveRow`; components/project-context/{helpers.ts,ContextDocsEditor,DocPreview,CategoryChip,styles}.ts(x) |
| S12.done | "SkillsTab tests pass; shared components import nothing from app/**" | MET | absent: grep `@/app/` in components/project-context → 0; client suite PASS (#3) |
| S12.tests | helpers.test + ContextDocsEditor.test + DocPreview.test (NFR-7) | MET | helpers 8, ContextDocsEditor 11 PASS. The NFR-7 case moved to ContextDocsEditor.test.tsx:151; DocPreview.test.tsx was never created |
| S13 | "page + ProjectContextView + AttachToMenu" | MET | context/page.tsx (reads params, renders the view only); AttachToMenu.tsx:7 `createPortal`, :38 Escape |
| S13.done | "page only reads params; strings from context.json" | MET | page.tsx 11 lines; messages/en/context.json keys present |
| S13.tests | ProjectContextView.test.tsx | MET | 12 PASS (#3) |
| S14 | "nav item + context.json rewrite" | MET | vendor/ui/nav.ts:26 `{ key: "context", label: "Project Context", … href: "/repos/:repoId/context" }`; only `messages/en` exists |
| S14.done | "nav item in WORKSPACE; no .devdigest/specs as only location" | MET | absent: grep "devdigest/specs" in messages/en/context.json → 0 |
| S14.tests | nav test | MET | vendor/ui/nav.test.ts 2 PASS (#3) |
| S15 | "Agent Context tab after Skills" | MET | AgentEditor/constants.ts `{ key: "context", … }` after skills; AgentEditor.tsx:28 `<ContextTab agent={agent} />` |
| S15.done | "tab after Skills; AgentEditor tests pass" | MET | AgentEditor.test.tsx PASS (#3) |
| S15.tests | agent ContextTab.test.tsx | MET | 7 PASS (#3) |
| S16 | "Skill Context tab" | MET | SkillDetailView/constants.ts `SkillTab` adds "context"; SkillDetailView.tsx:136 |
| S16.done | "toTab('context') resolves; tests pass" | MET | the TABS entry exists; SkillDetailView tests PASS (#3) |
| S16.tests | skill ContextTab.test.tsx | MET | 6 PASS (#3) |
| S17 | "budget number input, 1…200,000, save via mutation" | MET | SettingsModels.tsx:39 `?? DEFAULT_PROJECT_CONTEXT_BUDGET`, :48 bound check, :55 `{ project_context_budget: n }` |
| S17.done | "accessible name; saves via existing mutation" | MET | SettingsModels.test.tsx 8 PASS (#3) |
| S17.tests | SettingsModels.test.tsx | MET | :30 shows 8000, :41 sends 4000 |
| S18 | "PromptBlock button aria-expanded; TraceBody badge + Specs read" | MET | PromptBlock.tsx `<button type="button" aria-expanded={open}`; TraceBody.tsx:26 `trace.context_docs ?? []`, :55/:57; runs.json:56 label |
| S18.done | "RunTraceDrawer.test passes" | MET | #3 |
| S18.tests | TraceBody.test.tsx | MET | 5 PASS (#3) |
| S19 | "e2e flow 12-project-context" | MET | e2e/specs/12-project-context.flow.json clicks "Project Context", waits for the `/context` URL, opens the Context tab |
| S19.done | "file parses, follows flow schema" | MET | `jq` parse OK; keys name/description/steps match 10-agent-skills-tab (#8) |
| S19.tests | "none; flow is the test" | MET | n/a, the flow file exists |
| C1 | "Drizzle only in repository.ts in module; thin routes" | MET | context/routes.ts calls service only; drizzle only in context/repository.ts |
| C2 | "scan cache container-owned" | MET | container.ts:143 `this._contextScanCache ??= new ContextScanCache()`; scan-cache.ts has no module-level instance |
| C3 | "adapters implement port; mocks in mocks.ts" | MET | SimpleGitClient/MockGitClient implement both new methods; typecheck clean |
| C4 | "same targeted edit both vendored copies" | MET | #7 identical lines in both copies |
| C5 | "context_docs .default([])" | MET | trace.ts:126 (server), :125 (client) |
| C6 | "no runLog.step; info + continue" | MET | run-executor.ts catch → `runLog.info(...)`; run-context.ts uses `runLog.info` only |
| C7 | "skill docs only in ## Project context" | MET | run-context pushes skill docs to `docs` (specs), not skillBlocks; context.it.test.ts:300 PASS |
| C8 | "omit-when-empty, byte-identical" | MET | run-executor conditional spread; prompt.ts `if (specsBlock)` |
| C9 | "engine knows nothing of agents/DB" | MET | reviewer-core diff adds only types/render helpers |
| C10 | "INJECTION_GUARD and groundFindings unchanged" | MET | absent: no diff in reviewer-core/src/grounding.ts; prompt.ts diff doesn't touch INJECTION_GUARD lines |
| C11 | "budget default applied explicitly" | MET | settings/routes.ts `withBudgetDefault`; service.ts:224-229 `getBudget` |
| C12 | "read migration SQL" | MET | read 0014 in full: new tables only |
| C13 | "pg helper importers are *.it.test.ts" | MET | only context.it.test.ts imports `./helpers/pg.js` among the new tests |
| C14 | "no cross-feature imports" | MET | components/project-context has no `@/app/` imports |
| C15 | "pure business rules, derive" | MET | components/project-context/helpers.ts pure (helpers.test.ts runs it with no React) |
| C16 | "keys from keys.ts, api via lib/api, strings in messages" | MET | hooks/context.ts:6 `import { api } from "../api"` (api.ts:65 wraps apiFetch); contextKeys only |
| C17 | "Checkbox label=path; portal; Escape" | MET | ContextDocsEditor.test.tsx:72 `getByRole("checkbox",{name})` PASS; AttachToMenu portal/Escape |
| C18 | "drag + move-up/down buttons" | MET | ContextDocsEditor.test.tsx:84 move-down PASS |
| C19 | "zero LLM calls from list/scan/attach/settings" | MET | context-service.test.ts:182 PASS; no LLM import in modules/context |
| C20 | "workspace-scoped lookups, 404 before writes" | MET | service.ts:193-197 requireRepo + agentInWorkspace before replace; context.it.test.ts:188 PASS |
| IN1 | "G-1…G-4 and Module interactions (except mcp)" | MET | covered by S1–S19 rows above |
| OUT1 | NG-1…NG-7 not implemented | MET | ProjectContextView.test.tsx:116 (no edit/upload/coverage) PASS; no `.mdx` eligibility (helpers.ts `endsWith('.md')`) |
| OUT2 | `mcp/` untouched | MET | absent: `git diff --stat` mcp → empty; no untracked files under mcp |
| OUT3 | GitHub/CI runner untouched | MET | absent: no CI runner paths in status |
| OUT4 | repo-intel pipeline not edited | MET | absent: `git diff --stat server/src/modules/repo-intel` → empty |
| OUT5 | grounding / INJECTION_GUARD unchanged | MET | see C10 |
| OUT6 | SpecFile / IndexStatus untouched | MET | platform.ts diff adds a new section after :294 only (grep shows new names from :299) |
| OUT7 | skill-body rendering unchanged | MET | context.it.test.ts:310 `prompt_assembly.skills` lacks doc marker; run-executor diff doesn't touch skill blocks |
| AC-1 | "list every git-tracked .md… excluded set, sorted" | MET | service.ts:80-82; git-tracked-files.test.ts (real repo, untracked excluded), context.it.test.ts:118, ProjectContextView.test.tsx:73 PASS |
| AC-2 | "category by first matching rule" | MET | helpers.ts categorise; context-helpers.test.ts PASS |
| AC-3 | "token count over wrapped block" | MET | service.ts:101-103 `count(renderProjectContextDoc(...))`; context-service.test.ts:126 PASS |
| AC-4 | "preview Markdown + Used by N" | MET | ProjectContextView.test.tsx:81 PASS |
| AC-5 | "distinct agents, both gates" | MET | repository.ts:101-128; context.it.test.ts:145 asserts `used_by` 2 with A/B/C/D seeding, PASS |
| AC-6 | "Refresh → rescan, busy state, list replaced" | PARTIAL | UI: ProjectContextView.test.tsx:88 PASS; code: service.ts:139-142 forced scan. Missing: the spec's IT ("add tracked file, POST re-scan → next list includes it") is absent, see context.it.test.ts:225 |
| AC-7 | "footer count + scan time" | MET | ProjectContextView.test.tsx:98 PASS |
| AC-8 | "no clone → not_cloned, empty list" | MET | service.ts:113-121; context-service.test.ts:79 PASS |
| AC-54 | "not_cloned → notice" | MET | ProjectContextView.test.tsx:142 PASS |
| AC-9 | "empty state names types/locations" | MET | ProjectContextView.test.tsx:103 PASS |
| AC-10 | "error state, retry, no auto retry" | MET | hooks/context.ts:24 `retry: false`; context.test.tsx:23, ProjectContextView.test.tsx:110 PASS |
| AC-11 | "first 2000, truncated:true" | MET | service.ts:83-84; context-service.test.ts:87 PASS |
| AC-55 | "truncation notice names cap" | MET | ProjectContextView.test.tsx:147 PASS |
| AC-12 | ">256 KiB → too_large, invalid UTF-8 → unreadable, no tokens" | MET | service.ts:89-98; context-service.test.ts:101 PASS |
| AC-56 | "badges + notice, no attach" | MET | ProjectContextView.test.tsx:152 PASS |
| AC-13 | "non-listed path → 404 doc_not_found" | MET | service.ts:147-148; context.it.test.ts:126-130 PASS |
| AC-14 | "empty/absolute/../\\/NUL → 422 before file access" | MET | platform.ts:303 `ContextDocPath` refine; context-routes.test.ts:12-26 (spy `readFileBytes` not called) PASS |
| AC-15 | "symlink outside clone → unreadable" | MET | service.ts:95-98; git-tracked-files E_PATH_ESCAPE + context-service.test.ts:101 PASS |
| AC-16 | "no edit/create/upload/coverage" | MET | ProjectContextView.test.tsx:116 PASS |
| AC-17 | "Attach to… lists agents and skills with checks" | MET | ProjectContextView.test.tsx:122 PASS |
| AC-57 | "check → appended last" | MET | context.test.tsx:31, ProjectContextView.test.tsx:122, context.it.test.ts:177-180 PASS |
| AC-18 | "sidebar Project Context item" | MET | nav.ts:26; nav.test.ts:6 PASS (e2e part: see FV7) |
| AC-19 | "foreign repo/agent/skill → 404, no data change" | MET | context.it.test.ts:188 (0 rows written), :136; context-service.test.ts:143 PASS |
| AC-20 | "attached first in order, then unattached; per repo; tab after Skills" | MET | agent ContextTab.test.tsx:57, helpers.test.ts:24, context.it.test.ts:181-182 PASS; constants.ts order |
| AC-21 | "check → persisted at end" | MET | ContextDocsEditor.test.tsx:72; context.it.test.ts:176-180 PASS |
| AC-22 | "uncheck removes" | MET | ContextDocsEditor.test.tsx:78 PASS |
| AC-23 | "reorder persisted (move buttons)" | MET | ContextDocsEditor.test.tsx:84 PASS |
| AC-24 | "X of Y independent of filter" | MET | ContextDocsEditor.test.tsx:90 PASS |
| AC-25 | "filter case-insensitive, no PUT" | MET | helpers.test.ts:32 PASS |
| AC-26 | "total updates without network, effective set + heading" | MET | ContextDocsEditor.test.tsx:98, helpers.test.ts:86 PASS |
| AC-27 | "inherited read-only group, dedupe" | MET | agent ContextTab.test.tsx:71, ContextDocsEditor.test.tsx:132 PASS |
| AC-28 | "warning total+budget, marks would-be-skipped" | MET | helpers.test.ts:53, ContextDocsEditor.test.tsx:120, ContextTab.test.tsx:87 PASS |
| AC-29 | "missing badge, remove, excluded from total" | MET | ContextDocsEditor.test.tsx:126, helpers.test.ts:72 PASS |
| AC-30 | "failed save restores, error shown" | MET | ContextDocsEditor.test.tsx:111 PASS |
| AC-31 | "untrusted-block note" | MET | context.json:74; ContextTab.test.tsx:57 PASS |
| AC-32 | "no repo / not cloned → notice, no PUT" | MET | agent ContextTab.test.tsx:102, :111 PASS |
| AC-33 | "Preview renders same Markdown" | MET | ContextDocsEditor.test.tsx:145 PASS |
| AC-34 | "skill tab title, N attached, note, behaviours" | MET | skill ContextTab.test.tsx:60, :69 PASS; editor behaviours shared via ContextDocsEditor |
| AC-35 | "Serializes as panel" | MET | skill ContextTab.test.tsx:77 PASS |
| AC-36 | "skill total updates, no network" | MET | skill ContextTab.test.tsx:85 PASS |
| AC-58 | "skill over-budget warning" | MET | skill ContextTab.test.tsx:97 PASS |
| AC-37 | "effective list: agent, enabled skills in order, first occurrence" | MET | run-context.ts:39-55; context-run.test.ts:72 PASS |
| AC-38 | "read from working tree, not PR head" | MET | run-context.ts:108 `git.readFileBytes(ref, …)` (clone read); context-run.test.ts:92 PASS |
| AC-39 | "include until budget, skip rest `budget`, same block per map-reduce call" | MET | run-context.ts:120-123; context-run.test.ts:98, prompt-project-context.test.ts:50 PASS |
| AC-59 | "absent budget → 8000 for runs and settings response" | MET | service.ts:224-229; settings/routes.ts withBudgetDefault; context-service.test.ts:170, context.it.test.ts:209, ContextTab.test.tsx:95 PASS |
| AC-60 | "saved budget applies to runs/tabs" | MET | context.it.test.ts:207-212 and :245-257 (budget 4000 → `budget` skip) PASS |
| AC-61 | "non-positive-integer → 422, keep previous" | MET | context-routes.test.ts:54 (0,-1,1.5,'abc',200001); context.it.test.ts:216 keeps 4000 PASS |
| AC-40 | "missing/unreadable/too large/outside → skip with reason, continue" | MET | run-context.ts:97-117; context-run.test.ts:116, :127 PASS |
| AC-41 | "clone unavailable → all repo_unavailable, run completes" | MET | run-context.ts:89-91; context-run.test.ts:143, context.it.test.ts:265 (run `done`, specs null) PASS |
| AC-42 | "attachments load fails → info line, status unaffected" | PARTIAL | Code: the run-executor.ts catch logs `project context: could not load attachments (…) — continuing without project context`. Test: only context-run.test.ts:165 ("propagates") exists. The spec's executor-level check is absent: there is no test where the repository throws, the run ends `done`, there is an info line and no error event |
| AC-43 | "each doc separate untrusted block labelled by path, in order" | MET | prompt.ts renderProjectContextDoc; prompt-project-context.test.ts:9 PASS |
| AC-44 | "neutralise delimiter and label-breaking chars" | MET | prompt.ts:31-39; prompt-project-context.test.ts:26 PASS |
| AC-45 | "none included → section omitted, specs null, byte-identical" | MET | prompt-project-context.test.ts:42; context.it.test.ts:281 (`a.user === b.user`) PASS |
| AC-46 | "skill-attached doc never in ## Skills / rules" | MET | context.it.test.ts:300-316 PASS |
| AC-47 | "context_docs entry per effective doc" | MET | run-executor `context_docs: contextApplied`; context.it.test.ts:254 PASS |
| AC-48 | "specs_read = included paths" | MET | context.it.test.ts:258 PASS |
| AC-49 | "label exact, count + tokens meta, collapsed" | MET | runs.json:56 "Project context — attached specs (untrusted)", :43 meta; TraceBody.test.tsx:48 PASS |
| AC-50 | "expand shows full text" | MET | TraceBody.test.tsx:56 PASS |
| AC-51 | "copy to clipboard" | MET | TraceBody.test.tsx:66 PASS |
| AC-52 | "Specs read rows with source / skip reason" | MET | TraceBody.tsx:55-57; TraceBody.test.tsx:75 PASS |
| AC-53 | "old trace → none, no error" | MET | TraceBody.test.tsx:82, context-contracts.test.ts:35 PASS |
| NFR-1 | "list ≤500 ms p95 for 2000 docs" (soft) | MET | context.it.test.ts:225 PASS (soft assertion only, <30 s) |
| NFR-2 | "rescan ≤10 s for 2000 docs" (soft) | MET | same test, logged timing, PASS |
| NFR-3 | "tab total within 100 ms, zero token requests" | MET | ContextDocsEditor.test.tsx:98 PASS |
| NFR-4 | "resolve ≤500 ms for 20×256 KiB" | MET | context-run.test.ts:170, logged `NFR-4 resolve ms=4` (#6) |
| NFR-5 | "reads contained, only tracked doc list readable" | MET | simple-git.ts containedTarget; service.ts:147 snapshot allow-list; git-tracked-files + AC-13/14/15 tests PASS |
| NFR-6 | "content/paths only in untrusted blocks under INJECTION_GUARD" | MET | prompt-project-context.test.ts:9, :79 PASS |
| NFR-7 | "preview: no raw HTML, no remote loads" | MET | ContextDocsEditor.test.tsx:151 PASS; absent: dangerouslySetInnerHTML/rehype-raw in project-context and context page |
| NFR-8 | "checkbox name = path, keyboard reorder, text states, aria-expanded" | MET | ContextDocsEditor.test.tsx:72, :84; TraceBody.test.tsx:56 PASS |
| NFR-9 | "zero LLM calls from page/tabs/scans; ≤ budget per prompt" | MET | context-service.test.ts:182; context-run.test.ts:98 PASS |
| NFR-10 | "one info line per doc + summary" | MET | run-context.ts:85,128,131; context-run.test.ts:150 PASS |
| NFR-11 | "never changes final status; old traces parse" | MET | run-executor try/catch; context.it.test.ts:265 run `done`; context-contracts.test.ts:35 PASS |
| FV1 | reviewer-core `npm run typecheck` · `npm test` | MET | #1 PASS (4 files, 29 tests) |
| FV2 | server `pnpm typecheck` | MET | #2 clean |
| FV3 | server unit `vitest run --exclude '**/*.it.test.ts'` | MET | #2 PASS (41 files, 445 tests) |
| FV4 | server `vitest run .it.test` | MET | #5 PASS (17 files, 98 tests); Docker up (#4) |
| FV5 | "confirm 0014_*.sql exists and is reviewed" | MET | server/src/db/migrations/0014_broken_scorpion.sql read in full |
| FV6 | client `pnpm typecheck` · `pnpm test` | MET | #3 PASS (54 files, 351 tests) |
| FV7 | e2e `./scripts/e2e.sh` (optional) | NOT VERIFIABLE | `./scripts/e2e.sh` is not on the verify allowlist. It needs the full stack and agent-browser |
| FV8 | sync check grep in both vendored trees | MET | #7: matching lines for ContextDocApplied, project_context_budget, listTrackedFiles, readFileBytes in both copies |
| E1 | INJECTION_GUARD/groundFindings change needed? | MET (not triggered) | no diff to the guard text or grounding.ts |
| E2 | migration alters existing tables? | MET (not triggered) | 0014 has only CREATE TABLE plus FKs and indexes on the new tables |
| E3 | existing test fails for other reasons | MET (triggered, reported) | fix-1.md records the prompt-callers/prompt-structured fixture migration (user-approved). Both PASS now (#2) |
| E4 | refine failure not 422 before handler | MET (not triggered) | context-routes.test.ts:12-26 shows 422 with no read |
| E5 | new dependency needed | MET (not triggered) | absent: no package.json or lockfile in git status |
| E6 | vendored copies block identical edit | MET (not triggered) | #7 identical |
| E7 | settings PUT behaviour change for other keys | MET (not triggered) | settings/routes.ts diff wraps only the responses with `withBudgetDefault` |

## Commands re-run
| # | Command | Result | Output tail |
|---|---------|--------|-------------|
| 1 | `cd reviewer-core && npm run typecheck; npm test` | PASS | tsc clean; `Test Files 4 passed (4) Tests 29 passed (29)` |
| 2 | `cd server && pnpm typecheck; pnpm exec vitest run --exclude '**/*.it.test.ts'` | PASS | tsc clean; `Test Files 41 passed (41) Tests 445 passed (445)` |
| 3 | `cd client && pnpm typecheck; pnpm test` | PASS | tsc clean; `Test Files 54 passed (54) Tests 351 passed (351)` (recharts width(0) stderr warnings only) |
| 4 | `docker info` | OK | daemon info returned |
| 5 | `cd server && pnpm exec vitest run .it.test` | PASS | `Test Files 17 passed (17) Tests 98 passed (98)`; context.it.test.ts 12 tests |
| 6 | `cd server && pnpm exec vitest run test/context-service.test.ts test/context-run.test.ts` | PASS | 27 passed; `NFR-4 resolve ms=4` |
| 7 | `grep -rn -e ContextDocApplied -e project_context_budget -e listTrackedFiles -e readFileBytes server/src/vendor/shared client/src/vendor/shared` | PASS | matching lines in both trees (see FV8) |
| 8 | `jq -c . e2e/specs/12-project-context.flow.json` | PASS | parses; 12 steps |
| — | Blocked by hook: `grep … \| sed/awk` pipeline, `grep "a\|b"` alternation pattern, `sed -n` reads, `grep -e "200_000\|200000"` | BLOCKED | readonly-guard(verify) "command not on the verify allowlist". I re-ran each as plain `grep -e` or Read, so no item depends on a blocked command |

## Report discrepancies (claimed vs observed)
- The plan names `server/test/context-in-run.test.ts` (S10) and `client/.../DocPreview/DocPreview.test.tsx` (S12). Neither file exists. tests.md doesn't list them as missing. Their cases moved to context.it.test.ts (AC-41/45/46/47/48) and ContextDocsEditor.test.tsx:151 (NFR-7). The AC-42 case was not moved anywhere.
- tests.md, AC-1 row: "context.it › lists only eligible tracked docs". Observed: context.it.test.ts:120 uses `MockGitClient`, not a real clone as S8.tests asks. Tracked-vs-untracked exclusion is proven only in git-tracked-files.test.ts.
- tests.md, AC-13 row: "deleted .md". Observed: context.it.test.ts:129 requests `docs/deleted.md`, a path that never existed in the fixture. The file is never deleted after a scan.
- tests.md, AC-14 row: "MockGitClient.readFile not called". Observed: the spy is on `readFileBytes` (context-routes.test.ts:16), which is the read path the implementation uses.
- gate2-final.md: "VERIFIED · tests pending". It is superseded by this run, which has no `tests: pending`. Its carried-over C2 PARTIAL and S8.done NOT VERIFIABLE rows are now MET by direct evidence (container.ts:141-144; context.it.test.ts:209).

## Scope check
- Touched, not planned:
  - `.claude/agents/README.md`, `.claude/skills/README.md`, `.claude/skills/execute-plan/SKILL.md`, `.claude/skills/workflow-retro/`
  - `docs/retros/`
  - `docs/README.md`, `docs/specs/README.md`, `docs/features/project-context.md`, `server/CLAUDE.md`: doc-writer per reports/docs.md
  - `server/test/prompt-callers.test.ts`, `server/test/prompt-structured.test.ts`: fix-1, user-approved
  - `server/insights.md`: append-only, allowed
- Planned, not touched:
  - `server/test/context-in-run.test.ts`
  - `client/src/components/project-context/DocPreview/DocPreview.test.tsx`

## Verifier side effects
- git status before/after: 72 entries both times, all ` M` or `??`, no new kinds of entry. I ran no state-changing commands. The hook blocked saving the baseline to a file, so I compared by count and by reading the listing.

## Out of plan observations (≤5)
- server/src/modules/settings/routes.ts:3 imports `drizzle-orm` in a routes file. This was already there before the plan and the diff didn't add it.
- server/src/modules/context/run-context.ts:62 builds a new `ProjectContextService(container)` for each run just to call `getBudget`.
- server/src/modules/settings/routes.ts `withBudgetDefault` replaces only `undefined`/`null`. An invalid stored value is returned as-is, while service.ts:224-229 falls back to 8000 for runs.
- server/src/db/migrations/0014_broken_scorpion.sql has an auto-generated name. The plan refers to it as `0014_*`.
