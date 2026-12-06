# Implementation Report: Project Context · W3
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S3 | DONE | `server/src/db/schema/context.ts`, `server/src/db/migrations/0014_broken_scorpion.sql`, `meta/0014_snapshot.json`, `meta/_journal.json` | Tables `agent_context_docs` and `skill_context_docs` have a composite PK `(owner, repo_id, path)`, cascade FKs, a `(repo_id, path)` index and `order` default 0. The barrel `server/src/db/schema.ts` already re-exports `context.ts`. I read the SQL: it only creates new tables, with no bare NOT NULL on an existing table. Tests for storage → covered by S6/S8 integration tests (test-writer). |
| S4 | DONE | `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/src/adapters/git/simple-git.ts`, `server/src/adapters/mocks.ts` | Both port copies declare `readFileBytes` and `listTrackedFiles`. `SimpleGitClient` gets a shared `containedTarget` helper. Path escape now throws with `code='E_PATH_ESCAPE'` (the message is unchanged) for `readFile` and `readFileBytes`. `listTrackedFiles` returns `null` when `.git` is absent, and otherwise parses `git ls-files -s -z` with size from `lstat` (0 on failure). `MockGitClient` has `notCloned`, `trackedFiles`, `fileBytes` and `escapePaths`. A missing path throws ENOENT. Tests (`git-tracked-files.test.ts`) → test-writer. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| `cd server && pnpm typecheck` | FAIL, expected | 3 errors, all `context_docs` missing in `run-executor.ts:295`, `run-executor.ts:516` and `platform/trace-builder.ts:41`. These come from the W1 `RunTrace` contract change and are fixed in S10 (W5), which the plan assigns to that wave. No errors in W3 files. |
| `cd server && pnpm db:generate` | PASS | `Your SQL migration file ➜ src/db/migrations/0014_broken_scorpion.sql` |
| `cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/adapters/git/simple-git.ts src/adapters/mocks.ts src/db/schema/context.ts` | PASS | `Test Files 11 passed (11)`, `Tests 71 passed (71)` (includes git-adapter-safety, routes-smoke) |
| `cd client && pnpm typecheck` | PASS | no errors |

## Scope check
- Planned files not touched: none.
- Touched but not in wave: the `0014` snapshot and `_journal.json`, which `db:generate` produces (expected).
- Changed by other waves (expected): `server/src/vendor/shared/contracts/{platform,trace}.ts`, `client/src/vendor/shared/contracts/{platform,trace}.ts` and the `RunTraceDrawer.test.tsx` fixture (W1), and `reviewer-core/src/{prompt,index,review/run}.ts` (W2).

## Deviations / deviation requests
- None. No existing tests were edited. I did not run the `.it.test.ts` suites: the wave changed a schema and a migration, but Docker was not exercised. Integration verification is left to the later gates.

## Handoff to test-writer
- S4: `server/test/git-tracked-files.test.ts`. It should cover tracked vs. untracked listing, `null` without a clone, an `E_PATH_ESCAPE` symlink escape, and invalid UTF-8 bytes returned unchanged.
- S3: attachment storage, via the S6/S8 `context.it.test.ts`.

## Blockers
- None. The 3 server typecheck errors clear when S10 (W5) adds `context_docs` to the trace.

## Notes for reviewers
- `listTrackedFiles` calls `lstat` once per tracked file, serially. This is fine for typical repos, but check it against the NFR-1/NFR-2 timing on a 2,000-doc repo.
- `lstat` reports a symlink's own size, not its target's. Content reads still go through `containedTarget` (realpath containment).

## Insights recorded
- none
