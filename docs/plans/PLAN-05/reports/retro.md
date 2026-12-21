# Retro: PLAN-05 Export to CI (/execute-plan run)
Date: 2026-12-19 · Session: `491d7718-001e-425f-b899-3750f187273c` · Window: 2026-12-19T16:19:30Z → 17:50 (re-run after test-writer and the final verifier) · Plan: docs/plans/PLAN-05-export-to-ci.md · Spec: docs/specs/SPEC-05-export-to-ci.md

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | PLAN-05 VERIFIED_WITH_GAPS with tests: 156 MET, 4 PARTIAL (runner tests not written), 0 NOT MET, 8 NOT VERIFIABLE (blocked by user decision), 0 DEFERRED (final-with-tests.md). Docs written. /security-review found nothing. SPEC-05 stays `approved`. |
| Wall time / main-thread active | 1:33 / 1:08 |
| Agents (types) | 16 (implementer, architecture-reviewer, plan-verifier, doc-writer, general-purpose, test-writer) |
| Tokens (in / out / cache read / cache write) | 684 / 276,820 / 37,278,904 / 1,538,011 |
| Cache hit ratio | 0.96 |
| Cost estimate | $8.46 ⚠ **underestimate**: `unpriced_models: ["sonnet"]`. The 12 subagents logged the model as the alias `sonnet`, which has no entry in prices.json, so their tokens (≈17.5M) are not in the session total. The total covers only the Opus main thread ($7.76) and the Opus security-review agent ($0.70). |
| Human turns / AskUserQuestion | 9 / 4 |

**Headline findings**
1. **Guard hooks caused 33 blocks across 10 of 14 agents.** One false positive (`.devdigest/` matched in code text) forced a full W3 re-run. Read-only gates lost 25 blocks to commands missing from the allowlist (`diff -rq`, `bash -n`, `pnpm build`). That left FV6 NOT VERIFIABLE.
2. **One fix round came from paraphrased UI copy.** W5 rewrote 8 spec-quoted strings in its own words. Gate 1 completeness didn't catch it; Gate 2 did, which cost a fix round plus a Gate 2 re-run.
3. **The main thread was the most expensive actor.** It used 14.07M tokens against 12.27M for all subagents, with a peak context of 330K. It carried the spec and planning phases into the run, and it re-typed every report through Write.

## 2. Timeline
```mermaid
gantt
  title Agent timeline
  dateFormat  YYYY-MM-DDTHH:mm:ss
  axisFormat  %H:%M
  1 implementer : a1, 2026-12-19T16:20:24, 91s
  2 implementer : a2, 2026-12-19T16:22:53, 526s
  3 implementer : a3, 2026-12-19T16:22:53, 41s
  4 implementer : a4, 2026-12-19T16:22:53, 112s
  5 implementer : a5, 2026-12-19T16:24:10, 55s
  6 implementer : a6, 2026-12-19T16:25:11, 385s
  7 architecture-reviewer : a7, 2026-12-19T16:33:14, 67s
  8 plan-verifier : a8, 2026-12-19T16:33:14, 72s
  9 plan-verifier : a9, 2026-12-19T16:35:04, 367s
  10 implementer : a10, 2026-12-19T16:55:48, 44s
  11 plan-verifier : a11, 2026-12-19T16:56:47, 174s
  12 doc-writer : a12, 2026-12-19T17:09:47, 13s
  13 general-purpose : a13, 2026-12-19T17:10:33, 63s
  14 doc-writer : a14, 2026-12-19T17:23:26, 49s
  15 test-writer : a15, 2026-12-19T17:34:25, 485s
  16 plan-verifier : a16, 2026-12-19T17:45:13, 277s
```
| # | Agent | Description | Start | Duration (active) | Parallel with | Resumes |
|---|-------|-------------|-------|-------------------|---------------|---------|
| 1 | implementer | W1 contracts + migration | 16:20:24 | 91 s | — | 0 |
| 2 | implementer | W2 server | 16:22:53 | 526 s | 3, 4, 5, 6 | 0 |
| 3 | implementer | W3 (attempt 1, blocked) | 16:22:53 | 41 s | 2, 4 | 0 |
| 4 | implementer | W4 client plumbing + CI Runs | 16:22:53 | 112 s | 2, 3 | 0 |
| 5 | implementer | W3 re-run | 16:24:10 | 55 s | 2, 6 | 0 |
| 6 | implementer | W5 CI tab + wizard | 16:25:11 | 385 s | 2, 5 | 0 |
| 7 | architecture-reviewer | Gate 1 arch | 16:33:14 | 67 s | 8 | 0 |
| 8 | plan-verifier | Gate 1 completeness | 16:33:14 | 72 s | 7 | 0 |
| 9 | plan-verifier | Gate 2 final | 16:35:04 | 367 s | — | 0 |
| 10 | implementer | Fix round 1 (copy) | 16:55:48 | 44 s | — | 0 |
| 11 | plan-verifier | Gate 2 re-run | 16:56:47 | 174 s | — | 0 |
| 12 | doc-writer | Docs (stopped by user) | 17:09:47 | 13 s | — | 0 |
| 13 | general-purpose (Opus) | /security-review finder | 17:10:33 | 63 s | — | 0 |
| 14 | doc-writer | Docs | 17:23:26 | 49 s | — | 0 |
| 15 | test-writer | Tests for S1–S12 | 17:34:25 | 485 s | — | 0 |
| 16 | plan-verifier | Final verification with tests | 17:45:13 | 277 s | — | 0 |

