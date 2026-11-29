# Smart Diff

> Type: reference · Packages: server, client · Last verified: 2026-11-29 @ 55641e7 (uncommitted working tree)

## Summary
Smart Diff reorders the PR "Files changed" tab for reviewers. The server classifies each changed file as `core`, `tests`, `wiring`, `docs` or `boilerplate` and returns the files grouped in that order. The client renders the groups as collapsible sections and shows review findings inline under the diff line they refer to. Users can switch back to GitHub's original file order with a URL param.

## How it works

```mermaid
sequenceDiagram
    participant UI as DiffTab (client)
    participant API as GET /pulls/:id/smart-diff
    participant Svc as SmartDiffService
    participant DB as pr_files + findings
    participant RI as repoIntel.getFileRank
    UI->>API: useSmartDiff(prId)
    API->>Svc: get(workspaceId, prId)
    Svc->>DB: files, open finding anchors
    Svc->>RI: file rank percentiles (best-effort)
    RI-->>Svc: percentiles, or error (ignored)
    Svc-->>UI: SmartDiff groups + split_suggestion
    UI->>UI: groupFiles + anchorFindings, render
```

### Role classification
`classifyPath` in [`server/src/platform/path-roles.ts`](../../server/src/platform/path-roles.ts) matches case-insensitively and checks rules in order. The first match wins.

```mermaid
flowchart TD
    P["changed path"] --> B{"boilerplate?"}
    B -- yes --> RB["boilerplate"]
    B -- no --> T{"tests?"}
    T -- yes --> RT["tests"]
    T -- no --> W{"wiring?"}
    W -- yes --> RW["wiring"]
    W -- no --> D{"docs?"}
    D -- yes --> RD["docs"]
    D -- no --> RC["core"]
```

The path is prefixed with `/` before matching, so a root-level `test/` or `docs/` directory counts.

| Role | A path matches when |
|------|---------------------|
| `boilerplate` | basename is `pnpm-lock.yaml` or `package-lock.json`; ends in `.lock`, `.snap` or `.min.js`; contains `/dist/`, `/build/` or `/__snapshots__/`; or the basename contains `.generated.` |
| `tests` | contains `.test.` (covers `.it.test.`) or `.spec.`; or contains `/test/`, `/tests/`, `/__tests__/` or `/e2e/` |
| `wiring` | a barrel `/index.(ts\|tsx\|js\|jsx\|mjs\|cjs)`; basename contains `.config.`; basename is `tsconfig*.json`, `.eslintrc*`, `.env*` or `docker-compose*.yml/.yaml`; or contains `/.github/` or `/.claude/` |
| `docs` | ends in `.md`; contains `/docs/`; or basename starts with `readme`, `changelog` or `license` |
| `core` | everything else |

Rules are checked in the order above, so `e2e/vitest.config.ts` is `tests`, `.claude/agents/x.md` is `wiring` and `docs/index.ts` is `wiring`.

### Ordering and split suggestion
Built by the pure function [`build.ts`](../../server/src/modules/smart-diff/build.ts):
- Groups come out in the order core, tests, wiring, docs, boilerplate. Empty groups are omitted.
- Within `core`, files sort by rank percentile (descending, missing = 0), then changed lines (additions + deletions, descending), then path. Other groups sort by path.
- `split_suggestion.too_big` is true when total changed lines exceed 400 (`SPLIT_SUGGESTION_MAX_LINES`). In that case `proposed_splits` has one entry per group, named "Core logic", "Tests", "Wiring", "Docs" or "Boilerplate". Otherwise it is `[]`.
- `pseudocode_summary` is always `null` in the current server code. The client can show it ("What this does:") if it is ever set.

### Findings inline
Code: [`DiffTab/helpers.ts`](../../client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.ts) (`anchorFindings`).
- A finding anchors to the new-side line `end_line ?? start_line`. It only anchors if that line is an `add` or `ctx` row of the file's patch (RIGHT side). Deleted rows never carry findings.
- A finding that does not land on such a row, or sits in a file with no patch, is **unanchored**. It renders in a "Findings outside the changed lines" block at the top of the file card.
- Anchored findings render as expanded finding cards under the row, plus an accent bar and a severity pill on the row. Findings on one line sort by severity, then line.
- Dismissed findings still render inline (they are in the `findings` prop). The row's severity uses open findings, and falls back to dismissed ones only when every finding on the line is dismissed (`lineSeverity`).
- Accept and dismiss use `useFindingAction`.

