# Implementation Report: Project Context · W1
**Status:** PARTIAL (S1 code complete. Server typecheck and related tests are red only because of W2 and S10 work that isn't done yet.)

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S1 | DONE | `server/src/vendor/shared/contracts/{platform,trace}.ts`, `client/src/vendor/shared/contracts/{platform,trace}.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.test.tsx` | Same targeted edit in both copies. Tests for AC-14, AC-61 and AC-53 → test-writer (`server/test/context-contracts.test.ts`). |

What S1 added, in both copies:
- **`platform.ts`:**
  - `DEFAULT_PROJECT_CONTEXT_BUDGET` (8000) and `MAX_PROJECT_CONTEXT_BUDGET` (200_000).
  - `ContextDocPath`, which rejects a leading `/`, `..` segments, `\` and NUL.
  - `ContextDocCategory`, `ContextDocStatus`, `ContextDoc`, `ContextDocList`, `ContextDocContent`, `ContextDocQuery`, `ContextInheritedDoc`, `ContextAttachments`.
  - `ContextAttachmentsUpdate`, with `max(2000)` and a duplicate-path refine.
  - `SettingsKnown.project_context_budget`, which is `.int().positive().max(200_000).default(8000)`.
- **`trace.ts`:**
  - `ContextDocApplied`.
  - `RunTrace.context_docs`, with `.default([])`.

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| `cd client && pnpm typecheck` | PASS | `$ tsc --noEmit` with no errors, after adding `context_docs: []` to the RunTraceDrawer test fixture |
| `cd client && pnpm exec vitest related --run <RunTraceDrawer.test.tsx>` | PASS | `Test Files 1 passed (1)`, `Tests 5 passed (5)` |
| `cd client && pnpm exec vitest related --run src/vendor/shared/contracts/platform.ts src/vendor/shared/contracts/trace.ts` | n/a | `No test files found`, exit 0 |
| `cd server && pnpm typecheck` | FAIL, not caused by S1 | The run-executor and trace-builder errors appear to come from S1's new required `RunTrace.context_docs` field: `run-executor.ts(295,13)`, `run-executor.ts(516,5)`, `trace-builder.ts(41,9)`, each `TS2741 context_docs missing`. The plan assigns these to S10 (W5). The other error is `reviewer-core/src/review/run.ts(60,11): Cannot find name 'ProjectContextDoc'`, from parallel W2 work in progress. |
| `cd server && pnpm exec vitest related --run --exclude '**/*.it.test.ts' src/vendor/shared/contracts/platform.ts src/vendor/shared/contracts/trace.ts` | FAIL, not caused by S1 | `Test Files 2 failed \| 11 passed (13)`, `Tests 5 failed \| 106 passed (111)`. The failures are `TypeError: Cannot read properties of undefined (reading 'replaceAll')` at `reviewer-core/src/prompt.ts:33`, in `wrapUntrusted` called from `renderProjectContextDoc`. The affected tests are `prompt-callers` and `prompt-structured`. They exercise W2's half-edited `prompt.ts`, where the `specs` callers still pass strings. They don't touch my files. |
| `grep ContextDocApplied\|project_context_budget` across the four contract files | PASS | 8 matches, so both copies export the new names |

## Scope check
- Planned files not touched: none.
- Touched but not in wave: none. The RunTraceDrawer test fixture is in the wave's file union (mechanical `context_docs: []`).
- Changed by other waves (expected): `reviewer-core/src/{index.ts,prompt.ts,review/run.ts}` (W2, in progress).
- The other `git status` entries (`docs/`, `.claude/`) were already dirty at the start.

## Deviations / deviation requests
- Edited the existing test `RunTraceDrawer.test.tsx` by adding `context_docs: []` only. Plan S1 line 164 justifies this.
- The server `RunTrace` literals at `run-executor.ts:295` and `:516` and in `trace-builder.ts:41` stay red until S10. The plan's S1 says "Server literals are handled in S10". The orchestrator should expect server typecheck to be red between W1 and W5, plus whatever W2 leaves.

## Handoff to test-writer
- S1: `server/test/context-contracts.test.ts`:
  - `ContextDocPath` rejects `../../etc/passwd.md`, `/etc/x.md`, `a\\b.md` and `a\u0000.md`.
  - The budget rejects `0`, `-1`, `1.5`, `"abc"` and `200001`.
  - `RunTrace.parse` of an old trace without `context_docs` gives `[]`.

## Blockers
- None for W1. Server typecheck goes green only after W2 finishes and S10 lands.

## Notes for reviewers
- `ContextDocPath` is the only guard on the path query and body on the API side. The refine runs on the shared schema, so routes get 422 for free.
- The `ContextDocApplied.reason` enum is `budget`, `missing`, `unreadable`, `too_large`, `outside_clone` or `repo_unavailable`, as the plan specifies.

## Insights recorded
- none
