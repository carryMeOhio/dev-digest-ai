# Multi-Agent Review

> Type: reference · Packages: server, client (shared contracts in `@devdigest/shared`) · Last verified: 2026-12-19 @ f4d3936 (working tree, tests written; see Tests and verification)

## Summary
A reviewer picks 2 to 10 agents for one PR, sees a time and cost estimate, and starts them together under one saved multi-run. Agents run in parallel under a per-run concurrency cap, and one agent failing does not stop the others. The results page compares agents in Columns or Tabs and shows deterministic "Where agents disagree" groups. Grouping and estimates make no LLM calls. The Run Trace drawer, `FindingCard` and triage actions are reused.

## How it works

```mermaid
sequenceDiagram
    participant UI as Client (picker / Configure run)
    participant R as multi-agent routes
    participant S as MultiAgentService
    participant DB as MultiAgentRepository
    participant X as ReviewService / executor
    UI->>R: POST /pulls/:id/multi-agent-run {agent_ids}
    R->>S: start()
    S->>DB: createWithRuns (advisory lock, active check, insert)
    DB-->>S: multiRunId + queued run ids (or conflict)
    S-->>UI: 200 MultiAgentRun (or 409 multi_run_active)
    S->>X: runQueuedJobs (not awaited)
    X->>X: markRunStarted queued to running, capped PQueue
    UI->>R: GET /multi-agent-runs/:id (after run events)
    R->>S: get()
    S-->>UI: columns + groups
```

Key behaviours:
- **Atomic start.** The active check and inserts run in one transaction under `pg_advisory_xact_lock(hashtext(pr_id))`, so a double click gives a 409 with `details.multi_agent_run_id` (`server/src/modules/multi-agent/repository.ts`, `service.ts`).
- **`queued` status.** Multi-run columns are inserted `queued`. `markRunStarted` moves one to `running` only if it is still `queued`, so a run cancelled while queued is skipped (`server/src/modules/reviews/repository/run.repo.ts:179`).
- **Capped concurrency.** `executeRuns` takes `opts.concurrency`. Without it the old sequential loop is used, so `POST /pulls/:id/review` (including `{all:true}`) is unchanged (`server/src/modules/reviews/run-executor.ts:74,137,146`).
- **Cancel is never overwritten.** `completeAgentRun` and cancel/reaper only touch rows in `queued`/`running` (`run.repo.ts:120,131,223`). This also applies to single runs.
- **Boot reaper** fails stale `queued` and `running` rows and sets `multi_agent_runs.finished_at` once no column is in flight (`run.repo.ts:131-140`).
- **Grouping** (`server/src/modules/multi-agent/grouping.ts`): findings from different columns match when they share a file, have overlapping line ranges, and share a category or have title-token Jaccard similarity of at least 0.5. Groups are transitive (union-find) and sorted by file, then start line, then id. Findings from the same column never merge directly. Each group has one take per column: for a `done` column the highest severity of its findings in the group or `did_not_flag`; for any other column a null verdict plus the column status. `conflict` is true when a `done` column did not flag the group or the `done` columns' severities differ (`grouping.ts:98-101`). The group label is the highest-severity finding, ties to the earliest column.
- **Status, cost, wall clock** are derived in `server/src/modules/multi-agent/helpers.ts`: `running` while any column is `queued`/`running`; `done` when all done; `partial` when some done and some not; `cancelled` when all cancelled; otherwise `failed`. Total cost is the sum over `done` columns, `null` if any done cost is null or none is done. Wall clock is `null` while running or until `finished_at` is set.
- **Estimates** (`repository.ts` `estimateRows`, `constants.ts`): mean duration and cost over each agent's last 5 `done` local runs across all PRs (CI runs are excluded); null costs are skipped; the last summary is the agent's latest `review` on this PR.
- **Deleted data.** A deleted agent shows as "Deleted agent"; a deleted run is simply absent from the columns (left joins in `columnRows`).
- **Start and finish bookkeeping.** `start()` validates PR and agents (404) before any write, logs start and finish with ids, count, status, wall time and cost only, and sets `finished_at` after the background run ends (`service.ts`).

## Components

