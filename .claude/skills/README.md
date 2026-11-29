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
| [pr-self-review](pr-self-review/SKILL.md) | Workflow | Pre-PR router: buckets diff by package, dispatches to the right domain skills, blocks `gh pr create` on CRITICAL findings |

## Agents

Project subagents live in `.claude/agents/`.

| Agent | Model | Access | Returns |
|-------|-------|--------|---------|
| [`researcher`](../agents/researcher.md) | Sonnet | Read-only + web | Research report: conclusions, evidence, references, "Not found" |
| [`planner`](../agents/planner.md) | Opus | Read-only, no skills/web | Development Plan: scope, constraints, reuse, steps with files, skills, verify commands, escalation rules |
| [`implementer`](../agents/implementer.md) | Sonnet | Edit/Write/Bash/Skill, guarded | Implementation Report: steps, verification evidence, scope check, deviations, blockers |
| [`test-writer`](../agents/test-writer.md) | Sonnet | Test files only + Skill, guarded | Test Report: tests added, acceptance coverage, evidence, suspected production bugs |
| [`plan-verifier`](../agents/plan-verifier.md) | Opus | Read-only, re-runs tests and typecheck, guarded | Verification Report: traceability matrix (MET / PARTIAL / NOT MET / NOT VERIFIABLE) |
| [`architecture-reviewer`](../agents/architecture-reviewer.md) | Opus | Read-only, guarded | Architecture Review: evidence-backed findings plus a checked-no-violation list |
| [`doc-writer`](../agents/doc-writer.md) | Sonnet | Docs `*.md` only, guarded | Documentation Report: files and placement rule, diagrams, sources |

**Plan → implement → verify flow:** main thread → `planner` → you approve the plan → `implementer` (given the full plan text) → `test-writer` → `plan-verifier` → `architecture-reviewer` → `doc-writer`. Security review is not covered by an agent yet. The planner maps steps to skills using the *File routing* table in [`pr-self-review`](pr-self-review/SKILL.md), so the plan, the implementation and the self-review apply the same skills.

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