### Counts exclude dismissed
- Server: `finding_lines` and the repository query use only findings with `dismissed_at IS NULL` ([`repository.ts`](../../server/src/modules/smart-diff/repository.ts)).
- Client: the file-header dot and the group-header "files with open findings" count only open findings (`isOpenFinding`, `countFilesWithOpenFindings`).
- Dismissing or accepting a finding, and finishing a run, invalidates the `pullKeys.smartDiff` query ([`reviews.ts`](../../client/src/lib/hooks/reviews.ts)).

### Order URL param
`?order=original` selects GitHub order and renders a flat `DiffViewer`. A missing or any other value means smart order. Choosing "Smart order" removes the param. See `parseOrder` and `ORDER_PARAM` in [`DiffTab/constants.ts`](../../client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/constants.ts).

### Fallback
- The order toggle is disabled while smart-diff loads or when its request errors.
- Smart groups render only when order is smart and the response resolved to at least one group (`smartReady`). Otherwise the tab shows the original-order `DiffViewer`.
- Server side, a failure of `repoIntel.getFileRank` is swallowed. Core files are then ordered by changed lines and path only.
- `groupFiles` resolves the response against the real files. Unknown paths are dropped, and files missing from the response are added to `wiring`.
- Role groups are collapsed by default.

## Components
| Path | Role |
|------|------|
| `server/src/platform/path-roles.ts` | `classifyPath`, `isJunkPath` |
| `server/src/modules/smart-diff/` | `routes.ts`, `service.ts`, `build.ts`, `repository.ts`, `constants.ts`, `types.ts`. Registered in `server/src/modules/index.ts` as `smartDiff`. |
| `client/src/components/diff-viewer/annotations.ts` | Generic `DiffAnnotations` slots (`fileHeaderAdornment`, `fileTop`, `lineDecoration`, `lineAnnotations`) threaded through `DiffViewer`, `FileCard`, `CodeLine`. The viewer stays domain-agnostic. |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/` | `DiffTab.tsx`, `useDiffTabData.ts`, `helpers.ts`, and `_components/` (`SmartDiffGroups`, `OrderToggle`, `InlineFindings`, `FileFindings`, `FindingsDot`, `SeverityPill`) |
| `client/src/lib/hooks/{keys,pulls,reviews}.ts` | `pullKeys.smartDiff`, `useSmartDiff`, invalidation |
| `client/messages/en/prReview.json` | `smartDiff.*` strings |
| `e2e/specs/05-pr-diff.flow.json` | Flow: Core logic group, switch to Original order, seeded finding renders inline |

## Contracts / API
`GET /pulls/:id/smart-diff` returns `SmartDiffResponse` (alias of `SmartDiff`) from [`server/src/vendor/shared/contracts/brief.ts`](../../server/src/vendor/shared/contracts/brief.ts) (`groups[]`, `split_suggestion`; per file `path`, `additions`, `deletions`, `finding_lines`, `pseudocode_summary`). `finding_lines` is the sorted, de-duplicated `end_line` values of open findings in that file. Params use `IdParams`. A PR not in the caller's workspace gives `NotFoundError` ("Pull request not found").

## Data model
No schema change. Reads `pr_files` and `findings` (joined to `reviews`).

## Configuration
None specific to Smart Diff. Rank ordering depends on repo-intel data being available (see `REPO_INTEL_ENABLED` in the root CLAUDE.md). Without it ranks are treated as 0 or the call fails and is ignored.

## Limitations
- `pseudocode_summary` is never populated by the server.
- Classification is path-only (substring and suffix rules). It does not read file content.
- Seed data: [`server/src/db/seed.ts`](../../server/src/db/seed.ts) adds unified-diff patches to the PR #482 files, but only inside the `if (!pr)` branch that creates the PR. An existing database that already has PR #482 is not patched, so reseed from a fresh DB for the e2e flow and inline findings to appear. This is why flow 05 assumes a freshly seeded DB.

## Sources
Approved plan: `pasted-content-id-4f23-let-s-inherited-panda` (local plan file). Behaviour verified against the working-tree code at base commit 55641e7. Server tests exist in `server/test/smart-diff-*.test.ts` and `smart-diff.it.test.ts`, and client tests in `DiffTab/`. I did not run them.
