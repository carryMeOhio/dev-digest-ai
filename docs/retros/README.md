# Workflow retros

Retrospectives of multi-agent runs, written by the [`workflow-retro`](../../.claude/skills/workflow-retro/SKILL.md) skill.

> Type: reference · Owner: repo tooling

## What goes where

| Run | Report |
|-----|--------|
| `/execute-plan` on `docs/plans/PLAN-NN-<slug>.md` | `docs/plans/PLAN-NN/reports/retro.md` |
| Any other multi-agent session (spec-creator interview, research fan-out, …) | `docs/retros/YYYY-MM-DD-<slug>.md` (this folder) |

Every run also appends one line to [`ledger.jsonl`](ledger.jsonl), so runs can be compared over time.

## Ledger format

One compact JSON object per line. The skill creates the file on its first run.

```json
{"date":"2026-12-06","session_id":"…","plan":null,"spec":"docs/specs/SPEC-01-project-context.md","agents":2,"agent_types":["Explore","spec-creator"],"wall_s":1450,"tokens":{"in":160,"out":100106,"cache_r":5977533,"cache_w":592485},"usd_est":6.81,"gate1_first_pass":null,"gate2_first_pass":null,"fix_rounds":null,"not_met":null,"deferred":null,"user_interventions":6,"report":"docs/retros/2026-12-06-project-context-spec.md"}
```

- `tokens` totals include cache reads (volume processed), so they are much larger than any single context window.
- `usd_est` is an estimate from [`prices.json`](../../.claude/skills/workflow-retro/prices.json). Keep that table's `last_reviewed` date current.
- Gate fields are `null` for runs without a plan.

The metrics come from the local Claude Code session logs (`~/.claude/projects/<repo>/`), which are not in git. The report and the ledger line are the durable record.
