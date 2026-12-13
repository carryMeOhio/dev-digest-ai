# Retro: PLAN-03 User Evals (/execute-plan)
Date: 2026-12-13 · Session: `bc2d14c3-5f9e-4bf7-932a-9ce9c129266d` · Window: 11:52:48Z → 12:49:22Z (collector `--since` = mtime of impl-W1.md) · Plan: docs/plans/PLAN-03-user-evals.md · Spec: docs/specs/SPEC-03-user-evals.md

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | PLAN-03 VERIFIED_WITH_GAPS (tests pending, SPEC-03 stays `approved`) |
| Wall time / main-thread active | 3394 s (0:57) / 1903 s (0:32) |
| Agents (types) | 12 (implementer ×7 incl. 2 fix runs, architecture-reviewer ×2, plan-verifier ×2, doc-writer ×1; excludes W1) |
| Tokens (in / out / cache read / cache write) | 514 / 177,653 / 14,680,558 / 942,806 |
| Cache hit ratio | 0.94 |
| Cost estimate | $4.93 (estimate). ⚠ `opus` is unpriced in prices.json, so the two Opus reviewer runs (~$1.54 in agent rows) are likely under- or mis-priced; treat total as a floor. |
| Human turns / AskUserQuestion | 3 / 0 |

**Headline findings**
1. The W1 implementer (first agent, ~410 s, 76k tokens) is outside the collector window, so agent/token totals exclude it. Window was derived from the report mtime, which was written after W1 finished.
2. Gate 1 was not first-pass (1 WARNING, 2 SUGGESTION, 0 CRITICAL) and Gate 2 returned VERIFIED_WITH_GAPS, not VERIFIED. Both came from structure, not defects: a cross-module import and unread file bodies.
3. The existing-test break from W3 (no QueryClient in 3 test files) cost a user decision plus a ~11 min fix agent. The plan's Risks section had predicted it.

## 2. Timeline
```mermaid
gantt
  title Agent timeline
  dateFormat  YYYY-MM-DDTHH:mm:ss
  axisFormat  %H:%M
  W2 implementer : a1, 2026-12-13T11:52:48, 604s
  W3 implementer : a2, 2026-12-13T11:52:48, 584s
  W3 test fix : a3, 2026-12-13T12:21:50, 686s
  W4 implementer : a4, 2026-12-13T12:21:51, 734s
  W5 implementer : a5, 2026-12-13T12:33:24, 128s
  W6 implementer : a6, 2026-12-13T12:35:41, 131s
  Gate1 arch (opus) : a7, 2026-12-13T12:37:59, 190s
  Gate1 completeness : a8, 2026-12-13T12:37:59, 81s
  Gate1 fix : a9, 2026-12-13T12:43:12, 37s
  Gate1 arch re-check (opus) : a10, 2026-12-13T12:43:54, 58s
  Gate2 final : a11, 2026-12-13T12:44:57, 152s
  doc-writer : a12, 2026-12-13T12:48:25, 49s
```
Parallelism: 1.68 · Agent time summed 3433 s vs covered wall time 2042 s. W1 is not in the collector window; W2‖W3 and W3-fix‖W4 ran in parallel; W5 started after the W3 fix.

## 3. Per-agent scorecard
| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/tool) | Prompt → report chars | Rating |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------|-----------------------|--------|
| 1 | implementer W2 | sonnet | 19 | 1.42M | 91k | 0.94 | $0.56 | 1/1 | 47 → 5693 | G |
| 2 | implementer W3 | sonnet | 25 | 1.97M | 99k | 0.95 | $0.62 | 1/0 | 47 → 4619 | OK (PARTIAL: broke existing tests) |
| 3 | implementer fix (W3 tests) | sonnet | 17 | 0.59M | 41k | 0.93 | $0.22 | 1/0 | 1177 → 2888 | G |
| 4 | implementer W4 | sonnet | 21 | 1.86M | 107k | 0.94 | $0.65 | 1/1 | 47 → 5575 | G |
| 5 | implementer W5 | sonnet | 16 | 1.31M | 102k | 0.93 | $0.54 | 0/0 | 47 → 3733 | G |
| 6 | implementer W6 | sonnet | 12 | 0.85M | 94k | 0.90 | $0.50 | 0/0 | 212 → 4780 | G |
| 7 | architecture-reviewer | opus | 39 | 2.22M | 88k | 0.96 | $1.24* | 7/0 | 1222 → 11706 | G (useful, but 7 hook blocks) |
| 8 | plan-verifier (completeness) | sonnet | 14 | 0.85M | 87k | 0.90 | $0.39 | 4/0 | 104 → 12746 | OK (many rows PARTIAL: spot-checks) |
| 9 | implementer Gate 1 fix | sonnet | 5 | 0.15M | 31k | 0.78 | $0.12 | 0/0 | 1174 → 2702 | G |
| 10 | architecture-reviewer re-check | opus | 12 | 0.28M | 33k | 0.91 | $0.30* | 4/0 | 643 → 4900 | G |
| 11 | plan-verifier (final) | sonnet | 14 | 0.89M | 82k | 0.91 | $0.40 | 13/0 | 102 → 12647 | OK (13 hook blocks; verify:l06 blocked) |
| 12 | doc-writer | sonnet | 7 | 0.34M | 65k | 0.81 | $0.26 | 2/0 | 129 → 3396 | G |
| main | orchestrator | sonnet | 31 | — | — | — | $0.68 | 0/0 | — | G |
*opus unpriced in collector; figure is the collector's row value, not verified.