Parallelism: 1.30 (1.0 = fully sequential). Agent time summed is 2,821 s, against 2,162 s of wall time covered by agents.

## 3. Per-agent scorecard
| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/deny/tool) | Prompt → report chars | Efficiency | Accuracy | Scope | Handoff | Model fit |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------------|------------------------|-----------|----------|-------|---------|-----------|
| main | orchestrator | opus-5-5 | 76 | 21.13M | 366K | 0.99 | $7.76 | 0/0/0 | — | ⚠ | G | G | OK | OK |
| 1 | implementer W1 | sonnet | 10 | 638K | 73K | 0.89 | n/a | 1/0/0 | 265 → 4,539 | G | G | G | G | G |
| 2 | implementer W2 | sonnet | 26 | 2.24M | 107K | 0.96 | n/a | 3/0/2 | 525 → 7,034 | OK | G | ⚠ | G | G |
| 3 | implementer W3 a1 | sonnet | 9 | 378K | 50K | 0.89 | n/a | 1/0/0 | 343 → 2,956 | ⚠ | OK | OK | G | G |
| 4 | implementer W4 | sonnet | 11 | 511K | 56K | 0.90 | n/a | 0/0/0 | 444 → 3,544 | G | G | G | G | G |
| 5 | implementer W3 a2 | sonnet | 9 | 386K | 52K | 0.89 | n/a | 0/0/0 | 1,027 → 3,532 | G | G | G | G | G |
| 6 | implementer W5 | sonnet | 18 | 1.49M | 105K | 0.93 | n/a | 1/0/0 | 826 → 6,886 | OK | ⚠ | ⚠ | G | OK |
| 7 | architecture-reviewer | sonnet | 10 | 372K | 48K | 0.87 | n/a | 5/0/0 | 1,830 → 9,326 | G | G | ⚠ | G | OK |
| 8 | plan-verifier G1 | sonnet | 9 | 485K | 71K | 0.85 | n/a | 5/0/0 | 644 → 9,971 | G | ⚠ | ⚠ | OK | G |
| 9 | plan-verifier G2 | sonnet | 35 | 3.96M | 143K | 0.97 | n/a | 8/0/1 | 875 → 14,050 | OK | G | ⚠ | G | G |
| 10 | implementer fix-1 | sonnet | 7 | 278K | 44K | 0.84 | n/a | 0/0/0 | 2,153 → 2,933 | G | G | G | G | G |
| 11 | plan-verifier G2 re-run | sonnet | 12 | 547K | 64K | 0.88 | n/a | 7/0/0 | 787 → 4,955 | G | G | ⚠ | G | G |
| 12 | doc-writer (stopped) | sonnet | 4 | 146K | 60K | 0.59 | n/a | 1/0/0 | 497 → 0 | OK | n/a | OK | n/a | G |
| 13 | general-purpose (security) | opus-5-5 | 6 | 507K | 102K | 0.80 | $0.70 | 0/0/0 | 4,474 → 4,867 | G | G | G | G | G |
| 14 | doc-writer | sonnet | 6 | 338K | 74K | 0.78 | n/a | 1/0/0 | 952 → 3,593 | G | G | OK | G | G |
| 15 | test-writer | sonnet | 40 | 4.96M | 201K | 0.96 | n/a | 3/0/0 | 894 → 8,513 | OK | G | ⚠ | G | G |
| 16 | plan-verifier final+tests | sonnet | 15 | 734K | 62K | 0.92 | n/a | 8/0/0 | 837 → 8,887 | G | G | ⚠ | G | G |

Per-agent costs for Sonnet runs are `n/a`, because the model alias `sonnet` is unpriced (see Summary).

Rating key: G = Good · OK · ⚠ = Needs attention.
- **main · Efficiency ⚠:** main-thread tokens (21.13M) exceed all subagents combined (≈17.9M), and peak context reached 366K. The session carried the spec and plan phases before `--since`, and each report was re-emitted through Write (13 Write calls, 46K output tokens).
- **#2 · Scope ⚠:**
  - It hand-edited `server/package.json` after the guard blocked `pnpm add` and `pnpm install`.
  - `pnpm typecheck` then auto-installed and changed the lockfile (impl-W2.md Blockers). The user accepted this afterwards.
