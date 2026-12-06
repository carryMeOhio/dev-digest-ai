# Retro: <workflow name>
Date: <YYYY-MM-DD> · Session: `<session_id>` · Window: <since → until | whole session> · Plan: <path | none> · Spec: <path | none>

## 1. Summary
| Metric | Value |
|--------|-------|
| Outcome | <e.g. SPEC-01 DRAFT_READY · PLAN-03 VERIFIED_WITH_GAPS> |
| Wall time / main-thread active | <wall_s → h:mm> / <main_active_s → h:mm> |
| Agents (types) | <agents_count> (<agent_types>) |
| Tokens (in / out / cache read / cache write) | … |
| Cache hit ratio | <cache_hit_ratio> |
| Cost estimate | $<cost_usd_est> (estimate; prices reviewed <last_reviewed>) <⚠ stale / unpriced models> |
| Human turns / AskUserQuestion | <human_turns> / <ask_user_question_calls> |

**Headline findings**
1. …
2. …
3. …

## 2. Timeline
```mermaid
<mermaid_gantt>
```
| # | Agent | Description | Start | Duration (active) | Parallel with | Resumes |
|---|-------|-------------|-------|-------------------|---------------|---------|

Parallelism: <timeline.parallelism> (1.0 = fully sequential) · Agent time summed <agent_time_sum_s> s vs covered wall time <agent_time_union_s> s

## 3. Per-agent scorecard
| # | Agent | Model | Turns | Tokens | Peak ctx | Cache hit | Cost | Errors (hook/deny/tool) | Prompt → report chars | Efficiency | Accuracy | Scope | Handoff | Model fit |
|---|-------|-------|-------|--------|----------|-----------|------|--------------------------|------------------------|-----------|----------|-------|---------|-----------|
| main | orchestrator | … | | | | | | | — | | | | | |

Rating key: G = Good · OK · ⚠ = Needs attention (see rubric.md). Each ⚠ gets one line of evidence below the table.

## 4. Gates and quality (plan runs)
| Check | Value | Source |
|-------|-------|--------|
| Gate 1 first pass | yes/no | gate1-*.md |
| Gate 2 first pass | yes/no | gate2-final.md |
| Fix rounds (cap 2 per gate) | n | fix-*.md |
| NOT MET / DEFERRED | n / n | gate2-final.md |
| PARTIAL / BLOCKED waves | … | impl-W*.md |
| Escalations to user | … | conversation |

(or `n/a (no plan)`)

## 5. Observations
### Went smoothly
- … (evidence)
### Problems and blockers
- … (evidence)
### Redundant or duplicated work
- … (evidence: redundancy.shared_reads / repeated_bash / spawn_prompt_chars)
### Missed or late-found details
- … (evidence)
### User interventions
- … (what was decided)

## 6. Suggested improvements (not applied)
| # | Target | Change | Evidence | Expected effect |
|---|--------|--------|----------|-----------------|
| S-1 | `.claude/agents/<x>.md` | … | … | ≈ −N tokens / −$X / −1 fix round per run |

## 7. Comparison with earlier runs
| Metric | This run | Median of last 5 similar | Δ |
|--------|----------|--------------------------|---|
| Tokens | | | |
| Cost $ | | | |
| Fix rounds | | | |

(or `n/a (first run in ledger)`)

## Data notes
- Collector: `.claude/skills/workflow-retro/collect.mjs`. Token usage is counted once per `message.id`; cache reads are included in token totals.
- <any limits that affected this report, e.g. resumed agent duration includes idle gap>
