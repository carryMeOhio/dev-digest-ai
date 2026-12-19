# Retro: PLAN-04 Multi-Agent Review (execute-plan, tests, docs)
Date: 2026-12-19 · Session: `2ba7cf7b-72f1-4c39-b8fb-3fd87e52fe9f` · Window: 2026-12-19T11:46:02Z (plan saved) → 16:46:31Z · Plan: docs/plans/PLAN-04-multi-agent-review.md · Spec: docs/specs/SPEC-04-multi-agent-review.md

The window starts when the plan was saved. It excludes the earlier spec-creator and implementation-planner agents (a different workflow). It includes the pipeline, the user-triggered test-writer runs, the second verification and doc passes, and the main thread's own work (security review, CLAUDE.md edits, insights).

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | PLAN-04 VERIFIED_WITH_GAPS (0 NOT MET) · SPEC-04 `implemented` (gaps accepted by the user) |
| Wall time / main-thread active | 18029 s (5:00:29) / 3321 s (0:55:21) |
| Agents (types) | 20 (implementer 8, architecture-reviewer 1, plan-verifier 3, doc-writer 2, test-writer 6) |
| Tokens (in / out / cache read / cache write) | 766 / 331,862 / 35,233,426 / 2,080,553 (total 37,646,607) |
| Cache hit ratio | 0.944 |
| Cost estimate | $12.35 (estimate; price table not stale). ⚠ `opus` is unpriced (`unpriced_models: ["opus"]`), so the Opus reviewer and the Opus part of the main thread are missing: the real cost is higher. |
| Human turns / AskUserQuestion | 10 / 0 |

**Headline findings**
1. The pipeline itself ran clean: 8 implementer waves all `DONE`, Gate 1 and Gate 2 first pass, 0 fix rounds, 0 hook blocks on any implementer (`agents[0..7].error_counts = {}`).
2. 42 guard-hook blocks hit the read-only agents (verifiers, reviewer, doc-writers, test-writers), always on harmless commands such as greps with `|`, `diff -r`, output redirection and `md5sum`.
3. Tests cost more than the code: the 6 test-writer runs used 6.42M tokens vs 5.75M for the 8 implementers. The first 2 test-writer runs ended PARTIAL because the agent ran out of budget, so the work was split into 3 parallel slices.

