# Implementation Report: Project Context · W2
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S2 | DONE | reviewer-core/src/prompt.ts, reviewer-core/src/review/run.ts, reviewer-core/src/index.ts | `wrapUntrusted` now neutralises `"`, `<`, `>`, CR and LF in the label. It also strips the closing delimiter case-insensitively, whitespace-tolerant (`/<\/untrusted\s*>/gi`). Added `PROJECT_CONTEXT_HEADING`, `ProjectContextDoc` and `renderProjectContextDoc(doc)`. `PromptParts.specs` and `ReviewInput.specs` are now `ProjectContextDoc[]`. The section is omitted when empty and `assembly.specs` is still `specsBlock ?? null`. New symbols are exported from index.ts. New tests → test-writer. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd reviewer-core && npm run typecheck | PASS | `tsc --noEmit -p tsconfig.json` with no errors |
| npx --no-install vitest related --run src/prompt.ts src/review/run.ts | PASS | `Test Files 3 passed (3)  Tests 24 passed (24)` |
| cd server && pnpm typecheck | FAIL, expected and not from W2 | 3 errors, all `Property 'context_docs' is missing`: `run-executor.ts(295,13)`, `run-executor.ts(516,5)`, `trace-builder.ts(41,9)`. |

The server errors come from W1 adding the required `RunTrace.context_docs` field. The plan assigns the fix to S10 (W5). None of the errors relate to `specs`. `run-executor.ts` doesn't currently pass `specs`, so the type change broke no server caller. I did not run the server tests that exercise `prompt.ts` (`prompt-skills.test.ts`, `prompt-callers.test.ts`, `prompt-structured.test.ts`). The server typecheck is red, and the reviewer-core `vitest related` run did not cover them. Re-run them once S10 is done.

## Scope check
- Planned files not touched: none
- Touched but not in wave: none
- Changed by other waves (expected): client/src/vendor/shared/contracts/{platform,trace}.ts and server/src/vendor/shared/contracts/{platform,trace}.ts (W1)

## Deviations / deviation requests
- REC1 writes `renderProjectContextDoc(path, content)`, but S2's Change section and S7 use `renderProjectContextDoc({ path, content })`. I followed S2 and S7, so it takes a single `ProjectContextDoc` object. Later steps and test-writer should use the object form.
- No existing tests were edited.

## Handoff to test-writer
- S2: write `reviewer-core/test/prompt-project-context.test.ts` as listed in the plan. It covers:
  - ordered blocks with the heading (AC-43);
  - label and content escaping (AC-44);
  - byte-identical output when empty or absent (AC-45);
  - map-reduce carrying the same block in every chunk (AC-39);
  - the injection no-effect case (NFR-6).

## Blockers
- None

## Notes for reviewers
- `wrapUntrusted` is shared by the other call sites (diff, pr-description, repo-map and so on). Their labels are constants with no special characters, so their output is unchanged. The content-side regex is wider than before: it now also matches `</UNTRUSTED >` and `</untrusted\n>`.
- Docs are rendered with `map(renderProjectContextDoc)`, which passes the index as a second argument. The function ignores it.

## Insights recorded
- none
