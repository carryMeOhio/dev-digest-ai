# Architecture Review: feature-a (working tree vs merge-base origin/main)
**Verdict:** OK (0 CRITICAL, 0 WARNING, 0 SUGGESTION) · Base: merge-base 1b11fc7c (not fetched, may be stale) · Files: 108 (51 untracked), excluding ci/ and agent-runner/. Model: opus (plan touches shared contracts and DB schema). Condensed copy of the reviewer's hand-back.

## Findings
None.

## Checked, no violation
Server onion rules S1–S10, S12 (routes thin; Drizzle only in repositories; no concrete adapters in services; Logger not FastifyRequest; config parsed in `loadConfig`; 409 via `AppError`, 404 via `NotFoundError`; multi-agent reaches reviews only through `reviews/public.ts`; module registered in registry; every route declares params/body/response schemas; `PQueue` created per `executeRuns` call). Contracts K1–K3 (observability.ts imports only zod + local contracts, copies byte-identical, no re-declared contract types on the client). reviewer-core R4 (no changed server file imports reviewer-core; R1–R3, R5–R7 N/A). Client W1–W10 (thin pages, `_components` colocation, no cross-route imports, shared drawer/FindingCard only from `@/components/**`, no direct `fetch`, query keys only in `keys.ts`, no server-only imports, strings via `useTranslations`). S11 and T1 N/A.

## Outside remit (for other reviewers)
- Tenancy/security: `MultiAgentRepository.columnRows(multiRunId)` and `findingsForReviews(reviewIds)` carry no workspace predicate themselves; reached only after the workspace-scoped `getHeader(workspaceId, id)`. `setFinished(id)` unscoped but internal. Safe by call order; security reviewer should confirm NFR-6. Advisory-lock and estimate SQL use bound parameters only.
- Concurrency: `completeAgentRun` guard also changes single runs; needs integration-test coverage (none added in this diff; test-writer's job).
- Open edge: if `runQueuedJobs` rejects before `executeRuns`, rows stay `queued` until the boot reaper; `.finally` in `service.start` still calls `setFinished`, so `finished_at` can be set while columns are queued.

## Not checked
- Table ownership: `multi-agent/repository.ts` `createWithRuns` inserts into `agent_runs` directly rather than via `ReviewRepository.createAgentRun`. No catalogue rule covers it; no finding recorded (owners to decide).
- Client tests, docs/plans, e2e flow, migration SQL not reviewed against architecture rules (scope cap). Only section headings of onion anti-patterns were read.
