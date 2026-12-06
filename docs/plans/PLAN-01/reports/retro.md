# Retro: /execute-plan PLAN-01 Project Context
Date: 2026-12-06 · Session: `1033946f-1738-45eb-9fee-d87dbc9a6857` · Window: 2026-12-06T13:35:00+02:00 → end of session · Plan: docs/plans/PLAN-01-project-context.md · Spec: docs/specs/SPEC-01-project-context.md

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | PLAN-01 Gate 2 VERIFIED (tests pending, re-run after 1 fix round) · security review clean · docs written (spec stays `approved`) |
| Wall time / main-thread active | 0:24:37 / 0:24:37 (`main_active_s` = `wall_s` = 1477; the main thread stayed active the whole window, waiting on agents included) |
| Agents (types) | 15 (implementer ×9, architecture-reviewer, plan-verifier ×3, general-purpose, doc-writer) |
| Tokens (in / out / cache read / cache write) | 452 / 183,698 / 13,542,857 / 1,102,754 (5m 948,752 + 1h 154,002) |
| Cache hit ratio | 0.925 |
| Cost estimate | $7.67 (estimate; price table 0 days old) ⚠ `unpriced_models: ["opus"]`: the architecture-reviewer's tokens are logged under the alias `opus`. Its per-agent cost ($1.00) is priced, but the session total may leave out or misprice that alias |
| Human turns / AskUserQuestion | 2 / 4 |

