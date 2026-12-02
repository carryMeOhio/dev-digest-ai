# MCP server

> Type: reference · Packages: mcp, server · Last verified: 2026-11-30 @ 8dd4850 (uncommitted work on top)

## Summary
A local stdio [MCP](https://modelcontextprotocol.io) server that lets Claude Code (or any MCP client) list DevDigest's review agents, start a review on a PR, read the findings, and read a repo's conventions. It is a thin HTTP client of the running API, so reviews still run inside the API process. It is built to cost few tokens at session start (see [Token budget](#token-budget)).

## How it works
```mermaid
sequenceDiagram
    participant C as Claude Code
    participant M as devdigest-mcp (stdio)
    participant A as DevDigest API :3001
    C->>M: run_agent_on_pull_request(repo, pr_number, agent)
    M->>A: GET /agents (resolve agent name)
    M->>A: GET /pulls/lookup?repo&number
    M->>A: GET /pulls/:id (persists pr_files)
    M->>A: POST /pulls/:id/review
    A-->>M: run_ids (review continues in the API)
    M-->>C: run_ids
    loop every ~30s until done
        C->>M: get_findings(run_id)
        M->>A: GET /runs/:id/findings
        A-->>M: run + review + findings
        M-->>C: status or concise findings
    end
```

The MCP process does not touch the database. The API holds the in-memory run bus and reaps `running` runs on boot (`server/src/app.ts`), so a run started from MCP must live in the API process.

## Components
| Path | Role |
|------|------|
| `mcp/src/index.ts`, `mcp/src/server.ts` | stdio entry; registers tools with the MCP SDK (`@modelcontextprotocol/server` v2) |
| `mcp/src/tools/*.ts` | One definition per tool; `index.ts` holds the server instructions |
| `mcp/src/api/client.ts`, `schemas.ts` | `fetch` wrapper (timeout, no `Origin` header) and lenient response schemas |
| `server/src/modules/pulls/{repository,helpers,service}.ts`, `routes.ts` | `GET /pulls/lookup` |
| `server/src/modules/reviews/{service,routes}.ts`, `repository/run.repo.ts`, `repository/review.repo.ts` | `GET /runs/:id/findings` |
| `.mcp.json` | Registers the server with Claude Code (`node mcp/dist/index.js`) |

## Contracts / API
Tools (all text results, capped at 8000 chars):

| Tool | Inputs | Notes |
|------|--------|-------|
| `list_agents` | none | id, name, model, enabled; never returns `system_prompt` / `output_schema` |
| `run_agent_on_pull_request` | `repo` ("owner/name"), `pr_number`, `agent` (id, name or `"all"`) | Not read-only, not idempotent; spends LLM tokens. Returns run_ids immediately |
| `get_findings` | `run_id`, `response_format` (`concise`\|`detailed`), `limit` (default 20, max 100) | Running/failed/cancelled/finalizing come back as plain status text; unknown run is an error |
| `get_conventions` | `repo`, `include_pending`, `limit` | Accepted rules only unless `include_pending` |
| `get_blast_radius` | `repo`, `pr_number` | Read-only. Changed symbols, direct callers, endpoints and crons, plus an index/truncation status line. See [Blast Radius](blast-radius.md) |

New API routes (both declare Zod `response` schemas from `@devdigest/shared`):

| Route | Response | Errors |
|-------|----------|--------|
| `GET /pulls/lookup?repo=owner/name&number=N` | `PullLookup` (`pr_id`, `repo_id`, `repo`, `number`, `title`, `status`, `head_sha`, `refreshed`) | 404 `repo_not_found`, 404 `pr_not_found`, 422 on bad input |
| `GET /runs/:id/findings` | `RunFindings` (`run`, `pr_id`, `review` or `null` until persisted) | 404 unknown run, 422 on non-uuid |

Lookup is local-first: it refreshes the PR from GitHub when it can (`refreshed: true`) and otherwise serves the persisted row.

## Configuration
| Variable | Default | Notes |
|----------|---------|-------|
| `DEVDIGEST_API_URL` | `http://localhost:3001` | Keep it on loopback: the API's local-only guard rejects other hosts, and a remote URL would send repo names off-machine |
| `DEVDIGEST_API_TIMEOUT_MS` | `15000` | Per-request timeout |

No secrets pass through the MCP server.

## Token budget
Enforced by `mcp/test/budget.test.ts`:
- `tools/list` JSON under 4500 chars (measured: 2701), instructions at most 450 chars and 5 lines (measured: 296 chars, 4 lines).
- Descriptions at most 250 chars, at most 3 params per tool, flat schemas, no `outputSchema`, no `title`.
- Concise results by default, `limit` paging, and truncation hints.

Claude Code defers MCP tool definitions by default and loads only tool names plus the instructions at session start; other clients load every definition. Token counts from `/context` in Claude Code have not been measured yet.

## Limitations
- `get_blast_radius` is implemented on top of `GET /pulls/:id/blast-radius`. See [Blast Radius](blast-radius.md) for its output, status line and limits.
- Finding titles, rationales and convention text derive from PR/repo content and are returned to the calling agent verbatim (truncated only). Treat them as untrusted.
- Starting a review costs two GitHub detail fetches (lookup, then `GET /pulls/:id`).
- The `agent: "all"` option runs every enabled agent. The review route is rate-limited to 10 per minute.
- Not yet verified end to end against a live API with a real MCP client.

## Sources
Plan: "DevDigest MCP Server" (this session). Base commit `8dd4850`.
