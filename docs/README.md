# Docs

Where DevDigest documentation lives and how to decide where a new page goes. The `doc-writer` agent ([`.claude/agents/doc-writer.md`](../.claude/agents/doc-writer.md)) follows these rules. Use them by hand too.

## Layout

| Location | Holds | Example |
|----------|-------|---------|
| `docs/features/<slug>.md` | Features that span two or more packages (e.g. server + client) | `docs/features/conventions-lab.md` |
| `docs/guides/<slug>.md` | How-to guides, runbooks, experiments that span packages | `docs/guides/rotate-github-token.md` |
| `docs/adr/NNNN-<slug>.md` | Cross-package architecture decisions | `docs/adr/0001-local-first-secrets.md` |
| `<pkg>/docs/README.md` | Index of that package's docs | `server/docs/README.md` |
| `<pkg>/docs/features/<slug>.md` | A feature owned by one package | `server/docs/features/repo-intel.md` |
| `<pkg>/docs/architecture/<slug>.md` | Diagrams and internals of one package | `reviewer-core/docs/architecture/grounding.md` |
| `<pkg>/docs/adr/NNNN-<slug>.md` | Decisions that affect one package only | `client/docs/adr/0001-tanstack-query-keys.md` |
| `<pkg>/specs/SPEC-NN-<slug>.md` | Behavioural specs for one package: EARS acceptance criteria, traceability, NFRs. Written by `spec-creator`, see [`specs/README.md`](specs/README.md) | `server/specs/SPEC-03-run-dedup.md` |
| `docs/specs/SPEC-NN-<slug>.md` | Specs for features that span two or more packages, plus the global SPEC ID registry ([`specs/README.md`](specs/README.md)) | `docs/specs/SPEC-00-example.md` |
| `docs/plans/PLAN-NN-<slug>.md` | Approved Development Plans from `implementation-planner`, saved verbatim by the main thread. All packages use this one folder. Agent reports for a run go in `docs/plans/PLAN-NN/reports/<stage>.md`. These are working records, not prose docs: `doc-writer` doesn't edit them. See [`execute-plan`](../.claude/skills/execute-plan/SKILL.md) | `docs/plans/PLAN-01-blast-radius-filters.md` |

`<pkg>` is one of `server`, `client`, `reviewer-core`, `mcp`, `e2e`. The `e2e` package has `docs/` only. `e2e/specs/*.flow.json` holds test flows, which are code, not docs.

### Existing entries (not moved)

| Path | What it is |
|------|------------|
| [`guides/mcp-server-setup.md`](guides/mcp-server-setup.md) | How-to: build the MCP server and run it on demand (Inspector, Claude Code) |
| [`features/mcp-server.md`](features/mcp-server.md) | MCP server: five tools for Claude Code over stdio, token-lean by design (mcp + server) |
| [`features/blast-radius.md`](features/blast-radius.md) | Blast Radius: changed symbols, callers, endpoints and crons for a PR, as an Overview card and an MCP tool (server + client + mcp) |
| [`features/project-context.md`](features/project-context.md) | Project Context: attach repo Markdown docs to agents and skills, injected into review prompts within a token budget, audited in the run trace (server + client + reviewer-core) |
| [`features/pr-brief.md`](features/pr-brief.md) | PR Brief: on-demand, stored summary, risk areas and review focus on the Overview tab, with deep links to Files changed (server + client) |
| [`features/user-evals.md`](features/user-evals.md) | User Evals: turn triaged findings into frozen eval cases, run an agent's snapshotted config over them, score deterministically, compare runs, Eval Dashboard (server + client) |
| [`features/multi-agent-review.md`](features/multi-agent-review.md) | Multi-Agent Review: run 2-10 agents on a PR in parallel under one multi-run, estimates, Columns/Tabs results and deterministic disagreement groups (server + client) |
| [`features/export-to-ci.md`](features/export-to-ci.md) | Export to CI: four-step wizard deploys an agent to GitHub Actions through a `devdigest/ci` PR (or zip); Refresh ingests CI results into the CI Runs page and the agent's CI tab (server + client + agent-runner) |
| [`features/smart-diff.md`](features/smart-diff.md) | Smart Diff: role-grouped Files changed tab with inline findings (server + client) |
| [`agent-prompts/`](agent-prompts/README.md) | The reviewer-agent prompts that are stored in the DB, plus guidance on writing them. The `*-reviewer.md` files mirror `agents.system_prompt`. To change one, edit the file **and** `PUT /agents/:id`. Treat them as data, not prose. |
| [`agent-prompts/choosing-a-model.md`](agent-prompts/choosing-a-model.md) | Guide to choosing a model per agent |
| [`skills/api-contract-pack/`](skills/api-contract-pack/README.md) | A sample skill pack (fixture) used in experiments |
| [`skills-control-experiment.md`](skills-control-experiment.md) | Guide: a control experiment that measures what skills change in a review |
| [`specs/`](specs/README.md) | Spec-Driven Development: SPEC ID registry, lifecycle, cross-package specs, the `SPEC-00` reference example and the `spec-creator` eval set |