## 2. Timeline
```mermaid
gantt
  title Agent timeline (UTC)
  dateFormat  YYYY-MM-DDTHH:mm:ss
  axisFormat  %H:%M
  1 implementer W1 : a1, 2026-12-19T11:47:42, 152s
  2 implementer W2 : a2, 2026-12-19T11:50:24, 68s
  3 implementer W4 : a3, 2026-12-19T11:50:25, 112s
  4 implementer W3 : a4, 2026-12-19T11:51:42, 178s
  5 implementer W5 : a5, 2026-12-19T11:52:29, 69s
  6 implementer W6 : a6, 2026-12-19T11:52:29, 101s
  7 implementer W7 : a7, 2026-12-19T11:52:29, 156s
  8 implementer W8 : a8, 2026-12-19T11:54:50, 34s
  9 architecture-reviewer : a9, 2026-12-19T11:55:35, 164s
  10 plan-verifier : a10, 2026-12-19T11:55:35, 82s
  11 plan-verifier : a11, 2026-12-19T11:58:31, 228s
  12 doc-writer : a12, 2026-12-19T16:15:26, 55s
  13 test-writer : a13, 2026-12-19T16:17:58, 97s
  14 test-writer : a14, 2026-12-19T16:20:23, 283s
  15 test-writer : a15, 2026-12-19T16:20:23, 128s
  16 test-writer : a16, 2026-12-19T16:25:58, 354s
  17 test-writer : a17, 2026-12-19T16:25:58, 401s
  18 test-writer : a18, 2026-12-19T16:25:58, 382s
  19 plan-verifier : a19, 2026-12-19T16:33:21, 305s
  20 doc-writer : a20, 2026-12-19T16:39:25, 68s
```
| # | Agent | Description | Start (UTC) | Duration (active) | Parallel with | Resumes |
|---|-------|-------------|-------------|-------------------|---------------|---------|
| 1 | implementer | W1 contracts, migration, config | 11:47:42 | 152 s | — | 0 |
| 2 | implementer | W2 reviews module | 11:50:24 | 68 s | #3, #4 | 0 |
| 3 | implementer | W4 client groundwork | 11:50:25 | 112 s | #2, #4 | 0 |
| 4 | implementer | W3 multi-agent module | 11:51:42 | 178 s | #3, #5–#7 | 0 |
| 5 | implementer | W5 PR picker | 11:52:29 | 69 s | #4, #6, #7 | 0 |
| 6 | implementer | W6 Configure run | 11:52:29 | 101 s | #4, #5, #7 | 0 |
| 7 | implementer | W7 results page | 11:52:29 | 156 s | #4–#6, #8 | 0 |
| 8 | implementer | W8 e2e flow | 11:54:50 | 34 s | #7 | 0 |
| 9 | architecture-reviewer | Gate 1 architecture | 11:55:35 | 164 s | #10 | 0 |
| 10 | plan-verifier | Gate 1 completeness | 11:55:35 | 82 s | #9 | 0 |
| 11 | plan-verifier | Gate 2 final (tests pending) | 11:58:31 | 228 s | — | 0 |
| 12 | doc-writer | feature doc | 16:15:26 | 55 s | — | 0 |
| 13 | test-writer | run 1 (server pure-unit) | 16:17:58 | 97 s | — | 0 |
| 14 | test-writer | run 2 server slice | 16:20:23 | 283 s | #15 | 0 |
| 15 | test-writer | run 2 client slice | 16:20:23 | 128 s | #14 | 0 |
| 16 | test-writer | run 3 slice A (picker, nav, RunHistory) | 16:25:58 | 354 s | #17, #18 | 0 |
| 17 | test-writer | run 3 slice B (ConfigureRunView) | 16:25:58 | 401 s | #16, #18 | 0 |
| 18 | test-writer | run 3 slice C (results view) | 16:25:58 | 382 s | #16, #17 | 0 |
| 19 | plan-verifier | final with tests | 16:33:21 | 305 s | — | 0 |
| 20 | doc-writer | second pass | 16:39:25 | 68 s | — | 0 |

Parallelism: 1.66 (1.0 = fully sequential) · Agent time summed 3416 s vs covered wall time 2052 s. The gaps in the wall clock (for example 12:02Z → 16:15Z) are time waiting for the user.

## 3. Per-agent scorecard
Rating key: G = Good · OK · ⚠ = Needs attention. Per-agent cost is `n/a` (the collector returned `cost_usd = null` for agents).

| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/deny/tool) | Prompt → report chars | Efficiency | Accuracy | Scope | Handoff | Model fit |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------------|------------------------|-----------|----------|-------|---------|-----------|
| main | orchestrator | sonnet (opus earlier) | 82 | 19,905,933 | n/a | n/a | n/a | n/a | — | ⚠ | G | G | G | OK |
| 1 | implementer W1 | sonnet | 8 | 576,686 | 82,852 | 0.854 | n/a | 0/0/0 | 55 → 3,684 | G | G | G | G | G |
| 2 | implementer W2 | sonnet | 8 | 620,976 | 92,928 | 0.862 | n/a | 0/0/0 | 55 → 4,050 | G | G | G | G | G |
| 3 | implementer W4 | sonnet | 16 | 823,524 | 64,816 | 0.930 | n/a | 0/0/0 | 55 → 4,491 | G | G | G | G | G |
| 4 | implementer W3 | sonnet | 10 | 804,350 | 98,203 | 0.886 | n/a | 0/0/0 | 55 → 3,598 | G | G | G | G | G |
| 5 | implementer W5 | sonnet | 7 | 482,833 | 81,628 | 0.845 | n/a | 0/0/0 | 55 → 3,899 | OK | G | G | G | G |
| 6 | implementer W6 | sonnet | 11 | 869,038 | 95,427 | 0.898 | n/a | 0/0/0 | 55 → 4,584 | G | G | G | G | G |
| 7 | implementer W7 | sonnet | 13 | 1,104,388 | 107,248 | 0.908 | n/a | 0/0/0 | 55 → 4,561 | G | OK | G | G | G |
| 8 | implementer W8 | sonnet | 7 | 466,084 | 75,671 | 0.854 | n/a | 0/0/0 | 55 → 2,227 | G | G | G | G | G |
| 9 | architecture-reviewer | opus (override) | 27 | 1,584,340 | 89,886 | 0.943 | n/a (unpriced) | 8/0/0 | 1,746 → 10,809 | OK | G | ⚠ | G | OK |
| 10 | plan-verifier (completeness) | sonnet | 10 | 576,226 | 69,752 | 0.877 | n/a | 7/0/0 | 112 → 10,801 | G | G | ⚠ | G | G |
| 11 | plan-verifier (Gate 2) | sonnet | 21 | 1,689,590 | 106,348 | 0.941 | n/a | 7/0/0 | 110 → 19,420 | OK | G | ⚠ | G | G |
| 12 | doc-writer | sonnet | 8 | 475,258 | 73,758 | 0.842 | n/a | 3/0/0 | 145 → 4,707 | G | OK | OK | OK | G |
| 13 | test-writer run 1 | sonnet | 11 | 875,517 | 96,970 | 0.887 | n/a | 1/0/0 | 130 → 4,871 | OK | G | OK | ⚠ | OK |
| 14 | test-writer server | sonnet | 21 | 2,191,807 | 141,216 | 0.939 | n/a | 1/0/0 | 1,194 → 5,682 | OK | G | OK | G | G |
| 15 | test-writer client (run 2) | sonnet | 11 | 540,730 | 60,645 | 0.901 | n/a | 1/0/0 | 1,378 → 4,316 | OK | G | OK | ⚠ | OK |
| 16 | test-writer slice A | sonnet | 12 | 630,429 | 64,061 | 0.910 | n/a | 2/0/0 | 1,190 → 5,312 | OK | G | OK | G | G |
| 17 | test-writer slice B | sonnet | 13 | 677,833 | 64,517 | 0.916 | n/a | 1/0/0 | 1,153 → 4,883 | OK | G | OK | G | G |
| 18 | test-writer slice C | sonnet | 18 | 1,503,398 | 112,637 | 0.929 | n/a | 2/0/1 | 1,454 → 7,264 | OK | OK | OK | G | G |
| 19 | plan-verifier (final) | sonnet | 12 | 686,400 | 70,015 | 0.908 | n/a | 6/0/0 | 95 → 10,450 | OK | G | ⚠ | G | G |
| 20 | doc-writer (2nd pass) | sonnet | 9 | 561,267 | 76,983 | 0.861 | n/a | 3/0/0 | 1,134 → 5,358 | G | G | OK | OK | G |

⚠ evidence:
- main, Efficiency: `main_thread.tokens_total` 19.9M vs 17.7M for all 20 subagents together (session total 37.6M). The main thread spent 82 turns re-reading a very long cached context (cache hit 0.944), including work outside the pipeline (security review, CLAUDE.md edits, insights).
- #9, #10, #11, #19, Scope: 8, 7, 7 and 6 `hook_block` errors on read-only commands; their own reports say each was replaced by an allowed equivalent (nothing was worked around).
- #13, #15, Handoff: both returned `PARTIAL` (budget ran out); `tests.md` lists the unwritten ACs.
- #7, Accuracy OK: reported an i18n gap it could not fix (no "Done" label in W4's `runs.json`); see section 5.

