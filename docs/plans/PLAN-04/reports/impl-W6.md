# Implementation Report: Multi-Agent Review (PLAN-04) · W6
**Status:** DONE

## Steps
| Step | Status | Files changed | Notes |
|------|--------|---------------|-------|
| S15 | DONE | `client/src/app/multi-agent/page.tsx`, `client/src/app/multi-agent/_components/ConfigureRunView/` (`ConfigureRunView.tsx`, `useConfigureRun.ts`, `helpers.ts`, `constants.ts`, `styles.ts`, `index.ts`, `_components/AgentEstimateCard/{AgentEstimateCard.tsx,index.ts}`) | All new files. Tests left to test-writer. |

Coverage by AC:
- AC-47: no PR → "Pick a pull request first", run button disabled.
- AC-48: `?pr=` preselects only if in the active repo's list.
- AC-49/50: PRs newest first (`opened_at`, then number), "#n · title", merged/closed markers, empty list → "No pull requests yet" + link to repo PR list.
- AC-51/52: agent cards with labelled kit `Checkbox`, estimate line or "No past runs — no estimate", `last_summary` plain text; enabled agents pre-checked.
- AC-53: "Select all".
- AC-54/55: pure `estimateLine(checked, cap)`: time = max(longest mean, sum ÷ cap), cost = sum of known means; `sample_size` 0 excluded and counted in "+ n without estimate"; "No estimate yet" if none.
- AC-56: <2 checked → disabled, "Pick at least 2 agents".
- AC-57: Run → `useStartMultiAgentRun` → `/multi-agent/<id>`.
- AC-45/46: 409 `multi_run_active` → message + "View it" link; other errors keep selection.
- AC-58: "View latest multi-agent review" link with relative time.
- AC-59: no agents → `runs.page.noAgents` EmptyState with "Go to Agents".
- AC-60: estimates error → cards stay, "Estimates unavailable" + Retry, run button usable.

`page.tsx` is a thin entry wrapping `ConfigureRunView` in `<Suspense>` (uses `useSearchParams`). `useConfigureRun` holds orchestration.

## Verification (evidence)
| Command | Result | Output tail |
|---------|--------|-------------|
| cd client && pnpm typecheck | PASS | no errors |
| vitest related ConfigureRunView.tsx helpers.ts | PASS (no tests to run) | No test files found, exit 0 |

## Scope check
- Planned files not touched: none. Touched but not in wave: none (all new files under `client/src/app/multi-agent/`, excluding `[multiRunId]/`).
- Changed by other waves (expected): W1, W2, W4 and untracked `server/src/modules/multi-agent/`.

## Deviations
- `relativeAgo` defined locally in `ConfigureRunView/helpers.ts` (existing `relativeTime` is in the `pulls` route helpers; importing would break C14).
- Merged/closed markers reuse existing `prReview` keys `list.status.merged|closed`; no new i18n keys, `messages/*` untouched.
- Checkbox label and visible estimate line both show the estimate (text appears twice); tests should query by role and name.

## Handoff to test-writer
- `ConfigureRunView.test.tsx` for AC-45–AC-60; `helpers.test.ts` for `estimateLine` (AC-54: 8.2/7.4/6.9/7.1 s, cap 4 → "≈ 8.2s", $0.20; 6×4 s, cap 4 → "≈ 6.0s"; AC-55), `sortPullsNewestFirst`, `resolveSelectedPr`, `relativeAgo`.

## Blockers
- None.

## Notes for reviewers
- `last_summary`, PR titles, error messages render as plain text; no `dangerouslySetInnerHTML`.
- PR picker is a native `<select>` with `<label htmlFor>`.
- Missing estimates for a checked agent count in "+ n without estimate" unless the estimates request itself failed.

## Insights recorded
- none
