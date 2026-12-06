# PR Brief

> Type: reference · Packages: server, client (+ `@devdigest/shared`) · Last verified: 2026-12-06 @ e582e4d (working tree, uncommitted; Gate 2 final run 2) · Spec: [SPEC-02](../specs/SPEC-02-pr-brief.md)

## Summary
An on-demand brief for a pull request, shown on the Overview tab. One user click makes one structured LLM call (feature model `risk_brief`) that returns a summary, up to 6 risk areas and up to 8 review-focus items. The model never sees patch text, only changed-line ranges. The brief is stored, flagged stale when the PR head moves, and each file reference deep-links to the Files changed tab.

Status: implemented. SPEC-02 is marked `implemented`; each AC and NFR carries a `Verified by` link to its tests (NFR-6 has no tagged test, so it has no link). One gap was accepted: the e2e flow is not written (see Limitations).

## How it works
```mermaid
sequenceDiagram
    participant UI as BriefCard
    participant R as brief/routes.ts
    participant S as BriefService
    participant I as IntentService
    participant B as repoIntel blast radius
    participant L as LLM (risk_brief)
    participant DB as pr_brief
    UI->>R: POST /pulls/:id/brief/generate
    R->>S: generate(workspaceId, prId)
    S->>S: 409 if prId in flight
    S->>I: ensureIntent (failure = no intent section)
    S->>B: getBlastRadius (degraded = no blast section)
    S->>S: resolveRepoProjectContext (specs)
    S->>L: completeStructured BriefDerivation (60 s timeout)
    S->>S: groundBrief (drop unknown files, null bad lines, clamp)
    S->>DB: upsert (success only)
    S-->>UI: PrBriefRecord
```

- A generation failure returns 200 with `status: "failed"` and a redacted `error`. Nothing is written. If a brief was already stored, its content is returned with `status: "failed"`; otherwise a synthetic empty record is returned and a later GET still gives 404 (`server/src/modules/brief/service.ts:97-139`).
- The prompt uses `INJECTION_GUARD` and `wrapUntrusted`, is built by hand rather than with `assemblePrompt`, and is bounded to 12,000 tokens excluding specs, with at most 300 file rows (`server/src/modules/brief/prompt.ts`, `constants.ts`).
- Ranges come from hunk headers only (`server/src/modules/brief/ranges.ts`).
- Grounding drops items citing files outside the PR and sets `line` to null when it is outside every changed range (`server/src/modules/brief/grounding.ts`).

## Components
| Path | Role |
|------|------|
| `server/src/modules/brief/routes.ts` | The two routes; generate is rate limited |
| `server/src/modules/brief/service.ts` | Orchestration, in-flight guard, failure handling, secret redaction |
| `server/src/modules/brief/repository.ts` | The only Drizzle access (get, upsert, PR files) |
| `server/src/modules/brief/{prompt,ranges,grounding,constants}.ts` | Pure core |
| `server/src/modules/context/run-context.ts` | `resolveRepoProjectContext`: repo-level union of attached docs within the token budget |
| `server/src/platform/blast-radius-map.ts` | Blast mapper, moved out of `modules/blast-radius/` so the brief can reuse it |
| `server/src/modules/intent/public.ts` | Re-export of `IntentService` and `stripHtmlComments` for the brief |
| `client/src/lib/hooks/brief.ts` | `usePrBrief` (404 gives `null`, `retry: false`), `useGenerateBrief` |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BriefCard/` | Card states: skeleton, load error, empty, pending, ready, stale, failed; risk and focus lists |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.ts` | `resolveDeepLink`: `file` is compared only to the PR's file paths |
| `client/src/components/diff-viewer/` | `focus` prop, scroll and focus on the card header, line highlight with `aria-current="location"` |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx` | Tab switch calls `setParams(tabUpdates(t))` |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/helpers.ts` | `tabUpdates(tab)`: returns `{ tab }` for `diff`; for any other tab returns `{ tab, file: null, line: null }`, so leaving Files changed clears the deep link (AC-50) |

## Contracts / API
| Route | Result |
|-------|--------|
| `GET /pulls/:id/brief` | `PrBriefRecord` (with `stale`); 404 `pr_not_found` or `brief_not_found`; no LLM call |
| `POST /pulls/:id/brief/generate` | `PrBriefRecord`; 409 `brief_in_progress`; 429 above 10 per minute |

Schemas: `PrBriefRecord`, `BriefDerivation`, `BriefRiskArea`, `BriefFocusItem` in `server/src/vendor/shared/contracts/brief.ts` (mirrored in `client/src/vendor/shared/`). Deep link params on Files changed: `?tab=diff&file=<path>&line=<n>`.

## Data model
`pr_brief` gained status, error, model, tokens in/out, cost, head SHA and generated-at columns (`server/src/db/schema/reviews.ts`, migration `server/src/db/migrations/0015_aberrant_justin_hammer.sql`). Run `pnpm db:migrate` after pulling.

## Configuration
- Model: the `risk_brief` feature model, resolved by `resolveFeatureModel`; the provider key goes through `SecretsProvider`.
- `intent_layer_enabled` (workspace setting) and `REPO_INTEL_ENABLED` only remove the intent and blast sections; generation still proceeds.

## Limitations
- Generation is manual only; no auto-generation, SSE progress, MCP tool or CI exposure.
- The "prior PRs" block is not built (no data source).
- Risk areas store one line, not a range.
- The prompt token bound is applied before the specs section is added, so specs are limited only by the project-context budget (`prompt.ts:119-130`).
- `redactSecrets` matches `sk-...` and `gh[pousr]_...` key shapes only.
- Follow-up, not verified: the e2e flow `e2e/specs/13-pr-brief.flow.json` (empty state and `?file=` deep link on seeded PR #482) is not written, and `./scripts/e2e.sh` was not run. The e2e halves of AC-29 and AC-47 are covered by unit tests only. This gap was accepted when SPEC-02 was marked implemented.
- NFR-6 (a11y, reduced-motion scroll) has no test tagged with its ID.

## Tests
- Server (unit): `server/test/brief-{contracts,ranges,prompt,grounding,service}.test.ts`, plus the repo-level resolver cases in `server/test/context-run.test.ts`.
- Server (`.it`, needs Docker): `server/test/brief.it.test.ts` covers 404/422, upsert, stale, failure paths, workspace scoping and the 429 on the 11th POST.
- Client: `BriefCard.test.tsx` and `BriefCard/helpers.test.ts`, `DiffTab.test.tsx` and `DiffTab/helpers.test.ts` (deep link), `FileCard.test.tsx` (focus and line highlight), `IntentCard.test.tsx` (`hideRiskChips`), `PrDetailView/helpers.test.ts` (`tabUpdates`), `search-params.test.ts`.

## Sources
Plan: [PLAN-02](../plans/PLAN-02-pr-brief.md). Gate 2 final run 2: [`gate2-final-r2.md`](../plans/PLAN-02/reports/gate2-final-r2.md), VERIFIED_WITH_GAPS (141 of 144 items MET, 2 PARTIAL and 1 NOT VERIFIABLE, all three tied to the missing e2e flow). It supersedes the `tests: pending` run [`gate2-final.md`](../plans/PLAN-02/reports/gate2-final.md). Base commit e582e4d.
