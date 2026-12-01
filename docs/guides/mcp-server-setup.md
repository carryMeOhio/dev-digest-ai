# Set up and run the MCP server on demand

> Type: how-to · Packages: mcp, server · Last verified: 2026-11-30 @ 8dd4850 (uncommitted work on top). The live steps in parts 4–6 have not been run end to end yet.

Goal: build the DevDigest MCP server once, then start it only when you want it. `./scripts/dev.sh` never starts it.

## How it is launched

The MCP server uses stdio. Nothing runs it as a background service: an MCP client (Claude Code, the MCP Inspector) starts it as a child process when needed and stops it when the session ends. Two consequences:

- `./scripts/dev.sh` and `./scripts/e2e.sh` do not reference `mcp/`. Starting the app does not start the MCP server.
- The MCP server does need the DevDigest API (`:3001`) running to do real work. It starts fine without it and returns "start ./scripts/dev.sh" errors from each tool.

## 1. Prerequisites

- Node 22 or newer, pnpm 10 or newer, Docker (same as the app).
- Claude Code installed (`claude --version`).
- For real reviews, an LLM key in `server/.env` (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY`) or in the Settings UI. For syncing PRs from GitHub, a `GITHUB_TOKEN`.

## 2. Build the MCP server (once, and after code changes)

```sh
cd mcp
npm install
npm run build        # writes mcp/dist/index.js
npm test             # optional: 42 tests, no API needed
```

Rebuild after every change in `mcp/src/`. Claude Code runs the compiled `dist/`, not the sources.

## 3. Start the app (separately, as usual)

```sh
./scripts/dev.sh                  # DB + API :3001 + web :3000
./scripts/dev.sh --no-client      # API and DB only; enough for the MCP server
```

Check it is up: `curl -s localhost:3001/health` returns `{"status":"ok"}`.

In the web UI (http://localhost:3000) make sure the data the tools need exists:
- **Repo:** it must already be added. The seed adds `acme/payments-api` (demo data). Add your own repos in the UI.
- **Agents:** the seed adds five (General, Security, Performance, Test Quality, API Contract). `list_agents` shows them.
- **Conventions:** `get_conventions` returns accepted rules. Extract and accept some on the repo's Conventions page first.

## 4. Try it without Claude Code (MCP Inspector)

```sh
cd mcp
npm run inspector
```

This builds, then opens the MCP Inspector, which starts `node dist/index.js` itself. In the Inspector:
1. Connect, open the Tools tab, and confirm the five tools.
2. Call `list_agents`.
3. Call `get_conventions` with `repo: acme/payments-api`.
4. Call `run_agent_on_pull_request` with `repo`, `pr_number` and `agent` (an agent name, id, or `all`). It spends LLM tokens.
5. Call `get_findings` with the returned `run_id` every ~30 seconds until the status is `done`.
6. Call `get_blast_radius`. It returns "not implemented yet" by design.

Stop the API and call `list_agents` again: you should get the "start ./scripts/dev.sh" message.

## 5. Use it from Claude Code, only when you want it

The repo ships a project-scoped registration, `.mcp.json` at the repo root. With it, Claude Code starts the server for sessions you open in this repo, after you approve it once. If you want it to be strictly opt-in, pick one of the two setups below.

### Option A: keep `.mcp.json`, switch it on and off per session

1. Open Claude Code in the repo root and run `/mcp`. Approve the `devdigest` project server when asked.
2. In `/mcp` you can disable the server for the session and enable it again when you need it. A disabled server is not started.
3. To switch it off for good in this repo without deleting the file, decline the approval prompt or disable it in `/mcp`.

### Option B: no project file, register it yourself (fully opt-in)

Remove `.mcp.json` (or do not commit it) and register the server in your own scope. Use an absolute path, because the working directory differs between sessions:

```sh
claude mcp add devdigest --scope local \
  --env DEVDIGEST_API_URL=http://localhost:3001 \
  -- node /ABSOLUTE/PATH/TO/dev-digest-ai/mcp/dist/index.js
```

Useful commands:

```sh
claude mcp list               # show registered servers and their status
claude mcp remove devdigest   # unregister
```

`--scope local` keeps it private to you and this project; `--scope user` makes it available in all your projects. Run `claude mcp add --help` if your Claude Code version words the flags differently.

### Using it

In Claude Code, run `/mcp` and check `devdigest` is connected. Then ask in plain language, for example:

- "List the DevDigest agents."
- "Run the Security Reviewer on acme/payments-api PR 482."
- "Get the findings for run <run_id>."
- "What conventions does acme/payments-api have?"

Starting a review needs your approval each time: `run_agent_on_pull_request` is marked as not read-only because it spends LLM tokens.

## 6. Run the server by hand (debugging)

```sh
cd mcp
DEVDIGEST_API_URL=http://localhost:3001 node dist/index.js
```

It waits silently for JSON-RPC on stdin and logs one JSON line to stderr (`devdigest-mcp ready`). Press Ctrl-D or Ctrl-C to stop it. Normally you do not run it by hand; clients do. `npm run dev` runs the TypeScript directly (`tsx`) for quick edits, but Claude Code still needs a built `dist/`.

## Configuration

| Variable | Default | Notes |
|----------|---------|-------|
| `DEVDIGEST_API_URL` | `http://localhost:3001` | Keep it on `localhost`. The API rejects non-local hosts, and a remote URL would send repo names off-machine |
| `DEVDIGEST_API_TIMEOUT_MS` | `15000` | Per-request timeout |

The MCP server needs no keys. LLM and GitHub secrets stay in the API (`~/.devdigest/secrets.json` or `server/.env`).

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `/mcp` shows `devdigest` failed | Run `npm run build` in `mcp/`. With a project `.mcp.json`, start Claude Code from the repo root, or use Option B with an absolute path |
| Tools return "API is not reachable" | Start the API (`./scripts/dev.sh`), then retry. No restart of the MCP server is needed |
| "Repo … is not added in DevDigest" | Add the repo in the web UI. Names are `owner/name` and must match exactly |
| "PR #N not found" | The PR is not synced and GitHub is unreachable. Set `GITHUB_TOKEN`, or open the repo's PR list in the UI once |
| Tool changes do not show up | Rebuild (`npm run build`) and restart the Claude Code session, or toggle the server in `/mcp` |
| 403 errors in the API log | `DEVDIGEST_API_URL` is not a loopback host. Use `http://localhost:3001` |
| Reviews fail to start | Check an LLM key is set (Settings in the UI). Starts are rate-limited to 10 per minute |

## See also
- [`mcp-server.md`](../features/mcp-server.md): what the server does, its tools and routes, and the token budget.
- [`mcp/CLAUDE.md`](../../mcp/CLAUDE.md): rules for changing the package.
