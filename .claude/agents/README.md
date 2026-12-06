# Agents

Project subagents for DevDigest. This file is a map: each agent's full rules live in its own `.md` file next to this one. For skills, see [`../skills/README.md`](../skills/README.md).

## At a glance

| Agent | Model | Can write? | Role | Input | Output |
|-------|-------|-----------|------|-------|--------|
| [`spec-creator`](spec-creator.md) | Opus | Specs `*.md` of one module only, guarded | Turns a request + designs into an EARS spec (traceability, NFRs, verify hints, design review) and interviews you on gaps | A feature request, screenshots or text designs | Spec (`SPEC-NN`) + Spec Report |
| [`researcher`](researcher.md) | Sonnet | No | Answers one specific question about the repo or the outside world | A specific question | Research report |
| [`implementation-planner`](implementation-planner.md) | Opus | No | Implementation Planner: reviews the requirements, asks about gaps, recommends improvements, asks for the execution mode (multi-agent or single-agent), then turns the request into an executable plan. No spec work | A feature or change request (+ an optional requirements doc or spec, read only) | Development Plan |
| [`implementer`](implementer.md) | Sonnet | Production code, guarded | Executes **one wave** (or a fix round) of an approved plan. Writes no new tests. Narrow checks only (typecheck + `vitest related`) | Plan path + `wave: W<n>`, or `mode: fix` + findings | Implementation Report |
| [`test-writer`](test-writer.md) | Sonnet | Test files only, guarded | **Owns all new tests.** Derives them from the spec's AC `Verify:` hints and the plan's *New tests* lines. Runs only what it wrote | Plan path + Implementation Report(s) + spec path, or target files | Test Report |
| [`plan-verifier`](plan-verifier.md) | Sonnet | No (re-runs tests and typecheck), guarded | Checks every plan item against the code with evidence. `completeness` mode (Gate 1: static + typecheck) and `final` mode (Gate 2: **the only full-suite run**) | Plan path + mode + reports | Verification Report |
| [`architecture-reviewer`](architecture-reviewer.md) | Sonnet | No, guarded | Checks architectural **boundaries** (not bugs, security or style) and reports only findings it can prove | Branch diff or paths (+ plan's *Notes for reviewers*) | Architecture Review |
| [`doc-writer`](doc-writer.md) | Sonnet | Docs `*.md` only, guarded | Turns a plan, reports or code into docs with Mermaid diagrams, placed per [`docs/README.md`](../../docs/README.md) | Plan, reports, paths, notes | Documentation Report |

**Bugs and security are not covered by an agent.** `architecture-reviewer` checks boundaries only. For correctness, run the built-in `/code-review` on the diff. For security, run `/security-review` (the plan's *Notes for reviewers* says `security-review: yes` when it's needed), or apply the `security` skill by hand.

## Workflow

```
request + designs ─► spec-creator (main thread, interview) ─► Spec (draft) ─► you approve
                                                                        │
request (+ approved spec) ─► implementation-planner ─► plan saved to docs/plans/PLAN-NN-<slug>.md ─► you approve
                                                                        │
             single-agent ◄─────────────────────────────────────────────┤
             (main thread implements, tests, verifies)                  │ multi-agent: new session, /execute-plan <plan path>
                                                                        ▼
  Waves      implementer W1 (contracts / DB) ─► implementer W2 ∥ implementer W3  (fresh context per wave;
             parallel only when waves share no file; typecheck + vitest related; no new tests)
                                                                        ▼
  Gate 1     architecture-reviewer  ∥  plan-verifier mode=completeness  (read-only, static + typecheck)
                │ CRITICAL / NOT MET ─► implementer mode=fix (fresh, findings only) ─► re-run that gate   ≤2 rounds
                ▼
  Gate 2     plan-verifier mode=final, tests: pending  (the ONLY full-suite run; new-test rows DEFERRED)
                │ NOT MET ─► implementer mode=fix ─► Gate 2 again                                          ≤2 rounds
                ▼
             (optional) /security-review · /code-review
                ▼
             doc-writer (docs; spec stays approved while tests are pending)
                ▼
             workflow-retro skill (retro.md: tokens, $, timeline, scorecard, suggestions + docs/retros/ledger.jsonl)

  Manual, outside /execute-plan:  test-writer (owns all new tests) → implementer mode=fix if it finds prod bugs
                                  → plan-verifier mode=final (no tests: pending) → doc-writer sets spec → implemented

  Re-plan with implementation-planner when a fix needs a design change, or after 2 failed rounds.
  researcher: external or repo questions, asked only via the main thread.
```

0. *(Spec-Driven Development, recommended for non-trivial features.)* Run `spec-creator`. As the main thread (`claude --agent spec-creator`) it interviews you live. As a subagent it returns `NEEDS_CLARIFICATION` with questions to relay, and you re-run it with the answers. Once `[NEEDS CLARIFICATION]` is `None`, review the spec and set `Status: approved` yourself. Then hand its path to `implementation-planner`. Approving the spec is your job: the planner does no spec work and doesn't judge spec status.
1. The main thread calls `implementation-planner` with the request and the approved spec path, if any. The planner:
   - **with an approved spec:** checks only its feasibility against the code. It doesn't re-run the ambiguity and gap review the spec already passed;
   - **without one:** reviews the requirements for ambiguity, gaps, contradictions and testability;
   - asks about anything unclear, and proposes *Recommendations*;
   - **always asks for the execution mode**: multi-agent or single-agent pass;
   - groups the steps into **waves**, splits each step's tests into *Existing tests to keep green* (implementer) and *New tests* (test-writer), and quotes the skill rules each step depends on under *Constraints*.

   If the status is `NEEDS_CLARIFICATION`, answer the questions and re-run.
2. You review the plan, including the *Proposed* recommendations. The planner can't write, so the main thread saves it verbatim to the *Plan file* path in its header (`docs/plans/PLAN-NN-<slug>.md`).
   - **Single-agent pass:** the main thread executes the steps itself, writes the *New tests* as well, and runs every *Verify* and *Final verification* command. Run `architecture-reviewer` or `plan-verifier` by hand if you want an independent check.
   - **Multi-agent:** start a new session and run `/execute-plan docs/plans/PLAN-NN-<slug>.md`. The [`execute-plan`](../skills/execute-plan/SKILL.md) skill drives steps 3–7 and saves every report to `docs/plans/PLAN-NN/reports/`.
3. **Waves.** One fresh `implementer` per wave, given only the plan path and the wave ID. Waves the plan marks as parallel are spawned in one message. `BLOCKED` or `PARTIAL` stops the pipeline for your decision.
4. **Gate 1.** `architecture-reviewer` and `plan-verifier` (`mode: completeness`) run in parallel. CRITICAL findings and `NOT MET` rows go to a fresh `implementer` in `mode: fix`, and the gate that produced them is re-run. At most 2 rounds, then re-plan. Running this gate **before** test-writer means no tests get written against code that is about to change.
5. **test-writer is not part of `/execute-plan`** (to save tokens). The implementer writes no new tests, so until you run test-writer by hand, the plan's *New tests* lines and the spec's test-based ACs are uncovered.
6. **Gate 2.** `plan-verifier` (`mode: final`, `tests: pending`) runs the full suites (the only time in the pipeline), so the existing tests are proven green. It builds the full traceability matrix, with every spec `AC-n` and `NFR-n` getting its own row. Rows that need a new test are `DEFERRED`. `NOT MET` goes to a fix round. You decide on `NOT VERIFIABLE` rows. Then run `/security-review` if the plan asks for it.
7. `doc-writer` documents what was built. It leaves the spec `approved` while tests are pending.
   Then `/execute-plan` runs the [`workflow-retro`](../skills/workflow-retro/SKILL.md) skill, which writes `reports/retro.md` and appends to `docs/retros/ledger.jsonl`. Run `/workflow-retro` by hand after any other multi-agent session (e.g. spec-creator interviews).
8. **Manually, later:** run `test-writer` (plan + spec + reports), fix any suspected production bugs with `implementer` in `mode: fix`, then re-run `plan-verifier` `mode: final` without `tests: pending`. Only that `VERIFIED` lets `doc-writer` set `Status: implemented` and add `Verified by` links.

The verifier and the reviewer are independent checks. Give them paths and finding rows, not your own conclusions. Fresh context is the point: they "haven't seen your reasoning".

No agent spawns other agents. Only the main thread runs agents and relays reports between them, by path. If an agent needs outside facts, it lists them as open questions for the main thread to send to `researcher`.

### Where the tokens go, and what keeps them down

| Cost driver | Control |
|-------------|---------|
| Full suites (server: 103 test files, 28 of them testcontainer suites) | Run once, at Gate 2. The implementer runs `vitest related --run --exclude '**/*.it.test.ts'` (a one-file server change ran 4 test files in 2 s, against 19 files and 46 s without the exclude). test-writer runs only the files it wrote |
| Test output in context | Every command ends with `2>&1 \| tail -n N`. (In non-TTY mode vitest's default reporter is already compact, so `--reporter=dot` adds nothing) |
| One implementer context for the whole plan | One fresh implementer per wave (`maxTurns: 60`), and a fresh one per fix round |
| Full skill text loaded per step | The planner quotes the rules under *Constraints*. The implementer reads a skill section only when *Constraints* don't settle a decision |
| Re-reading CLAUDE.md and insights | Root `CLAUDE.md` is already in a subagent's context. `insights.md` is grepped, not read whole |
| Plan and reports pasted into prompts | Passed by path from `docs/plans/` |

## `spec-creator`

- **Responsibility:** write one Spec-Driven Development spec per session, in the template from [`docs/specs/README.md`](../../docs/specs/README.md):
  - Problem; Goals / Non-goals; User stories; Acceptance criteria (EARS); Edge cases; Non-functional; Inputs (provenance); Untrusted inputs; Module interactions; Traceability; Design review; `[NEEDS CLARIFICATION]`.
  - Every AC and NFR carries a `Verify:` hint (`unit` / `it` / `e2e` + assertion). Every input carries a provenance tag: `[reused: L0X]`, `[deterministic: …]`, `[llm: …]` or `[user: …]`.
  - Analyses screenshots and text designs for missing states, DevDigest-specific failure modes, data sources per element, cross-module effects, a11y and up to 5 UX proposals. Each finding ends as Accepted → AC, Rejected (reason) or Pending → question.
  - Reads `CLAUDE.md` and `insights.md` **only for the packages the feature touches**, and turns relevant entries into edge cases or NFRs. Reads matching skills as files (`security`, `zod`, `fastify-best-practices`, `onion-architecture`, `react-architecture`, `next-best-practices`, `mermaid-diagram`) plus `e2e/CLAUDE.md`.
  - Allocates the next global `SPEC-NN` and updates the registry. Runs a 13-item final self-check against the written file before returning.
  - Never sets `Status: approved`. Only you do.
- **Model:** Opus. Spec quality bounds everything downstream, and it runs once per feature.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Edit, Write, Bash, AskUserQuestion`
  - denied: `Agent, Skill, WebFetch, WebSearch, NotebookEdit`
  - Hook: [`hooks/write-scope-guard.sh spec-creator`](hooks/write-scope-guard.sh). It runs the implementer-guard base layer, then allows only `*.md` under `server/specs/`, `client/specs/`, `reviewer-core/specs/`, `mcp/specs/` or `docs/specs/` (cross-package).
    - **Module lock:** the first spec write pins the session (`session_id` + `agent_id`) to that specs root. Later writes to another root are blocked. `docs/specs/README.md` (the registry) is always allowed.
    - `e2e/specs/` is blocked. Bash goes through `readonly-guard.sh inspect`. A missing `session_id` fails closed.
  - `AskUserQuestion` works only as the main thread (`claude --agent spec-creator`). As a subagent it returns `NEEDS_CLARIFICATION`.
- **Input:** a feature request; optionally screenshot paths, a text design, a target-module hint, a spec to update or supersede, and the `L0X` features it reuses.
- **Output:** the spec file plus a Spec Report: status (`DRAFT_READY` / `NEEDS_CLARIFICATION` / `BLOCKED`), locked module, counts, design review outcome, open questions with defaults, context consulted, and the self-check table.
- **Quality bar and regression:** [`docs/specs/SPEC-00-example.md`](../../docs/specs/SPEC-00-example.md) (Blast Radius, written retroactively) and the eval set [`docs/specs/eval/README.md`](../../docs/specs/eval/README.md). Run the eval after every prompt change.
- **Limit:** `maxTurns: 60`.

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

## `implementation-planner`

- **Responsibility:** Implementation Planner. It produces a self-contained Development Plan and does nothing else. Before planning it:
  - reviews the existing requirements (ambiguity, gaps, contradictions, testability, conflicts with code or constraints);
  - asks clarifying questions;
  - offers *Recommendations* to improve the approach, each marked Applied or Proposed;
  - **always asks whether to run multi-agent or as a single-agent pass**.

  It reads root and per-package `CLAUDE.md`, each package's `insights.md`, and the skills the implementation will use. It maps each step to skills with the *File routing* table in [`pr-self-review`](../skills/pr-self-review/SKILL.md), so plan, implementation and later self-review agree.

  It does not implement or review. It also does **no spec work**: it never writes, edits, gates or approves specs, and never suggests `spec-creator`. A spec it is given is read-only input.
- **Model:** Opus. Planning quality is the bottleneck and it runs once per task.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Bash, AskUserQuestion`
  - denied: `Write, Edit, NotebookEdit, Agent, Skill, WebFetch, WebSearch`
  - Bash is read-only by policy. It reads skill files directly instead of invoking skills, so their full text doesn't fill its context.
  - `AskUserQuestion` works only when it is the main thread (`claude --agent implementation-planner`). As a subagent it returns a `NEEDS_CLARIFICATION` plan, which always includes the execution-mode question.
- **Input:** a change request. Optionally scope hints (packages, pages), acceptance criteria, and a requirements doc or approved spec path (read only).
- **Output:** a Development Plan.
  - Header: `Spec`, `Execution mode` (`multi-agent` / `single-agent`) and `Status`.
  - Sections: Requirements review, Recommendations, Scope, Context consulted, Constraints (each with a source), Reuse, Steps (files, change, satisfies, skills, tests, verify command, done-when), Requirements coverage, Final verification, Execution handoff, Risks / open questions, Escalate if, Notes for reviewers.
- **Limit:** `maxTurns: 40`.

## `implementer`

- **Responsibility:** execute **one wave** of the plan (or one fix round against findings). It writes production code, keeps the existing tests green, and checks that the diff matches the wave's file list.
  - **No new tests:** those are test-writer's. It may edit an existing test only when its change legitimately breaks it, and records each such edit as a deviation.
  - **Narrow checks only:** typecheck plus `vitest related --run` on the changed files, with `.it.test` excluded on the server unless DB code changed. No full suites.
  - **Lean startup:** it doesn't re-read root `CLAUDE.md`, and it greps `insights.md` instead of reading it whole. Skills: it works from the rules quoted in the plan's *Constraints*, and reads a skill section only for a decision those don't settle.
  - It stays within its wave's scope, and stops and reports when something is outside it.
- **Model:** Sonnet. The plan already holds the hard decisions, so a cheaper model runs the edit and fix loop.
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
- **Input:** the plan path (status `READY`, multi-agent) plus either `wave: W<n>`, or `mode: fix` with the finding rows. It reads the plan from disk. With no plan, an unknown wave or an incomplete step, it returns `BLOCKED`.
- **Output:** an Implementation Report with:
  - Status (`DONE`/`PARTIAL`/`BLOCKED`/`FIXED`);
  - a per-step or per-finding table;
  - verification evidence (command, result, output tail);
  - a scope check (including files changed by other waves);
  - deviations, *Handoff to test-writer*, blockers, notes for reviewers, and insights recorded.
- **Side effect:** may append to a touched module's `insights.md` through the `engineering-insights` skill. This is the one exception to its scope rule.
- **Limit:** `maxTurns: 60` per wave.
- **Note:** it can't edit `.claude/`, so changes to agents, hooks or skills are done by the main thread.

## `test-writer`

- **Responsibility:** own all new tests. It writes tests that prove the implemented change meets the spec's ACs (following their `Verify:` hints), the plan's *New tests* lines and the *Done when* parts marked `(test-writer)`. It runs **only the files it wrote** (plus typecheck), and reports coverage requirement by requirement. Flaky-run checks are only for `*.it.test.ts` and async tests. It runs no full suites; Gate 2 does that.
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
- **Input:** Mode A is the plan path, the Implementation Report(s) and the spec path. Mode B is target files plus behaviours.
- **Output:** a Test Report with tests added, an acceptance-coverage table (requirement → test → would fail if → result, or `NOT COVERED: why`), verification evidence, suspected production bugs, shared-harness changes, scope check, and requests (mock extensions, prod seams, dependencies).
- **Known gap:** `@testing-library/user-event` isn't installed, so it uses `fireEvent` and files a request if it needs user-event.
- **Limit:** `maxTurns: 100`.

## `plan-verifier`

- **Responsibility:** give every plan element an ID and a status, with evidence:
  - steps, done-when items, tests lines, constraints, in/out scope items, acceptance criteria, final-verification commands and escalate-if conditions
  - statuses are `MET` / `PARTIAL` / `NOT MET` / `NOT VERIFIABLE`

  It runs in two modes:
  - `completeness` (Gate 1, in parallel with architecture-reviewer): static evidence plus typecheck, no tests. Test-based items are marked `DEFERRED`, and the verdict is prefixed `COMPLETENESS:`.
  - `final` (Gate 2): it **re-runs** the *Final verification* full suites itself rather than trusting reports. This is the only full-suite run in the pipeline. It lists report discrepancies. Only a `final` `VERIFIED` lets doc-writer mark a spec `implemented`.
  - **Generic advice is forbidden.** No style, refactor, architecture or security opinions, and no "consider…" phrasing.
  - Anything outside the plan goes under *Out of plan observations*: at most 5 factual `path:line` bullets.
- **Model:** Sonnet. Its verdicts rest on commands it runs and code it quotes, not on judgement. `/execute-plan` overrides it to Opus only for the manual post-test-writer `final` run on plans that touch reviewer-core grounding / `INJECTION_GUARD`, shared contracts or DB migrations, where judging whether a test asserts the right behaviour matters most.
- **Permissions:**
  - allowed: `Read, Grep, Glob, Bash`
  - denied: `Write, Edit, NotebookEdit, Agent, Skill, WebFetch, WebSearch, AskUserQuestion`
  - Hook: [`hooks/readonly-guard.sh verify`](hooks/readonly-guard.sh). This is an allowlist that fails closed:
    - read-only git and inspection commands
    - `pnpm typecheck`, `pnpm test`, `pnpm exec vitest run …`, `pnpm exec tsc --noEmit`, `npm test`, `npm run typecheck`, `docker info`

    It blocks vitest watch mode, `-u` and `--coverage`, any other package-manager verb, file redirection and command substitution (except `$(git merge-base|rev-parse …)`).
  - Compares `git status` before and after its runs and reports any side effects.
- **Input:** the plan path (required), the mode (`completeness` | `final`, default `final`), the Implementation Report(s), and the Test Report in `final` mode.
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
- **Model:** Sonnet. The rule catalogue is explicit and every finding needs a quote, so a cheaper model can check it. If CRITICALs start slipping through on reviewer-core or shared-contract changes, spawn it with a `model: opus` override for those runs.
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
  - feature pages, architecture pages, ADRs (Nygard format) and guides; for specs (owned by `spec-creator`), only the `implemented` status and `Verified by` links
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
| [`hooks/write-scope-guard.sh`](hooks/write-scope-guard.sh) `test-writer` / `doc-writer` / `spec-creator` | test-writer / doc-writer / spec-creator (adds a per-session module lock under `$TMPDIR/devdigest-spec-lock/`, overridable with `SPEC_LOCK_DIR`) | implementer-guard + path allowlist (paths normalized: `..` collapsed, symlinked dirs resolved) + extra Bash denials |
| [`hooks/guards.test.sh`](hooks/guards.test.sh) | maintainers | 98 table-driven cases (JSON → expected exit code) |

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
| [`pr-self-review`](../skills/pr-self-review/SKILL.md) | The file-to-skills routing table (implementation-planner, implementer, test-writer, architecture-reviewer); the severity enum and CRITICAL list; dedupe rule |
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
- the `maxTurns` values and model choices (e.g. Sonnet for the implementer, reviewer and verifier, with an Opus override only for high-risk plans)
- the specific tool sets and hook allowlists
- the reviewer's rule severities
- the ≤5 and ≤3 caps
- the `docs/` taxonomy
- the formats of the checked-no-violation list and the traceability matrix

The docs set no standard for when a subagent should escalate.

## Maintenance

- Unknown frontmatter fields are silently ignored, and invalid YAML (e.g. an unquoted `: ` in `description`) stops the agent from loading. After editing an agent, run `claude --debug` and open `/agents` to check for warnings. New or edited agents are picked up when a session starts.
- When you change an agent's report format, update the consumers too:
  - Spec template / IDs → implementation-planner (*Satisfies*, Requirements coverage; spec is read-only input), plan-verifier (spec traceability), doc-writer (status flip), `docs/specs/README.md`, `SPEC-00`, eval rubric
  - Development Plan (incl. *Waves*, the *Existing / New tests* split, *Plan file*, `security-review:`) → implementer, test-writer, plan-verifier, `execute-plan` skill
  - Implementation Report (incl. `FIXED`, *Handoff to test-writer*) → test-writer, plan-verifier, doc-writer, `execute-plan`
  - Test Report → plan-verifier, `execute-plan`
  - Verification Report (modes, `DEFERRED`, `COMPLETENESS:` prefix) → doc-writer, `execute-plan`
- When you change the order of the pipeline stages, update [`execute-plan`](../skills/execute-plan/SKILL.md) together with the *Workflow* section above.
- When you change the *File routing* table in `pr-self-review`, the implementation-planner follows it automatically. Also check the implementer's fallback rule, the test-writer's skill table and the architecture-reviewer's routing.
- When you add a rule to `onion-architecture`, `react-architecture` or a package `CLAUDE.md`, decide whether it belongs in the architecture-reviewer catalogue.
- After editing any hook, run `CLAUDE_PROJECT_DIR="$PWD" bash .claude/agents/hooks/guards.test.sh` from the repo root. Every case must pass. Add a case for each new rule.
