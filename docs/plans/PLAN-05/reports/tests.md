# Test Report: PLAN-05 Export to CI (S1-S12 server and client)
**Status:** PARTIAL · **Mode:** A (plan + report)

PARTIAL for one reason: the agent-runner tests (S7) could not be written, because the write-scope guard blocks `agent-runner/**` (see Blockers). No suspected production bugs were found.

## Tests added / modified
| File | Cases | Target |
|---|---|---|
| server/test/ci-contracts.test.ts | 7 | S1 contracts |
| server/test/ci-generate.test.ts | 7 | S4 generate.ts |
| server/test/ci-github-adapter.test.ts | 9 | S3 octokit.ts (fake Octokit) |
| server/test/ci-service.test.ts | 11 | S5 service.ts |
| server/test/ci-ingest.test.ts | 10 | S6 ingest.ts and refresh |
| server/test/scripts-runner-build.test.ts | 2 | S8 scripts |
| server/test/ci-schema.it.test.ts | 2 | S2 schema constraints |
| server/test/ci.it.test.ts | 5 | S5 routes + DB |
| server/test/ci-refresh.it.test.ts | 3 | S6 repository + routes |
| server/test/helpers/ci-it.ts | helper | shared IT setup (new file) |
| client/src/lib/hooks/ci.test.tsx | 5 | S9 hooks |
| client/src/vendor/ui/nav.test.ts (modified) | +1 | S9 nav |
| client/src/vendor/ui/ExportWizardSteps.test.tsx | 1 | S9 aria-current |
| client/src/components/ci/CiRunsTable/CiRunsTable.test.tsx | 4 | S10 |
| client/src/app/ci-runs/_components/CiRunsView/CiRunsView.test.tsx | 5 | S10 |
| …/AgentEditor/_components/CiTab/CiTab.test.tsx | 9 | S11 |
| …/CiTab/_components/ExportWizard/ExportWizard.test.tsx | 15 | S12 |
| …/ExportWizard/helpers.test.ts | 6 | S12 helpers |

## Acceptance coverage
- **Covered, all PASS:**
  - AC-1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 35, 36, 37, 38–46;
  - AC-49 (contract side), 50, 51, 52, 53, 54, 55, 58, 60, 61–66, 69, 70, 73–79, 82, 83, 84, 87, 88, 89, 90;
  - NFR-3, 5, 6, 7, 8, 9, 11.
- **NOT COVERED:**
  - AC-47, AC-48 and AC-49 on the runner side. The write scope blocks `agent-runner/**`.
  - Dev-API "Done when" checks and browser-only a11y. These are e2e and blocked.
- **AC-35 note:** the test checks that a failed install keeps the edited workflow and re-sends it on "Try again". It does not toggle triggers in between, because the spec says changing triggers regenerates the file and drops edits.

## Verification (evidence)
| Command | Result | Output tail |
|---|---|---|
| server typecheck | PASS | no errors |
| vitest run on the 9 server CI test files (including 3 `.it`), run twice | PASS both runs | 9 files, 56 tests |
| client typecheck | PASS | no errors |
| vitest run CiTab and ExportWizard tests | PASS | 3 files, 30 tests |
| full client suite (before the CiTab and wizard tests existed) | PASS | 74 files, 524 tests |

## Suspected production bugs
- None.
- Observation: the plan's "5+n files" and its "6 files for 1 skill" Done-when are off by one. The generator emits 4 fixed files plus one per skill, so 2 skills give 6, which matches SPEC-05 AC-6.

## Scope check
- Non-test files changed: none. The only modified existing file is `client/src/vendor/ui/nav.test.ts`.

## Blockers / requests
- The write-scope guard blocked `agent-runner/src/artifact.test.ts`, because its allowlist has no `agent-runner/**`. So the S7 tests are not written:
  - AC-47: a `main()` env test per `DEVDIGEST_POST_AS` value.
  - AC-48: slug manifest selection, traversal rejected, missing manifest gives exit 1.
  - AC-49: the artifact includes verdict and blockers.
- One Bash call was blocked by the guard; the edits were redone with the Edit tool.
- `ci.it.test.ts` self-skips if `agent-runner/dist/index.js` is missing.