## 4. Gates and quality (plan runs)
| Check | Value | Source |
|-------|-------|--------|
| Gate 1 first pass | yes | gate1-arch.md (0 findings), gate1-completeness.md (0 NOT MET; 4 PARTIAL only because tests are not run in that mode) |
| Gate 2 first pass | yes | gate2-final.md (VERIFIED, `tests: pending`) |
| Fix rounds (cap 2 per gate) | 0 | no `fix-*.md` |
| NOT MET / DEFERRED | 0 / 47 | gate2-final.md. Later `final-with-tests.md`: 0 NOT MET, 5 PARTIAL, 4 NOT VERIFIABLE, 0 DEFERRED |
| PARTIAL / BLOCKED waves | 0 / 0 | impl-W1…W8.md (all DONE) |
| Escalations to user | 1 | accept the final gaps (conversation) |

## 5. Observations
### Went smoothly
- All 8 waves `DONE` with no blockers; the 55-character spawn prompts (`spawn_prompt_chars = 55`) gave reports of 2.2–4.6k characters (impl-W1…W8.md).
- Gate 1 and Gate 2 passed at the first attempt with no fix list (gate1-arch.md: 0 findings; gate2-final.md: VERIFIED).
- Parallel waves W2/W4 and W5/W6/W7 and the 3 test-writer slices ran concurrently (`timeline.parallelism = 1.66`), and none of them touched the same file (impl-W5…W7 scope checks).
- Cache hit ratio 0.944 across the session; every agent ≥ 0.84.
### Problems and blockers
- 42 hook blocks in total (arch 8, completeness 7, Gate 2 7, final 6, doc-writers 3 + 3, test-writers 1+1+1+2+1+2). Causes in the reports: grep patterns containing `|`, `diff -r`, `md5sum`, output redirection and heredocs, `sed -i`, inline interpreters. Each agent re-ran the check in another form, so time was lost rather than work.
- test-writer runs 1 and 2 (client slice) ended PARTIAL because of budget (tests.md). The work was redone as 3 parallel slices, so the 6 runs cost 6.42M tokens vs 5.75M for the whole implementation.
- `pnpm test -- <file>` ran the whole client suite (about 3.5 minutes) for 3 test-writers (#15, #17, #18); slice B alone is the longest agent at 401 s.
- doc-writer #12 had to stay PARTIAL on 4 claims it could not grep, and #20 refused to set `implemented` because the user's acceptance reached it only through the main thread; the main thread edited the spec itself.
- #18 hit one tool error (2 fixture failures caused by inherited `end_line`), fixed before reporting.
### Redundant or duplicated work
- `redundancy.shared_reads` lists 9 files read by several actors. Intended: the plan file (main + 8 agents, by path). Avoidable: `tests.md` by #14, #19, #20; `run-executor.ts` by #2, #14, #20; `SPEC-04-multi-agent-review.md` by #14 and #20; `gate2-final.md` by #12 and #19. `redundant bash`: none.
- Test-writer prompts carried 1.1–1.5k characters of pasted instructions (`spawn_prompt_chars` 1,153–1,454) against 55 for implementers; most of it re-lists AC ids that sit in the spec and plan.
### Missed or late-found details
- The plan said click "Run review" but the real label is "Run Review" (impl-W4, impl-W5 and impl-W8 each recorded a deviation).
- W7 found at the end that `runs.json` (owned by W4) lacked a "Done" status label and score labels, so done columns show the numeric score as status text (impl-W7 deviation).
- Order of columns and wall-clock duration could not be derived from the existing schema, which led the planner to add REC8 (two extra columns) after the spec was approved (PLAN-04 REC8). The spec's AC-1 and AC-22 did not say where order and finish time come from.
- Spec NG-12 (drawer has no Escape-to-close and no rejected-findings list) contradicted the user's description of the drawer; spec-creator caught it, which is outside this window.
### User interventions
- 10 human turns, 0 AskUserQuestion. Decisions: model switch to Sonnet and start `/execute-plan`; run `/security-review`; approve doc-writer; apply the CLAUDE.md edits; run test-writer, then run it again for the server remainder and for the client; run the final verification; accept the final gaps; run insights and this retro.

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | `.claude/agents/hooks/write-scope-guard.sh` and the verify allowlist | Allow `|` inside quoted grep patterns, `diff -r`, `md5sum`, `jq`, and `pnpm exec vitest run <file>`; keep blocking redirection and `sed -i`. | 42 `hook_block` errors across 12 agents (`agents[8..19].error_counts`); each report notes it re-ran the command another way. | ≈ −40 retried tool calls per full run; shorter verifier runs (#11 228 s, #19 305 s). |
| S-2 | `/execute-plan` hand-off section, `test-writer.md` | Run test-writer from the start as parallel slices (server unit, server it, client helpers, client components) with one sentence of scope each, instead of one run for the whole plan. | #13 and #15 PARTIAL (tests.md); 6.42M tokens vs 5.75M for implementation. | ≈ −2 PARTIAL reports and one re-run cycle per plan; the second pass would not need to re-read tests.md. |
| S-3 | `test-writer.md` and client `insights.md` | State "use `pnpm exec vitest run <file>`, `pnpm test -- <file>` runs the whole suite" in the agent prompt. | #15, #17, #18 each triggered a full 70+ file run; slice B took 401 s. | ≈ −2–3 minutes per test-writer run; fewer unrelated flakes (BriefCard timeout seen once). |
| S-4 | `doc-writer.md` / execute-plan §6 | Let the spawn prompt carry a flag `gaps_accepted_by_user: true` (set by the main thread only after a direct user reply) so doc-writer can set `implemented`; otherwise have the main thread do it deterministically. | #20 declined, main thread edited SPEC-04 and the README by hand. | −1 manual step; no extra agent. |
| S-5 | Plan template (`implementation-planner.md`) | In the wave table, put every new i18n key and every UI label in W4's file list and check labels against the real strings before writing step text. | impl-W4/W5/W8 label deviation, impl-W7 missing "Done" key. | ≈ −4 deviation notes and 0 late discoveries in the last wave. |
| S-6 | `docs/specs` spec-creator checklist | Add a check: for every ordered or timed value in an AC, name the column or event it comes from. | PLAN-04 REC8 added `multi_agent_position` and `finished_at` after approval. | Avoids a plan-time schema change and a user decision round. |
| S-7 | `.claude/skills/workflow-retro/prices.json` | Add an entry for the `opus` alias (and the exact model id). | `unpriced_models: ["opus"]`; the $12.35 estimate excludes #9 (1.58M tokens) and the Opus part of the main thread. | The cost line becomes complete instead of understated. |

## 7. Comparison with earlier runs
Earlier plan runs in the ledger: PLAN-01, PLAN-02, PLAN-03 (3 runs, fewer than 5). The earlier ledger lines did not include test-writer runs.

| Metric | This run | Median of last 5 similar | Δ |
|--------|----------|--------------------------|---|
| Tokens (total) | 37,646,607 | 14,829,761 | +154% |
| Output tokens | 331,862 | 179,210 | +85% |
| Cost $ (priced models only) | 12.35 | 4.93 | +151% |
| Fix rounds | 0 | 1 | −1 |
| Agents | 20 | 12 | +8 |
| Wall time | 18,029 s (includes waiting) | 2,267 s | n/a (not comparable) |

The difference comes mostly from work earlier runs did not include in their window (6 test-writer runs = 6.42M tokens, 2 verification passes, a security review, docs and CLAUDE.md edits) and from a larger change (4 routes, a migration, 3 new pages).

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs`, run with `--since 2026-12-19T13:46:02` (local time of the plan file). Token usage is counted once per `message.id`; cache reads are included in token totals.
- Wall time includes the time the session waited for the user; use `main_active_s` for effort. Timestamps are UTC.
- `main_thread.cost_usd`, `main_thread.errors` and per-agent `cost_usd` were `null` in the collector output; the session-level estimate is the only cost figure, and it excludes unpriced `opus`.
- Spec-creator and implementation-planner agents ran before the window and are not counted.
