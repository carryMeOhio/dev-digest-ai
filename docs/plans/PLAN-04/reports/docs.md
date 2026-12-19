# Documentation Report: Multi-Agent Review (PLAN-04 / SPEC-04)
**Status:** PARTIAL (condensed copy of the doc-writer's hand-back)

The feature page and index entry are written. Several claims were not verified against code because the read-only Bash hook blocked a few greps. Spec status is unchanged because tests are pending.

## Files
| Path | Created / Updated | Type |
|------|-------------------|------|
| docs/features/multi-agent-review.md | Created | feature (sequence diagram, 5 participants, hand-checked) |
| docs/README.md | Updated (one index row) | index |

## Unverified (omitted from docs)
- `markRunStarted` call site in `run-executor.ts` not seen by the writer (only `concurrency` use at `:137,146` confirmed).
- "How it works" / "Limitations" sections (advisory lock, grouping rules, status/cost/wall-clock derivation) rest on plan steps S7–S9 and Gate 2 "MET"; `grouping.ts`, `helpers.ts`, `service.ts`, `repository.ts` were not re-read line by line.
- Client behaviours are described only by component paths.

## Suggested edits for the main thread (not applied; awaiting user agreement)
- `server/CLAUDE.md`: add a `multi-agent` module row (4 routes, start 2–10 agents under one multi-run with capped concurrency, estimates, grouped results; link `docs/features/multi-agent-review.md`) and note `agent_runs.status` now includes `queued`.
- Root `CLAUDE.md` env table: add `MULTI_AGENT_CONCURRENCY` | `4` | per-multi-run cap, integer 1–8.
- `client/CLAUDE.md` route map: add `/multi-agent` and `/multi-agent/[multiRunId]`; drawer and FindingCard now live in `client/src/components/run-trace/` and `client/src/components/findings/`.
- Gate 2 observation: `server/src/app.ts:64-66` hardcodes `variable: 'MULTI_AGENT_CONCURRENCY'` for every `configWarnings` entry.
- After test-writer's tests pass and Gate 2 re-runs as VERIFIED without `tests: pending`, run doc-writer again to set `Status: implemented` on SPEC-04 and its README row and add `Verified by:` lines.

## Scope check
- Files changed outside docs paths: none.
