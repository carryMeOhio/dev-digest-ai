# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [react-architecture](react-architecture/SKILL.md) | Frontend | Folder structure, component breakdown, where constants/helpers/utils/business logic live, import boundaries ([sources](react-architecture/references.md)) |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [execute-plan](execute-plan/SKILL.md) | Workflow | Main-thread playbook for `/execute-plan <plan path>`: implementer per wave (parallel where disjoint), Gate 1 (architecture-reviewer ∥ plan-verifier completeness), capped fix rounds, test-writer, Gate 2 (plan-verifier final, the only full-suite run), doc-writer |
| [workflow-retro](workflow-retro/SKILL.md) | Workflow | Retrospective of a multi-agent run: a collector script reads the session logs for tokens, $ estimate, agent order and parallelism, errors and redundant reads; the report adds observations and suggested improvements; writes to `docs/plans/PLAN-NN/reports/retro.md` or `docs/retros/` plus a trend ledger. Last step of `/execute-plan` |
| [pr-self-review](pr-self-review/SKILL.md) | Workflow | Pre-PR router: buckets diff by package, dispatches to the right domain skills, blocks `gh pr create` on CRITICAL findings |

## Agents

Project subagents live in `.claude/agents/`.

| Agent | Model | Access | Returns |
|-------|-------|--------|---------|
| [`researcher`](../agents/researcher.md) | Sonnet | Read-only + web | Research report: conclusions, evidence, references, "Not found" |
| [`implementation-planner`](../agents/implementation-planner.md) | Opus | Read-only, no skills/web, no spec work | Development Plan: requirements review, recommendations, execution mode (multi-agent / single-agent), scope, constraints, reuse, steps with files, skills, verify commands, escalation rules |
| [`implementer`](../agents/implementer.md) | Sonnet | Edit/Write/Bash/Skill, guarded; one wave per run, no new tests | Implementation Report: steps, verification evidence, scope check, deviations, handoff to test-writer, blockers |
| [`test-writer`](../agents/test-writer.md) | Sonnet | Test files only + Skill, guarded | Test Report: tests added, acceptance coverage, evidence, suspected production bugs |
| [`plan-verifier`](../agents/plan-verifier.md) | Sonnet | Read-only, guarded; `completeness` (typecheck) / `final` (full suites) | Verification Report: traceability matrix (MET / PARTIAL / NOT MET / NOT VERIFIABLE / DEFERRED) |
| [`architecture-reviewer`](../agents/architecture-reviewer.md) | Sonnet | Read-only, guarded | Architecture Review: evidence-backed findings plus a checked-no-violation list |
| [`doc-writer`](../agents/doc-writer.md) | Sonnet | Docs `*.md` only, guarded | Documentation Report: files and placement rule, diagrams, sources |

**Plan → implement → verify flow:** main thread → `implementation-planner` (asks: multi-agent or single-agent pass; groups steps into waves) → you approve and save the plan to `docs/plans/PLAN-NN-<slug>.md` → single-agent: the main thread executes it itself; multi-agent: a new session runs `/execute-plan <plan path>` → `implementer` per wave → Gate 1 (`architecture-reviewer` ∥ `plan-verifier` completeness) → Gate 2 (`plan-verifier` final, tests pending) → `doc-writer`; `test-writer` is run by hand afterwards. Bugs and security aren't covered by an agent: use `/code-review` and `/security-review`. The implementation-planner maps steps to skills using the *File routing* table in [`pr-self-review`](pr-self-review/SKILL.md) and quotes the rules that matter under *Constraints*, so the implementer rarely needs to load a whole skill.

The implementer's `PreToolUse` hook ([`../agents/hooks/implementer-guard.sh`](../agents/hooks/implementer-guard.sh)) is registered in its frontmatter, so it only applies to that agent. It blocks git and `gh` state changes, package installs, dev-DB migrate/seed, docker teardown, network commands, secrets/`.env` access, and writes outside the repo or into `.claude/`, `server/clones/` or `migrations/meta/`. The newer agents have their own frontmatter hooks:
- `write-scope-guard.sh` (test-writer, doc-writer) adds a path allowlist on top of the implementer guard.
- `readonly-guard.sh` (plan-verifier, architecture-reviewer) is a fail-closed Bash allowlist.

See [`../agents/README.md`](../agents/README.md#guard-hooks).

## What Are Skills?

Skills are modular packages that extend the AI agent with specialized knowledge and workflows. Unlike rules (always applied) or agents (invoked for specific tasks), skills are loaded on-demand when the agent determines they're relevant.

### Skills vs Rules vs Commands vs Agents

| Type | Scope | Loaded | Purpose |
|------|-------|--------|---------|
| **Rules** (`.mdc`) | Project conventions | Always or by file pattern | Persistent guardrails |
| **Commands** (`.md`) | User actions | On `/command` invocation | Slash commands |
| **Skills** (`.md`) | Domain knowledge | On-demand by agent | Specialized knowledge |
| **Agents** (`.md`) | Workflows | Via Task tool | Subagent orchestration |

## Creating New Skills

Each skill has:

- `SKILL.md` — Main skill file with rules and conventions (required)
- `examples.md` — Code examples showing good/bad patterns (recommended)
- `references.md` — Sources and rationale (optional)