| Path | Role |
|------|------|
| `server/src/modules/multi-agent/routes.ts` | 4 routes (below) |
| `server/src/modules/multi-agent/service.ts` | start, get, latest, estimates; start and finish logs |
| `server/src/modules/multi-agent/repository.ts` | transaction, column rows, estimate queries |
| `server/src/modules/multi-agent/grouping.ts`, `helpers.ts`, `constants.ts` | pure grouping and derivations; rate limit |
| `server/src/modules/reviews/{run-executor.ts,service.ts,public.ts}` | capped executor, `runQueuedJobs`, narrow public surface |
| `client/src/lib/hooks/multi-agent.ts` | hooks and `multiRunActiveId` |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown/` | "Pick agents to run" checkbox picker on the PR page |
| `client/src/app/multi-agent/_components/ConfigureRunView/` | Configure run page (`/multi-agent`, optional `?pr=`) |
| `client/src/app/multi-agent/[multiRunId]/_components/MultiAgentResultsView/` | Results page: Columns, Tabs, disagreement section, drawer (`?view`, `?trace`) |
| `client/src/components/run-trace/RunTraceDrawer/`, `client/src/components/findings/FindingCard/` | Drawer and card moved here from the PR route so both routes share them |
| `client/src/vendor/ui/nav.ts` | GLOBAL "Multi-Agent Review" sidebar item |

## Contracts / API

All shapes are Zod schemas in `server/src/vendor/shared/contracts/observability.ts` (copied byte-for-byte to `client/src/vendor/shared/contracts/observability.ts`): `MultiAgentRunRequest`, `MultiAgentRun`, `AgentColumn`, `FindingGroup`, `GroupTake`, `AgentEstimates`, `MULTI_AGENT_LIMITS`.

| Route | Purpose |
|-------|---------|
| `POST /pulls/:id/multi-agent-run` | Start 2-10 unique agents. 404 for unknown PR or agent, 409 `multi_run_active`, rate limited |
| `GET /multi-agent-runs/:id` | One multi-run with columns and groups |
| `GET /pulls/:id/multi-agent` | Latest multi-run of a PR, or `null` |
| `GET /pulls/:id/agent-estimates` | Per-agent mean duration and cost over recent done runs, plus last summary |

Run status values for `agent_runs` are now `queued | running | done | failed | cancelled`.

## Data model
Migration `server/src/db/migrations/0018_tearful_mentor.sql` (additive only): `agent_runs.multi_agent_run_id` (FK, `ON DELETE set null`) with an index, `agent_runs.multi_agent_position` (request order), and `multi_agent_runs.finished_at`.

## Configuration
- `MULTI_AGENT_CONCURRENCY`: per-multi-run cap, integer 1 to 8, default 4. An invalid value falls back to 4 and logs one warning (`server/src/platform/config.ts:88`, `server/src/app.ts:65`).

## Limitations
- Learn and Reply buttons are not wired (Learn is disabled with "Coming soon").
- No history page; only the latest multi-run per PR is reachable by route.
- `POST /runs/:id/cancel` is not workspace-scoped (pre-existing); the results page reuses it.
- Boot reaper assumes one API instance per DB.
- A `queued` column's `started_at` is the creation time until it starts.
- Migrations are not applied on boot: run `pnpm db:migrate` to get `0018`. Renumber it if another branch also adds `0018`.
- MCP is unchanged; a non-finished run reads as "Review is being finalized" in `get_findings` (`mcp/src/tools/get-findings.ts:60`).

## Tests and verification

| Area | Tests |
|------|-------|
| Contracts, config, pure helpers, grouping | `server/test/multi-agent-contracts.test.ts`, `multi-agent-config.test.ts`, `multi-agent-helpers.test.ts`, `multi-agent-grouping.test.ts` |
| Capped executor, service | `server/test/multi-agent-executor.test.ts`, `multi-agent-service.test.ts` |
| Routes, DB, boot reaper, workspace isolation (Docker) | `server/test/multi-agent.it.test.ts` |
| Client helpers, hooks, import boundary | `client/src/app/multi-agent/**/helpers.test.ts`, `client/src/lib/hooks/multi-agent.test.tsx`, `client/src/app/multi-agent/import-boundary.test.ts` |
| Pages and picker | `ConfigureRunView.test.tsx`, `MultiAgentResultsView.test.tsx`, `RunReviewDropdown.test.tsx`, `RunHistory.test.tsx`, `client/src/vendor/ui/nav.test.ts` |

Final verification (`docs/plans/PLAN-04/reports/final-with-tests.md`): `VERIFIED_WITH_GAPS`. Typechecks pass; server unit 642 tests, server integration 133 passed (5 skipped), client 598 tests.

Known coverage gaps (reported by the verifier, not hidden):
- NFR-2: no timed `GET /multi-agent-runs/:id` test (the soft grouping benchmark exists).
- AC-41: `RunStatus`/`LiveLogStream` rendering after a multi start is untested (only `onRunsStarted` is).
- AC-77: no hook-level test of the `["pulls"]` invalidation after a finding action.
- AC-91 to AC-94: drawer internals are mocked in the results test; only the moved drawer's own tests cover them.
- NFR-9: reduced-motion handling (`useMultiAgentResults.ts:27`) is untested.
- AC-101 and e2e flow 13: not run (need `./scripts/e2e.sh`).
- The `.it` test for `POST /review {all:true}` takes about 10 s.

## Sources
Plan: `docs/plans/PLAN-04-multi-agent-review.md`; spec: `docs/specs/SPEC-04-multi-agent-review.md`; reports: `docs/plans/PLAN-04/reports/` (`tests.md`, `final-with-tests.md`). Base commit f4d3936, uncommitted working tree.
