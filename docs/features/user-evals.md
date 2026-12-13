# User Evals

> Type: reference · Packages: server, client · Last verified: 2026-12-13 @ e2867c0 (uncommitted working tree; tests pending)

## Summary
Users turn triaged findings (or hand-written diffs) into frozen eval cases for an agent. They run the agent's snapshotted config over those cases through `reviewPullRequest()`, and the server scores the runs without an LLM judge. Any two completed runs can be compared. Results show on the agent's Evals tab and on the workspace Eval Dashboard (`/eval`). Spec: [`SPEC-03`](../specs/SPEC-03-user-evals.md).

## How it works
```mermaid
sequenceDiagram
  participant UI as Client
  participant R as eval/routes.ts
  participant RS as EvalRunService
  participant DB as Postgres
  participant EX as EvalRunExecutor
  participant RC as reviewPullRequest
  UI->>R: POST /agents/:id/eval-runs
  R->>RS: start(ws, agentId, input)
  RS->>DB: insert eval_runs + pending eval_run_results (snapshots)
  RS-->>UI: 202 { id }
  RS-)EX: execute(runId) (not awaited)
  loop each pending case, in ord order
    EX->>RC: snapshot prompt, skills, frozen diff
    RC-->>EX: findings + dropped + cost
    EX->>DB: saveCaseResult (scored)
  end
  EX->>DB: completeRun (aggregate)
  UI->>R: GET /eval-runs/:id (poll progress)
```

- **Case creation from a finding** requires the finding to be accepted (`must_find`, status `confirmed`) or dismissed (`must_not_flag`, status `draft`, needs `POST /eval-cases/:id/confirm`). The diff is copied from stored `pr_files`; no GitHub or git call is made ([`case-service.ts`](../../server/src/modules/eval/case-service.ts)).
- **Run start** validates, builds the config snapshot (provider, model, agent version, system prompt, strategy, active skills via `activeSkills`), computes `prompt_hash` and `dataset_version`, and inserts the run and one `pending` result row per case. `scope` is `full` if every confirmed case is selected, else `subset` ([`run-service.ts`](../../server/src/modules/eval/run-service.ts)).
- **Execution** is sequential. It reads only the persisted snapshots, passes no repo map, callers, intent or memory, and writes nothing to `agent_runs`, `reviews` or `findings` ([`run-executor.ts`](../../server/src/modules/eval/run-executor.ts)). A diff over `EVAL_MAX_DIFF_TOKENS` fails that case with `diff_too_large`. Other per-case error codes: `llm_timeout`, `structured_output_invalid`, `review_failed`. Logs carry ids, counts and durations only.
- **Scoring and aggregation** are pure functions in [`scoring.ts`](../../server/src/modules/eval/scoring.ts): recall, precision and citation accuracy are `null` when their denominator is 0. [`hashing.ts`](../../server/src/modules/eval/hashing.ts) and [`prompt-diff.ts`](../../server/src/modules/eval/prompt-diff.ts) provide the hashes and the line diff used by compare.
- **Boot reaper:** `buildApp()` marks runs left `running` as `failed` (`api_restarted`) via `EvalRunService.reapStaleRuns` (non-fatal on error, `server/src/app.ts:91`).

## Components
| Path | Role |
|------|------|
| `server/src/modules/eval/routes.ts` | HTTP surface, Zod schemas, per-workspace rate limit on run start |
| `server/src/modules/eval/case-service.ts` | Case CRUD, confirm, finding conversion, diff/expectation validation |
| `server/src/modules/eval/run-service.ts` | Start, list, get, compare, reaper |
| `server/src/modules/eval/run-executor.ts` | Background per-case execution |
| `server/src/modules/eval/dashboard-service.ts` | Workspace dashboard read model |
| `server/src/modules/eval/repository.ts`, `mappers.ts` | Drizzle access (workspace-filtered) and row mapping |
| `server/src/modules/reviews/skills.ts` | `activeSkills` / `skillBlock`, shared with real reviews |
| `server/src/modules/agents/repository.ts` | `deleteById` also deletes the agent's `eval_cases` in one transaction |
| `client/src/lib/hooks/eval.ts` | Data hooks (keys in `client/src/lib/hooks/keys.ts`) |
| `client/src/components/eval/` | Shared pieces: `EvalCaseEditor`, `CaseRow`, `MetricTiles`, `RunProgress`, `RunStatus`, `CostCell`, `ConfirmDialog` |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/_components/EvalCaseAction/` | "Add to evals" action on a finding |
| `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/` | Agent Evals tab |
| `client/src/app/eval/` | `/eval` dashboard and `/eval/[agentId]` (runs table, run detail, compare modal) |

## Contracts / API
Zod schemas: [`server/src/vendor/shared/contracts/eval.ts`](../../server/src/vendor/shared/contracts/eval.ts). The client copy under `client/src/vendor/shared` is kept byte-identical to the server tree.

| Method | Path | Notes |
|--------|------|-------|
| POST | `/findings/:id/eval-case` | 201 `EvalCase`; 409 `finding_not_triaged`, `agent_missing`, `eval_case_exists` (details `case_id`, `agent_id`), `diff_unavailable` |
| GET / POST | `/agents/:id/eval-cases` | list (`EvalCaseList`) / create manual (201) |
| GET / PUT / DELETE | `/eval-cases/:id` | PUT bumps `version` |
| POST | `/eval-cases/:id/confirm` | draft to confirmed |
| POST | `/agents/:id/eval-runs` | 202 `{ id }`; 409 `no_eval_cases`, `provider_key_missing`, `eval_run_in_progress`; 422 `unknown_case`, `too_many_cases` (max 50) |
| GET | `/agents/:id/eval-runs?days=7\|30\|90` | `EvalRunList` |
| GET | `/eval-runs/compare?a&b` | `EvalCompare`; 409 `eval_run_not_completed` |
| GET | `/eval-runs/:id` | `EvalRunDetail` (config snapshot + per-case results) |
| GET | `/eval/dashboard` | `EvalDashboard` |

Manual create/update also return 422 `invalid_diff` and `expectation_outside_diff`.

## Data model
Migrations `0016_grey_red_ghost.sql` and `0017_marvelous_ultimo.sql` in `server/src/db/migrations/`.
- `eval_cases` gained `kind`, `status`, `version`, `source_finding_id` (unique per owner) and timestamps.
- `eval_runs` was recreated: config snapshot, hashes, aggregates; a partial unique index allows one `running` run per agent; FK to `agents` cascades.
- `eval_run_results` (new): one row per case with its frozen snapshot; `case_id` has no FK, so results outlive a deleted case.

## Configuration
No new env vars. The run rate limit (`EVAL_RUN_RATE_LIMIT`, 10 per minute per workspace) only applies when `nodeEnv` is not `test`. Provider keys are checked through `SecretsProvider`. Script: `pnpm verify:l06` in `server/` runs the hermetic `test/eval-*` files.

## Limitations
- Cases run one at a time; there is no cancel.
- Eval prompts exclude repo map, intent and memory by design, so scores can differ from real reviews.
- `kind`/`status` values are enforced by Zod only (no DB CHECK).
- Tests for this feature are still pending, so no acceptance criterion is marked verified.

## Sources
PLAN-03 (User Evals), Gate 2 final: `VERIFIED_WITH_GAPS` (tests pending; typecheck and existing suites pass). Base commit e2867c0, uncommitted changes. Code read: server eval module (routes, case-service, run-service, run-executor, constants), `app.ts`, `client/src/vendor/ui/nav.ts:37`.