## Placement procedure

Go through the rules in order and stop at the first one that applies.

1. **Update before you create.** If an existing page already covers the topic (search `docs/` and `*/docs/`), update that page.
2. **Decide the kind of page.** Each page has one [Diátaxis](https://diataxis.fr/) type. Keep to that type and link out to the others.
   - A decision with alternatives and trade-offs → `adr/` (*explanation*)
   - Requirements and acceptance criteria (EARS) → `specs/` (*reference*). New specs are written by the `spec-creator` agent, not by hand or by `doc-writer`.
   - Steps to reach a goal → `guides/`. A *how-to* is "action and only action".
   - How a feature works, what it consists of, and its contracts → `features/` or `architecture/` (*reference* / *explanation*). Reference is "neutral description".
3. **Decide the owner.** Base this on the plan's **Packages** line or on the files the change touched.
   - One package → `<pkg>/docs/…` or `<pkg>/specs/…`
   - Two or more packages, or repo tooling and workflow → root `docs/…`
4. **Update the index.** Add a link in the nearest `README.md` index (this file, or `<pkg>/docs/README.md`). Create that index if it doesn't exist yet.
5. **Never write here:**
   - `CLAUDE.md` or `insights.md`. Propose the change to the person maintaining them instead.
   - `.claude/**`
   - Source-code comments
   - `e2e/specs/`
   - `docs/agent-prompts/*-reviewer.md`
   - `docs/skills/**`

## Conventions

- **File names:** kebab-case slugs. Number ADRs `NNNN-` (4 digits), one after another, and never reuse a number.
- **ADR format** ([Nygard](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions)):
  - **Title** (short noun phrase)
  - **Status** (proposed · accepted · deprecated · superseded by NNNN)
  - **Context** (the forces at play, described neutrally)
  - **Decision** ("We will …")
  - **Consequences** (positive, negative and neutral)

  Keep it to one or two pages. Once an ADR is accepted, don't rewrite it. Write a new ADR that supersedes it.
- **Diagrams:** use Mermaid in fenced ```` ```mermaid ```` blocks, which GitHub renders. Stick to flowchart, sequence, class, ER and state diagrams. For C4-style context or container views, use a flowchart (Mermaid's C4 type is experimental). Keep each diagram to about 20 nodes and label its edges. See [`.claude/skills/mermaid-diagram`](../.claude/skills/mermaid-diagram/SKILL.md).
- **Claims cite code.** Link to code with repo-relative paths (`server/src/modules/reviews/run-executor.ts`). Don't describe behaviour you haven't confirmed in code or a test.

## Feature page template

```markdown
# <Feature name>

> Type: reference · Packages: server, client · Last verified: <YYYY-MM-DD> @ <short sha>

## Summary
What it does and who it is for, in 2–4 sentences.

## How it works
<Mermaid sequence or flowchart>

## Components
| Path | Role |
|------|------|

## Contracts / API
Routes, Zod contracts (`@devdigest/shared`), and events.

## Data model
Only if the schema changed (ER diagram or table list).

## Configuration
Env vars, flags and secrets (names only, never values).

## Limitations
Known gaps and what it does not do.

## Sources
Plan title, report status, base commit.
```
