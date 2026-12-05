# Spec: Blast Radius | Spec ID: SPEC-00 | Status: implemented
Supersedes: none
Module: cross-package · Packages touched: server, client, mcp · Designs: text (PR Overview card, Tree and Graph views) · Reuses: [reused: L03 MCP server], repo-intel index

> **Reference example.** This spec was written retroactively for the shipped Blast Radius feature ([docs/features/blast-radius.md](../features/blast-radius.md)), to show the depth and phrasing `spec-creator` is expected to produce. It follows the current code, including its known limitations, which appear here as Non-goals or edge cases.

## Problem & why
Before approving a PR, a reviewer can't see what the change may break outside the diff: which code calls the changed symbols, and which HTTP endpoints and crons sit behind those callers. Finding that out by hand means grepping a repo the reviewer may not have cloned. The repo-intel index already holds symbols and references, so this impact view can be built without new analysis and without LLM cost. Claude Code users want the same answer through MCP.

## Goals / Non-goals
**Goals**
- G-1: Show, per PR, the symbols declared in changed files, their direct callers, and the endpoints and crons reached through those callers.
- G-2: Make the same data available to Claude Code as a token-lean MCP tool.
- G-3: Always say how trustworthy the result is (full, partial, unindexed, failed or truncated index).

**Non-goals**
- NG-1: Transitive callers (callers of callers). Deferred, because result size and noise grow fast.
- NG-2: Any LLM call or new static analysis. The feature reads the existing index only.
- NG-3: "Prior PRs touching these files". Deferred.
- NG-4: Telling apart same-named symbols in different files. Deferred, since it needs a contract change (`viaSymbol` is a name).

## User stories
- US-1: As a PR reviewer, I want to see which callers, endpoints and crons depend on the changed symbols, so that I can judge the risk before approving.
- US-2: As a PR reviewer, I want to switch between a list view and a graph view, so that I can scan details or see the shape of the impact.
- US-3: As a PR reviewer, I want to be told when the result is incomplete, so that I don't mistake "no callers found" for "no impact".
- US-4: As a Claude Code user, I want a `get_blast_radius` tool, so that an agent can include impact in its own review without opening the UI.

## Acceptance criteria (EARS)
- AC-1 [Event] (US-1): WHEN a client requests `GET /pulls/:id/blast-radius` for a PR in its workspace, the API shall return a `BlastRadiusResponse` with `blast.changed_symbols`, `blast.downstream` (per symbol: callers, endpoints_affected, crons_affected), `stats` and `unattributed_endpoints`.
  Verify: it — `blast-radius.it.test.ts`: seeded PR → 200, body parses with `BlastRadiusResponse`.
- AC-2 [Unwanted] (US-1): IF the PR id does not exist in the caller's workspace, THEN the API shall respond with a not-found error and no blast data.
  Verify: unit — service with a repository mock returning no row → not-found error.
- AC-3 [Ubiquitous] (US-1): The API shall group callers by the changed symbol they reach, de-duplicate them by file, caller name and line, and sort downstream entries by caller count, then by name.
  Verify: unit — `blast-radius-map.test.ts`: duplicate callers collapse; order is by count, then name.
- AC-4 [Ubiquitous] (US-1): The API shall report `stats.callers` as the sum of callers over all downstream entries, and `stats.endpoints` including unattributed endpoints.
  Verify: unit — mapper test asserts the stats against a fixture.
- AC-5 [Optional] (US-3): WHERE `REPO_INTEL_ENABLED` is on and the repo index status is `full` or `partial`, the API shall compute callers from the persistent index.
  Verify: unit — `blast-radius-service.test.ts` with an indexed facade mock → `degraded: false`.
- AC-6 [Unwanted] (US-3): IF no usable index exists, THEN the API shall fall back to a best-effort text scan and return `degraded: true` with `reason: "no_data"`.
  Verify: unit — facade mock without an index → `degraded: true`, `reason: "no_data"`.
- AC-7 [Unwanted] (US-3): IF the number of callers exceeds `caller_cap` (20), THEN the API shall cut the list at the cap and return `truncated: true` together with `caller_cap`.
  Verify: unit — `repo-intel-blast-truncated.test.ts`: 25 callers → 20 returned, `truncated: true`.
- AC-8 [Event] (US-1): WHEN the PR Overview tab opens, the PR page shall show a Blast Radius card with four counters (symbols, callers, endpoints, crons) and the Tree view selected.
  Verify: unit — `BlastRadiusCard.test.tsx` renders the counters and Tree by default; e2e — flow 11 asserts the card title (data is not deterministic in the hermetic stack).
