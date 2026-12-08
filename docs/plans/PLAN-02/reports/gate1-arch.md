# Architecture Review: l05_brief (working tree)
**Verdict:** OK (2 WARNING, 2 SUGGESTION) · **Base:** origin/main merge-base @ e582e4d12fbf3a01ae9a5fa13573ef8966d39a9b (not fetched, so it may be stale) · **Files:** 55 (30 untracked)

## Routing
| File | Bucket | Rule sources read |
|------|--------|-------------------|
| server/src/modules/brief/{routes,service,repository,types,prompt,grounding,ranges,constants}.ts (untracked) | server modules | pr-self-review SKILL.md, onion rules/anti-patterns.md, rules/module-layout.md, server/CLAUDE.md, root CLAUDE.md |
| server/src/modules/index.ts, server/src/modules/context/run-context.ts | server modules | same as above |
| server/src/db/schema/reviews.ts, server/src/db/migrations/0015_aberrant_justin_hammer.sql | server db | onion §9, root CLAUDE.md (migrations) |
| server/src/vendor/shared/{index.ts,contracts/brief.ts} | shared contracts | onion §6, server/insights.md (K2) |
| client/src/vendor/shared/{index.ts,contracts/brief.ts} | shared contracts (client copy) | server/insights.md (K2) |
| client/src/lib/hooks/{brief.ts (untracked),keys.ts}, client/src/lib/search-params.ts | client shared lib | react-architecture §3, client/CLAUDE.md |
| client/src/components/diff-viewer/** (6 files) | client shared components | react-architecture §3 |
| client/src/app/repos/[repoId]/pulls/[number]/_components/{DiffTab/*,OverviewTab/*,PrDetailView/*} + BriefCard/** (14 untracked) | client feature | react-architecture §3/§5/§10/§12, client/CLAUDE.md |
| client/messages/en/brief.json | client i18n | client/CLAUDE.md |
| docs/** (plans, specs, README) | not routed (docs) | — |
| server/src/db/migrations/meta/* | skipped per §3.5 | — |

## Findings

### [WARNING] S7 — server/src/modules/brief/service.ts:9
> import { IntentService, stripHtmlComments } from '../intent/service.js';
- Rule: a module must not import another module's internals, service included (source: pr-self-review SKILL.md "What counts as CRITICAL": "a service reaching into another module's internals")
- Why: the brief service builds `new IntentService(container)` itself and imports a helper from the intent module's service file. This is a direct service-to-service edge across modules.
- Severity lowered from CRITICAL to WARNING: there is an established, documented precedent. `server/src/modules/reviews/run-executor.ts:20` imports `IntentService` the same way, server/CLAUDE.md names `ensureIntent` as an entry point other modules consume, and `server/src/db/seed.ts:17` imports `stripHtmlComments`. No cycle (intent does not import brief). The rule-source/precedent contradiction is listed under *Not checked*.
- Fix direction: expose `ensureIntent` and `stripHtmlComments` through a narrow public surface (for example `intent/public.ts` or a container-resolved port), or keep this precedent and record it in onion/insights.

### [WARNING] S7 — server/src/modules/brief/service.ts:10
> import { toBlastRadiusResponse } from '../blast-radius/map.js';
- Rule: a module must not import another module's private helpers (source: pr-self-review SKILL.md CRITICAL list)
- Why: `map.ts` is internal to blast-radius. Before this change its only consumer was `blast-radius/service.ts:5` (confirmed with `git grep`). This is a new cross-module edge with no precedent, unlike the IntentService and run-context edges.
- Severity lowered from CRITICAL to WARNING: it is a pure, stateless mapper with no DB or adapter access, and it creates no cycle.
- Fix direction: promote the mapper to `platform/`, or call a public blast-radius service method that returns `BlastRadiusResponse`.

### [SUGGESTION] S2 — server/src/modules/brief/types.ts:2
> import type * as t from '../../db/schema.js';
- Rule: Drizzle schema used outside `repository.ts`/`db/`. `types.ts` is meant to hold "No Drizzle inference" (source: onion rules/module-layout.md "types.ts"; onion §1)
- Why: `BriefRow`, `BriefValues` and `RepoRow` are inferred from the schema in the module's port file, and through `BriefStore` the service then depends on Drizzle row shapes.
- Severity lowered from WARNING to SUGGESTION: the import is type-only, and `server/src/db/rows.ts` already exists to hold exactly this kind of inferred row type.
- Fix direction: move the `prBrief`/`repos` row types to `server/src/db/rows.ts` and import them from there, as `PullRow` already is.

### [SUGGESTION] W3 — client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/_components/BriefHeader/BriefHeader.tsx:5
> import { VerdictBanner } from "../../../../../VerdictBanner";
- Rule: no cross-feature imports (source: react-architecture SKILL.md §3)
- Why: a component nested under the OverviewTab feature reaches five levels up into the sibling route component `VerdictBanner`.
- No cycle: VerdictBanner.tsx imports only react, next-intl, @devdigest/ui, a shared type and its own files.
- Severity lowered from WARNING to SUGGESTION: the route already treats VerdictBanner as route-shared (`ReviewRunAccordion/ReviewRunAccordion.tsx:12` imports it the same way).
- Fix direction: pass the banner in from OverviewTab or BriefCard as a slot, or promote VerdictBanner to a route-level shared location.

## Checked, no violation
| Rule | Files checked | How (import trace / grep / read) | Result |
|------|---------------|----------------------------------|--------|
| S1 | brief/routes.ts | read imports: only service, _shared/context, _shared/schemas, constants | NO VIOLATION |
| S2 | brief/service.ts, prompt.ts, grounding.ts, ranges.ts, run-context.ts | read imports. drizzle-orm appears only in brief/repository.ts. service uses `db/rows.ts` (sanctioned by its header comment). run-context goes through ContextRepository | NO VIOLATION (except types.ts, above) |
| S3 | brief/service.ts | read: LLM via `c.llm(choice.provider)`, plus `c.repoIntel` and `c.tokenizer`. No `adapters/` import | NO VIOLATION |
| S4 | brief/service.ts | read: takes a structural `BriefLog` interface. No Fastify types | NO VIOLATION |
| S5 | modules/brief/** | grep process.env: none. Errors pass through `redactSecrets` | NO VIOLATION |
| S6 | brief/service.ts | read: 404/409 thrown as `AppError` | NO VIOLATION |
| S7 (other edges) | brief/service.ts:8,11,12; brief/prompt.ts:3 | git grep precedents: `settings/feature-models` (conventions/service.ts:6, intent/service.ts:7), `repo-intel/constants` (blast-radius/service.ts:4, context/constants.ts:1), `intent/constants` (seed.ts:16), `context/run-context` (run-executor.ts:18; `resolveRepoProjectContext` is a new export written for external callers) | NO VIOLATION (precedented, no cycles) |
| S8 | modules/index.ts | diff: `import brief from './brief/routes.js'` plus `brief,` registry entry. No adapter instantiation in the module | NO VIOLATION |
| S9 | brief/routes.ts | read: both routes declare `params: IdParams` (uuid) and `response: {200: PrBriefRecord}` from @devdigest/shared. No body. Same pattern as intent/routes.ts:23,33. Rate limit set via `config.rateLimit` | NO VIOLATION |
| S10 | server/src/app.ts, server/src/server.ts | git grep `migrate(` / `runMigrations`: none | NO VIOLATION |
| S11 | — | no new adapter | NO VIOLATION (N/A) |
| S12 | brief/service.ts | read: `inFlight` is a private instance field, not exported or shared | NO VIOLATION |
| K1 | server/src/vendor/shared/contracts/brief.ts | diff: only `zod` imported | NO VIOLATION |
| K2 | server vs client vendored brief.ts, index.ts | byte counts equal (6909 each). Both diffs are 98 lines with the same 60 unique +/- lines. index.ts diffs identical | NO VIOLATION |
| K3 | client BriefCard/helpers.ts, components/diff-viewer/FileCard | read: `LatestReview` and `FileTarget` are view-model types. Contract types come from @devdigest/shared | NO VIOLATION |
| R1, R5, R7 | — | reviewer-core/src not changed | N/A |
| R2 | brief/grounding.ts, service.ts | read: `groundBrief` drops unknown files, nulls out-of-range lines and clamps lengths before upsert. Output has no model score | NO VIOLATION |
| R3 | brief/prompt.ts | read: `system = \`${SYSTEM}\n\n${INJECTION_GUARD}\``. title, description, intent, blast-radius, diff-stats and changed-ranges are each wrapped with `wrapUntrusted`. Specs go through `renderProjectContextDoc`, which is `wrapUntrusted(doc.path, doc.content)` (reviewer-core/src/prompt.ts:52-53). ranges.ts reads only `@@` header numbers, so neither patch body nor hunk trailing text reaches the prompt | NO VIOLATION |
| R4 | brief/prompt.ts | imports via `platform/prompt.js`, which re-exports `@devdigest/reviewer-core` | NO VIOLATION |
| R6 | brief/prompt.ts | no skill bodies in this prompt | NO VIOLATION |
| W1 | — | no page.tsx changed | N/A |
| W2 | BriefCard/** | placed under `OverviewTab/_components/BriefCard/_components/<Name>/` | NO VIOLATION |
| W3 (other) | BriefCard.tsx:11-12 (`../BlastRadiusCard`, `../IntentCard`) | siblings inside the same OverviewTab feature, composed by its child. Intra-feature | NO VIOLATION |
| W4 | components/diff-viewer/**, lib/search-params.ts, lib/hooks/brief.ts | read imports: no app/feature imports | NO VIOLATION |
| W5 | lib/hooks/brief.ts | domain file, no barrel added | NO VIOLATION |
| W6 | BriefCard/**, DiffTab/**, hooks/brief.ts | grep `fetch(`: none. Calls go through `api.get`/`api.post` | NO VIOLATION |
| W7 | hooks/brief.ts, keys.ts | uses `pullKeys.brief(prId)` | NO VIOLATION |
| W8 | DiffTab helpers.ts, BriefCard helpers.ts | deep-link parsing (`resolveDeepLink`) and review/meta derivation sit in helpers | NO VIOLATION |
| W9 | client changed files | read imports: none server-only | NO VIOLATION |
| W10 | BriefCard/**, DiffTab.tsx | read: text uses `t(...)` from next-intl (`brief.*` keys) | NO VIOLATION |
| T1 | — | no test files changed | N/A |

## Outside remit (≤3, for other reviewers)
- Migration `0015_aberrant_justin_hammer.sql:7` adds `head_sha text NOT NULL` with no default. This fails if `pr_brief` already holds rows. `git grep` found no writers before this change, so the risk is low.
- The `brief_in_progress` 409 guard is an in-memory `Set` on the service instance. It is per-process only and not shared across workers.
- AC-51 deep link: `resolveDeepLink` (DiffTab/helpers.ts) matches `file` only against PR paths by equality and limits `line` to `^\d{1,7}$`. This looks correct; the security reviewer should confirm.

## Not checked
- **Rule source vs precedent contradiction:** pr-self-review marks "a service reaching into another module's internals" as CRITICAL, but `reviews/run-executor.ts:18-20` (already merged) and server/CLAUDE.md treat `IntentService.ensureIntent` and `context/run-context` as consumable cross-module entry points. I did not decide which one wins; I lowered the severity with a reason instead. A maintainer decision recorded in onion `rules/pragmatism.md` or `server/insights.md` would settle it.
- The read-only guard blocked several grep and diff commands: multi-pattern grep of onion rules and `server/insights.md`, `diff` / `git hash-object` on the vendored contracts. As a result: K2 rests on matching byte counts and matching diff lines rather than a full file diff, and `server/insights.md` was not searched for a cross-module-import entry. A full `git diff --no-index` of the two `brief.ts` copies would settle K2.
- Typecheck impact of the reshaped `PrBrief` contract (intent/blast/risks/history removed) was not checked. The only consumers found are `client/src/lib/types.ts:36` (re-export) and `server/src/db/schema/reviews.ts:81`. Running `pnpm typecheck` in both packages would settle it; that belongs to plan-verifier.
