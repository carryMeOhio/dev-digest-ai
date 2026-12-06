# Retro: Project Context spec (SPEC-01)
Date: 2026-12-05 · Session: `5af98207-adda-479f-b187-31e509c957a3` · Window: session start → 2026-12-05T17:20Z (spec workflow only) · Plan: none · Spec: [docs/specs/SPEC-01-project-context.md](../specs/SPEC-01-project-context.md)

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | SPEC-01 `DRAFT_READY`: 61 AC, 11 NFR, 20 EC, 0 open questions (after one clarification round) |
| Wall time / main-thread active | 0:23 / 0:18 |
| Agents (types) | 2 (Explore, spec-creator) |
| Tokens (in / out / cache read / cache write) | 138 / 80,027 / 4,829,847 / 444,545 |
| Cache hit ratio | 0.916 |
| Cost estimate | $5.00 (estimate; prices reviewed 2026-12-06) |
| Human turns / AskUserQuestion | 1 / 3 |

Cost split: spec-creator $3.57 (71%) · main thread $0.88 · Explore $0.54.

**Headline findings**
1. spec-creator hit **5 guard-hook blocks** on harmless read-only commands (`sed -n`, grep with `|`, a `for` loop, a variable assignment). Each one cost an extra turn to work around.
2. **One avoidable resume.** spec-creator came back `NEEDS_CLARIFICATION` with 6 questions. 5 of them took the proposed default, and Q-1 (agents and skills belong to the workspace, documents to a repo) could have been asked before spawning.
3. **Exploration was done twice.** Explore mapped the code ($0.54). spec-creator then re-verified the same files itself (19 Read, 24 Bash calls), as its "don't invent facts" rule requires.

## 2. Timeline
```mermaid
gantt
  title Agent timeline
  dateFormat  YYYY-MM-DDTHH:mm:ss
  axisFormat  %H:%M
  1 Explore : a1, 2026-12-05T16:49:30, 82s
  2 spec-creator : a2, 2026-12-05T16:53:24, 1118s
```
| # | Agent | Description | Start (UTC) | Duration (active) | Parallel with | Resumes |
|---|-------|-------------|-------------|-------------------|---------------|---------|
| 1 | Explore | Map code for Project Context feature | 16:49:30 | 82 s (82 s) | none | 0 |
| 2 | spec-creator | Draft Project Context spec | 16:53:24 | 1118 s (940 s) | none | 1 |

Parallelism: 1.0 (fully sequential, by design: the spec needed the exploration results) · Agent time summed 1200 s vs covered wall time 1200 s

## 3. Per-agent scorecard
| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/deny/tool) | Prompt → report chars | Efficiency | Accuracy | Scope | Handoff | Model fit |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------------|------------------------|-----------|----------|-------|---------|-----------|
| main | orchestrator | opus-5-5 | 11 | 0.90 M | 91.8 k | 0.924 | $0.88 | 0/0/0 | — | G | G | G | OK | OK |
| 1 | Explore | opus-5-5 | 14 | 0.60 M | 61.6 k | 0.896 | $0.54 | 0/0/0 | 1,449 → 6,071 | G | OK | G | OK | ⚠ |
| 2 | spec-creator | opus-5-5 | 38 | 3.85 M | 174.1 k | 0.917 | $3.57 | 5/0/0 | 5,195 → 5,501 | OK | G | OK | G | G |

- **Explore, Accuracy OK:** spec-creator corrected two of the paths Explore gave (the `AgentEditor/constants.ts` and `TraceBody.tsx` locations are under `[id]/_components`; Spec Report, *Context consulted*).
- **Explore, Model fit ⚠:** a read-only search inherited Opus (`launchedWithDefaults: true`). Sonnet would have cost about half as much ($2/$10 vs $4/$20 per MTok).
- **spec-creator, Scope OK:** `files_edited` is only the spec and the registry, but there were 5 `hook_block` errors (see §5).
- **spec-creator, Efficiency OK:** 47 Edit calls on one file pushed peak context to 174 k (17% of the 1 M window). This is acceptable but the highest in the run.
- **main, Handoff OK:** the spec-creator prompt pasted about 2.5 k characters of Explore findings, rather than a path to them.