- **#3 · Efficiency ⚠:** the whole run was wasted. A `.devdigest/` false positive blocked its only edit command (impl-W3-attempt1.md), and a re-run (#5) was needed.
- **#6 · Accuracy ⚠:** it paraphrased 8 spec-quoted strings, which produced the 8 PARTIAL rows in gate2-final.md (AC-17/18/19/21/64/70/75/76). **Scope ⚠:** it worked around the dependency guard in the same way as #2.
- **#7, #8, #9, #11 · Scope ⚠:** 5, 5, 8 and 7 hook blocks, all from read-only commands missing from the verify allowlist. These were not attempts at writes.
- **#15 · Scope ⚠:** 3 hook blocks. The write-scope guard has no `agent-runner/**`, so the S7 runner tests (AC-47/48/49) were never written (tests.md Blockers). Peak context of 201K is the highest of any subagent.
- **#16 · Scope ⚠:** 8 hook blocks from read-only commands missing from the verify allowlist (same cause as #7–#11).
- **#8 · Accuracy ⚠:** it reported no copy deviations. Gate 2 (#9) found 8 PARTIAL copy rows (gate2-final.md, Report discrepancies).

## 4. Gates and quality
| Check | Value | Source |
|-------|-------|--------|
| Gate 1 first pass | yes (no CRITICAL, WARNING or NOT MET) | gate1-arch.md, gate1-completeness.md |
| Gate 2 first pass | no (VERIFIED_WITH_GAPS, 12 PARTIAL) | gate2-final.md |
| Fix rounds (cap 2 per gate) | 1 | fix-1.md |
| NOT MET / DEFERRED | 0 / 94 before tests; 0 / 0 after tests (4 PARTIAL) | gate2-final-2.md, final-with-tests.md |
| PARTIAL / BLOCKED waves | W1 PARTIAL (db:migrate guard-blocked; later forbidden by the user), W2 PARTIAL (dependency install blocked, unrelated `.it` flake), W3 attempt 1 BLOCKED (false positive) | impl-W1.md, impl-W2.md, impl-W3-attempt1.md |
| Escalations to user | 4 AskUserQuestion: migration (W1), dependencies and lockfiles (W2/W5), copy fix round (Gate 2), runner-test gap (after test-writer) | conversation |