**Headline findings**
1. The pipeline ran end to end in under 25 minutes with no BLOCKED waves. Waves W1∥W2 and W3∥W6∥W4/W5/W7 overlapped (parallelism 1.37).
2. The one fix round came from a plan gap. REC3 changed reviewer-core `specs` to `{path,content}[]`, but the plan's caller audit missed two server test fixtures. Wave-level `vitest related` never ran them, so only Gate 2's full server unit run caught it (`gate2-final-r1.md` S2.done / FV3 / E3).
3. Read-only guards produced 26 hook blocks across the 4 reviewer and verifier runs (#9: 8, #10: 6, #11: 7, #13: 3), plus 2 for doc-writer (#15). Agents worked around them, but each block costs a turn, and some checks ended NOT VERIFIABLE (`gate1-completeness.md` S5.done, S19.done).

## 2. Timeline
```mermaid
gantt
  title Agent timeline
  dateFormat  YYYY-MM-DDTHH:mm:ss
  axisFormat  %H:%M
  1 implementer : a1, 2026-12-06T11:42:44, 93s
  2 implementer : a2, 2026-12-06T11:42:44, 75s
  3 implementer : a3, 2026-12-06T11:45:26, 47s
  4 implementer : a4, 2026-12-06T11:45:26, 182s
  5 implementer : a5, 2026-12-06T11:46:27, 104s
  6 implementer : a6, 2026-12-06T11:48:26, 44s
  7 implementer : a7, 2026-12-06T11:48:48, 82s
  8 implementer : a8, 2026-12-06T11:50:29, 23s
  9 architecture-reviewer : a9, 2026-12-06T11:51:06, 180s
  10 plan-verifier : a10, 2026-12-06T11:51:06, 84s
  11 plan-verifier : a11, 2026-12-06T11:54:43, 128s
  12 implementer : a12, 2026-12-06T11:57:48, 22s
  13 plan-verifier : a13, 2026-12-06T11:58:18, 88s
  14 general-purpose : a14, 2026-12-06T12:01:43, 39s
  15 doc-writer : a15, 2026-12-06T12:03:45, 55s
```
| # | Agent | Description | Start (UTC) | Duration (active) | Parallel with | Resumes |
|---|-------|-------------|-------|-------------------|---------------|---------|
| 1 | implementer | W1 | 11:42:44 | 93 s (93) | 2 | 0 |
| 2 | implementer | W2 | 11:42:44 | 75 s (75) | 1 | 0 |
| 3 | implementer | W3 | 11:45:26 | 47 s (47) | 4 | 0 |
| 4 | implementer | W6 | 11:45:26 | 182 s (182) | 3, 5, 6, 7 | 0 |
| 5 | implementer | W4 | 11:46:27 | 104 s (104) | 4 | 0 |
| 6 | implementer | W5 | 11:48:26 | 44 s (44) | 4, 7 | 0 |
| 7 | implementer | W7 | 11:48:48 | 82 s (82) | 6 | 0 |
| 8 | implementer | W8 | 11:50:29 | 23 s (23) | — | 0 |
| 9 | architecture-reviewer | Gate 1 arch (opus) | 11:51:06 | 180 s (180) | 10 | 0 |
| 10 | plan-verifier | Gate 1 completeness | 11:51:06 | 84 s (84) | 9 | 0 |
| 11 | plan-verifier | Gate 2 final | 11:54:43 | 128 s (128) | — | 0 |
| 12 | implementer | Fix round 1 | 11:57:48 | 22 s (22) | — | 0 |
| 13 | plan-verifier | Gate 2 re-run | 11:58:18 | 88 s (88) | — | 0 |
| 14 | general-purpose | /security-review finder | 12:01:43 | 39 s (39) | — | 0 |
| 15 | doc-writer | Docs | 12:03:45 | 55 s (55) | — | 0 |

Parallelism: 1.37 (1.0 = fully sequential) · Agent time summed 1245 s vs covered wall time 912 s

## 3. Per-agent scorecard
| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/deny/tool) | Prompt → report chars | Efficiency | Accuracy | Scope | Handoff | Model fit |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------------|------------------------|-----------|----------|-------|---------|-----------|
| main | orchestrator | opus 5.5 | 50 | 6,261,056 | 187,453 | 0.975 | $3.50 | 0/0/0 | — | ⚠ | G | G | OK | OK |
| 1 | implementer W1 | sonnet | 7 | 352,692 | 57,538 | 0.834 | $0.23 | 0/0/0 | 52 → 4,607 | G | OK | G | G | G |
| 2 | implementer W2 | sonnet | 7 | 366,650 | 60,379 | 0.834 | $0.22 | 0/0/0 | 52 → 3,216 | G | ⚠ | G | G | G |
| 3 | implementer W3 | sonnet | 6 | 310,282 | 61,862 | 0.823 | $0.22 | 0/0/0 | 52 → 3,644 | G | G | G | G | G |
| 4 | implementer W6 | sonnet | 17 | 1,387,564 | 105,737 | 0.928 | $0.64 | 0/0/0 | 52 → 4,926 | OK | G | G | G | G |
| 5 | implementer W4 | sonnet | 11 | 736,611 | 81,526 | 0.898 | $0.40 | 0/0/0 | 52 → 3,866 | G | G | G | G | G |
| 6 | implementer W5 | sonnet | 6 | 340,890 | 68,239 | 0.820 | $0.23 | 0/0/0 | 52 → 3,484 | G | G | G | G | G |
| 7 | implementer W7 | sonnet | 11 | 767,474 | 88,906 | 0.893 | $0.39 | 0/0/0 | 137 → 5,763 | G | G | G | G | G |
| 8 | implementer W8 | sonnet | 7 | 341,804 | 55,245 | 0.861 | $0.17 | 0/0/0 | 52 → 1,795 | G | OK | G | G | G |
| 9 | architecture-reviewer | opus (override) | 27 | 1,532,984 | 84,130 | 0.945 | $1.00 | 8/0/0 | 1,533 → 11,909 | OK | G | ⚠ | G | OK |
| 10 | plan-verifier G1 | sonnet | 12 | 667,678 | 72,420 | 0.890 | $0.35 | 6/0/0 | 109 → 14,469 | OK | OK | ⚠ | OK | G |
| 11 | plan-verifier G2 | sonnet | 12 | 666,236 | 70,433 | 0.904 | $0.30 | 7/0/0 | 337 → 10,124 | OK | G | ⚠ | G | G |
| 12 | implementer fix-1 | sonnet | 5 | 145,476 | 31,887 | 0.778 | $0.11 | 0/0/0 | 834 → 1,570 | G | G | G | G | G |
| 13 | plan-verifier G2 re-run | sonnet | 5 | 199,473 | 46,785 | 0.797 | $0.17 | 3/0/0 | 259 → 4,822 | G | OK | ⚠ | G | G |
| 14 | general-purpose (security) | opus 5.5 | 6 | 362,918 | 70,494 | 0.804 | $0.49 | 0/0/0 | 7,087 → 4,116 | G | G | G | OK | G |
| 15 | doc-writer | sonnet | 9 | 389,973 | 56,151 | 0.853 | $0.25 | 2/0/1 | 139 → 4,471 | G | G | OK | G | G |

