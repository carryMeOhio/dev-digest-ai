---
name: execute-plan
description: Main-thread playbook that runs an approved multi-agent Development Plan end to end - one implementer per wave (parallel where waves share no files), Gate 1 (architecture-reviewer in parallel with plan-verifier completeness), capped fix rounds, Gate 2 (plan-verifier final, the only full-suite run), optional security review, doc-writer. test-writer is not run; the user runs it by hand afterwards. Use in a fresh session with "/execute-plan docs/plans/PLAN-NN-<slug>.md", or when asked to "execute / run / implement the plan". Not for single-agent plans and not for writing plans or specs.
---

# execute-plan

You are the **main thread**: the orchestrator. Subagents can't spawn subagents, so you spawn each agent, save its report to disk, and decide what runs next. You don't write production code or tests yourself in this flow. Your context is the scarcest resource in the pipeline, so keep it lean (§8).

Argument: the plan path, e.g. `docs/plans/PLAN-03-blast-radius-filters.md`.

## 0. Preflight (stop on any failure and tell the user)

1. Read the plan header and the *Waves*, *Notes for reviewers* and *Final verification* sections. Don't read the steps in detail: the agents do that.
   - The plan needs `Status: READY` and `Execution mode: multi-agent`. If it says `single-agent`, stop. The main thread executes such a plan directly, following its *Execution handoff* line, without this skill.
   - The plan needs a *Waves* table. A plan without one is from the old format: ask the user whether to treat all steps as one wave, `W1`.
   - If `**Spec:**` names a spec, check that its `Status:` is `approved`. Otherwise stop: only a human approves specs.
2. `git status --porcelain` and `git branch --show-current`:
   - If you're on `main`, ask the user to create a feature branch, or to confirm running in place. The reviewer and the verifier diff against `merge-base origin/main`, so every uncommitted change in the tree lands in their scope.
   - If unrelated changes are present, list them and ask whether to continue. They will show up in Gate 1 and Gate 2 as "touched, not planned".
3. Create `docs/plans/PLAN-NN/reports/` (the folder next to the plan file). Every report goes there as `<stage>.md`, e.g. `impl-W1.md`, `gate1-arch.md`, `gate1-completeness.md`, `fix-1.md`, `gate2-final.md`, `docs.md`.

## Models

Every agent in this pipeline runs on its frontmatter model (Sonnet). Override with the Agent tool's `model: opus` **only** for these runs, and only when the plan touches reviewer-core grounding or `INJECTION_GUARD`, the shared contracts (`server/src/vendor/shared`), or DB schema and migrations:
- `architecture-reviewer` at Gate 1;
- the user's manual `plan-verifier` `mode: final` run after test-writer (when the user asks you to run it, apply the same rule).

Gate 1 completeness and the Gate 2 `tests: pending` run always stay on Sonnet: they are mechanical, and their verdicts rest on commands they run and code they quote.

## 1. Implementer waves

For each dependency level in the *Waves* table:
- Spawn **one `implementer` per wave**. When waves are marked "Parallel with" each other, spawn them **in a single message** so they run concurrently.
- Prompt (keep it this short; the agent reads everything else from disk):
  ```
  plan: docs/plans/PLAN-NN-<slug>.md
  wave: W<n>
  ```
- Save each report verbatim to `reports/impl-W<n>.md`.
- Gate on status:
  - `DONE`: continue.
  - `PARTIAL` or `BLOCKED`: stop the pipeline. Show the user the *Blockers* and *Deviation requests* rows and ask: re-plan, adjust the plan, or continue anyway. Don't improvise a fix.
- Before you start a wave that depends on parallel waves, check the parallel reports' *Scope check*. If two waves touched the same file, stop and tell the user: the plan's wave split was wrong.

## 2. Gate 1: in parallel, read-only

Spawn both agents **in one message**:
- `architecture-reviewer`:
  ```
  Review the working-tree diff vs merge-base origin/main.
  Hot spots (plan's Notes for reviewers): <paste the bullets>
  ```
- `plan-verifier`:
  ```
  plan: docs/plans/PLAN-NN-<slug>.md
  mode: completeness
  reports: docs/plans/PLAN-NN/reports/impl-W*.md
  ```

Save the reports to `gate1-arch.md` and `gate1-completeness.md`. Collect the **fix list**:
- every `[CRITICAL]` finding, and every `[WARNING]` finding the user wants fixed now (ask once, listing the WARNINGs in one line each);
- every `NOT MET` / `PARTIAL` row from the completeness matrix (`DEFERRED` rows are not failures).

