# Retro: PLAN-02 PR Brief (/execute-plan)
Date: 2026-12-06 · Session: `90c2caba-dd23-4b5d-ac59-99e7530b971f` · Window: whole session (19:47Z → 20:25Z) · Plan: docs/plans/PLAN-02-pr-brief.md · Spec: docs/specs/SPEC-02-pr-brief.md

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | PLAN-02 Gate 2 VERIFIED (tests pending, 81 DEFERRED) · security review clean · docs written · SPEC-02 not yet `implemented` |
| Wall time / main-thread active | 2267 s → 0:37 / 1760 s → 0:29 |
| Agents (types) | 12 (implementer ×5, architecture-reviewer ×2, plan-verifier ×3, general-purpose ×1, doc-writer ×1) |
| Tokens (in / out / cache read / cache write) | 378 / 179,210 / 10,411,344 / 1,010,929 |
| Cache hit ratio | 0.911 |
| Cost estimate | $4.80 (estimate; prices reviewed today). ⚠ `opus` is unpriced: the 2 architecture-reviewer runs (28,779 out, 1,679,118 cache read) are not in this figure, so the real total is higher |
| Human turns / AskUserQuestion | 1 (collector; the conversation also had the plan path, the `/security-review` run and the doc-writer go-ahead) / 1 |

**Headline findings**
1. The pipeline finished with one fix round: Gate 1 was not first-pass (1 PARTIAL row, 2 WARNINGs), Gate 2 was first-pass `VERIFIED`.
2. The fix round was triggered by things the plan could have fixed upfront: a cross-module private-helper import it prescribed (blast-radius mapper), and an AC wording gap for AC-32.
3. 28 guard-hook blocks across 6 read-only agents, and the main thread re-wrote 11 reports verbatim (peak context 187k tokens).

## 2. Timeline
```mermaid
gantt
  title Agent timeline
  dateFormat  YYYY-MM-DDTHH:mm:ss
  axisFormat  %H:%M
  1 implementer : a1, 2026-12-06T19:47:58, 69s
  2 implementer : a2, 2026-12-06T19:49:17, 157s
  3 implementer : a3, 2026-12-06T19:49:17, 73s
  4 implementer : a4, 2026-12-06T19:52:04, 83s
  5 architecture-reviewer : a5, 2026-12-06T19:53:38, 209s
  6 plan-verifier : a6, 2026-12-06T19:53:38, 109s
  7 implementer : a7, 2026-12-06T20:02:40, 36s
  8 architecture-reviewer : a8, 2026-12-06T20:03:27, 98s
  9 plan-verifier : a9, 2026-12-06T20:03:27, 88s
  10 plan-verifier : a10, 2026-12-06T20:05:54, 179s
  11 general-purpose : a11, 2026-12-06T20:23:12, 16s
  12 doc-writer : a12, 2026-12-06T20:24:36, 38s
```
| # | Agent | Description | Start (UTC) | Duration (active) | Parallel with | Resumes |
|---|-------|-------------|-------------|-------------------|---------------|---------|
| 1 | implementer | W1 | 19:47:58 | 69 s | — | 0 |
| 2 | implementer | W2 | 19:49:17 | 157 s | #3 | 0 |
| 3 | implementer | W3 | 19:49:17 | 73 s | #2 | 0 |
| 4 | implementer | W4 | 19:52:04 | 83 s | — | 0 |
| 5 | architecture-reviewer | Gate 1 review | 19:53:38 | 209 s | #6 | 0 |
| 6 | plan-verifier | Gate 1 completeness | 19:53:38 | 109 s | #5 | 0 |
| 7 | implementer | Fix round 1 | 20:02:40 | 36 s | — | 0 |
| 8 | architecture-reviewer | Gate 1 re-review | 20:03:27 | 98 s | #9 | 0 |
| 9 | plan-verifier | Gate 1 re-check | 20:03:27 | 88 s | #8 | 0 |
| 10 | plan-verifier | Gate 2 final | 20:05:54 | 179 s | — | 0 |
| 11 | general-purpose | Security review identification | 20:23:12 | 16 s | — | 0 |
| 12 | doc-writer | Docs | 20:24:36 | 38 s | — | 0 |

Parallelism: 1.3 (1.0 = fully sequential) · Agent time summed 1156 s vs covered wall time 886 s. The 9 min gap before #5 and the 14 min gap before #11 were main-thread / user time (the AskUserQuestion, then the user running `/security-review`).

## 3. Per-agent scorecard
Per-agent cost is `n/a`: the collector returned no `cost_usd` per agent.

| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/deny/tool) | Prompt → report chars | Efficiency | Accuracy | Scope | Handoff | Model fit |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------------|------------------------|-----------|----------|-------|---------|-----------|
| main | orchestrator | sonnet-5-5 | 32 | 3,845,640 | 187,071 | 0.958 | $1.55 | 0/0/0 | — | ⚠ | G | G | OK | G |
| 1 | implementer W1 | sonnet-5-5 | 9 | 486,884 | 60,852 | 0.874 | n/a | 0/0/0 | 45 → 3,418 | G | G | OK | G | G |
| 2 | implementer W2 | sonnet-5-5 | 13 | 1,001,840 | 94,047 | 0.913 | n/a | 0/0/0 | 45 → 4,071 | G | ⚠ | G | G | G |
| 3 | implementer W3 | sonnet-5-5 | 8 | 495,787 | 76,916 | 0.859 | n/a | 0/0/0 | 45 → 3,643 | G | G | OK | G | G |
| 4 | implementer W4 | sonnet-5-5 | 11 | 704,948 | 77,870 | 0.899 | n/a | 0/0/0 | 45 → 3,603 | G | ⚠ | G | G | G |
| 5 | architecture-reviewer | opus | 25 | 1,251,386 | 76,584 | 0.938 | n/a (unpriced) | 8/0/0 | 982 → 11,586 | OK | G | ⚠ | OK | OK |
| 6 | plan-verifier | sonnet-5-5 | 12 | 802,452 | 99,840 | 0.873 | n/a | 3/0/0 | 102 → 20,224 | OK | G | OK | OK | G |
| 7 | implementer fix-1 | sonnet-5-5 | 6 | 215,962 | 40,006 | 0.812 | n/a | 0/0/0 | 1,428 → 2,648 | G | G | G | G | G |
| 8 | architecture-reviewer | opus | 14 | 594,907 | 61,736 | 0.894 | n/a (unpriced) | 3/0/0 | 1,135 → 12,036 | OK | G | OK | OK | OK |
| 9 | plan-verifier | sonnet-5-5 | 11 | 627,982 | 84,688 | 0.863 | n/a | 5/0/0 | 138 → 15,844 | OK | G | ⚠ | OK | G |
| 10 | plan-verifier | sonnet-5-5 | 16 | 1,125,812 | 99,918 | 0.917 | n/a | 8/0/0 | 100 → 16,922 | OK | G | ⚠ | OK | G |
| 11 | general-purpose | sonnet-5-5 | 4 | 205,421 | 57,326 | 0.719 | n/a | 0/0/0 | 2,452 → 2,637 | OK | G | G | OK | G |
| 12 | doc-writer | sonnet-5-5 | 6 | 242,840 | 54,585 | 0.770 | n/a | 1/0/0 | 125 → 2,882 | G | G | OK | G | G |

Evidence for ⚠:
- main, Efficiency: peak context 187,071 tokens; 11 `Write` calls re-emitted agent reports verbatim (main output 55,044 tokens).
- #2 W2, Accuracy: both Gate 1 WARNINGs trace to `brief/service.ts:9-10` (`gate1-arch.md` S7 ×2), imports the plan prescribed.
- #4 W4, Accuracy: AC-32 PARTIAL at `BriefCard.tsx:51,88-91` (`gate1-completeness.md`).
- #5, #9, #10, Scope: `error_counts.hook_block` = 8, 5 and 8. The agents reported working around them with simpler commands, not bypassing them.

## 4. Gates and quality (plan runs)
| Check | Value | Source |
|-------|-------|--------|
| Gate 1 first pass | no | gate1-arch.md (2 WARNING), gate1-completeness.md (AC-32 PARTIAL) |
| Gate 2 first pass | yes | gate2-final.md `VERIFIED` |
| Fix rounds (cap 2 per gate) | 1 | fix-1.md |
| NOT MET / DEFERRED | 0 / 81 | gate2-final.md |
| PARTIAL / BLOCKED waves | 0 / 0 | impl-W1..W4.md all DONE |
| Escalations to user | 1 (which WARNINGs to fix; the user chose both) | conversation |

Open: 2 SUGGESTIONs not fixed (`brief/types.ts:2`, `BriefHeader.tsx:5`); `/security-review` found nothing at confidence ≥ 8.