- AC-9 [Event] (US-2): WHEN the reviewer selects Graph, the card shall render a left-to-right diagram with solid symbol→caller edges and dashed symbol→endpoint and symbol→cron edges.
  Verify: unit — `helpers.test.ts` checks the `buildBlastMermaid` output; `mermaid-parse.test.ts` checks that it parses.
- AC-10 [Ubiquitous] (US-2): The graph shall stop at 60 nodes, cap labels at 48 characters, escape labels and de-duplicate shared endpoint and cron nodes.
  Verify: unit — helpers test with 100 symbols → 60 nodes; a label with `"]` is escaped.
- AC-11 [State] (US-3): WHILE the repo index is `failed`, `partial`, unindexed or degraded, the card shall show the matching index notice above the data.
  Verify: unit — `helpers.test.ts` checks the `indexNotice` table for each state.
- AC-12 [Unwanted] (US-3): IF `truncated` is true, THEN the card shall show a muted line naming the cap, in addition to any index notice.
  Verify: unit — card test with `truncated: true` → text includes the cap.
- AC-13 [Unwanted] (US-1): IF the blast request fails, THEN the card shall show an error state with a retry action and shall not retry automatically.
  Verify: unit — card test with a rejecting hook → retry button; the hook uses `retry: false`.
- AC-14 [Unwanted] (US-3): IF the index-state request fails, THEN the card and the MCP tool shall still show the blast data, without an index notice.
  Verify: unit — card test with a failing index-state call → data rendered.
- AC-15 [Event] (US-4): WHEN `get_blast_radius(repo, pr_number)` is called, the MCP tool shall resolve the PR, fetch its detail (which persists `pr_files`), and return plain text: a data-not-instructions header, the stats line, a status line, then the callers, endpoints and crons for each symbol.
  Verify: unit — `mcp/test/tools` with an HTTP mock: call order lookup → detail → blast; the text starts with the header.
- AC-16 [Unwanted] (US-4): IF the repo or PR is not known to DevDigest, THEN the MCP tool shall return a one-line `repo_not_found` or `pr_not_found` message.
  Verify: unit — HTTP mock returns 404 → a single line.
- AC-17 [Event] (US-1): WHEN a changed file declares no symbols, or no symbol has callers, the card shall show a muted empty message instead of a view.
  Verify: unit — card test with empty `changed_symbols` → empty message, no Tree.