## 4. Gates and quality
n/a (no plan; spec-creator's own 13-item self-check passed ✅ on both passes).

## 5. Observations
### Went smoothly
- **Explore** finished in 82 s with no errors and cache hit 0.896 (`agents[0]`).
- **spec-creator** produced a complete spec. Every traceability, EARS and registry check passed on the file as written, and only `docs/specs/` changed (`files_edited`).
- **Cache reuse** across the run was 0.916, so prompts stayed stable between turns.

### Problems and blockers
- **5 guard blocks for spec-creator** (`agents[1].errors`, all `write-scope-guard.sh spec-creator` → `readonly-guard(inspect)`): `sed -n 1,60p`, two grep patterns containing `|`, a `for` loop, and a shell variable assignment. The agent switched to Read and plain grep, so nothing went unverified, but each block cost an extra turn.
- **Resumed once** (`resumes: 1`) to answer Q-1 to Q-6. The main thread then needed two more `AskUserQuestion` calls (3 in total in this window).

### Redundant or duplicated work
- **Explore, then spec-creator re-verification:** the main thread pasted Explore's findings into the spec-creator prompt (5,195 chars). spec-creator re-read the cited files anyway (Read 19, Bash 24), which its rules require ("every claim cites path:line"). So the Explore pass ($0.54, 82 s) mostly gave the main thread enough context to ask the first four questions.
- **Spec file re-read 3 times** by spec-creator (`redundancy.shared_reads`), which is expected for its self-check.
- **No repeated Bash commands** (`repeated_bash` is empty).

### Missed or late-found details
- **Q-1 (scoping)** was the question that changed the most ACs (AC-5, 20, 34, 37), and it surfaced only after the draft. The first `AskUserQuestion` covered discovery, page scope, inheritance and the budget, but not who owns what.
- **Q-2 to Q-6** (budget location and default, map-reduce behaviour, document version, size limits, category rule) all took the proposed default. They could have gone in the first question round, or been given to spec-creator as "use your default".

### User interventions
- 1 initial request.
- 3 `AskUserQuestion` rounds: 4 decisions before spawning (discovery, page scope, inheritance, budget behaviour), then 4 + 2 after the draft (Q-1 to Q-6).

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | `.claude/agents/hooks/readonly-guard.sh` (`inspect` mode) | Allow `sed -n <range>p <file>` and grep patterns with an escaped or quoted `\|` (both read-only). Keep loops and variable assignments blocked. | 5 `hook_block` errors in `agents[1].errors` | About 5 fewer turns per spec-creator run; fewer workarounds |
| S-2 | Main-thread habit and `spec-creator.md` §6 | Before spawning spec-creator, ask an **ownership/scoping** question (which entity owns the new data: workspace, repo, agent?) and **limits and defaults** (budgets, size caps), or tell spec-creator "take your recommended defaults for minor points". | Q-1 to Q-6 came back after the draft; 5 of 6 took the default | Avoids one resume and one question round per spec |
| S-3 | Main-thread habit before spec-creator | Skip the separate Explore pass, or run it on `model: sonnet` / Haiku. spec-creator re-verifies every code claim anyway. | Explore $0.54 on Opus; spec-creator re-read the same files (Read 19, Bash 24) | About $0.27–0.54 and 1.5 min per spec run |
| S-4 | Main-thread prompt to spec-creator | Pass a path to the exploration notes (or the subagent output file) instead of pasting about 2.5 k characters of findings. | `spawn_prompt_chars: 5195` | A smaller spawn prompt; no stale paths copied in |
| S-5 | `spec-creator.md` §8 | Write the draft one section at a time with Write (or a few large Edits), not 47 small Edits. | `tool_calls.Edit: 47`, peak context 174 k | Fewer turns and less context growth on large specs |

## 7. Comparison with earlier runs
n/a (first run in the ledger).

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs --session 5af98207-… --until 2026-12-05T17:20:00Z`. Token usage is counted once per `message.id`; cache reads are included in token totals.
- spec-creator's duration (1118 s) includes the idle wait while the user answered Q-1 to Q-6; `active_s` (940 s) excludes gaps over 5 minutes.