## 5. Observations
### Went smoothly
- All four implementer waves returned DONE with no blockers; W2 ∥ W3 had disjoint files (`impl-W2.md` and `impl-W3.md` scope checks).
- Cache hit ratio 0.911 over the session; implementers 0.81–0.91, spawn prompts 45 chars (path + wave only).
- Gate 2 passed first time: server unit 445, integration 98, client 351 tests green (`gate2-final.md` #3–#5).
- The fix round was small (36 s, 215,962 tokens) and fully resolved all three rows.
### Problems and blockers
- Guard blocks: 28 total (`hook_block` 8 + 3 + 3 + 5 + 8 + 1 on agents #5, #6, #8, #9, #10, #12). Reported causes: `diff`, `md5sum`, `sed`, `cut`, multi-pattern `grep`, output redirection. The effect: K2 (vendored contracts identical) was at first confirmed only by byte counts and diffstat (`gate1-arch.md` "Not checked"), and a later pass needed `git diff --no-index` to settle it.
- The fix round (#7) plus both re-checks (#8, #9) cost 1,438,851 tokens in total (sum of those three agents) to settle 3 rows.
- The Gate 1 re-review of the blast-radius mapper move found a new type-only platform → module edge, which was judged precedented (`gate1-arch-r2.md` S7 platform edge).
### Redundant or duplicated work
- `redundancy.shared_reads`: the plan file read twice each by #1, #2, #3, #9, #10 and twice by #8 and #9; the spec read by #6, #10 and #12; `brief/prompt.ts`, `service.ts`, `grounding.ts`, `ranges.ts` and `constants.ts` each read by #6, #8/#9 and the reviewers.
- Gate 1 completeness re-check (#9) re-ran the whole 49-row matrix and produced 15,844 chars though only 1 row had been PARTIAL.
- The main thread wrote 11 report files by re-emitting the agents' text (spawn → hand-back → `Write`).
### Missed or late-found details
- Plan S5/Reuse prescribed `toBlastRadiusResponse` and `IntentService` calls from the brief service citing the `run-executor.ts:18-20` precedent, but the reviewer rated the `blast-radius/map.ts` import a WARNING with no precedent (`gate1-arch.md` S7). A plan-time check of the public surface would have avoided fix-1.
- AC-32 ("the active control shows the busy label and aria-busy") was implemented as a separate status span on refresh (`gate1-completeness.md` AC-32); the plan's S11 text did not say which element carries the label.
- Plan file lists omitted `server/.../vendor/shared/index.ts`, `client/.../vendor/shared/index.ts` and `diff-viewer/{index.ts,FileCard/index.ts}`; implementers reported them as "touched, not in wave" (`impl-W1.md`, `impl-W3.md`).
### User interventions
- 1 `AskUserQuestion`: the user chose to fix both Gate 1 WARNINGs. The user also gave the plan path (the skill was invoked without one), ran `/security-review`, and said to continue with doc-writer.

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | `execute-plan` skill + read-only agents (`architecture-reviewer`, `plan-verifier`) | Let each agent write its own report to a path the main thread passes (e.g. `report: docs/plans/PLAN-NN/reports/<stage>.md`) instead of the main thread re-emitting it | 11 `Write` calls of 3–20k chars each; main output 55,044 tokens; main peak context 187,071 | ≈ −35–45k output tokens and a lower main peak per run |
| S-2 | Guard allowlist for the verify/review hooks | Allow read-only `diff`, `git diff --no-index`, `cut`, `sed -n`, `md5sum`, and grep with `\|` alternation | 28 `hook_block` errors on 6 agents; K2 and AC-9 verified only indirectly at first | ≈ −2–4 wasted calls per read-only agent; stronger evidence on contract-copy parity |
| S-3 | `implementation-planner` (plan template) | When a step calls another module, name the public surface to import (or add one to the step) and flag private helpers | Gate 1 WARNINGs S7 ×2 at `brief/service.ts:9-10` | ≈ −1 fix round (≈ 1.4M tokens across fix + re-checks) |
| S-4 | `execute-plan` §3 | Give re-checks a targeted mode: pass only the failing row IDs and the files fix-N touched, instead of re-running the full matrix | #9 re-ran 49 rows (627,982 tokens, 15,844-char report) for 1 PARTIAL row; #8 re-ran the full review (594,907 tokens, Opus) | ≈ −0.8M tokens and ≈ −1 min per fix round |
| S-5 | `implementation-planner` / `spec-creator` | State which element carries a state-dependent label for ACs about controls (AC-32), and list generated/re-export files (`index.ts`) in each wave's file union | AC-32 PARTIAL; 4 "touched, not in wave" files across `impl-W1.md`, `impl-W3.md` | ≈ −1 PARTIAL row and cleaner scope checks |
| S-6 | `collect.mjs` | Fix per-agent `cost_usd` (returns no value) and add a price entry for the `opus` alias | Scorecard cost column is n/a; `unpriced_models: ["opus"]` hides the 2 Opus runs from the total | A trustworthy $ figure for the highest-cost agents |

## 7. Comparison with earlier runs
Only one earlier plan run is in the ledger (PLAN-01), so this is not a median.

| Metric | This run | PLAN-01 (n=1) | Δ |
|--------|----------|---------------|---|
| Tokens (total, with cache) | 11,601,861 | 14,829,761 | −22% |
| Cost $ (this run excludes the unpriced Opus runs) | 4.80 | 7.67 | −37% (understated) |
| Fix rounds | 1 | 1 | 0 |
| Agents | 12 | 15 | −3 |
| Wall time | 2267 s | 1477 s | +54% (includes the wait for the user's `/security-review`) |

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs`. Token usage is counted once per `message.id`; cache reads are included in token totals.
- The first collection used `--since` the time of `impl-W1.md`, which dropped the W1 agent; the numbers above are from a whole-session collection.
- `human_turns` is 1 per the collector, but the conversation had more genuine user messages (see §5).
- Agent durations are first-to-last log entry; none of these agents were resumed.
- The `ledger_seed` has `plan` and `spec` as null; they were filled in by hand in the ledger line.