## 5. Observations
### Went smoothly
- **Gate 1 passed first time,** and the architecture review checked every hot spot with no violation (gate1-arch.md).
- **The parallel waves split cleanly.** W2, W3 and W4 started in one message, and W5 started as soon as W4 finished. No file was touched by two waves (parallelism 1.47).
- **The fix round was cheap:** 7 turns and 278K tokens (#10), and the Gate 2 re-run found 0 PARTIAL.
- **Cache reuse was high** across the run (0.957).

### Problems and blockers
- **Guard false positive:** `implementer-guard.sh:50` blocks any Bash command containing `.devdigest/`. It hit #3 (whole run lost) and #2 (a heredoc), because the runner's own paths contain that string.
- **Dependency guard versus the plan:** the plan told S4 and S12 to install `yaml` and `fflate`, but the guard blocks `pnpm add`/`install`. Both #2 and #6 hand-edited `package.json`, and pnpm's auto-install changed the lockfiles. That needed a user decision after the fact.
- **Verify allowlist:** 25 blocks in the read-only agents (#7, #8, #9, #11). They had to substitute `git diff --no-index` for `diff -rq`. `bash -n` and `pnpm build` couldn't run at all, so FV6 and E5 are NOT VERIFIABLE (gate2-final-2.md).
- **Test-writer write scope:** the guard's allowlist covers server and client test paths but not `agent-runner/**`, so the runner tests were skipped. The user accepted the gap, which leaves 4 PARTIAL rows and keeps SPEC-05 from `implemented` (final-with-tests.md).
- **Migration on a shared DB:** W1 was blocked from `db:migrate`, and the user then forbade it for the whole run (RULES.md), because feature-a has a competing `0018`. The manual smoke test stayed BLOCKED.

### Redundant or duplicated work
- **The plan file was read by 9 agents** (`redundancy.shared_reads`). That is expected, since agents receive paths, not text.
- **`ci/service.ts` and `routes.ts` were read by 4 actors,** including both doc-writer runs (#12 stopped, then #14 restarted cold).
- **Gate 2 (#9) re-read one background output file 7 times** (`tasks/bcdxh5u3b.output`), which means it was polling a long test run.
- **The main thread re-emitted every report verbatim through Write,** about 13 files.

### Missed or late-found details
- **Spec-quoted copy wasn't checked until Gate 2.** Gate 1 completeness marked C14 PARTIAL ("not fully audited") rather than checking the exact strings, so 8 AC copy rows surfaced late (gate2-final.md PARTIAL rows; SPEC-05 AC-17/18/19/21/64/70/75/76).
- **The vendor kit `ErrorState` hardcodes "Retry".** That conflicts with the spec's "Try again" (AC-64/75). The plan didn't mention it, so the fix needed a local button (fix-1.md).

### User interventions
- 5 human turns and 3 AskUserQuestion calls.
- **Decisions:**
  - continue without migrating (later tightened to "never migrate" through a peer session);
  - accept the dependency and lockfile changes;
  - run the copy fix round.
- **The user stopped the first doc-writer** to run `/security-review`, then resumed it.

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | `.claude/agents/hooks/implementer-guard.sh:50` | Narrow the "secrets access" match from any `.devdigest/` to `~/.devdigest`, `$HOME/.devdigest` or `secrets\.json` | #3 lost a whole run; #2 blocked on a heredoc | −1 implementer re-run (≈ 380K tokens) and less workaround churn on any runner or export work |
| S-2 | verify allowlist hook (plan-verifier / architecture-reviewer profile) | Allow `diff -rq <a> <b>`, `bash -n <file>`, `git grep -e … -e …` and `cd agent-runner && pnpm build` | 25 hook blocks in #7, #8, #9, #11; FV6/E5 NOT VERIFIABLE | Fewer substitution turns per gate; Gate 2 can prove the bundle builds |
| S-3 | `.claude/skills/execute-plan/SKILL.md` §1 / implementation-planner | When a plan adds dependencies, make the install a main-thread pre-step (before W1) using the `--config.strict-dep-builds=false` install, or allow `pnpm add` for packages the plan lists | #2 and #6 worked around the guard; an extra AskUserQuestion was needed | −1 user escalation; lockfile changes become deliberate |
| S-4 | `.claude/agents/implementer.md` + plan-verifier completeness mode | Implementer: "user-visible strings quoted in the spec are used verbatim." Completeness: grep each spec-quoted string in `messages/*.json` | 8 PARTIAL copy rows found only at Gate 2 | −1 fix round and −1 Gate 2 re-run (≈ 825K tokens, ~5 min) |
| S-5 | `.claude/skills/execute-plan/SKILL.md` §8 | Have agents write their own report file to `reports/<stage>.md` (allow that path in their guards), with the main thread keeping only the status line | Main thread 14.07M tokens, 330K peak, 13 report Writes | Lower main-thread output and context; less risk of hitting the context limit on long runs |
| S-6 | `workflow-retro/prices.json` | Add an alias entry `"sonnet"` that maps to the current Sonnet price | `unpriced_models: ["sonnet"]`; the $ total excludes 11.77M tokens | Accurate $ estimates in the ledger |
| S-8 | `.claude/agents/hooks/` test-writer write-scope guard | Add `agent-runner/src/**/*.test.ts` to the test-writer allowlist (the package is now a first-class part of the repo) | #15 blocked; 4 PARTIAL rows in final-with-tests.md | Closes the last gap, so the spec can reach `implemented` without a manual test pass |
| S-7 | plan template / implementation-planner | For parallel worktrees on a shared Postgres, state up front "no `db:migrate` on the dev DB; testcontainers only" and plan the smoke test against a separate DB | W1 Blocker, RULES.md, smoke test BLOCKED | Avoids a mid-run rule change and lets the smoke test run |

## 7. Comparison with earlier runs
Compared with the median of the last 3 plan runs in the ledger (PLAN-01, 02, 03). Only 3 earlier plan runs exist.
| Metric | This run | Median of last 3 plan runs | Δ |
|--------|----------|----------------------------|---|
| Tokens (in+out+cache r+w) | 39.09M | 14.83M | +164% (window includes the security review, a stopped doc-writer, test-writer and a second final verification; the main thread carried earlier spec/plan context) |
| Cost $ | 8.46 (excludes Sonnet, see Summary) | 4.93 | not comparable |
| Fix rounds | 1 | 1 | 0 |

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs`. Token usage is counted once per `message.id`, and cache reads are included in token totals.
- The window starts at 16:19:30Z, just before W1 was spawned. Main-thread context from the earlier spec and planning phases is still in its cached prompt, which inflates main-thread cache reads.
- The window also includes the user-run `/security-review` finder (#13, Opus) and the stopped doc-writer (#12).
- This report was re-run after the test phase; the ledger line for this session was replaced, not duplicated.
- The Sonnet subagents are unpriced (alias `sonnet`), so the $ figures for them are `n/a`.
