# Implementation Report: Project Context · W6
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S11 | DONE | client/src/lib/hooks/context.ts (new), client/src/lib/hooks/keys.ts | Added `contextKeys` plus a `contentAll` prefix key for invalidation. Hooks: `useContextDocs` (`retry:false`), `useContextDocContent`, `useAgentContext`, `useSkillContext`, `useRescanContext`, `useSetAgentContext`, `useSetSkillContext`, `useAttachToggle`. Tests → test-writer (`context.test.tsx`). |
| S12 | DONE | client/src/lib/reorder.ts (new); SkillsTab/helpers.ts (now `export { moveRow } from "@/lib/reorder"`); client/src/components/project-context/{helpers.ts, styles.ts, CategoryChip.tsx, ContextDocsEditor/{ContextDocsEditor.tsx,index.ts}, DocPreview/{DocPreview.tsx,index.ts}} (new) | Helpers: `orderRows`, `filterByPath`, `effectiveDocs`, `budgetPlan`, `displayTotal`, `attachedCount`, `usableTokens`. The editor does optimistic local state, restores the last persisted list on a failed save, and shows an inline error. It has Kit Checkbox with the path as its label, drag handle, move up/down buttons, Preview button, missing/too_large/unreadable/would-be-skipped badges, a read-only "via skill" group, a filter, a budget warning and the totals. Tests → test-writer. |
| S13 | DONE | client/src/app/repos/[repoId]/context/page.tsx, `_components/ProjectContextView/{ProjectContextView.tsx,index.ts,styles.ts,helpers.ts}`, `_components/AttachToMenu/{AttachToMenu.tsx,index.ts}` (all new) | Covers the not_cloned, empty, error (with retry), truncated, and too_large/unreadable-selected states, the footer with relative time, and the Refresh busy label. `AttachToMenu` is portalled and closes on Escape. Tests → test-writer. |
| S14 | DONE | client/src/vendor/ui/nav.ts (added the "Project Context" item to WORKSPACE after pulls, no gKey); client/messages/en/context.json (rewritten) | `en` is the only locale folder, so no other locale files exist. The old unused keys are removed. New keys cover the notices, footer, badges, editor strings, tab notes and "Serializes as". |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | `$ tsc --noEmit` (no errors, run after the last edit) |
| cd client && pnpm exec vitest related --run src/lib/reorder.ts src/components/project-context/{helpers,ContextDocsEditor,DocPreview} SkillsTab/helpers.ts src/lib/hooks/{context,keys}.ts ProjectContextView.tsx AttachToMenu.tsx src/vendor/ui/nav.ts | PASS | `Test Files 33 passed (33)` · `Tests 211 passed (211)` |

## Scope check
- Planned files not touched: none. The wave's glob `client/messages/*/context.json` resolved to `en` only.
- Touched but not in wave: none.
- Changed by other waves (expected, from `git status`): server/src/{adapters,db,modules,platform,vendor}/..., server/src/modules/context/, migration `0014_broken_scorpion.sql`, `client/src/vendor/shared/{adapters,contracts}`, reviewer-core/src/*, `RunTraceDrawer.test.tsx`. Docs and `.claude` changes were already there before this wave.

## Deviations / deviation requests
- None. No existing tests were edited.
- Design notes:
  - `ContextDocsEditor` takes extra props the plan didn't list: `repoId` (for Preview), `title`, `note` and `footer` (slots). Tabs pass the note text and, for S16, the "Serializes as" panel through them.
  - The editor owns the header strings: "X of Y attached" (agent) or "N attached" (skill), "≈ N tokens", and the over-budget warning. These come from the `context` namespace.
  - The row's checkbox label is the full path. This gives the accessible name `getByRole("checkbox", {name: path})` and replaces separate name and dir text.
  - "Used by N agents" on the page uses `doc.used_by` from the list.
- W7 note: S15 and S16 tabs should use `useAgentContext` / `useSkillContext`, the budget `settings.project_context_budget ?? 8000`, and `useActiveRepo().repoId`. `onSave` must return the mutation promise (`mutateAsync`).

## Handoff to test-writer
- S11: `client/src/lib/hooks/context.test.tsx` (no retry; PUT body ends with the appended path).
- S12: `helpers.test.ts`, `ContextDocsEditor.test.tsx`, `DocPreview.test.tsx`.
- S13: `ProjectContextView.test.tsx`.
- S14: app-shell nav test for "Project Context" with href `/repos/<id>/context`.
- Specific assertions per plan lines 438-447, 466-473 and 486.

## Blockers
- None.

## Notes for reviewers
- `DocPreview` renders repo text only through the `Markdown` primitive (no raw HTML).
- `AttachToMenu` uses `createPortal` into `document.body` with a fixed-position backdrop. Check this against the PR-list popover pattern.
- `useAttachToggle` uses `fetchQuery` with `staleTime: 0` to read fresh attachments, then PUTs the whole list.
- No cross-feature imports: `components/project-context` imports nothing from `app/**`.

## Insights recorded
- none
