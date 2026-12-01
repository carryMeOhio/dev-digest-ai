# CLAUDE.md — `@devdigest/mcp`

> **Load this file when** you are adding or changing an MCP tool, debugging the stdio server, or touching the token budget. Skip it for other tasks.
>
> For non-obvious decisions and gotchas, read [`insights.md`](./insights.md). The feature overview is in [`docs/features/mcp-server.md`](../docs/features/mcp-server.md).

This file provides guidance to Claude Code when working inside `mcp/`.

## Package role

A local **stdio MCP server** for Claude Code (and other MCP clients). It is a **thin HTTP client of the running DevDigest API** (`DEVDIGEST_API_URL`, default `http://localhost:3001`). No DB, no secrets, no LLM calls of its own. It exposes five tools: `list_agents`, `run_agent_on_pull_request`, `get_findings`, `get_conventions`, and `get_blast_radius` (placeholder).

Top design goal: **a minimal session-start token footprint.**

## Commands

```sh
cd mcp
npm install
npm run build        # required: .mcp.json runs dist/index.js
npm test
npm run typecheck
npm run inspector    # build + MCP Inspector against dist/
```

The API must be running for real calls (`./scripts/dev.sh`). Startup itself does not need the API.

## Key files

| File | Role |
|------|------|
| `src/index.ts` | stdio entry: config → `ApiClient` → server → `StdioServerTransport` (imports the SDK for the transport only) |
| `src/server.ts` | Registers each `ToolDef` with the MCP SDK. Only `server.ts` and `index.ts` (transport) import the SDK in `src/`; tests may import the client SDK |
| `src/tools/*.ts` | One `ToolDef` per tool (SDK-agnostic). `index.ts` holds `SERVER_INSTRUCTIONS` and the tool list |
| `src/tools/format.ts`, `tool-errors.ts`, `resolve.ts` | Output caps/truncation, error → `isError` text, repo/agent resolution |
| `src/api/client.ts`, `schemas.ts` | `fetch` wrapper + lenient zod response schemas |
| `test/budget.test.ts` | Enforces the token budget (see below) |

## Rules

- **Never write to stdout.** It is the JSON-RPC channel. Logs go to stderr via `src/log.ts`. `budget.test.ts` fails on `console.log`/`console.info`/`process.stdout` in `src/`.
- **Token budget (enforced by `budget.test.ts`):** tools/list JSON < 4500 chars, each description ≤ 250 chars, instructions ≤ 450 chars / ≤ 5 lines, ≤ 3 params per tool, flat schemas (no root `anyOf`/`oneOf`), no `outputSchema`, no `title`. Results are text only, capped at 8000 chars.
- **Adding a tool:** add a `ToolDef` under `src/tools/`, register it in `src/tools/index.ts`, add a test, and re-check the budget. Set all four annotation hints.
- **Do not import `@devdigest/shared`.** The server uses zod 3, this package zod 4, and type-only imports would still pull the vendored files into `tsc`. Mirror just the fields you read in `src/api/schemas.ts` and say which contract each schema mirrors. Schemas are lenient, so extra API fields are fine.
- **Never send an `Origin` header.** The API's local-only guard (`server/src/platform/local-only.ts`) allows no-Origin requests from loopback hosts only.
- **Errors:** return `isError: true` with one actionable line. A run that is still running is not an error.
