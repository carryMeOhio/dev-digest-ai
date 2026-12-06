# Architecture Review: l05_project_context (working tree)
**Verdict:** OK (0 WARNING, 1 SUGGESTION) · **Base:** origin/main merge-base @ 3bacd2aaa279eb2c5d0660dfa666d67789761c7f · **Files:** 63 in scope (28 untracked)

I left out the pre-existing paths you named: `.claude/**`, `docs/specs/README.md`, `docs/specs/SPEC-01-*`, `docs/plans/**` and `docs/retros/**`. I also skipped `server/src/db/migrations/meta/*`, which §3 excludes. `origin/main` was not fetched, so it may be stale.

## Routing
| File | Bucket | Rule sources read |
|------|--------|-------------------|
| server/src/modules/context/{routes,service,repository,run-context,scan-cache,helpers,constants}.ts (new) | Server modules | onion-architecture rules/anti-patterns.md, pr-self-review SKILL.md (CRITICAL list, routing), server/CLAUDE.md, server/insights.md, root CLAUDE.md |
| server/src/modules/{index.ts, reviews/run-executor.ts, settings/routes.ts} | Server modules | same |
| server/src/platform/{container,prompt,trace-builder}.ts | Server platform | onion anti-patterns §3/§8, root CLAUDE.md (DI flow) |
| server/src/adapters/git/simple-git.ts, server/src/adapters/mocks.ts | Server adapters | onion anti-patterns §5, root CLAUDE.md |
| server/src/db/schema/context.ts, migrations/0014_broken_scorpion.sql | DB schema / migration | root CLAUDE.md (no boot migrations) |
| server/src/vendor/shared/{adapters.ts, contracts/platform.ts, contracts/trace.ts} | Shared contracts | onion §6, server/insights.md "Vendored shared contracts drift…" |
| client/src/vendor/shared/{adapters.ts, contracts/platform.ts, contracts/trace.ts}, client/src/vendor/ui/nav.ts | Shared contracts (client copy) / vendored UI | same |
| reviewer-core/src/{index,prompt,review/run}.ts | reviewer-core | root CLAUDE.md, server/insights.md (skills / wrapUntrusted / INJECTION_GUARD entries) |
| client/src/app/repos/[repoId]/context/** (page + ProjectContextView, AttachToMenu) | Client | client/CLAUDE.md, pr-self-review CRITICAL list |
| client/src/app/agents/[id]/_components/AgentEditor/** (incl. new ContextTab), client/src/app/skills/[id]/_components/SkillDetailView/** (incl. new ContextTab) | Client | client/CLAUDE.md |
| client/src/app/settings/[section]/.../SettingsModels/*, RunTraceDrawer/_components/{PromptBlock,TraceBody} | Client | client/CLAUDE.md |
| client/src/components/project-context/**, client/src/lib/{hooks/context.ts, hooks/keys.ts, reorder.ts} | Client shared layer | client/CLAUDE.md |
| client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.test.tsx | Client test | (react-testing-library is not in my remit) |
| client/messages/en/*.json, e2e/specs/12-project-context.flow.json | i18n data / e2e (skipped per routing) | — |

## Findings
### [SUGGESTION] W8 — client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx:48
> if (budget.trim() === "" || !Number.isInteger(n) || n < 1 || n > MAX_PROJECT_CONTEXT_BUDGET) {
- Rule: business logic belongs in helpers/hooks, not inline in components (source: react-architecture §5)
- Why: the budget validation rule is written out by hand inside the component and repeats the `SettingsKnown.project_context_budget` Zod constraint (`int().positive().max(200_000)`).
- Fix direction: move it into a pure helper in a colocated `helpers.ts`, or validate with the shared Zod field (`SettingsKnown.shape.project_context_budget`).
- Severity lowered from WARNING to SUGGESTION: this is a small form-validation check that imports its bound from `@devdigest/shared`, so it cannot drift numerically.

## Checked, no violation
| Rule | Files checked | How (import trace / grep / read) | Result |
|------|---------------|----------------------------------|--------|
| S1 | context/routes.ts | import trace: imports only `@devdigest/shared`, `_shared/*` and `./service.js`; every handler calls `ProjectContextService` | NO VIOLATION |
| S2 | modules/context/* | grep `drizzle`: only `repository.ts:1-2`. settings/routes.ts already imported drizzle on the base; the changed lines only wrap `rowsToSettings` | NO VIOLATION |
| S3 | context/service.ts, run-context.ts | read: git and tokenizer are reached through `this.container.git` / `container.tokenizer`; no import from `adapters/` | NO VIOLATION |
| S4 | context/service.ts, run-context.ts | grep `fastify`: only in routes.ts; services take plain `(ws, repoId, …)` args | NO VIOLATION |
| S5 | modules/context/*, reviewer-core/src/prompt.ts | grep `process.env`: no hits | NO VIOLATION |
| S6 | context/service.ts, simple-git.ts, mocks.ts | read: the service throws `AppError` (404 repo/doc/agent/skill not found, 409 `repo_not_cloned`). The adapter throws a plain Error tagged `code: 'E_PATH_ESCAPE'`, not a framework error | NO VIOLATION |
| S7 | reviews/run-executor.ts:18, context/constants.ts:1, platform/container.ts | import trace. `run-executor → context/run-context.js` is a purpose-built cross-module entry function, not a service or repository, and matches the existing `run-executor → intent/service.js` precedent. `context/constants → repo-intel/constants.js` matches the existing blast-radius/repos precedent. `container → modules/context/scan-cache.js` matches `container → modules/repo-intel/service.js` | NO VIOLATION |
| S8 | platform/container.ts, modules/index.ts | read: `ContextScanCache` is created only in the container getter (`??=`, with an override hook). `context` is registered in modules/index.ts | NO VIOLATION |
| S9 | context/routes.ts | read: all 7 routes declare `params` + `response`; GET content has `querystring: ContextDocQuery`; both PUTs have `body: ContextAttachmentsUpdate`, all from `@devdigest/shared`. `OwnerRepoParams` is a local uuid param schema | NO VIOLATION |
| S10 | server/src/app.ts, server/src/server.ts | git grep `migrate`: no hits; neither file is in the diff | NO VIOLATION |
| S11 | adapters/mocks.ts, vendor/shared/adapters.ts | read: no new adapter. The new `GitClient.readFileBytes` / `listTrackedFiles` port methods are mocked in `MockGitClient`, including the `E_PATH_ESCAPE` path | NO VIOLATION |
| S12 | context/scan-cache.ts, container.ts | read: the cache is a class with instance Maps, owned per container; no module-level `new Map()` (plan hot spot C2 holds) | NO VIOLATION |
| K1 | vendor/shared/contracts/{platform,trace}.ts, adapters.ts | read diff: only `zod` used; no drizzle, fastify or server imports | NO VIOLATION |
| K2 | server vs client vendor/shared/{contracts/platform.ts, contracts/trace.ts, adapters.ts} | `git diff --no-index`: platform.ts identical. trace.ts differs only in comments. In adapters.ts the new `readFileBytes` / `listTrackedFiles` additions match; the remaining field drift (`sessionId`, `commitFiles`, `sync`, `diffNameOnly`, the `openrouter` id) was already there on the base and is not part of this change | NO VIOLATION (for this change) |
| K3 | client/src/components/project-context/helpers.ts, lib/hooks/context.ts | read: they use `ContextDoc`, `ContextDocList`, `ContextAttachments` etc. from `@devdigest/shared`. The local `DocRow`, `EffectiveDoc` and `BudgetPlan` are view models, not copies of a contract | NO VIOLATION |
| R1 | reviewer-core/src/{prompt,index,review/run}.ts | import trace: no new imports beyond `./prompt.js` | NO VIOLATION |
| R2 | reviewer-core/src/review/run.ts | read diff: only the `specs` type changed; `groundFindings` and `scoreFromFindings` are untouched | NO VIOLATION |
| R3 | reviewer-core/src/prompt.ts | read diff: `INJECTION_GUARD` unchanged. `wrapUntrusted` is stronger: the label is escaped (`"`, `<`, `>`, CR/LF) and the closing-delimiter escape is now `/<\/untrusted\s*>/gi`. No keyword scanning was added | NO VIOLATION |
| R4 | server/src/platform/prompt.ts, run-executor.ts | read: the new symbols are re-exported from `@devdigest/reviewer-core`; run-executor and context import them through `../../platform/prompt.js` | NO VIOLATION |
| R5 | reviewer-core/src/prompt.ts | read: `ProjectContextDoc` is `{path, content}` and has no skill concept. Skill names are resolved in server `run-context.ts` | NO VIOLATION |
| R6 | run-executor.ts, run-context.ts | read: skill bodies still go through `skills: skillBlocks` (unchanged). Docs attached via skills enter `specs` (`## Project context`), not `## Skills / rules` | NO VIOLATION |
| R7 | reviewer-core/src/prompt.ts, run-executor.ts | read: `specsBlock` is undefined when `specs` is empty, and the executor spreads `specs` only when `contextDocs.length > 0` | NO VIOLATION |
| W1 | app/repos/[repoId]/context/page.tsx | read: 11 lines; it only reads `useParams` and renders `ProjectContextView` | NO VIOLATION |
| W2 | new client components | read paths: route features sit in `_components/<Name>/`. Shared editors live in `components/project-context/` because both the agents and skills routes use them | NO VIOLATION |
| W3 | all new or changed client imports | import trace: no `app/<routeA>` → `app/<routeB>` edges. `ProjectContextView → ../AttachToMenu` stays inside the same route's `_components`. SkillsTab/helpers.ts re-exports from `@/lib/reorder` | NO VIOLATION |
| W4 | components/project-context/**, lib/hooks/context.ts, lib/reorder.ts | import trace: only `@devdigest/ui`, `@devdigest/shared`, `@/lib/*` and siblings; nothing from `app/` | NO VIOLATION |
| W5 | lib/hooks/context.ts | read: new domain file, no `index.ts` barrel | NO VIOLATION |
| W6 | new and changed client files | grep `fetch(`: no hits; hooks use `api.get/post/put` | NO VIOLATION |
| W7 | lib/hooks/context.ts, keys.ts | grep `queryKey: [`: no hits; all keys come from `contextKeys` | NO VIOLATION |
| W8 | ContextDocsEditor, ProjectContextView, ContextTabs, TraceBody | read: ordering, budget and filter logic live in `components/project-context/helpers.ts` and `ProjectContextView/helpers.ts` | 1 SUGGESTION (above); otherwise NO VIOLATION |
| W9 | new `'use client'` files | read imports: no server-only modules, DB or `node:` imports | NO VIOLATION |
| W10 | ContextDocsEditor, DocPreview, TraceBody, SettingsModels | read: strings go through `t(...)`. The `vendor/ui/nav.ts:26` literal `label: "Project Context"` follows the existing NAV entry convention | NO VIOLATION |
| T1 | changed tests | the only changed test is client `RunTraceDrawer.test.tsx`; no server tests import `test/helpers/pg.ts` in this diff | NO VIOLATION |

## Outside remit (≤3, for other reviewers)
- `server/src/modules/context/repository.ts:80-91`: `inheritedForAgent` has no workspace filter on `t.skills`. The caller does check the agent's workspace, but the hot spot asks for the filter to be kept on this join, so a security reviewer should confirm that a cross-workspace `agent_skills` link is impossible.
- `server/src/modules/context/routes.ts:49-56`: `POST /repos/:id/context/rescan` has no `config.rateLimit`. `/settings/test-connection` (`settings/routes.ts:79`) has one, and the rescan does up to 2000 file reads plus a tokenizer pass.
- `server/src/adapters/git/simple-git.ts`, `listTrackedFiles`: calls `lstat(join(dir, path))` with no containment check. It only reads size metadata, not file contents, and reads still go through `containedTarget` (the realpath check is kept and `E_PATH_ESCAPE` is now set). Worth a security look.

## Not checked
- Inline-string sweep (W10) across all new TSX: the read-only guard blocked my regex greps on `placeholder|title|aria-label`. I read ContextDocsEditor (lines 40-160), DocPreview and the changed-line diffs instead. A full Read of AttachToMenu.tsx, ProjectContextView.tsx and the rest of ContextDocsEditor.tsx would settle it.
- The guard also blocked one shell-variable assignment and a `grep -v` on diff markers; I used equivalent commands, so no coverage was lost there.
- `server/src/db/migrations/0014_broken_scorpion.sql`: I did not review its content (table design is outside my remit). The boot-migration check (S10) was done.
