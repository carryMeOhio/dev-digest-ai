# MCP insights

Non-obvious findings from working on `@devdigest/mcp`. Appended by the `engineering-insights` skill. Read on task start; append on task end. See [`.claude/skills/engineering-insights/rubrics.md`](../.claude/skills/engineering-insights/rubrics.md) for what goes in each section.

## What Works

## What Doesn't Work

## Codebase Patterns

## Tool & Library Notes

### MCP SDK v2: `registerTool` wants `z.object()`; instructions via `client.getInstructions()`
**Date:** 2026-11-30

`@modelcontextprotocol/server` v2 deprecates raw zod shapes for `inputSchema`; pass `z.object(...)`. It needs zod ^4.2 (zod 4.0/4.1 lose `.describe()` text). `InMemoryTransport.createLinkedPair()` is exported from both the server and client packages, and a connected client reads the server's `instructions` with `getInstructions()`.

## Open Questions
