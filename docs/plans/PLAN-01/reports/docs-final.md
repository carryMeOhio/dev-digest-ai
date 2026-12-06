# Documentation Report: Project Context (SPEC-01 / PLAN-01), final status update
**Status:** DONE

## Files
| Path | Created / Updated | Type | Placement rule applied |
|------|-------------------|------|------------------------|
| docs/specs/SPEC-01-project-context.md | Updated | spec | Spec status and verified-by updates only (§5). Header is now `Status: implemented`. Every AC and NFR has a `Verified by:` line. A "Known open items" section was added. AC text was not changed. |
| docs/specs/README.md | Updated | index | Registry row for SPEC-01 is now `implemented`. |
| docs/features/project-context.md | Updated | feature | Update before create. The "Dedicated tests do not exist" limitation was replaced with the four accepted open items. The Sources section now cites gate2-final-tests (VERIFIED_WITH_GAPS) with the new test counts: 445 server unit, 98 `.it.test`, 351 client, 29 reviewer-core. |

## Diagrams
| File | Diagram type | Nodes | Validation (edges→IDs, IDs, labels) |
|------|--------------|-------|-------------------------------------|
| docs/features/project-context.md | sequence and ER (existing) | unchanged | Not touched. |

## Sources
| Claim area | Evidence (path:line / test / report row) |
|------------|------------------------------------------|
| Status and `Verified by` links per AC/NFR | docs/plans/PLAN-01/reports/gate2-final-tests.md matrix (AC-1…AC-61, NFR-1…NFR-11). Test file paths were confirmed with `find`. |
| Accepted gaps (AC-42, AC-6, missing context-in-run.test.ts, e2e flow not run) | The same report, rows S8.tests, S10.tests, AC-6, AC-42 and FV7, plus the user's acceptance in the task message. |
| Test counts | Report "Commands re-run" #1, #2, #3 and #5. |

## Unverified (omitted from docs)
- None.

## Placement notes
- AC-42 got "Verified by: none (accepted gap…)". AC-6 got "Verified by (partial…)". AC-18 got "(unit only; e2e flow not run)". AC-54's e2e part was unit-only by design.
- Under the NFR-1, NFR-2 and NFR-4 `Verified by` lines I wrote "(soft assertion)". The report shows these only as soft, logged timings.
- The Problem section's line references describe the pre-implementation state. I added one sentence saying so, but did not rewrite them.
- I rewrote the spec file in full with `Write`. Apart from the header, the new "Known open items" section, the one Problem-section note and the added `Verified by` lines, the content is unchanged. Please check `git diff` to confirm.
- One `grep -rl` search of `docs/` for the feature name was blocked by the read-only guard. I did not work around it. Placement was settled from the docs/README.md index, which already lists features/project-context.md.

## Suggested edits for the main thread
- The report names `client/.../DocPreview/DocPreview.test.tsx` as planned but never created. The NFR-7 case lives in ContextDocsEditor.test.tsx. No doc edit is needed.
- The gate2-final-tests "Out of plan observations" are not documented. These are `withBudgetDefault` returning an invalid stored value as-is, and the per-run `ProjectContextService` instantiation in run-context.ts. Consider insights.md entries (I can't write that file).

## Scope check
- Files changed outside docs paths: none