## 4. Gates and quality
| Check | Value | Source |
|-------|-------|--------|
| Gate 1 first pass | no (1 WARNING, 2 SUGGESTION) | gate1-arch.md |
| Gate 2 first pass | no (VERIFIED_WITH_GAPS) | gate2-final.md |
| Fix rounds | 2 files (fix-1 after W3 PARTIAL, fix-2 for Gate 1); 1 per gate | fix-*.md |
| NOT MET / DEFERRED | 0 / 6 | gate2-final.md |
| PARTIAL / BLOCKED waves | W3 PARTIAL (existing tests broke) | impl-W3.md |
| Escalations to user | 3 (W3 test fix; Gate 1 fix scope; gaps + security review) | conversation |

## 5. Observations
### Went smoothly
- W2/W3/W4/W5/W6 completed with no deviation requests apart from W3; cache hit 0.90–0.95 on all implementers (agents[0..5]).
- No `NOT MET` row at either gate; vendor/shared parity held; reviewer-core untouched.
### Problems and blockers
- W3 PARTIAL: FindingsPanel/FindingCard/DiffTab tests failed "No QueryClient set" (impl-W3.md; fix-1.md). The plan's Risks section already named this.
- The implementer's own run showed 4 failing test files but only 2 were visible because of output truncation (impl-W3.md Blockers), which required a re-run in the fix agent.
- Guard hook blocks: 7 + 4 + 4 + 13 + 2 across reviewers/verifiers/doc-writer, mostly pipe-alternation greps, `diff -r`, `pnpm verify:l06` (gate1-arch, gate2-final reports).
### Redundant or duplicated work
- redundancy.shared_reads: PLAN-03 plan file read 14 times across 8 agents; eval/routes.ts and run-executor.ts read by reviewer, both verifiers and doc-writer.
- Gate 2 final re-read much that Gate 1 completeness had read (completeness and final both read routes.ts, run-executor.ts, scoring.ts).
### Missed or late-found details
- Plan said "escalate if existing tests break for QueryClient" but also predicted it; a plan step to wrap existing tests in the plan would have saved a round trip.
- The cross-module import of reviews internals (WARNING) came from the plan's own design (S3 helpers in `reviews/` consumed by eval) without a `public.ts` step.
- Plan referenced `QueryClientWrapper` from `@/test/helpers`; it does not exist (fix-1.md).
### User interventions
- 3 human turns: start run, decide test-fix option (a), fix WARNING + CostCell, accept gaps/security review. No AskUserQuestion calls (questions asked in text).

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | plan template / implementation-planner | When a UI step adds a hook-using child to an existing component, add a step listing existing tests to wrap/mock, and confirm helper names exist | impl-W3 Blockers; fix-1 "QueryClientWrapper doesn't exist" | −1 user round trip, ≈ −$0.22 and ~11 min |
| S-2 | plan template | When a module consumes another module's helper, add a step to create `<module>/public.ts` | gate1-arch WARNING S7 | −1 fix round (~$0.12 + re-review $0.30) |
| S-3 | `.claude/` guard hook for read-only agents | Allow `diff -r`, `git grep -e … -e …`, and `pnpm verify:*` | 31 hook blocks across agents 7,8,10,11,12 | fewer wasted turns; allows FV4 to be verified |
| S-4 | `plan-verifier` final mode | Pass the Gate 1 report's MET rows so final mode doesn't re-read the same files; or scope final to commands + changed-since-Gate-1 | shared_reads: routes.ts, run-executor.ts, scoring.ts across #8 and #11 | ≈ −0.3M tokens (~$0.15) |
| S-5 | `implementer` agent | When running `vitest related`, redirect output to a file and list failing files, not the tail | impl-W3: 2 of 4 failing files unseen | −1 diagnostic re-run |
| S-6 | `.claude/skills/workflow-retro/prices.json` | Add an `opus` entry (name differs from model id) | `unpriced_models: ["opus"]` | accurate cost totals |
| S-7 | `execute-plan` skill | Record each wave's start time so retro `--since` can include W1 | W1 missing from collector window | complete retro numbers |

## 7. Comparison with earlier runs
| Metric | This run | Median of PLAN-01, PLAN-02 | Δ |
|--------|----------|----------------------------|---|
| Tokens (total) | 15.80M (excl. W1) | 13.2M | +20% |
| Cost $ | 4.93 (opus unpriced) | 6.24 | n/a (not comparable) |
| Fix rounds | 2 | n/a (not recorded in ledger) | n/a |

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs`. W1 implementer is outside the window (see Summary). Opus runs unpriced. Gate fields in the ledger line were filled from the reports by the orchestrator.
