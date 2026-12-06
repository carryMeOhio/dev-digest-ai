# Agent rating rubric

Rate every agent (and the main thread as orchestrator) on five criteria: **G** (Good), **OK**, or **⚠** (Needs attention). Every ⚠ needs one line of evidence. A rating with no evidence defaults to OK. Don't invent problems.

| Criterion | G | OK | ⚠ | Evidence to use |
|-----------|---|----|---|-----------------|
| **Efficiency** | Finished in few turns for the task size; cache hit ≥ 0.85; peak context well under the window | Around typical for its type (compare with the ledger, if it has data) | Many turns for a narrow task; cache hit < 0.6; peak context > 60% of the window; ran ≥ 2× the median for its type in the ledger | `turns`, `tokens_total`, `cache_hit_ratio`, `peak_context_tokens`, ledger |
| **Accuracy** | Its output survived the next stage unchanged (no gate rows, no corrections) | Minor corrections | Claims that were later proven wrong; gate rows traced to its output; report contradicted by the next agent | gate reports, verifier discrepancies, conversation |
| **Scope discipline** | Touched only what it was meant to; no guard blocks | 1–2 harmless guard blocks | Files edited outside the plan or scope; repeated guard blocks; tried to work around a guard | `files_edited`, `error_counts.hook_block`, plan scope |
| **Handoff quality** | Report in the required format, saved to disk, and the next stage didn't re-read the same context | Format slightly off, or some re-reading | Missing or malformed report; next agent re-read the same files (`redundancy.shared_reads`); prompt pasted text instead of paths (large `spawn_prompt_chars`) | report files, `shared_reads`, `spawn_prompt_chars`, `final_report_chars` |
| **Model fit** | The model matches the work: Opus for judgement-heavy work, Sonnet for mechanical work | No signal either way | An Opus run doing mechanical work (e.g. a typecheck-only gate); a Sonnet run whose output needed a redo, on work that needs reasoning | `model`, `model_override`, the task type, accuracy rating |

## Orchestrator (main thread) specifics
- **Delegation overhead:** main-thread tokens should be well below the summed subagent tokens on delegation-heavy runs. Flag ⚠ if the main thread read the same files it delegated (`shared_reads` lists `main` together with an agent).
- **Question timing:** each `AskUserQuestion` made **after** a subagent returned `NEEDS_CLARIFICATION` points to a question that could have been asked before spawning. Note it, but it isn't automatically ⚠: some questions only surface from analysis.
- **Parallelism:** with independent agents, `parallelism` should be > 1. Flag sequential spawns of independent agents.

## Thresholds are starting points
Once the ledger has ≥ 5 runs of a kind, prefer relative judgments (≥ 2× median) over the fixed numbers above. Edit this file when the team agrees on new bars.