Rating key: G = Good · OK · ⚠ = Needs attention (see rubric.md).
- main · Efficiency ⚠: peak context 187,453 tokens. The main thread pasted every report verbatim into a `Write` call (15 Writes, `main_thread.tool_calls.Write = 15`), so each full report passed through its context twice (handback plus Write).
- #2 · Accuracy ⚠: the `specs` type change broke `server/test/prompt-callers.test.ts` and `prompt-structured.test.ts`. The report said the server tests "were not run" (`impl-W2.md` Verification), and Gate 2 caught the break (`gate2-final-r1.md` S2.done NOT MET). Root cause is in the plan, not the agent (see §5).
- #9 · Scope ⚠: `error_counts.hook_block = 8` (5 "not on the inspect allowlist", 3 "output redirection"). It worked around them and said so (`gate1-arch.md` Not checked: the W10 inline-string sweep was blocked).
- #10, #11, #13 · Scope ⚠: hook blocks 6 / 7 / 3. Each run tried `git status --porcelain > file` first (blocked: output redirection), then `\|` grep alternations, `sed -n` and `python3` (blocked: not on the verify allowlist). #10 left S5.done and S19.done NOT VERIFIABLE because of them (`gate1-completeness.md` Commands re-run #4–#5).

## 4. Gates and quality (plan runs)
| Check | Value | Source |
|-------|-------|--------|
| Gate 1 first pass | yes (arch OK, 0 CRITICAL / 0 WARNING; completeness 0 NOT MET / 0 PARTIAL) | gate1-arch.md, gate1-completeness.md |
| Gate 2 first pass | no (NOT_VERIFIED: 5 server unit tests failed) | gate2-final-r1.md |
| Fix rounds (cap 2 per gate) | 1 (Gate 2) | fix-1.md |
| NOT MET / DEFERRED | 0 / 8 (grouped rows) | gate2-final.md |
| PARTIAL / BLOCKED waves | W1 PARTIAL (server typecheck red because of W2/S10 cross-wave work, as expected) | impl-W1.md |
| Escalations to user | 4 AskUserQuestion: preflight dirty tree, W1 PARTIAL, Gate 2 fix (E3), doc edits | conversation |

