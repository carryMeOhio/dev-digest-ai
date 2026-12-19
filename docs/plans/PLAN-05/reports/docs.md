# Documentation Report: Export to CI (PLAN-05)
**Status:** DONE

## Files
| Path | Created / Updated | Type | Placement rule applied |
|------|-------------------|------|------------------------|
| docs/features/export-to-ci.md | Created | feature | Rule 3: spans server, client and agent-runner, so it goes in root `docs/features/`. No existing doc covered the topic (rule 1). |
| docs/README.md | Updated (one row in "Existing entries") | index | Rule 4 |

## Diagrams
| File | Diagram type | Nodes | Validation |
|------|--------------|-------|------------|
| docs/features/export-to-ci.md | sequence | 6 participants | Checked by hand. Messages use only declared participants, and the names match the code (`CiService`, `generate.ts`, `GitHubClient`). |

## Sources
| Claim area | Evidence |
|------------|----------|
| Guards, preview, install, refresh, error codes | server/src/modules/ci/service.ts:88-247 |
| Routes | server/src/modules/ci/routes.ts:29-70 |
| Constants | server/src/modules/ci/constants.ts:3-23 |
| Ingest statuses and failure reasons | server/src/modules/ci/ingest.ts:35-73 |
| Schema changes | server/src/db/migrations/0018_careless_darwin.sql |
| Generated file set, workflow properties, runner slug and artifact fields | PLAN-05 S4 and S7. The main thread spot-checked `generate.ts` for the fork skip, base-commit checkout, permissions and no `pull_request_target`. |
| Component paths | `find` listing of the client CI folders |
| Verification status | gate2-final-2.md |
| Security notes | the /security-review summary; agent-runner/src/diff.ts:34-45 |

## Unverified (omitted from docs)
- Whether `listWorkflowRuns` returns `pull_requests` for fork runs (an open question in the plan).
- ExportWizard UI behaviours are described only as components, because tests are pending.

## Suggested edits for the main thread (pending user approval)
- `server/CLAUDE.md` "Module structure" table: add a `ci` row (export-ci routes, CI tab data, run list and refresh; see `docs/features/export-to-ci.md`).
- Root `CLAUDE.md` "Project overview": the package table omits `agent-runner`.
- SPEC-05 stays `approved` (tests pending).
- Unused `ci.json` keys could be cleaned up.

## Scope check
- Files changed outside docs paths: none.
