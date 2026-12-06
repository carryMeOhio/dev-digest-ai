# Implementation Report: Project Context · W7
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S15 | DONE | client/src/app/agents/[id]/_components/AgentEditor/{constants.ts,AgentEditor.tsx}; _components/ContextTab/{ContextTab.tsx,index.ts,styles.ts} (new); client/messages/en/agents.json | The Context tab comes after Skills. It uses `useActiveRepo`, `useContextDocs`, `useAgentContext`, `useSettings` (budget falls back to `DEFAULT_PROJECT_CONTEXT_BUDGET`) and `useSetAgentContext().mutateAsync`. With no repo or a `not_cloned` list it shows a notice and sends no PUT (AC-32). The agent note (AC-31) goes in through the editor's `note` slot. The inherited group, budget warning and totals come from the shared editor. The ContextTab tests go to test-writer. |
| S16 | DONE | client/src/app/skills/[id]/_components/SkillDetailView/{constants.ts,SkillDetailView.tsx}; _components/ContextTab/{ContextTab.tsx,index.ts,styles.ts} (new); client/messages/en/skills.json | `SkillTab` now includes `"context"`, placed after Config, and `toTab("context")` resolves to it. It uses `variant="skill"`, `inherited=[]`, the title and note from `context.json`, and a "Serializes as" footer showing `## Project context` plus the paths, one per line. The skill-only total and the budget warning (AC-36, AC-58) come from the editor. Tests go to test-writer. |
| S17 | DONE | client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/{SettingsModels.tsx,styles.ts}; client/messages/en/settings.json | A number input with the accessible name "Project-context token budget". It shows `settings.project_context_budget ?? 8000` and saves on blur or Enter through `useUpdateSettings`. It validates for an integer from 1 to 200000 before sending, and shows an inline `role=alert` error on a 422 or on invalid input. The help text covers the per-file repeat in map-reduce runs. Tests go to test-writer. |
| S18 | DONE | .../RunTraceDrawer/_components/PromptBlock/PromptBlock.tsx; .../TraceBody/TraceBody.tsx; client/messages/en/runs.json | The `PromptBlock` expand control is now a `<button type="button" aria-expanded>`. It wraps the dot, label, badge and expand text. Copy and fullscreen are sibling buttons, so the `stopPropagation` calls were removed. It stays collapsed by default. `trace.prompt.specs` is now "Project context — attached specs (untrusted)". The specs block gets the badge "N docs · ≈ T tokens" (`trace.context.meta`) from the included `context_docs`. The "Specs read" row renders from `context_docs`: "path · agent", "path · via skill X" or "path · skipped (reason)". An empty or absent list shows "none". New keys: `trace.config.{viaSkill,agent,skipped}` and `trace.context.meta`. Tests go to test-writer. |

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | `$ tsc --noEmit` (no errors) |
| cd client && pnpm exec vitest related --run <all changed source files> | PASS | `Test Files 3 passed (3)` · `Tests 12 passed (12)` (RunTraceDrawer, AgentEditor and SkillDetailView tests) |
| python json.load on agents, skills, settings and runs en JSON | PASS | all four parse |

## Scope check
- Planned files not touched: none. `client/messages/*` resolved to `en` only.
- Touched but not in wave: none. `PromptBlock` only has its own inline styles. `RunTraceDrawer/styles.ts` was not changed, so `promptHead` keeps `cursor: pointer`.
- Changed by other waves (expected): W1 to W6 files (server, reviewer-core, vendored shared, W6 client files). The `git status` entries for docs and .claude were already there.

## Deviations / deviation requests
- No existing tests were edited.
- `ContextDocsEditor` is a W6 component. S15 and S16 use its `note`, `title` and `footer` slots.
- The "Specs read" row now ignores the legacy `specs_read` strings and uses only `context_docs`, as the plan says (AC-52, AC-53). Old traces that had `specs_read` but no `context_docs` show "none".
- A `settings.json` copy that mentions `contextBudgetRejected` is generic ("The server rejected this value."), because the 422 detail is not parsed.

## Handoff to test-writer
- S15: `AgentEditor/_components/ContextTab/ContextTab.test.tsx`. Tab order is Config, Skills, Context. Cover ordering (AC-20), inherited and deduplicated docs (AC-27), the budget warning (AC-28), the note (AC-31) and the not_cloned notice with no PUT (AC-32).
- S16: `SkillDetailView/_components/ContextTab/ContextTab.test.tsx`. Cover the editor cases against the skill route (AC-34), "Serializes as" (AC-35), a total with no token request (AC-36) and the budget warning (AC-58).
- S17: `SettingsModels.test.tsx`. An absent key shows 8000 (AC-59). Saving 4000 sends `{ project_context_budget: 4000 }` (AC-60).
- S18: `TraceBody.test.tsx`. Cover the exact label and the meta "2 docs · ≈ 317 tokens" with the block collapsed by default (AC-49). Expand toggles `aria-expanded` (AC-50, NFR-8). Clipboard receives the text (AC-51). Specs-read rows per the AC-52 fixture. An old trace without `context_docs` shows "none" (AC-53).

## Blockers
- None.

## Notes for reviewers
- The `PromptBlock` header was restructured: the toggle button wraps the label and the actions are siblings, which avoids nested interactive elements.
- `SettingsModels` keeps a local string state for the budget input. It resyncs from the stored value through a `useEffect`.
- `ContextTab` (agent and skill) renders only repo text via `ContextDocsEditor`, and `DocPreview` goes through the `Markdown` primitive.
- The two `ContextTab` files are similar by design. The agent and skill routes can't be shared without a cross-feature import (C14).

## Insights recorded
- none