## 5. Observations
### Went smoothly
- Gate 1 passed first time. Architecture verdict OK with 1 SUGGESTION, and the completeness check had 0 NOT MET (`gate1-arch.md`, `gate1-completeness.md`).
- Implementer spawn prompts were 52 chars (path + wave only, `agents[0..7].spawn_prompt_chars`), and every wave finished in 23–182 s with no errors and 0 hook blocks.
- The full suites passed on the Gate 2 re-run: server 377 unit + 86 integration, client 289, reviewer-core 24 (`gate2-final.md` Commands re-run).
- The security review found nothing at or above 0.8 confidence (`security.md`).
- The fix round was cheap: 22 s, $0.11, 2 files (#12).
### Problems and blockers
- 28 hook blocks in total, all from the read-only and write-scope guards (#9: 8, #10: 6, #11: 7, #13: 3, #15: 2). Causes:
  - output redirection (`git status --porcelain > file`, tried at the start of every verifier run);
  - `\|` alternation in grep;
  - `sed -n`;
  - `python3`.
- #15 had 1 `tool_error`: an Edit where old_string equalled new_string, on a wrong path (`docs.md` Placement notes).
- W1 returned PARTIAL only because of expected cross-wave red: `RunTrace.context_docs` was required before S10 landed (`impl-W1.md`). That cost one user question.
### Redundant or duplicated work
- `redundancy.shared_reads`:
  - The plan file was read 18 times across 11 agents (#8 three times, #4/#7/#10/#11 twice each). This is expected, because agents read the plan from disk, but each re-read of a ~650-line plan is significant.
  - `reviewer-core/src/prompt.ts` was read by #2, #10 and #11.
  - `run-executor.ts` was read by #10 and #11, and the Gate 2 verifier re-checked S10 rows that Gate 1 had already marked MET.
- #14's spawn prompt is 7,087 chars, because the `/security-review` command text requires pasting its full instructions. Not avoidable under that command.
- The main thread pasted 15 reports verbatim into Write calls (see the scorecard note).
### Missed or late-found details
- Plan REC3 ("`run-executor.ts` is the only caller (git grep)") audited production callers only. Two server test fixtures passed `specs` as strings, and S2 listed those same tests as "existing tests to keep green" without noting they needed fixture migration. This was found at Gate 2 (`gate2-final-r1.md` S2.done, E3), traced to plan REC3 and S2. It is recorded in `server/insights.md` ("Auditing reviewer-core type changes with production callers only misses server tests").
- The plan said `renderProjectContextDoc(path, content)` in REC1 but `({path, content})` in S2 and S7. Implementers #2 and #6 each flagged the inconsistency (`impl-W2.md`, `impl-W5.md` Deviations).
- The architecture review raised `inheritedForAgent` having no workspace filter on the skills join as outside its remit. The security review judged it not exploitable, but the plan's hot-spot note asked for the filter (`gate1-arch.md` Outside remit, `security.md`).
### User interventions
- `human_turns` = 2 (`/security-review`; "continue with doc-writer") plus 1 approval of the insights entry. `ask_user_question_calls` = 4:
  - continue despite the pre-existing dirty tree: Continue;
  - W1 PARTIAL: Continue to W3+W6;
  - Gate 2 E3: run a fix round;
  - doc-writer suggested edits: apply the server/CLAUDE.md row and the insights entry, skip the root CLAUDE.md pointer.

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | `.claude/agents/hooks/readonly-guard.sh` (verify / inspect allowlists) | Allow read-only `grep -E`/`\|` alternation, `sed -n`, `jq`, and `git status --porcelain` without redirection. Tell verifiers in their agent file not to redirect to files. | 28 hook blocks across #9–#11, #13, #15. S5.done and S19.done were NOT VERIFIABLE at Gate 1 because of the blocks. | ≈ −25 turns per run (each block is one wasted turn at ~50–60k context ≈ 1.3M cache-read tokens ≈ −$0.4/run), and fewer NOT VERIFIABLE rows |
| S-2 | `.claude/agents/implementation-planner.md` (caller audit step) | When a step changes an exported reviewer-core or shared type, require the audit to grep `server/test`, `client/src/**/*.test.*` and `reviewer-core/test`, and to list fixture migrations in the step's file list. | Plan REC3 missed 2 server test fixtures, giving a Gate 2 failure plus a fix round (`gate2-final-r1.md`, `fix-1.md`). | −1 fix round and −1 Gate 2 re-run ≈ −$0.28 and −4 min wall time (#12 + #13) |
| S-3 | `.claude/agents/implementer.md` (verification) | When the wave touches `reviewer-core/src`, also run the server tests that import `platform/prompt` (`pnpm exec vitest related` from `server/` on the reviewer-core files), not only reviewer-core's own `vitest related`. | #2 reported that it skipped the server prompt tests, and the break surfaced at Gate 2. | Catches the S-2 class of break at wave time instead of at Gate 2 |
| S-4 | `.claude/skills/execute-plan/SKILL.md` §1 | Have agents write their own report file (e.g. a `report_path:` line in the prompt, written via a docs-scoped Write) instead of the main thread re-typing each report into a Write. | main `Write` = 15, main peak context 187k, main cost $3.50 of $7.67 (46%). | ≈ −60k output tokens on main ≈ −$1/run, and a lower main peak context |
| S-5 | `.claude/skills/execute-plan/SKILL.md` §0 | When the plan already says a wave leaves cross-wave type errors (as S1 did for S10), tell the implementer to report DONE with "expected red" rather than PARTIAL, so the orchestrator doesn't need to ask. | W1 PARTIAL → AskUserQuestion #2 (`impl-W1.md` status line). | −1 user interruption per such plan |
| S-6 | `.claude/agents/plan-verifier.md` (final mode re-run) | On a delta re-run, accept a hand-off of rows already MET at Gate 1 (e.g. S10 trace population) so they aren't re-read. | `shared_reads`: `run-executor.ts` and `prompt.ts` read by both #10 and #11. | Small saving: ≈ −2 turns per Gate 2 run |

## 7. Comparison with earlier runs
n/a (first `/execute-plan` run in the ledger; the only earlier line is the SPEC-01 spec-creator session, which is a different kind of run)

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs`, run with `--since 2026-12-06T13:35:00+02:00`. Token usage is counted once per `message.id`, and cache reads are included in token totals.
- `files_edited` is 0 for implementers #1 and #3–#8, even though their reports list many changed files. They appear to have edited through Bash (heredocs or sed), which the collector doesn't attribute. Scope ratings for those agents therefore rest on their reports' *Scope check* and on the verifiers' scope checks, not on `files_edited`.
- The session-level `unpriced_models` lists the alias `opus` used by the architecture-reviewer override, while its per-agent `unpriced_models` is empty. Treat the $7.67 total as approximate.
- `main_active_s` equals `wall_s` because the main thread's log spans the whole window; it isn't true busy time.
