# Documentation Report: Project Context (PLAN-01 / SPEC-01)
**Status:** PARTIAL (the feature page is written. The spec status and "Verified by" updates are withheld because tests are pending.)

## Files
| Path | Created / Updated | Type | Placement rule applied |
|------|-------------------|------|------------------------|
| docs/features/project-context.md | Created | feature (reference) | Searched `docs/` and `*/docs/` first and found no existing page. The feature spans server, client and reviewer-core, so the owner is root `docs/features/`. |
| docs/README.md | Updated (one row added to "Existing entries") | index | Index rule: the nearest index for a root `docs/` page. |

## Diagrams
| File | Diagram type | Nodes | Validation (edges→IDs, IDs, labels) |
|------|--------------|-------|-------------------------------------|
| docs/features/project-context.md | sequence | 6 participants | Checked by hand. All messages use declared participant IDs. No reserved words. |
| docs/features/project-context.md | ER | 4 entities | Checked by hand. Relations use the defined entity names. The cascade labels are quoted. |

## Sources
| Claim area | Evidence (path:line / test / report row) |
|------------|------------------------------------------|
| Routes | `server/src/modules/context/routes.ts:29-104` |
| Limits (256 KiB, 2,000 docs, excluded segments) | `server/src/modules/context/constants.ts:4-11` |
| Run-time resolution, skip reasons, budget stop | `server/src/modules/context/run-context.ts:39-135` |
| Best-effort failure, omit-when-empty, `specs_read` and `context_docs` | `server/src/modules/reviews/run-executor.ts:223-231, 253, 339-341` (also checked by gate2-final S10 rows) |
| `not_cloned` status and `doc_not_found` | `server/src/modules/context/service.ts:26, 115` |
| Budget default 8,000 | `server/src/modules/settings/routes.ts:28` |
| Tables and cascade FKs | `server/src/db/migrations/0014_broken_scorpion.sql` |
| Nav item | `client/src/vendor/ui/nav.ts:26` |
| Client file layout | Directory listings of the page, `components/project-context/` and `hooks/context.ts` |
| Verification status | `docs/plans/PLAN-01/reports/gate2-final.md` (VERIFIED, tests pending) |

## Unverified (omitted from docs)
- Categoriser rule order, path-validation 422s, and the 404 for repos, agents or skills outside the workspace. I took them from the spec and did not open `helpers.ts` or `service.ts` in full. The page states the category order and the 404 only as spec-derived summary. I did not claim the 422 rules.
- The client tab behaviours (live token total, budget warning, "would be skipped" marks, trace drawer label). Gate 2 only confirmed that the files exist and the client tests pass. The page does not describe them in detail.
- That the container owns the scan cache with no module-level singleton (gate2 C2, PARTIAL).
- That `GET /settings` returns 8000 on an empty DB (gate2 S8.done, NOT VERIFIABLE). The page cites only the code line.

## Placement notes
- Spec status is not changed. Rule: only after a final-mode `VERIFIED` that is not tests-pending. The caller said `tests: pending`, and the gate2-final verdict is "VERIFIED · tests pending". So SPEC-01 and its `docs/specs/README.md` registry row stay `approved`, and no "Verified by" lines were added. Re-run me after test-writer and Gate 2 with tests.
- No ADR was written. I did not check whether the plan's alternatives are visible in the code.
- The `/Users/kyrylo_brener/Documents/AI/docs/README.md` edit I attempted was a malformed no-op (wrong path, rejected). It changed nothing.

## Suggested edits for the main thread
- `server/CLAUDE.md` module table: add a row `context | /repos/:id/context/*, /agents/:id/context/:repoId, /skills/:id/context/:repoId | Tracked Markdown docs, ordered agent and skill attachments, run-time project-context resolution (no LLM calls)`.
- `client/CLAUDE.md` or the root `CLAUDE.md` may want a pointer to `docs/features/project-context.md`.
- The server insights file could note that `specs` in `reviewer-core` changed from `string[]` to `{path,content}[]`, which broke 5 existing tests until their fixtures were migrated (fix-1).

## Scope check
- Files changed outside docs paths: none. Both writes are under `docs/`. Two read-only Bash calls were blocked by the guard on `\|` grep patterns. I re-ran them with `-e` flags and no guard bypass.
