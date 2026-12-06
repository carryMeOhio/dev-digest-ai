# Architecture Review: l05_brief (working tree, PLAN-02 PR Brief, post fix round 1)
**Verdict:** OK (0 WARNING, 2 SUGGESTION) · **Base:** origin/main merge-base @ e582e4d12fbf3a01ae9a5fa13573ef8966d39a9b (not fetched, so it may be stale) · **Files:** 64 (36 untracked; 28 tracked, including the deleted `server/src/modules/blast-radius/map.ts`)

## Routing
| File | Bucket | Rule sources read |
|------|--------|-------------------|
| server/src/modules/brief/{routes,service,repository,types,prompt,grounding,ranges,constants}.ts (untracked) | server modules | pr-self-review SKILL.md (routing table and CRITICAL list), server/CLAUDE.md, root CLAUDE.md, gate1-arch.md (a claim to re-check, not used as evidence) |
| server/src/modules/intent/public.ts (untracked), modules/index.ts, modules/context/run-context.ts, modules/blast-radius/service.ts | server modules | same as above |
| server/src/platform/blast-radius-map.ts (untracked, moved from modules/blast-radius/map.ts) | server platform | same, plus platform/container.ts imports (precedent) |
| server/src/db/schema/reviews.ts, migrations/0015_aberrant_justin_hammer.sql | server db | root CLAUDE.md (migrations not run on boot) |
| server/src/vendor/shared/{contracts/brief.ts,index.ts}, client/src/vendor/shared/{contracts/brief.ts,index.ts} | shared contracts | server/insights.md K2 note (cited in the catalogue) |
| server/test/blast-radius-map.test.ts | tests | root CLAUDE.md (Testing conventions) |
| client/src/lib/{hooks/brief.ts,hooks/keys.ts,search-params.ts} | client shared lib | client/CLAUDE.md rules as cited in the catalogue, react-architecture §3 |
| client/src/components/diff-viewer/** (6 files) | client shared components | react-architecture §3 |
| client/src/app/repos/[repoId]/pulls/[number]/_components/{DiffTab/*,OverviewTab/*,PrDetailView/*} plus BriefCard/** (14 untracked) | client feature | react-architecture §3/§5/§10/§12, client/CLAUDE.md |
| client/messages/en/brief.json | client i18n | client/CLAUDE.md |
| docs/** (plans, specs, README) | not routed (docs) | n/a |
| server/src/db/migrations/meta/* | skipped per §3.5 | n/a |

## Findings
### [SUGGESTION] S2 — server/src/modules/brief/types.ts:2
> import type * as t from '../../db/schema.js';
> export type BriefRow = typeof t.prBrief.$inferSelect;
- Rule: Drizzle schema used outside `repository.ts`/`db/` (source: onion §1; server/CLAUDE.md)
- Why: the module's port file (`BriefStore`) infers row shapes from the Drizzle schema, so the service depends on Drizzle row types. Severity lowered from WARNING: the import is type-only, and `server/src/db/rows.ts` already exists for inferred row types such as `PullRow`. Fix round 1 did not address this (it was a Gate 1 SUGGESTION).
- Fix direction: move the `BriefRow`/`BriefValues`/`RepoRow` inferences into `server/src/db/rows.ts` and import them from there.

### [SUGGESTION] W3 — client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/_components/BriefHeader/BriefHeader.tsx:5
> import { VerdictBanner } from "../../../../../VerdictBanner";
- Rule: no cross-feature imports (source: react-architecture §3)
- Why: a component nested in the OverviewTab feature reaches five levels up into the route-level sibling `VerdictBanner`. This creates no cycle: VerdictBanner imports only react, next-intl, @devdigest/ui and its own files. Severity lowered from WARNING: the route already uses VerdictBanner as a route-shared component (`ReviewRunAccordion/ReviewRunAccordion.tsx:12` imports it the same way).
- Fix direction: pass the banner in as a slot from OverviewTab/BriefCard, or promote VerdictBanner to a route-level shared folder.

## Checked, no violation
| Rule | Files checked | How (import trace / grep / read) | Result |
|------|---------------|----------------------------------|--------|
| S1 | brief/routes.ts | read imports: `@devdigest/shared`, `_shared/context`, `_shared/schemas`, `./service`, `./constants`. No repository and no drizzle | NO VIOLATION |
| S2 (rest) | brief/service.ts, prompt.ts, grounding.ts, ranges.ts, context/run-context.ts | read imports: `drizzle-orm` is used only in brief/repository.ts:1. Service uses `db/rows.ts` `PullRow` (type). run-context.ts goes through `ContextRepository` | NO VIOLATION (except types.ts, above) |
| S3 | brief/service.ts | read: LLM via `c.llm(choice.provider)` (line 227), plus `c.repoIntel.getBlastRadius` and `c.tokenizer.count`. No `adapters/` import | NO VIOLATION |
| S4 | brief/service.ts | read plus grep "fastify": no match. Takes a structural `BriefLog` interface (lines 20-23). routes.ts passes `req.log` | NO VIOLATION |
| S5 | modules/brief/** | grep `process.env`: none. Error text goes through `redactSecrets` (lines 32-34, 114). The failure log at line 115 logs only `prId`, `model` and `errorClass`, with no prompt text | NO VIOLATION |
| S6 | brief/service.ts | read: 404 `pr_not_found` / `brief_not_found` / `repo_not_found` and 409 `brief_in_progress` are all thrown as `AppError` | NO VIOLATION |
| S7 | brief/service.ts:8-12, brief/prompt.ts:3, intent/public.ts | import trace. Line 9 now imports `../intent/public.js`, a declared public surface that re-exports `IntentService` and `stripHtmlComments`. Line 10 now imports from `platform/blast-radius-map.js`, so it no longer reaches into blast-radius internals. Line 12 `../context/run-context.js` follows the run-executor.ts:18 precedent, and `resolveRepoProjectContext` is a new export written for external callers. Line 8 `settings/feature-models` follows conventions/service.ts:6 and intent/service.ts:7. Line 11 `repo-intel/constants` follows blast-radius/service.ts. prompt.ts:3 `../intent/constants.js` follows seed.ts. No cycles: intent, context, settings and repo-intel do not import brief | NO VIOLATION. Note: prompt.ts:3 bypasses the new `intent/public.ts` facade. Re-exporting `MAX_BODY_CHARS`/`MAX_TITLE_CHARS` there would make the facade the single entry point |
| S7 (platform edge) | platform/blast-radius-map.ts:2 | read: `import type { BlastResult } from '../modules/repo-intel/types.js'`. This is a type-only platform-to-module edge. The same edge already exists at platform/container.ts:28 (`import type { RepoIntel } from '../modules/repo-intel/types.js'`). It is not module-to-module, so S7 doesn't cover it | NO VIOLATION (precedented) |
| S8 | modules/index.ts | diff: `import brief from './brief/routes.js'` plus the `brief,` registry entry. The module instantiates no adapter | NO VIOLATION |
| S9 | brief/routes.ts | read: both routes declare `params: IdParams` and `response: { 200: PrBriefRecord }` (from `@devdigest/shared`). Neither has a body. POST sets `config: { rateLimit: GENERATE_RATE_LIMIT }` (`{ max: 10, timeWindow: '1 minute' }`). Both handlers derive `workspaceId` from `getContext`, and `requirePull` does a workspace-scoped lookup (repository.ts:11-16, `and(eq(workspaceId), eq(id))`) | NO VIOLATION |
| S10 | server/src/app.ts, server/src/server.ts | git grep `migrate(` / `runMigrations`: no match | NO VIOLATION |
| S11 | n/a | no new adapter (`BriefStore` is a module-local port and has a test seam through `BriefDeps`) | N/A |
| S12 | brief/service.ts:61 | read: `inFlight` is a private instance field, not exported or shared across modules | NO VIOLATION |
| K1 | server/src/vendor/shared/contracts/brief.ts | grep `^import`: only `zod` | NO VIOLATION |
| K2 | server vs client vendored `contracts/brief.ts` and `index.ts` | `git diff --no-index` of each pair: empty output, so the copies are identical | NO VIOLATION |
| K3 | BriefCard/{helpers,constants}.ts, diff-viewer/FileCard | read: contract types (`PrBriefRecord`, `BriefRiskArea`, `BriefFocusItem`, `ReviewRecord`) come from @devdigest/shared. `FileTarget` and `LatestReview` are view-model types | NO VIOLATION |
| R1, R5, R7 | n/a | reviewer-core/src not changed | N/A |
| R2 | brief/grounding.ts, service.ts:242-243 | read: `groundBrief` drops files not in the PR, turns lines outside the changed `@@` ranges into null, and clamps lengths. It runs before `store.upsert`. The output carries no model score | NO VIOLATION |
| R3 | brief/prompt.ts, ranges.ts | read: `system = \`${SYSTEM}\n\n${INJECTION_GUARD}\`` (line 88). title, description, intent, blast-radius, diff-stats and changed-ranges are each passed through `wrapUntrusted` (lines 72, 80, 91-92, 100, 112). Specs go through `renderProjectContextDoc`. ranges.ts reads only the numbers from the `HUNK_RE` capture, so no patch body or trailing hunk text reaches the prompt. Nothing scans for keywords | NO VIOLATION |
| R4 | brief/prompt.ts:2 | imports `platform/prompt.js`, which re-exports from `'@devdigest/reviewer-core'` (platform/prompt.ts:15) | NO VIOLATION |
| R6 | brief/prompt.ts | no skill bodies in this prompt | NO VIOLATION |
| W1 | n/a | no page.tsx changed | N/A |
| W2 | BriefCard/** | placed under `OverviewTab/_components/BriefCard/_components/<Name>/` | NO VIOLATION |
| W3 (rest) | BriefCard.tsx:11-12 (`../BlastRadiusCard`, `../IntentCard`) | siblings inside the same OverviewTab feature (intra-feature) | NO VIOLATION |
| W4 | components/diff-viewer/**, lib/search-params.ts, lib/hooks/brief.ts | diff import trace: only `../FileCard` and type re-exports. No `app/` import | NO VIOLATION |
| W5 | lib/hooks/brief.ts | domain file. No barrel added | NO VIOLATION |
| W6 | BriefCard/**, DiffTab/**, hooks/brief.ts | grep `fetch(`: none. Calls go through `api.get` / `api.post` | NO VIOLATION |
| W7 | hooks/brief.ts, keys.ts:30 | uses `pullKeys.brief(prId)` | NO VIOLATION |
| W8 | DiffTab/helpers.ts `resolveDeepLink`, BriefCard/helpers.ts | read: deep-link parsing lives in helpers. `file` is matched only by equality against PR `files[].path` and is never used as a selector. `line` is limited to `^\d{1,7}$` and must be > 0. FileCard compares `ln.newNo === target.line` | NO VIOLATION |
| W9 | client changed files | read imports: none server-only | NO VIOLATION |
| W10 | BriefCard/**, DiffTab.tsx:183-187 | read: text comes from `t(...)` / `tb("deepLink.*")` via next-intl | NO VIOLATION |
| T1 | server/test/blast-radius-map.test.ts | import-path change only. It does not import `helpers/pg.ts` | NO VIOLATION |

## Outside remit (≤3, for other reviewers)
- `server/src/db/migrations/0015_aberrant_justin_hammer.sql:7` adds `"head_sha" text NOT NULL` with no default. The migration fails if `pr_brief` already holds rows. Gate 1 found no earlier writers, so the risk is low.
- The `brief_in_progress` 409 guard (`service.ts:61` `inFlight`) lives in memory per `BriefService` instance and per process. It is not shared across workers or plugin re-instantiation.
- `redactSecrets` (service.ts:33) covers only `sk-…` and `gh[pousr]_…` shapes. Other provider key formats (for example Anthropic `sk-ant-` is covered, but OpenRouter/Bearer tokens may not be) belong to the security reviewer.

## Not checked
- The read-only guard blocked two commands: a `head`-style `sed` read of run-executor.ts (I used `head` instead), and multi-alternation `grep` patterns over the pr-self-review and onion rule files (I used `git grep -e` instead). As a result, I did not re-read onion `rules/anti-patterns.md` / `module-layout.md` in full this round. The S2 and S7 judgements rest on the catalogue text, server/CLAUDE.md, and import precedents found with `git grep`.
- Rule source vs precedent, carried over from Gate 1 and still unresolved: the pr-self-review CRITICAL list says "a service reaching into another module's internals". `intent/public.ts` re-exports `IntentService` itself, and `context/run-context.ts` has no facade. Both pass here as documented public entry points, following run-executor.ts:18-20 and server/CLAUDE.md, which names `ensureIntent` as consumed by other modules. A maintainer note in server/insights.md defining what counts as a module's public surface would settle it.
- Typecheck after the `PrBrief` contract reshape: fix-1.md reports `pnpm typecheck` passing in server and client, but I did not re-run it (read-only). That belongs to plan-verifier.
