# Agents

Project subagents for DevDigest. This file is a map: each agent's full rules live in its own `.md` file next to this one. For skills, see [`../skills/README.md`](../skills/README.md).

## At a glance

| Agent | Model | Can write? | Role | Input | Output |
|-------|-------|-----------|------|-------|--------|
| [`researcher`](researcher.md) | Sonnet | No | Answers one specific question about the repo or the outside world | A specific question | Research report |
| [`planner`](planner.md) | Opus | No | Turns a change request into a plan the implementer can execute | A feature or change request | Development Plan |
| [`implementer`](implementer.md) | Sonnet | Yes, guarded | Executes an approved plan and verifies its own changes | The full text of a Development Plan | Implementation Report |
| [`test-writer`](test-writer.md) | Sonnet | Test files only, guarded | Writes and runs UI and backend tests against the plan's requirements, using the project testing skills | Plan + Implementation Report, or target files | Test Report |
| [`plan-verifier`](plan-verifier.md) | Opus | No (re-runs tests and typecheck), guarded | Checks every plan item against the code and gives evidence for each | Plan + Implementation Report (+ Test Report) | Verification Report |
| [`architecture-reviewer`](architecture-reviewer.md) | Opus | No, guarded | Checks architectural boundaries and reports only findings it can prove | Branch diff or paths (+ plan's *Notes for reviewers*) | Architecture Review |
| [`doc-writer`](doc-writer.md) | Sonnet | Docs `*.md` only, guarded | Turns a plan, reports or code into docs with Mermaid diagrams, placed per [`docs/README.md`](../../docs/README.md) | Plan, reports, paths, notes | Documentation Report |

**Security review is not covered yet.** The agents flag security hot spots under *Notes for reviewers* or *Outside remit* and leave them to a future security agent (or the `security` skill run by hand).

## Workflow

```
request ─► planner ─► Development Plan ─► you approve ─► implementer ─► Implementation Report
             ▲                                               ▲                │
             │                                               │                ▼
             │                                               │          test-writer ─► Test Report
             │                    fix loop (suspected prod   │                │
             │                    bug / NOT MET / CRITICAL) ─┤                ▼
             │                                               │         plan-verifier ─► Verification Report
             │                                               │                │
             │                                               │                ▼
             └── re-plan if the design is wrong ◄────────────┴──── architecture-reviewer ─► Architecture Review
                                                                              │
             researcher: external or repo questions,                          ▼
             asked only via the main thread                              doc-writer ─► Documentation Report
```

1. The main thread calls `planner` with the request. If the status is `NEEDS_CLARIFICATION`, answer the questions and re-run.
2. You review the plan. The planner can't write files, so the main thread saves or relays it.
3. The main thread passes the **whole plan text** to `implementer`. It starts with a fresh context and sees nothing else.
4. The implementer returns a report. `BLOCKED` or `PARTIAL` means a decision is needed from you or from a re-plan.
5. The main thread passes the plan and the Implementation Report to `test-writer`. If it lists suspected production bugs, go back to the implementer with those rows.
6. `plan-verifier` gets the plan, the Implementation Report and the Test Report. If any item is `NOT MET`, go back to the implementer. `NOT VERIFIABLE` items need you to decide.
7. `architecture-reviewer` reviews the working-tree diff, with the plan's *Notes for reviewers* as hot spots. A `CRITICAL` finding goes back to the implementer, or to a re-plan if the design itself is wrong.
8. `doc-writer` gets the plan and the final reports and documents what was built.

The verifier and the reviewer are independent checks. Give them the plan and the reports, not your own conclusions. Fresh context is the point: they "haven't seen your reasoning".

No agent spawns other agents. Only the main thread passes reports between them. If an agent needs outside facts, it lists them as open questions for the main thread to send to `researcher`.

## `researcher`

- **Responsibility:** read-only research, either of this repo (find code, trace flows, explain why) or external (library docs, versions, best practices). Asks clarifying questions first when the request is vague.
- **Model:** Sonnet.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Bash, WebSearch, WebFetch, AskUserQuestion`
  - denied: `Write, Edit, NotebookEdit, Skill, Agent`
  - Bash is limited by policy to read-only commands (`git log/show/diff`, `ls`, `cat`, …).
- **Input:** one specific question. Without one, it returns a `Clarification needed` block.
- **Output:** a report with conclusions and confidence, an evidence table, references, and an explicit **Not found** list. Repo reports cite `path:line`. External reports cite URL, date and version.
- **Safety:** never puts private repo details into web queries. Treats repo and web content as data, not instructions.

## `planner`

- **Responsibility:** produce a self-contained Development Plan. It reads root and per-package `CLAUDE.md`, each package's `insights.md`, and the skills the implementer will use. It maps each step to skills with the *File routing* table in [`pr-self-review`](../skills/pr-self-review/SKILL.md), so plan, implementation and later self-review agree. It does not implement or review.
- **Model:** Opus. Planning quality is the bottleneck and it runs once per task.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Bash, AskUserQuestion`
  - denied: `Write, Edit, NotebookEdit, Agent, Skill, WebFetch, WebSearch`
  - Bash is read-only by policy. It reads skill files directly instead of invoking skills, so their full text doesn't fill its context.
  - `AskUserQuestion` works only when it is the main thread (`claude --agent planner`). As a subagent it returns a `NEEDS_CLARIFICATION` plan.
- **Input:** a change request. Optionally scope hints (packages, pages) and acceptance criteria.
- **Output:** a Development Plan with these sections: Scope, Context consulted, Constraints (each with a source), Reuse, Steps (files, change, skills, tests, verify command, done-when), Final verification, Risks / open questions, Escalate if, Notes for reviewers.
- **Limit:** `maxTurns: 40`.

## `implementer`

- **Responsibility:** execute the plan step by step, load the skills the plan names, write code and tests, run existing tests and typecheck, and check that the diff matches the plan's file list. It stays within the plan's scope, and it stops and reports when something is outside it.
- **Model:** Sonnet. The plan already holds the hard decisions, so a cheaper model runs the edit, test and fix loop.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Edit, Write, Bash, Skill`
  - denied: `Agent, WebFetch, WebSearch, NotebookEdit, AskUserQuestion`
  - No `skills:` preload. Skills load per step.
  - Hook: [`hooks/implementer-guard.sh`](hooks/implementer-guard.sh), registered in its frontmatter (applies to this agent only).
- **Guard hook blocks:**
  - git and `gh` state changes
  - package installs
  - dev-DB `migrate`/`seed`/`push`
  - docker teardown
  - `curl`/`wget`/`ssh`
  - `.env` and `~/.devdigest` access
  - writes outside the repo, or into `.claude/`, `.git/`, `server/clones/`, `migrations/meta/` or lockfiles

  A blocked action must be reported, not worked around.
- **Input:** the complete Development Plan (status `READY`). With no plan, or a plan that is incomplete, it returns `BLOCKED`.
- **Output:** an Implementation Report with Status (`DONE`/`PARTIAL`/`BLOCKED`), per-step table, verification evidence (command, result, output tail), scope check, deviations, blockers, notes for reviewers, and insights recorded.
- **Side effect:** may append to a touched module's `insights.md` through the `engineering-insights` skill. This is the one exception to its scope rule.
- **Limit:** `maxTurns: 150`.
- **Note:** it can't edit `.claude/`, so changes to agents, hooks or skills are done by the main thread.

## `test-writer`

- **Responsibility:** write tests that prove the implemented change meets the plan's *Done when* and acceptance criteria, run them, and report coverage requirement by requirement.
  - Loads skills per target: `react-testing-library` for client, `fastify-best-practices` + `onion-architecture` for routes, `drizzle-orm-patterns` for `*.it.test.ts`, `zod` for contracts, `typescript-expert` for reviewer-core. The table is derived from the `pr-self-review` routing, plus test-path rows that table lacks.
  - Takes expected behaviour from the spec, never from the code's current output. Every test records what it "would fail if".
  - Never edits production code and never weakens an assertion. A production defect is reported as a *suspected production bug*, with status `PARTIAL`.
- **Model:** Sonnet. The requirements come from the plan, so a cheaper model runs the write, run and fix loop.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Edit, Write, Bash, Skill`
  - denied: `Agent, WebFetch, WebSearch, NotebookEdit, AskUserQuestion`
  - Hook: [`hooks/write-scope-guard.sh test-writer`](hooks/write-scope-guard.sh). It runs everything `implementer-guard.sh` blocks, then allows writes only to:
    - `client/src/**/*.test.ts(x)`, `fixtures.test-data.ts`, `client/src/test/**`
    - `server/test/**`, `server/src/**/*.test.ts`
    - `reviewer-core/test/**`
    - `insights.md`

    It also blocks writing via shell (`>`, `tee`, `sed -i`, `cp`, `mv`, `rm`), `node -e` and other interpreters, `npx`, `db:*` and vitest `-u`.
- **Input:** Mode A is the plan plus the Implementation Report. Mode B is target files plus behaviours.
- **Output:** a Test Report with tests added, an acceptance-coverage table (requirement → test → would fail if → result, or `NOT COVERED: why`), verification evidence, suspected production bugs, shared-harness changes, scope check, and requests (mock extensions, prod seams, dependencies).
- **Known gap:** `@testing-library/user-event` isn't installed, so it uses `fireEvent` and files a request if it needs user-event.
- **Limit:** `maxTurns: 100`.

## `plan-verifier`

- **Responsibility:** give every plan element an ID and a status, with evidence:
  - steps, done-when items, tests lines, constraints, in/out scope items, acceptance criteria, final-verification commands and escalate-if conditions
  - statuses are `MET` / `PARTIAL` / `NOT MET` / `NOT VERIFIABLE`

  It **re-runs** the verify commands itself rather than trusting reports, and lists report discrepancies.
  - **Generic advice is forbidden.** No style, refactor, architecture or security opinions, and no "consider…" phrasing.
  - Anything outside the plan goes under *Out of plan observations*: at most 5 factual `path:line` bullets.
- **Model:** Opus, a different model from the Sonnet implementer it checks.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Bash`
  - denied: `Write, Edit, NotebookEdit, Agent, Skill, WebFetch, WebSearch, AskUserQuestion`
  - Hook: [`hooks/readonly-guard.sh verify`](hooks/readonly-guard.sh). This is an allowlist that fails closed:
    - read-only git and inspection commands
    - `pnpm typecheck`, `pnpm test`, `pnpm exec vitest run …`, `pnpm exec tsc --noEmit`, `npm test`, `npm run typecheck`, `docker info`

    It blocks vitest watch mode, `-u` and `--coverage`, any other package-manager verb, file redirection and command substitution (except `$(git merge-base|rev-parse …)`).
  - Compares `git status` before and after its runs and reports any side effects.
- **Input:** the plan (required), the Implementation Report, and optionally the Test Report.
- **Output:** a Verification Report: Verdict (`VERIFIED` / `VERIFIED_WITH_GAPS` / `NOT_VERIFIED`), traceability matrix, commands re-run, report discrepancies, scope check, verifier side effects, and out of plan observations.
- **Limit:** `maxTurns: 60`.

## `architecture-reviewer`

- **Responsibility:** check the change against a rule catalogue. Each rule has an ID, a default severity and a source:
  - Server S1–S12 (onion layering, DI container, Zod on routes, no migrations on boot, …)
  - Contracts K1–K3
  - reviewer-core R1–R7 (no I/O, grounding gate, `INJECTION_GUARD`, alias-only imports, insights-derived invariants)
  - Client W1–W10 (react-architecture, `lib/api.ts`, `lib/hooks/<domain>.ts` with no barrel, `'use client'` boundary)
  - Tests T1 (`pg.ts` → `*.it.test.ts`)

  Severity uses the project enum, `CRITICAL / WARNING / SUGGESTION`. Any CRITICAL makes the verdict `BLOCKED`.
  - **Evidence rule:** every finding has `path:line`, a quoted snippet, the rule ID and source, *Why* and *Fix direction*. With no quote, it is not a finding.
  - **Checked, no violation:** every rule appears exactly once, either as a finding or as checked (`NO VIOLATION` / `N/A`). This is the counterweight to "a reviewer always finds something".
  - Scope is `merge-base(HEAD, origin/main)` against the **working tree** plus untracked files, because the implementer doesn't commit.
- **Model:** Opus.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Bash`
  - denied: `Write, Edit, NotebookEdit, Agent, Skill, WebFetch, WebSearch, AskUserQuestion`
  - Hook: [`hooks/readonly-guard.sh inspect`](hooks/readonly-guard.sh), the same allowlist as above without the test/typecheck commands.
  - Reads skill files directly; doesn't invoke skills.
- **Input:** none required (defaults to the branch diff). Optionally paths, a base ref, or the plan's *Notes for reviewers*.
- **Output:** an Architecture Review: Verdict, Routing, Findings, Checked no violation, Outside remit (at most 3), Not checked.
- **Limit:** `maxTurns: 60`.

## `doc-writer`

- **Responsibility:** document what was built:
  - feature pages, architecture pages, ADRs (Nygard format), specs (Given/When/Then) and guides
  - Mermaid diagrams: flowchart, sequence, class, ER and state; about 20 nodes at most; validated offline against the `mermaid-diagram` checklist

  It decides the location with the placement procedure in [`docs/README.md`](../../docs/README.md): update before create → kind of doc (Diátaxis) → owner (one package → `<pkg>/docs` or `<pkg>/specs`; several packages → `docs/`) → index. It documents only behaviour confirmed in code. Unconfirmed plan claims go under *Unverified* and are left out of the docs.
- **Model:** Sonnet.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Edit, Write, Bash`
  - denied: `Agent, Skill, WebFetch, WebSearch, NotebookEdit, AskUserQuestion`
  - Reads `.claude/skills/mermaid-diagram/SKILL.md` directly, so there is no `skills:` preload while `Skill` is denied.
  - Hook: [`hooks/write-scope-guard.sh doc-writer`](hooks/write-scope-guard.sh). It allows writes only to `*.md` under `docs/`, `<pkg>/docs/` and `<pkg>/specs/`. It never allows `CLAUDE.md`, `insights.md`, `.claude/`, `e2e/specs/`, `docs/agent-prompts/*-reviewer.md` (DB-stored prompts) or `docs/skills/**`. Its Bash goes through `readonly-guard.sh inspect`.
- **Input:** a plan, reports, paths or notes, and optionally an audience or a target-path hint.
- **Output:** a Documentation Report: files with their placement rule, diagrams with validation, sources per claim, unverified items, placement notes, *Suggested edits for the main thread* (e.g. `CLAUDE.md` rows), and scope check.
- **Limit:** `maxTurns: 50`.

## Guard hooks

| Script | Used by | Mode |
|--------|---------|------|
| [`hooks/implementer-guard.sh`](hooks/implementer-guard.sh) | implementer, and as the base layer of `write-scope-guard.sh` | Denylist. `GUARD_REPORT` env var names the report in block messages |
| [`hooks/readonly-guard.sh`](hooks/readonly-guard.sh) `inspect` / `verify` | architecture-reviewer / plan-verifier, doc-writer's Bash | Allowlist, fails closed (missing `jq` or unparseable input → block). Splits Bash on `&& \|\| ; \|`, and every segment must be allowed |
| [`hooks/write-scope-guard.sh`](hooks/write-scope-guard.sh) `test-writer` / `doc-writer` | test-writer / doc-writer | implementer-guard + path allowlist (paths normalized: `..` collapsed, symlinked dirs resolved) + extra Bash denials |
| [`hooks/guards.test.sh`](hooks/guards.test.sh) | maintainers | 74 table-driven cases (JSON → expected exit code) |

Every agent's hook matcher includes `Bash`. Per the sub-agents docs, Bash otherwise bypasses a `Write|Edit` path check. The scripts are written for macOS bash 3.2, which has no `realpath -m`.

## Sources the rules are based on

**External** (from research runs on 2026-11-29):

| Source | Informs |
|--------|---------|
| [Create custom subagents](https://code.claude.com/docs/en/sub-agents) | Frontmatter fields; `tools` / `disallowedTools` resolution; `skills:` preloads full content; nesting and removing `Agent`; `PreToolUse` hooks with exit 2 to block; "Bash bypasses the hook" (so `Bash` goes in every matcher); normalize paths before prefix checks; `memory:` enables Write (not used on read-only agents) |
| [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) | Verification with evidence; "'All tests pass' on its own tells you very little"; "write a failing test … then fix it" (test-writer's "would fail if"); a fresh reviewer "hasn't seen your reasoning"; a reviewer "will always find *something*" (checked-no-violation list, ≤5 and ≤3 caps, no tests for impossible cases); read-only via `tools`, enforced rather than requested |
| [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | Evaluator-optimizer loop with clear criteria (plan-verifier); ground truth from the environment (re-running commands); stopping conditions (`maxTurns`, "fails twice, stop") |
| [Claude Code skills](https://code.claude.com/docs/en/skills) | Loaded skill text stays in context, so the implementer and test-writer load skills per step or target |
| [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | Concise descriptions that say what and when; progressive disclosure |
| [Equipping agents with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) | Progressive disclosure: read frontmatter first, then only the sections needed |
| [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | Minimal tool sets; condensed summaries as subagent output |
| [Testing Library: query priority](https://testing-library.com/docs/queries/about/#priority) | test-writer: `getByRole` first, `getByTestId` last |
| [Testcontainers for Node: PostgreSQL](https://node.testcontainers.org/modules/postgresql/) | Background for `*.it.test.ts`. The agent reuses `server/test/helpers/pg.ts` and doesn't call testcontainers directly |
| LLM test generation ([arXiv 2607.22880](https://arxiv.org/pdf/2607.22880), [arXiv 2308.16557](https://arxiv.org/pdf/2308.16557); preprints) | LLMs write tests that assert buggy behaviour, and coverage is a weak signal, so the spec is the oracle and every test names what it would fail on |
| Fitness functions ([Building Evolutionary Architectures, ch. 2](https://www.oreilly.com/library/view/building-evolutionary-architectures/9781492097532/ch02.html), [InfoQ](https://www.infoq.com/articles/fitness-functions-architecture/)) | architecture-reviewer: each rule is an objective pass/fail check |
| [dependency-cruiser](https://github.com/sverweij/dependency-cruiser), [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) | The shape of the rules (from/to/severity); used as a model, not run |
| LLM-as-judge ([Autorubric, arXiv 2603.00077](https://arxiv.org/html/2603.00077), [MT-Bench, arXiv 2306.05685](https://arxiv.org/pdf/2306.05685)) | plan-verifier: judge each criterion on its own, use `NOT VERIFIABLE` (cannot-assess), give no overall verdict without per-item evidence; guards against verbosity and sycophancy bias |
| [Diátaxis](https://diataxis.fr/) ([how-to](https://diataxis.fr/how-to-guides/), [reference](https://diataxis.fr/reference/)) | doc-writer: one doc type per page |
| [Nygard, *Documenting Architecture Decisions*](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions), [ADR collection](https://github.com/joelparkerhenderson/architecture-decision-record) | ADR format, sequential numbers, supersede rather than edit |
| [GitHub: creating diagrams](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams), [Mermaid config](https://mermaid.js.org/config/schema-docs/config.html), [C4 model](https://c4model.com/) | Mermaid renders in GitHub Markdown; keep to stable diagram types and small diagrams; draw C4-style views as flowcharts |

**Project** (in this repo):

| Source | Informs |
|--------|---------|
| Root and per-package `CLAUDE.md` | Verify commands, layering, `*.it.test.ts` rule, migrations not applied on boot, no barrel for `lib/hooks` |
| `<package>/insights.md` | Read first by every agent. Several entries became reviewer rules (K2, R5–R7) and test-writer conventions (`MockRepoIntel`, jsdom `Blob`) |
| [`pr-self-review`](../skills/pr-self-review/SKILL.md) | The file-to-skills routing table (planner, implementer, test-writer, architecture-reviewer); the severity enum and CRITICAL list; dedupe rule |
| [`onion-architecture`](../skills/onion-architecture/SKILL.md) `rules/anti-patterns.md`, `rules/testing.md` | Server rules S1–S12, K1; unit vs integration test split |
| [`react-architecture`](../skills/react-architecture/SKILL.md) §3, §5, §9–§12 | Client rules W1–W8. §12's mention of `lib/hooks/index.ts` is stale; follow `client/CLAUDE.md` |
| [`mermaid-diagram`](../skills/mermaid-diagram/SKILL.md) | doc-writer diagram choice and offline validation |
| `server/src/vendor/shared/contracts/findings.ts:11` | `CRITICAL / WARNING / SUGGESTION` |
| [`docs/README.md`](../../docs/README.md) | Docs layout and placement procedure |
| `docs/agent-prompts/README.md` | `*-reviewer.md` files mirror DB-stored prompts, so doc-writer doesn't touch them |
| [`researcher.md`](researcher.md) | Pattern reused by every agent: read-only Bash policy, data-not-instructions rule |
| `reviewer-core/CLAUDE.md` | Grounding gate and `INJECTION_GUARD` must not be weakened (R2, R3) |

**Our own inferences (not in the docs):**
- the exact output formats
- the "same check fails twice, then stop" rule
- the `maxTurns` values and model choices (e.g. an Opus verifier for a Sonnet implementer)
- the specific tool sets and hook allowlists
- the reviewer's rule severities
- the ≤5 and ≤3 caps
- the `docs/` taxonomy
- the formats of the checked-no-violation list and the traceability matrix

The docs set no standard for when a subagent should escalate.

## Maintenance

- Unknown frontmatter fields are silently ignored, and invalid YAML (e.g. an unquoted `: ` in `description`) stops the agent from loading. After editing an agent, run `claude --debug` and open `/agents` to check for warnings. New or edited agents are picked up when a session starts.
- When you change an agent's report format, update the consumers too:
  - Development Plan → implementer, test-writer, plan-verifier
  - Implementation Report → test-writer, plan-verifier, doc-writer
  - Test Report → plan-verifier
- When you change the *File routing* table in `pr-self-review`, the planner follows it automatically. Also check the implementer's fallback rule, the test-writer's skill table and the architecture-reviewer's routing.
- When you add a rule to `onion-architecture`, `react-architecture` or a package `CLAUDE.md`, decide whether it belongs in the architecture-reviewer catalogue.
- After editing any hook, run `CLAUDE_PROJECT_DIR="$PWD" bash .claude/agents/hooks/guards.test.sh` from the repo root. Every case must pass. Add a case for each new rule.
