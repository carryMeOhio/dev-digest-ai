# Implementation Report: Export to CI · W3 (attempt 1)
**Status:** BLOCKED

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S7 | NOT STARTED | none | Blocked by the guard hook before any edit ran. |
| S8 | NOT STARTED | none | Same. |

## Blockers
- `.claude/agents/hooks/implementer-guard.sh` rejected the one Bash call with "implementer-guard: blocked: secrets access".
- That call was one python3 heredoc that edited the four agent-runner files and both scripts, then ran typecheck, `vitest related` and `pnpm build`.
- Cause, confirmed by the main thread: line 50 of the hook blocks any Bash command whose text contains the literal `.devdigest/`. The heredoc contained runner paths such as `.devdigest/agents/<slug>.yaml`.
- This was a false positive: no secrets were accessed. Attempt 2 makes edits with the Edit/Write tools, whose path rules don't match `agent-runner/src/*` or `scripts/*`.

## Planned design (from attempt 1, not applied)
- **`loadManifest(dir, deps, slug?)`:**
  - The slug must match `/^[a-z0-9][a-z0-9-]*$/`.
  - It loads only `agents/<slug>.yaml`.
  - If that file is missing, it throws a `RunnerError` that names `.devdigest/agents/<slug>.yaml`.
  - Without a slug, it behaves as today.
- **`run.ts`:** `agentSlug?` in `RunCiDeps`. Verdict mapped from `payload.event` (`reviewer-core/src/output/to-review.ts:156-161`): `REQUEST_CHANGES` to `request_changes`, `APPROVE` to `approve`, `COMMENT` to `comment`. Verdict and blockers passed to `buildResultArtifact`.
- **`artifact.ts`:** optional `verdict` and `blockers`.
- **`index.ts`:** `agentSlug: env.DEVDIGEST_AGENT || undefined`.
- **Scripts:** `install_if_needed agent-runner`, then `(cd agent-runner && pnpm build)` after the reviewer-core install, before the API start.
