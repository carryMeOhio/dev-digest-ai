# Implementation Report: Multi-Agent Review · W2
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S4 | DONE | server/src/modules/reviews/repository/run.repo.ts, server/src/modules/reviews/repository.ts | `activeRunsForPull`, `cancelRunIfRunning`, `reapStaleRunningRuns` cover queued and running. Reaper also sets `multi_agent_runs.finished_at` when no column is in flight. `createAgentRun` takes optional `status`, `multiAgentRunId`, `multiAgentPosition` (default `running`). New `markRunStarted` (guarded queued→running, sets `ran_at=now()`). `completeAgentRun` only updates rows still queued/running (REC9). |
| S5 | DONE | server/src/modules/reviews/run-executor.ts | `executeRuns(..., opts?: { concurrency })`. No `opts` → original sequential loop (body moved to private `runJob`). With `opts` → `PQueue`; `markRunStarted` false → save trace and skip; ends with `queue.onIdle()`. |
| S6 | DONE | server/src/modules/reviews/service.ts, server/src/modules/reviews/public.ts | `ReviewService.runQueuedJobs(workspaceId, prId, jobs, { concurrency }, logger)`. `public.ts` exports `ReviewService`, `findingRowToDto`, `Logger` type. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd server && pnpm typecheck | PASS | no errors |
| server vitest related (unit) on 5 changed sources | PASS | 9 files / 63 tests |
| server vitest run reviews.it, runs-findings.it, skills-in-run.it, eval-reaper.it | PASS | 4 files / 16 tests |

## Scope check
- Planned files not touched: none. Touched but not in wave: none.
- Changed by other waves (expected): W1 files; client W4 moves/edits.

## Deviations
- None. No existing tests edited.

## Handoff to test-writer
- S4: AC-16 (reaper fails queued+running, multi-run derives `failed`), REC9 regression (cancelled running single run stays `cancelled`).
- S5: `multi-agent-executor.test.ts`: AC-8, NFR-1, AC-11, AC-12, AC-13, AC-14, AC-17, NFR-5.
- S6: none (covered by S10 integration tests).

## Blockers
- None.

## Notes for reviewers
- `completeAgentRun` change (REC9) also affects single runs.
- `reapStaleRunningRuns` fails queued rows too; shared-DB caveat in plan Risks.
- `markRunStarted` is the only queued→running transition (cancel path clears the bus cancel flag, hence DB guard).
- Sequential path of `executeRuns` is behaviourally unchanged.
- In the concurrent path a run skipped because cancelled while queued saves its trace but does not call `runBus.complete`; `cancelRun` already does.

## Insights recorded
- none
