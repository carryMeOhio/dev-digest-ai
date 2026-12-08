# Documentation Report: PR Brief (PLAN-02 / SPEC-02)
**Status:** DONE

## Files
| Path | Created / Updated | Type | Placement rule applied |
|------|-------------------|------|------------------------|
| /Users/kyrylo_brener/Documents/AI/dev-digest-ai/docs/features/pr-brief.md | Created | feature | Searched docs for existing coverage and found none (rule 1). The feature spans server and client, so it goes in root `docs/features/` (rule 3). |
| /Users/kyrylo_brener/Documents/AI/dev-digest-ai/docs/README.md | Updated (one index row under "Existing entries") | index | Rule 4 |

## Diagrams
| File | Diagram type | Nodes | Validation (edges→IDs, IDs, labels) |
|------|--------------|-------|-------------------------------------|
| docs/features/pr-brief.md | sequence | 6 participants | Checked by hand. Every message uses a declared participant, the IDs have no spaces or reserved words, and the labels are plain text. |

## Sources
| Claim area | Evidence |
|------------|----------|
| Routes, 409/429, no LLM call on GET | server/src/modules/brief/routes.ts; service.ts:90-102 |
| Failure handling, nothing persisted on failure | service.ts:97-139 |
| One structured call, 60 s timeout, intent and blast degrade, specs | service.ts:141-266 |
| Limits and headings | brief/constants.ts |
| Client hooks | client/src/lib/hooks/brief.ts |
| Component paths and deep-link behaviour | gate2-final.md rows S5, S7-S11 |
| Prompt token bound before specs, redaction scope | gate2-final.md "Out of plan observations" |
| Migration and columns | gate2-final.md row S2 |

## Unverified (omitted from docs)
- None. Every behavioural claim is backed by a code read or a Gate 2 report row. I did not individually open prompt.ts, grounding.ts or the BriefCard components. For those I relied on the Gate 2 evidence rows.
- One read of `server/src/db/schema/reviews.ts` was blocked by the bash guard (`sed`). The column list in the page comes from the Gate 2 report instead.

## Placement notes
- The spec lives in `docs/specs/`, which is cross-package, so this page is in root `docs/features/`, which matches the plan's Packages line.

## Suggested edits for the main thread
- Do not set SPEC-02 to `implemented`. Gate 2 is `VERIFIED · tests pending` with 81 items DEFERRED, so I did not touch the spec or its registry row. After the tests are written and Gate 2 passes in a final-mode verification, re-run doc-writer to set the status and add the Verified-by lines.
- server/CLAUDE.md module table: add a `brief` row, `/pulls/:id/brief` and `/pulls/:id/brief/generate`, "on-demand grounded PR brief (summary, risk areas, review focus); one `risk_brief` LLM call; see docs/features/pr-brief.md".
- The root CLAUDE.md `docs/` pointer needs no change.
- The `s.grid` style in OverviewTab/styles.ts is now unused (a Gate 2 observation).

## Scope check
- Files changed outside docs paths: none