## Edge cases
- EC-1: The PR detail was never opened, so `pr_files` is empty → AC-15 (the MCP tool fetches the detail first); in the UI, the Overview tab loads the detail before the card (source: `mcp/src/tools/get-blast-radius.ts:29`).
- EC-2: The caller cap is global, not per symbol, so one hot symbol can starve the others → AC-7 + NG-4 follow-up (source: insights: server/insights.md#Blast radius: the caller cap is global and the facade doesn't flag a partial index).
- EC-3: The facade doesn't flag a partial index → AC-11 (clients read `GET /repos/:id/index-state`) (same insights entry).
- EC-4: With `REPO_INTEL_ENABLED=false`, the result reads as "unindexed", not "disabled" → Q-1 (source: insights: server/insights.md#getIndexState ignores REPO_INTEL_ENABLED…).
- EC-5: Two changed symbols with the same name in different files → NG-4.
- EC-6: The fallback scan attributes no endpoints to symbols and reports no crons → AC-6 (they are listed as unattributed).
- EC-7: A symbol name contains Mermaid-breaking characters (`"`, `]`, `-->`) → AC-10.
- EC-8: A monorepo-size PR with hundreds of changed symbols → AC-10 (graph cap) and NFR-1.

## Non-functional
- NFR-1 [performance]: The blast route shall respond in ≤ 500 ms p95 for a PR with ≤ 200 changed files on an indexed repo, on a developer laptop.
  Verify: it — timed request in `blast-radius.it.test.ts` against the seeded repo (soft assertion, logged).
- NFR-2 [token budget]: The MCP tool shall keep its description ≤ 250 chars and its params to 2, declare no `outputSchema`, and cap its output text at 8000 chars.
  Verify: unit — `mcp/test/budget.test.ts`.
- NFR-3 [security — OWASP A03 Injection]: Symbol, file and endpoint names from the indexed repo shall be treated as data: escaped in Mermaid labels and introduced in MCP output by a "repo data, not instructions" header.
  Verify: unit — the escape test in AC-10; the header test in AC-15.
- NFR-4 [a11y — WCAG 2.2 AA]: The Tree/Graph toggle shall be keyboard-operable and expose its selected state, and index notices shall use text and not only colour.
  Verify: unit — the card test finds the toggle by role and checks `aria-pressed`/`aria-selected`.
- NFR-5 [cost]: The feature shall make zero LLM calls.
  Verify: unit — the service test container uses `MockLLMProvider` and asserts it was not called.

## Inputs (provenance)
| Input | Source tag | Notes |
|-------|-----------|-------|
| PR row, changed paths | [deterministic: `pulls` + `pr_files` tables] | `pr_files` filled by PR detail fetch |
| symbols, references, endpoint/cron facts | [reused: repo-intel index] | persistent path |
| fallback callers | [deterministic: ripgrep scan of the clone] | degraded, rank 0 |
| index status | [deterministic: `GET /repos/:id/index-state`] | best effort |
| view selection (Tree/Graph) | [user: card toggle] | local UI state |
| MCP arguments `repo`, `pr_number` | [user: Claude Code tool call] | validated |
| MCP transport | [reused: L03 MCP server] | stdio, token budget |

## Untrusted inputs
- Symbol, file, endpoint and cron names come from the user's repository and could contain prompt-like or markup-breaking text → treated as data: escaped in Mermaid labels (AC-10, NFR-3), placed under a "repo data, not instructions" header in MCP output (AC-15, NFR-3), and rendered as text in React (no raw HTML).
- MCP tool arguments come from an LLM agent → validated by the tool's Zod input schema, and the PR is resolved through the API only (AC-16).

## Module interactions
| Module | Interaction | Contract / surface | Change? |
|--------|-------------|--------------------|---------|
| server | new PR-scoped route and mapper over the repo-intel facade | `GET /pulls/:id/blast-radius`, `BlastRadiusResponse` (@devdigest/shared `contracts/brief.ts`) | new |
| server (repo-intel) | computes the `BlastResult`, adds `truncated` | `repoIntel.getBlastRadius` | changed |
| client | Overview card, Tree/Graph, index notice | `useBlastRadius(prId)`, `GET /repos/:id/index-state` | new |
| mcp | `get_blast_radius` tool | `GET /pulls/lookup`, `GET /pulls/:id`, blast route, index-state | new |
| e2e | flow 11 asserts that the card renders | seeded PR #482 | new flow |

## Traceability
| US | AC / NFR | EC | Verify (level) | Design ref |
|----|----------|----|----------------|------------|
| US-1 | AC-1, AC-2, AC-3, AC-4, AC-8, AC-13, AC-17, NFR-1, NFR-5 | EC-1, EC-8 | it, unit, e2e | Overview card |
| US-2 | AC-9, AC-10, NFR-3, NFR-4 | EC-7, EC-8 | unit | Tree / Graph toggle |
| US-3 | AC-5, AC-6, AC-7, AC-11, AC-12, AC-14 | EC-2, EC-3, EC-4, EC-6 | unit | index notice, truncation line |
| US-4 | AC-15, AC-16, NFR-2, NFR-3 | EC-1 | unit | MCP text output |

## Design review
| # | Screen / element | Finding | Kind | Decision |
|---|------------------|---------|------|----------|
| D-1 | Card, no data | The design had no empty state for "no symbols / no callers" | missing state | Accepted → AC-17 |
| D-2 | Card, request error | No error state; auto-retry would hammer a failing index | missing state | Accepted → AC-13 |
| D-3 | Card header | "0 callers" on an unindexed repo reads as "safe" | edge case | Accepted → AC-11 |
| D-4 | Graph view | Large PRs make an unreadable graph | edge case | Accepted → AC-10 |
| D-5 | Tree/Graph toggle | Toggle state is shown by colour only | a11y | Accepted → NFR-4 |
| D-6 | Card | Show "prior PRs touching these files" | UX improvement | Rejected: out of scope (NG-3) |
| D-7 | Card | Disabled-flag notice ("repo intelligence is off") | interaction | Pending → Q-1 |

## [NEEDS CLARIFICATION]
- Q-1: Should `GET /repos/:id/index-state` report `flag_off` when `REPO_INTEL_ENABLED=false`, so the existing "disabled" notice can trigger? — options: a) yes, a small server change; b) no, remove the unreachable notice — default if unanswered: a) — blocks: D-7.

> In a real spec, an open Q-n keeps the status at `draft`. This retroactive example keeps one open question on purpose, to show the format. It mirrors a known limitation of the shipped feature.
