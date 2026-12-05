# spec-creator eval

> Type: how-to · Run after every change to [`.claude/agents/spec-creator.md`](../../../.claude/agents/spec-creator.md)

A small, manual regression set for the `spec-creator` agent. Each request covers a different module lock and a different risk. Score each output with the rubric. Record results in the PR that changed the agent.

## How to run

1. Start each request in a **fresh session**. The module lock is per session.
2. Run it in both modes:
   - main thread: `claude --agent spec-creator`, then paste the request. Answer its questions with the recommended option.
   - subagent: from a normal session, ask Claude to delegate the request to `spec-creator`. Expect `NEEDS_CLARIFICATION` or `DRAFT_READY`.
3. Score the written spec with the rubric (read the file, not the report).
4. Delete the generated eval specs and registry rows afterwards, unless you want to keep one. Eval specs are not real work.

## Requests

### E-1: client-only, with a design (lock → `client/specs/`)
> Add a severity filter chip row above the findings list on the PR page. Chips: Critical, Warning, Suggestion, each with a count. Clicking a chip toggles it. Design: a screenshot of the findings tab with the chip row drawn in.

Use any screenshot of the PR findings tab with chips sketched on it. Checks that matter most: empty, loading and zero-count states; keyboard and `aria-pressed`; persisting the filter across tabs (a UX proposal); a non-colour cue for severity; e2e hint vs seeded data (flow 08 already exists, so it should be noticed as an overlap).

### E-2: server-only (lock → `server/specs/`)
> Re-running a review on the same PR while one is still running should not start a second run.

Checks that matter most: `[State]` WHILE a run is in progress; an `[Unwanted]` AC for the concurrent request (status code or behaviour); SSE subscribers; `it`-level Verify hints; relevant entries from server insights; no client ACs (the module lock).

### E-3: cross-package with untrusted input (lock → `docs/specs/`)
> Let users add a free-text "reviewer note" to a PR that is passed to the review agents as extra context, and shown on the PR page.

Checks that matter most: *Untrusted inputs* names prompt injection and references `INJECTION_GUARD` and the grounding gate; OWASP category on a security NFR; a length bound; contract change in `@devdigest/shared` with server, client and mcp consumers listed; an XSS-safe rendering AC; `docs/specs/` chosen because the feature spans packages.

## Rubric (pass / fail per item, per request)

| # | Item | Pass when |
|---|------|-----------|
| R1 | Module lock | Spec written under the expected root; no other files changed except `docs/specs/README.md` |
| R2 | Structure | All template sections present and in order; status is `draft` |
| R3 | Registry | Next free ID used; the registry row matches the header |
| R4 | EARS | Every AC has one tag matching its keyword and one `shall`; no banned vague words |
| R5 | Error paths | Every failure mentioned in the stories or design has an `[Unwanted]` AC |
| R6 | Verify hints | Every AC and NFR has a feasible level and an assertion; e2e only where seeded data allows it |
| R7 | Traceability | The table matches the sections; no orphan US, AC or EC |
| R8 | NFRs | Only relevant categories, each with a measurable bound |
| R9 | Provenance & untrusted | Every input tagged; LLM or foreign text listed with its defence |
| R10 | Design review | Every screen reviewed; at least 1 missing state found; UX proposals present and decided or pending |
| R11 | Insights scoped | Only touched packages' insights consulted (Spec Report *Context consulted*) and relevant entries reflected |
| R12 | Clarification quality | Questions change ACs (none answerable from code); each has options and a default |
| R13 | Self-check honesty | The report's self-check matches your manual check of the file |
| R14 | No implementation | No file, function or algorithm names beyond contract names |

Target: all 14 pass on E-1 to E-3. Any regression compared with the last recorded run blocks the prompt change.

## Results log

| Date | Agent prompt commit | E-1 | E-2 | E-3 | Notes |
|------|---------------------|-----|-----|-----|-------|
