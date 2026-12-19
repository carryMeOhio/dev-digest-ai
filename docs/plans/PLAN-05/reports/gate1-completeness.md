# Verification Report: Export to CI (PLAN-05) · completeness
**Verdict:** COMPLETENESS: VERIFIED_WITH_GAPS · **Base:** HEAD @ a014d60 (all changes uncommitted) · **Items:** MET 22 · PARTIAL 3 · NOT MET 0 · NOT VERIFIABLE 3 · DEFERRED 7 groups. The matrix is group-level, not one row per AC or NFR.

## Run limits
- The verify-profile hook blocked `diff -rq`, `git grep` with `\|`, and multi-command subshells. `git diff --no-index --stat` on the two changed vendor files printed nothing, so they are identical.
- Server, client and agent-runner typechecks all passed.
- `db:migrate` was not run (RULES.md). No tests were run in this mode.

## Traceability matrix
| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| S1 | Contracts in both vendored copies | MET | `adapters.ts:142` `resetToBase`; `eval-ci.ts:184` `CiTabData`; the client copies are the same |
| S1.done | Vendor files equal | MET | `git diff --no-index --stat` printed nothing; a full-tree diff was blocked |
| S2 | Schema and migration 0018 | MET | 9 `ADD COLUMN` (defaults on NOT NULL), 1 FK, 2 unique indexes, 1 index |
| S2.done | `db:migrate` applies cleanly | NOT VERIFIABLE | BLOCKED by user decision (RULES.md) |
| S3 | Adapter methods and mock options | MET | `octokit.ts:360,384`; `mocks.ts:259,265` |
| S3.done | Server typecheck | MET | PASS |
| S4 | Generator: workflow trust boundary | MET | `generate.ts:60` fork skip; `:64-65` checkout of base.sha; `:69,:81` hashFiles guards; `:85` upload-artifact; `pull_request_target` has 0 hits |
| S4.done | `yaml` declared | MET | `server/package.json` +1 |
| S5 | Repository, service, 4 routes, registration | MET | `routes.ts:29,40,49,58` use getContext; `service.ts:88-121` checks run before any GitHub call |
| S5.done | Preview returns 6 files | NOT VERIFIABLE | Needs a running API and a built bundle |
| S6 | Ingest and refresh | MET | `service.ts:219`; `routes.ts:63`; `repository.ts:190` tx, `:225` onConflictDoNothing |
| S6.done | Refresh returns `{ingested:2}` | DEFERRED | Needs a test (test-writer) |
| S7 | Runner: slug, verdict, blockers | MET | manifest slug regex; `run.ts` verdict from `payload.event`; artifact fields; index env |
| S7.done | Runner tests and build | PARTIAL | Typecheck PASS; tests and build not run in this mode (W3 reports PASS) |
| S8 | Scripts build the runner first | MET | Both scripts add the install and build lines before migrate and the API start |
| S8.done | Scripts parse | PARTIAL | `bash -n` hook-blocked; W3 reports PASS |
| S9 | Hooks, keys, nav, step a11y | MET | `hooks/ci.ts` 5 hooks; `nav.ts:38`; `ExportWizardSteps.tsx:13` |
| S9.done | Nav test passes | PARTIAL | Typecheck PASS; the test was not run in this mode |
| S10 | CI Runs page and table | MET | Files exist; their internals were not read |
| S11 | CI tab | MET | `CiTab.tsx:102` radiogroup; tab registered |
| S12 | Wizard | MET | `ExportWizard.tsx:78` dialog; `useExportWizard.ts:128` confirm, `:142` Escape; `helpers.ts:59` zipSync; `:226` status; `:227` rel |
| S12.done | Wizard opens against the dev API | NOT VERIFIABLE | Needs the stack; the smoke test is BLOCKED (migration) |
| S1–S12 tests | New tests | DEFERRED | Test-writer's job |
| C1/C2/C6, C5/C9, C7, C8, C10, C11 | Layering, AppError and scoping, migration defaults, no token, no LLM, gate untouched | MET | see the report evidence |
| C4 | Vendored trees equal | PARTIAL | The two changed files are identical; a full-tree diff was blocked |
| C14 | Copy in `ci.json` | PARTIAL | `t(...)` used; "GitHub App" has 0 hits; not fully audited |
| IN / OUT | Scope | MET | Nothing changed in pulls, reviews, reviewer-core, mcp or e2e |
| FV1–FV4 | Final verification | DEFERRED | Gate 2 |

## Report discrepancies
- None beyond the user-accepted lockfile change. W2 lists `skills/repository.ts:181` as an `agent_runs` reader it didn't inspect (the plan's open risk).

## Scope check
- Touched, not planned:
  - `docs/specs/README.md`;
  - both lockfiles (accepted);
  - `AgentEditorView.tsx` (adds `ci` to `VALID_TABS`);
  - the new `CiTab/styles.ts` and `ExportWizard/styles.ts`.
- Planned, not touched: none (tests are intentionally absent).

## Out-of-plan observations
- `service.ts:239` `refresh` skips installations with an empty `workflowFile` without reporting them.
- `manifest.ts` reads the slug file twice.
- The 2 `eval-runs.it.test.ts` failures reported by W2 were not re-run here.