If the list is empty, go to §4. Otherwise go to §3.

## 3. Fix rounds (at most 2 per gate)

- Spawn a **fresh** `implementer`. Don't resume an earlier one: its context is large, and a fresh run with only the findings is cheaper.
  ```
  plan: docs/plans/PLAN-NN-<slug>.md
  mode: fix
  findings:
  <paste only the failing rows: ID, path:line, rule or requirement, fix direction>
  ```
- Save its report to `fix-<k>.md`. Re-run **only the gate that produced the findings**: the reviewer for architecture rows, the completeness pass for matrix rows. Run both in one message if both kinds were present.
- **Stop after 2 fix rounds on the same gate**, or if the implementer says a finding needs a design change. Show the user the remaining rows and recommend a re-plan with `implementation-planner`.

## 4. Tests: not run by this skill

`test-writer` is **not part of this pipeline**. The user runs it by hand, separately, after this skill finishes (see §7). The implementer writes no new tests either, so when Gate 2 runs, the plan's *New tests* lines and the spec's test-based ACs aren't covered yet. Gate 2 is told so with `tests: pending`, and marks those rows `DEFERRED` instead of failing them.

## 5. Gate 2: final verification

```
plan: docs/plans/PLAN-NN-<slug>.md
mode: final
tests: pending
reports: docs/plans/PLAN-NN/reports/
```

This is the **only run of the full suites** in the pipeline: it proves the existing tests still pass with the new code. Save the report to `gate2-final.md`.
- `VERIFIED` (with `DEFERRED` test rows): continue.
- `NOT_VERIFIED`: run a fix round (§3) with the `NOT MET` rows (at most 2), then re-run Gate 2.
- `VERIFIED_WITH_GAPS`: show the `PARTIAL` / `NOT VERIFIABLE` rows and let the user decide.

**Optional security pass.** If the plan's *Notes for reviewers* says `security-review: yes`, tell the user to run `/security-review` now. It's a built-in command: you can't start it for them. Wait for their go-ahead before you continue.

## 6. doc-writer

Only after a `final`-mode `VERIFIED`, or after the user has accepted the gaps:
```
plan: docs/plans/PLAN-NN-<slug>.md
spec: <spec path or "none">
tests: pending
reports: docs/plans/PLAN-NN/reports/
```

With `tests: pending`, doc-writer documents the feature but **doesn't** set the spec to `implemented` and adds no `Verified by` links. Those wait until the tests exist (§7). Save the report to `docs.md`. Apply its *Suggested edits for the main thread* (for example, `CLAUDE.md` doc-map rows) only after the user agrees.

## 7. Close-out

- Give the user one summary table: stage → status → report path. List any open items: accepted gaps, WARNINGs you deferred, requests.
- **Hand off the tests.** List the `DEFERRED` rows from `gate2-final.md`, and give the user the manual next steps:
  1. Run `test-writer` with `plan: <plan path>`, `spec: <spec path>`, `reports: docs/plans/PLAN-NN/reports/`, and save its report as `tests.md`.
  2. If it reports *Suspected production bugs*, run `implementer` with `mode: fix` and those rows.
  3. Re-run `plan-verifier` with `mode: final` (without `tests: pending`). Only that `VERIFIED` lets `doc-writer` set the spec to `implemented`.
- Run the `engineering-insights` wrap-up if the run surfaced something non-obvious about the pipeline itself.
- **Last step: run the [`workflow-retro`](../workflow-retro/SKILL.md) skill with the plan path.** It writes `docs/plans/PLAN-NN/reports/retro.md` (tokens, $ estimate, agent timeline, per-agent scorecard, observations and suggested improvements) and appends one line to `docs/retros/ledger.jsonl`. Relay only its headline line and top 3 suggestions.
- Don't commit, push or open a PR unless the user asks.

## 8. Context hygiene (applies throughout)

- **Pass paths, not text.** Agents read the plan and reports from disk. Never paste the whole plan or a whole report into an agent prompt.
- After saving a report, keep only its **status line and failing rows** in your reply to the user. The full report lives on disk.
- Don't re-run agents' commands yourself "to double-check". Gate 2 is the independent check.
- Don't read source files during this flow unless a report contradicts itself and you need to decide what to relay.
- Give independent checks no conclusions of your own: only paths and finding rows. Their fresh context is the point.
