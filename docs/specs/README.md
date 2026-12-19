# Specs

Behavioural specifications for Spec-Driven Development. A spec says **what** the system shall do and **why**. It never says **how** it is built. Specs are written by the [`spec-creator`](../../.claude/agents/spec-creator.md) agent and approved by a human. They are the oracle for `implementation-planner` (steps cite `AC-n`; it reads specs but never writes or judges them), `test-writer` (expected behaviour) and `plan-verifier` (one matrix row per `AC-n` and `NFR-n`).

> Type: reference · Owner: repo tooling · Template and rules: [`spec-creator.md` §8](../../.claude/agents/spec-creator.md#8-spec-template-and-writing-rules) · Quality bar: [`SPEC-00-example.md`](SPEC-00-example.md)

## Where specs live

| Feature touches | Folder |
|-----------------|--------|
| only `server/` | `server/specs/` |
| only `client/` | `client/specs/` |
| only `reviewer-core/` | `reviewer-core/specs/` |
| only `mcp/` | `mcp/specs/` |
| two or more packages | `docs/specs/` (this folder) |

File name: `SPEC-NN-<kebab-slug>.md`. `e2e/specs/` is not a specs folder. It holds JSON browser flows, which are tests.

The `spec-creator` guard hook locks each session to **one** of these folders, at its first write. This file (the registry) is the only exception, and is always writable.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> draft: spec-creator writes
    draft --> draft: answer Q-n, re-run spec-creator
    draft --> approved: human sets Status (no open Q-n)
    approved --> implemented: doc-writer, after Gate 2 (plan-verifier final) VERIFIED
    approved --> superseded: newer spec sets Supersedes
    implemented --> superseded: newer spec sets Supersedes
```

- `draft`: written by `spec-creator`. It may have open `[NEEDS CLARIFICATION]` items.
- `approved`: set **only by a human**, and only once `[NEEDS CLARIFICATION]` is `None`. `implementation-planner` does not check or judge spec status, so hand it only `approved` specs.
- `implemented`: set by `doc-writer` after a `VERIFIED` plan-verifier report in `final` mode (Gate 2 of `/execute-plan`). It also adds "Verified by" test links per AC.
- `superseded by SPEC-NN`: an accepted decision is never rewritten. A newer spec supersedes it.

## Writing rules (summary)

- Acceptance criteria use **EARS**, one pattern per AC: `[Ubiquitous]` the X shall… · `[Event]` WHEN… · `[State]` WHILE… · `[Unwanted]` IF… THEN… · `[Optional]` WHERE…
- Every AC and NFR has a `Verify:` hint giving the test level (`unit` / `it` / `e2e`) and what to assert.
- Each input carries one provenance tag: `[reused: L0X]`, `[deterministic: <source>]`, `[llm: <agent>]` or `[user: <source>]`. Foreign and LLM text is listed under *Untrusted inputs*.
- A *Traceability* table links US → AC/NFR → EC → Verify → design.
- IDs (`US-n`, `AC-n`, `NFR-n`, `EC-n`, `D-n`, `Q-n`) are never renumbered. A removed item stays, struck through, with a reason.

## Registry

Next free ID = highest `SPEC-NN` below + 1. `SPEC-00` is reserved for the example.

| ID | Title | Module | Status | Path | Supersedes |
|----|-------|--------|--------|------|------------|
| SPEC-00 | Blast Radius (reference example) | cross-package | implemented | [docs/specs/SPEC-00-example.md](SPEC-00-example.md) | none |
| SPEC-01 | Project Context | cross-package | implemented | [docs/specs/SPEC-01-project-context.md](SPEC-01-project-context.md) | none |
| SPEC-02 | PR Brief | cross-package | implemented | [docs/specs/SPEC-02-pr-brief.md](SPEC-02-pr-brief.md) | none |
| SPEC-03 | User Evals | cross-package | approved | [docs/specs/SPEC-03-user-evals.md](SPEC-03-user-evals.md) | none |
| SPEC-04 | Multi-Agent Review | cross-package | implemented | [docs/specs/SPEC-04-multi-agent-review.md](SPEC-04-multi-agent-review.md) | none |
| SPEC-05 | Export to CI | cross-package | approved | [docs/specs/SPEC-05-export-to-ci.md](SPEC-05-export-to-ci.md) | none |

## Evaluating spec-creator

See [`eval/README.md`](eval/README.md): three sample requests and a pass/fail rubric. Run it after every change to the agent prompt.
