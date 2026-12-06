# Test Report: PLAN-01 Project Context
**Status:** PARTIAL · **Mode:** A (plan + report)

PARTIAL because AC-42, the AC-6 live rescan and the 3 NOT COVERED items below have no test. No suspected production bugs were found. The client files were run individually. Server, reviewer-core and client typechecks are clean.

## Tests added / modified
| File | Cases | Target (path) | Skills applied |
|------|-------|---------------|----------------|
| reviewer-core/test/prompt-project-context.test.ts | 5 | reviewer-core/src/prompt.ts, review/run.ts | none loaded; package CLAUDE.md conventions followed |
| server/test/context-contracts.test.ts | 15 | vendor/shared contracts (platform.ts, trace.ts) | none loaded |
| server/test/context-helpers.test.ts | 11 | modules/context/helpers.ts | none loaded |
| server/test/context-service.test.ts | 16 | modules/context/service.ts (repository mocked) | none loaded |
| server/test/context-run.test.ts | 11 | modules/context/run-context.ts (repository mocked) | none loaded |
| server/test/context-routes.test.ts | 11 | modules/context/routes.ts and settings validation, via `app.inject` | none loaded |
| server/test/git-tracked-files.test.ts | 4 | adapters/git/simple-git.ts, real temp git repo | none loaded |
| server/test/context.it.test.ts | 12 | context API, settings, review run and trace (Postgres testcontainer) | none loaded |
| client/src/lib/hooks/context.test.tsx | 3 | lib/hooks/context.ts | none loaded |
| client/src/components/project-context/helpers.test.ts | 8 | project-context/helpers.ts | none loaded |
| client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx | 11 | ContextDocsEditor and DocPreview | none loaded |
| client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx | 12 | ProjectContextView and AttachToMenu | none loaded |
| client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx | 7 | agent ContextTab | none loaded |
| client/src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/ContextTab.test.tsx | 6 | skill ContextTab | none loaded |
| client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx | 5 | TraceBody and PromptBlock | none loaded |
| client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.test.tsx | 8 | SettingsModels budget field | none loaded |
| client/src/vendor/ui/nav.test.ts | 2 | vendor/ui/nav.ts, activeKeyFor | none loaded |

I did not invoke any skills (react-testing-library, fastify, onion-architecture, zod and so on). I followed the repo's existing test patterns directly.

## Acceptance coverage
| Req | Requirement | Test (file › name) | Would fail if | Result |
|-----|-------------|--------------------|---------------|--------|
| AC-1 | tracked eligible `.md` only | context.it › lists only eligible tracked docs; git-tracked-files › lists tracked only; ProjectContextView › lists rows | untracked, `.txt` or `node_modules` docs are listed | PASS |
| AC-2 | categoriser | context-helpers › categorise table | specs/insights/docs/other precedence is wrong | PASS |
| AC-3 | tokens = wrapped block | context-service › token count is that of the wrapped block | tokens count the raw body instead of the wrapped block | PASS |
| AC-4 | preview + "Used by N" | ProjectContextView › selecting a row | the preview or used-by count is missing | PASS |
| AC-5 | Used-by distinct, both gates | context.it › Used-by counts | disabled links or other-repo rows are counted, or an agent is counted twice | PASS |
| AC-6 | Refresh, busy label | ProjectContextView › Refresh triggers rescan | no busy label or no rescan | PASS (UI only) |
| AC-6 | rescan picks up a new tracked file | not live-tested | — | NOT COVERED: mock git has no mutation seam. Rescan only timed in context.it, and the cache is replaced via `snapshot(force)`. |
| AC-7 | footer count + relative time | ProjectContextView › footer | count or time is wrong | PASS |
| AC-8 | not cloned | context-service › not_cloned; git-tracked-files › no clone → null | an uncloned repo returns an error or a list | PASS |
| AC-9 | empty-state copy | ProjectContextView › empty state | the copy names only `.devdigest/specs` | PASS |
| AC-10 | no retry, retry button | context.test › does not retry; ProjectContextView › error state | the hook auto-retries or the Retry button is missing | PASS |
| AC-11 | cap 2000 + truncated | context-service › truncates at 2000; ProjectContextView › truncation notice | the cap is off by one or the notice is missing | PASS |
| AC-12 | strict UTF-8 / too_large | context-helpers, context-service › too_large/unreadable; git-tracked-files › invalid bytes | lossy decoding hides invalid UTF-8 | PASS |
| AC-13 | content 404 for non-listed or deleted | context-service › content; context.it | a non-doc path is served | PASS |
| AC-14 | invalid path 422 | context-contracts, context-routes › 422 with no read | a traversal or NUL path reaches the handler | PASS |
| AC-15 | escape → unreadable | git-tracked-files › E_PATH_ESCAPE; context-service | a symlink escape is read | PASS |
| AC-16 | read-only UI | ProjectContextView › read-only | an edit or upload control appears | PASS |
| AC-17 | Attach-to menu state | ProjectContextView › Attach to… | the checks don't reflect `attached_*_ids` | PASS |
| AC-18 | nav item | nav.test.ts | the item is missing or has a wrong href | PASS (e2e flow also exists) |
| AC-19 | workspace scoping | context.it › foreign-workspace agent → 404 and no rows; foreign repo → 404 | a foreign owner is written | PASS |
| AC-20 | per-repo, ordering | context.it › attachments per repo; helpers.test › orderRows; agent ContextTab › order | attachments leak across repos or order is wrong | PASS |
| AC-21 | PUT/GET order | context.it | order is not kept | PASS |
| AC-22 | uncheck removes | ContextDocsEditor › uncheck | uncheck does not remove the path | PASS |
| AC-23 | move-down | ContextDocsEditor › move down | reorder is not saved | PASS |
| AC-24 | "2 of 7" under filter | ContextDocsEditor | the count follows the filter | PASS |
| AC-25 | filter | helpers.test › filterByPath | the match is case-sensitive | PASS |
| AC-26 | total updates sync, no fetch (NFR-3) | ContextDocsEditor and skill ContextTab › no fetch | a token request is issued or the update waits for the PUT | PASS |
| AC-27 | inherited, dedupe | helpers.test; agent ContextTab › inherited | a duplicate row appears or the doc isn't shown under "via skill" | PASS |
| AC-28 | budget warning | helpers.test › budgetPlan; agent ContextTab › warns | the stop-at-first-overflow rule is not applied | PASS |
| AC-29 | missing excluded from total | helpers.test; ContextDocsEditor › missing | a missing doc is counted | PASS |
| AC-30 | rollback on failed save | ContextDocsEditor › failed save | the checkbox is not restored | PASS |
| AC-31, AC-32 | note; not-cloned notice with no PUT | agent ContextTab | the note text is wrong or editing is possible while not cloned | PASS |
| AC-33 | preview heading | ContextDocsEditor › preview | the preview is not rendered | PASS |
| AC-34, AC-35, AC-36, AC-58 | skill tab | skill ContextTab (6 cases) | the skill tab saves wrongly, "Serializes as" is wrong, or the total or warning is wrong | PASS |
| AC-37 | effective list | context-run › effective list | agent, enabled-skill or dedupe order is wrong | PASS |
| AC-38 | working-tree read | context-run › reads current text | the read comes from a stale source | PASS |
| AC-39 | budget stop; map-reduce carries block | context-run › budget; prompt-project-context › map-reduce | the budget doesn't stop or the later chunks lack the block | PASS |
| AC-40 | missing doc doesn't block | context-run | one missing doc aborts the others | PASS |
| AC-41 | no clone | context-run; context.it › no clone | the run fails or the docs are listed as included | PASS |
| AC-42 | attachment lookup failure degrades | context-run › repository failure propagates (contract only) | — | NOT COVERED at executor level (no seam to inject a throwing repository). Needs the production seam or a mock. |
| AC-43, AC-44 | untrusted blocks, label/delimiter escape | prompt-project-context | the label or content breaks out of the delimiters | PASS |
| AC-45 | omit-when-empty, byte-identical | prompt-project-context; context.it › all-skipped prompt equals no-attachments prompt | the prompt differs when nothing is included | PASS |
| AC-46 | skill doc only in Project context | context.it › skill-attached doc | the doc text leaks into `## Skills / rules` | PASS |
| AC-47, AC-48 | trace `context_docs`, `specs_read` | context.it › included + budget-skipped | the trace is missing entries or doesn't parse | PASS |
| AC-49–AC-53 | trace drawer | TraceBody.test (5 cases) | the label, meta, aria-expanded, clipboard, Specs-read rows or old-trace "none" is wrong | PASS |
| AC-54–AC-56 | not cloned / truncated / unusable | ProjectContextView | the notice or the Attach control is wrong | PASS |
| AC-57 | attach appends last | context.test › attach toggle; context.it | the path is not appended last | PASS |
| AC-59, AC-60 | budget default and save | context-service; context.it; SettingsModels.test | the default is not 8000 or the save is wrong | PASS |
| AC-61 | invalid budget 422, value kept | context-contracts; context-routes; context.it › rejected budget; SettingsModels | an invalid value is stored | PASS |
| NFR-1, NFR-2 | scan timing | context.it (soft) | cold scan of 2000 docs takes more than 30 s | PASS (cold 186 ms, rescan 18–23 ms) |
| NFR-3 | no network on toggle | see AC-26 | — | PASS |
| NFR-4 | 20 × 256 KiB resolve | context-run (soft, 5 s ceiling) | resolve takes more than 5 s | PASS (3–4 ms) |
| NFR-5 | containment | git-tracked-files | an escape is read | PASS |
| NFR-6 | injection doc can't change findings | prompt-project-context | doc text alters grounded findings or the score | PASS |
| NFR-7 | no script/remote img | ContextDocsEditor › preview never emits | a script, onerror image or remote image is emitted | PASS |
| NFR-8 | accessible names | checkbox by path; aria-expanded | the checkbox or toggle has no accessible name | PASS |
| NFR-9 | no LLM | context-service › never touches the LLM | the LLM is touched by list, scan, attach or settings | PASS |
| NFR-10 | log lines | context-run › three docs → 4 info lines, `step` never used | the log lines are wrong or `step` is used | PASS |
| NFR-11 | old trace parses | context-contracts | an old trace without `context_docs` fails to parse | PASS |
| AC-18 e2e / SPEC e2e Verify hints | — | — | — | NOT COVERED: e2e. `e2e/specs/12-project-context.flow.json` exists and is owned by the caller. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| `cd reviewer-core && npm test -- prompt-project-context` | PASS | `Tests 5 passed (5)` |
| `cd server && pnpm exec vitest run test/context.it.test.ts test/context-{contracts,helpers,service,run,routes}.test.ts test/git-tracked-files.test.ts` | PASS (Docker present, the IT ran) | `Test Files 7 passed (7) Tests 80 passed (80)`. Run twice; both runs passed. |
| `cd server && pnpm typecheck` | clean | `tsc --noEmit -p tsconfig.json`, no errors |
| `cd reviewer-core && npm run typecheck` | clean | no errors |
| `cd client && pnpm typecheck` | clean | `tsc --noEmit`, no errors |
| client files, each run with `pnpm exec vitest run <file>` | PASS | `context.test.tsx` 3, `helpers.test.ts` 8, `ContextDocsEditor.test.tsx` 11, `ProjectContextView.test.tsx` 12, agent `ContextTab.test.tsx` 7, skill `ContextTab.test.tsx` 6, `TraceBody.test.tsx` 5, `SettingsModels.test.tsx` 8, `nav.test.ts` 2 |
| one full client run | PASS | `pnpm test -- <path>` ignores the filter and ran the whole suite while `helpers.test.ts` and `ContextDocsEditor.test.tsx` already existed: `Test Files 47 passed (47) Tests 308 passed (308)`. Tests added later were run individually. |

## Suspected production bugs (not fixed)
None. Every test passed against the spec.

## Shared harness changes
None.

## Scope check
- Non-test files changed: none. The git status check shows no new modified files outside the pre-existing baseline of modified and untracked files.

## Blockers / requests
- The write-scope guard blocked heredoc output redirection and a Python heredoc edit. I switched to the Write and Edit tools and nothing else was affected.
- AC-42 at executor level (an attachment-repository failure leaves the run `done` with an info line) needs a production seam, for example a `ContainerOverrides` entry for the context repository, or a mock extension.
- AC-6 live rescan after a repository change needs a `MockGitClient` extension, either a mutable `files` option or a `setTracked()` method.
- Existing mock extensions (`notCloned`, `trackedFiles`, `fileBytes`, `escapePaths`) were sufficient otherwise.

## Insights recorded
- none. The findings that bear on this work are documented here rather than in `server/insights.md`.
  - The `pnpm test -- <file>` filter is ignored by the client script and runs the full suite, so use `pnpm exec vitest run <file>`.
  - Vitest runs a `vi.mock` of the context repository to unit-test the service, because the service builds its repository from `container.db` internally.
