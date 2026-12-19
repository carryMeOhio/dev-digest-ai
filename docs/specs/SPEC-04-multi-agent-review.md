# Spec: Multi-Agent Review | Spec ID: SPEC-04 | Status: implemented
Supersedes: none (first spec for this area; it puts the unused `multi_agent_runs` table and the unused multi-agent contracts in `server/src/vendor/shared/contracts/observability.ts:22-86` to use, and replaces the unspecced "one agent or all" `RunReviewDropdown` behaviour)
Module: cross-package · Packages touched: server, client, shared contracts (`server/src/vendor/shared` + `client/src/vendor/shared`); reviewer-core and mcp read-only · Designs: `feature-a-designs/1.png` (PR page "Pick agents to run"), `2.png` (Configure run, empty), `3.png` (Configure run, PR selected), `4.png` (Results, Columns), `5.png` (Results, Tabs + detail). These live in the session design folder supplied with the request · Reuses: review route and run executor with per-agent failure isolation (`server/src/modules/reviews/service.ts:103-138`, `run-executor.ts:135-162`), SSE replay buffer (`server/src/platform/sse.ts:21,62-66`), `RunTraceDrawer` + `LiveLogStream` (`client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.tsx:36-49`, `client/src/vendor/ui/LiveLogStream.tsx:20`), `FindingCard` + finding actions (`FindingCard.tsx:72-113`, `server/src/modules/reviews/routes.ts:153-160`), eval-case conversion (SPEC-03, `server/src/modules/eval/routes.ts:37`), positional overlap rule (`server/src/modules/eval/scoring.ts:11-18`). Lesson tags not confirmed.

> **User decisions.** The user approved every recommended default for Q-1 to Q-12 (2026-12-19). They are recorded struck through under *[NEEDS CLARIFICATION]* and referenced from the ACs.
>
> **Corrections to the request's REUSE claims.** Research found three of them false or partial, so this spec treats the following as BUILD:
> 1. Agents are run **one after another**, not in parallel: `for … await this.runOneAgent(…)` at `server/src/modules/reviews/run-executor.ts:135-162`.
> 2. `POST /pulls/:id/review` accepts only `{agentId}` or `{all:true}`, not a chosen set (`RunRequest`, `server/src/vendor/shared/contracts/platform.ts:380-383`; `service.ts:46-57`).
> 3. The existing match rule is only "same file + overlapping lines" (`eval/scoring.ts:11-18`). No "similarity of substance" rule exists anywhere.
>
> Also note that `agent_runs` has no column linking it to `multi_agent_runs` (`server/src/db/schema/runs.ts:8-33,43-52`).

## Problem & why
A reviewer who wants several perspectives on a PR today has two options: run every enabled agent, or run one agent at a time (`RunReviewDropdown.tsx:41-82`). There is no way to pick a subset. Even "all" runs the agents one after another, so four agents take the sum of their times (`run-executor.ts:135`). The results arrive as separate runs with nothing that compares them, so the reviewer can't see where one agent flagged a line that another ignored. Nothing tells the user what a run will cost or how long it will take before money is spent. The schema has had a `multi_agent_runs` table and the contracts have had `MultiAgentRun`/`Conflict` from the start, but nothing writes or reads them (`server/insights.md` "multi_agent_runs is declared but never written"). This feature turns that scaffolding into a parallel, comparable, priced multi-agent review.

## Goals / Non-goals
**Goals**
- G-1: Let the reviewer choose any set of agents for a PR, from the PR page or from a dedicated Configure run page.
- G-2: Before a run, show a time and cost estimate based on each agent's past runs.
- G-3: Run the chosen agents concurrently (with a cap), with per-agent failure isolation, grouped under one persisted multi-run.
- G-4: Compare results side by side (Columns) or per agent with full finding detail and triage actions (Tabs).
- G-5: Show, for each code location, how every agent in the multi-run judged it, including "did not flag", and highlight conflicts.
- G-6: Keep finding→agent attribution in stored data, as raw material for future per-agent statistics.

**Non-goals**
- NG-1: The Compose Review drawer, which curates findings before publishing. It is a separate feature and stays unchanged.
- NG-2: Backends for **Learn** and **Reply to author**. Learn is shown disabled as a hook for a future Memory feature, and Reply is hidden (Q-10).
- NG-3: The sidebar entries Memory, Agent Performance and CI Runs shown in the designs. Only "Multi-Agent Review" is added (Q-9).
- NG-4: A list or history page of past multi-runs. Only a "latest multi-run for this PR" link is in scope (Q-9).
- NG-5: Explaining why an agent did *not* flag a location (an extra LLM call). "did not flag" carries no reason (Q-5).
- NG-6: LLM- or embedding-based finding similarity. Matching is deterministic (Q-4).
- NG-7: Changes to `POST /pulls/:id/review`, its `RunRequest` contract, or the MCP `run_agent` tool that calls it (`mcp/src/tools/run-agent.ts:41`).
- NG-8: Per-agent statistics pages or the `/agents/:id/stats` route. Attribution is only stored (G-6).
- NG-9: Isolated worktrees per agent. All agents review the same once-loaded diff (`run-executor.ts:108-133`).
- NG-10: Anything in `ci/` or `agent-runner/`, which another worktree owns.
- NG-11: Seeded multi-run or `agent_runs` data. The seed stays unchanged, so e2e covers only navigation, the Configure run page and the PR-page picker.
- NG-12: Any change to the Run Trace drawer's content or behaviour. It is moved to a shared location as-is (AC-100). That excludes Escape-to-close (the kit `Drawer` has none, `client/src/vendor/ui/kit/Drawer.tsx:22,55`) and a per-finding list of grounding-rejected findings with reasons (today the drawer shows the grounding pass count only, `TraceBody.tsx:67-72`).

## User stories
- US-1: As a PR reviewer, I want to tick the agents I need straight from the PR page, so that I can start a multi-agent review without leaving the PR.
- US-2: As a PR reviewer, I want a Configure run page with a PR picker, agent cards and a time/cost estimate, so that I know what a run will cost before I start it.
- US-3: As a PR reviewer, I want the chosen agents to run in parallel under one multi-run, with one failure not stopping the others, so that I get every result in roughly the time of the slowest agent.
- US-4: As a PR reviewer, I want a Columns view with one live lane per agent and a link to each run's trace, so that I can watch progress and compare results at a glance.
- US-5: As a PR reviewer, I want a Tabs view with full finding detail and Accept / Dismiss / Turn into eval case, so that I can triage one agent's findings in depth.
- US-6: As a PR reviewer, I want to see, per code location, what every agent concluded (including "did not flag"), so that I can spot where agents disagree.
- US-7: As a PR reviewer, I want a sidebar entry, deep links and a link to the latest multi-run, so that I can get back to a multi-agent review after a reload or later.

## Acceptance criteria (EARS)

### Starting a multi-run (server)
- AC-1 [Event] (US-3): WHEN a client sends `POST /pulls/:id/multi-agent-run` with a valid `MultiAgentRunRequest` for a PR in its workspace, the API shall create one `multi_agent_runs` row plus one linked `agent_runs` row per selected agent, and respond with a `MultiAgentRun` whose columns follow the request order.
  Verify: it — `multi-agent.it.test.ts`: seeded PR #482 + 2 seeded agents, `MockLLMProvider` → 200; DB has 1 multi-run and 2 `agent_runs` linked to it; the body parses with `MultiAgentRun`; column order equals request order.
- AC-2 [Unwanted] (US-3): IF `agent_ids` is missing, has fewer than 2 or more than 10 entries, or contains duplicates, THEN the API shall respond 422 and create no rows.
  Verify: it — one request per case → 422; row counts unchanged.
- AC-3 [Unwanted] (US-3): IF the PR or any of the agent ids is not in the caller's workspace, THEN the API shall respond 404 and create no rows.
  Verify: it — unknown agent id → 404; unknown PR id → 404; no rows.
- AC-4 [Unwanted] (US-3): IF the PR already has a multi-run with any column `queued` or `running`, THEN the API shall respond 409 with code `multi_run_active` and the active multi-run id in `details`, and create no rows (Q-12).
  Verify: it — start a multi-run with a slow mock, start a second → 409 with the first id.
- AC-5 [Ubiquitous] (US-3): The API shall limit `POST /pulls/:id/multi-agent-run` to 10 requests per minute per client, matching the existing review trigger (`server/src/modules/reviews/routes.ts:30`).
  Verify: it — 11 requests within a minute → the 11th returns 429.
- AC-6 [Ubiquitous] (US-3): The API shall keep finding→agent attribution, so every finding produced in a multi-run can be traced through its review to one `agent_runs` row, that row's agent, and the multi-run.
  Verify: it — after a done multi-run, a join from finding → review → agent run → multi-run returns the expected agent id for every finding.
- AC-7 [Ubiquitous] (US-3): The API shall keep `POST /pulls/:id/review` unchanged in request, response and side effects, so that route never creates a multi-run (NG-7).
  Verify: it — existing review-route tests pass; after `{all:true}`, `multi_agent_runs` is empty.

### Execution (server)
- AC-8 [Ubiquitous] (US-3): The review run shall execute the agents of one multi-run concurrently, with at most the configured concurrency cap of agent reviews in progress at a time (Q-1).
  Verify: unit — executor with a mock LLM that waits 200 ms and records in-flight count; 6 agents, cap 4 → peak in-flight = 4, and wall time < 6 × 200 ms.
- AC-9 [Optional] (US-3): WHERE `MULTI_AGENT_CONCURRENCY` is set to an integer from 1 to 8, the API shall use that value as the concurrency cap (unset means 4).
  Verify: unit — config parsing: unset → 4; `2` → 2.
- AC-10 [Unwanted] (US-3): IF `MULTI_AGENT_CONCURRENCY` is set to a value that is not an integer from 1 to 8, THEN the API shall use 4 and log one warning naming the variable.
  Verify: unit — `0`, `9`, `abc` → cap 4 and one warning.
- AC-11 [State] (US-4): WHILE an agent run of a multi-run waits for a free concurrency slot, the API shall report that column's status as `queued`.
  Verify: unit — cap 1, 2 agents, slow mock → the second column reads `queued` until the first finishes, then `running`.
- AC-12 [Unwanted] (US-3): IF one agent's run fails or is cancelled, THEN the review run shall let the other agents of the same multi-run run to completion (REUSE of `run-executor.ts:153-161`).
  Verify: unit — the mock throws for agent B → A and C end `done`, B ends `failed` with its error text.
- AC-13 [Unwanted] (US-3): IF the shared PR diff cannot be loaded, THEN the review run shall mark every column of the multi-run `failed` with the same error message (REUSE of `run-executor.ts:84-117`).
  Verify: unit — the git/GitHub mock rejects the diff load → all columns `failed`, all with the same message.
- AC-14 [Optional] (US-3): WHERE `REPO_INTEL_ENABLED` is on and the repo is indexed, each agent run of a multi-run shall receive the same repo-map context a single run receives.
  Verify: unit — repo-intel mock returns a map → the prompt captured for every agent contains it; flag off → none contains it.
- AC-15 [Ubiquitous] (US-3): The API shall derive the multi-run status from its columns: `running` while any column is `queued` or `running`; `done` when all are `done`; `cancelled` when all are `cancelled`; `partial` when at least one is `done` and at least one is `failed` or `cancelled`; otherwise `failed` (Q-12).
  Verify: unit — table test of the status rule over all column-status combinations.
- AC-16 [Event] (US-3): WHEN the server boots, the API shall mark every `agent_runs` row left `queued` or `running` by a previous process as `failed`.
  Verify: it — insert one `queued` and one `running` row, call `buildApp()` → both are `failed`; the multi-run status becomes `failed`.
- AC-17 [Event] (US-4): WHEN a client cancels a `queued` or `running` column through `POST /runs/:id/cancel`, the API shall mark that column `cancelled` and leave the other columns running.
  Verify: unit — cancel the queued column under cap 1 → it never starts; the running column completes `done`.

### Reading a multi-run (server)
- AC-18 [Event] (US-4): WHEN a client requests `GET /multi-agent-runs/:id`, the API shall return the `MultiAgentRun` with: PR id, number and title; start time; status; wall-clock duration; total cost; and one column per linked run. Each column carries agent id and name, provider, model, status, verdict, score, summary, duration, cost, error and findings. The response also carries the finding groups.
  Verify: it — after a done multi-run, the body parses and its columns match the `agent_runs` rows.
- AC-19 [Unwanted] (US-4): IF the id is not a multi-run in the caller's workspace, THEN the API shall respond 404.
  Verify: it — a random UUID → 404.
- AC-20 [Event] (US-7): WHEN a client requests `GET /pulls/:id/multi-agent`, the API shall return the most recent multi-run of that PR, or `null` when the PR has none.
  Verify: it — no runs → `null`; two multi-runs → the newer id.
- AC-21 [Ubiquitous] (US-4): The API shall report the total cost of a multi-run as the sum of `cost_usd` over its `done` columns, and as `null` if any `done` column has a null cost.
  Verify: unit — `[0.02, 0.03]` → 0.05; `[0.02, null]` → null; failed columns are ignored.
- AC-22 [Ubiquitous] (US-4): The API shall report the wall-clock duration as the time from the multi-run's creation to the end of its last finished column, and as `null` while the multi-run is `running`.
  Verify: unit — fixture timestamps → expected ms; a running fixture → null.
- AC-23 [Unwanted] (US-4): IF a linked agent run has been deleted, THEN the API shall omit it from the columns and the groups.
  Verify: it — `DELETE /runs/:id` on one column → `GET` returns the remaining columns only.
- AC-24 [Unwanted] (US-4): IF a column's agent has been deleted, THEN the API shall label that column "Deleted agent".
  Verify: it — delete the agent (`agent_id` set null) → the column `agent_name` is "Deleted agent".

### Estimates (server)
- AC-25 [Event] (US-2): WHEN a client requests `GET /pulls/:id/agent-estimates`, the API shall return the concurrency cap and one `AgentRunEstimate` per workspace agent. Each estimate has the mean duration of that agent's last 5 `done` local runs across all PRs (CI runs, `source='ci'`, are excluded), the mean cost, the sample size, and the summary of the agent's latest review on this PR (Q-8).
  Verify: it — insert 7 done runs for one agent with known durations → the mean covers only the latest 5; the sample size is 5.
- AC-26 [Unwanted] (US-2): IF an agent has no `done` runs, THEN the API shall return sample size 0 and null mean duration and mean cost for it.
  Verify: it — seeded agents (no `agent_runs` in the seed) → sample 0, nulls.
- AC-27 [Ubiquitous] (US-2): The API shall compute the mean cost only over sampled runs with a non-null cost, giving null when no sampled run has a cost.
  Verify: unit — costs `[0.04, null, 0.06]` → 0.05; `[null, null]` → null.
- AC-28 [Unwanted] (US-2): IF the agent has no review on this PR, THEN the API shall return a null last summary for it.
  Verify: it — agent without reviews on PR #482 → `last_summary: null`.

### Finding groups (server)
- AC-29 [Ubiquitous] (US-6): The API shall treat two findings from different columns of one multi-run as matching only when they cite the same file, their inclusive line ranges overlap, and they either share a category or their titles have a token Jaccard similarity ≥ 0.5. Title tokens are lowercased alphanumeric words of at least 3 characters (Q-4).
  Verify: unit — pairs: same file + overlap + same category → match; overlap + different category + similar titles ("Retry-After header omitted on 429" / "429 omits Retry-After header") → match; same title, no overlap → no match; different file → no match.
- AC-30 [Ubiquitous] (US-6): The API shall build groups transitively, so a finding that matches findings in two groups merges those groups into one.
  Verify: unit — A~B and B~C with A≁C → one group {A, B, C}.
- AC-31 [Ubiquitous] (US-6): The API shall give each group one take per column of the multi-run, and no takes for agents outside it. A `done` column's take is the highest severity among that agent's findings in the group (with their finding ids), or `did_not_flag` when the agent has none there.
  Verify: unit — 3 columns, a group flagged by one agent → 3 takes, two `did_not_flag`; no take for an agent that wasn't selected.
- AC-32 [Unwanted] (US-6): IF a column is not `done`, THEN the API shall give it a take carrying the column status (`queued`, `running`, `failed` or `cancelled`) instead of a verdict.
  Verify: unit — a failed column → take status `failed`, with no severity.
- AC-33 [Ubiquitous] (US-6): The API shall mark a group as a conflict when at least one `done` column did not flag it or the severities of the flagging columns differ, counting only `done` columns (Q-6).
  Verify: unit — all done columns flag WARNING → not a conflict; WARNING vs SUGGESTION → conflict; one `did_not_flag` → conflict; flagged by all done columns while another failed → not a conflict.
- AC-34 [Ubiquitous] (US-6): The API shall label each group with its file, the lowest start line in the group, and the title of its highest-severity finding (ties go to the earliest column in request order).
  Verify: unit — a fixture gives the expected labels.
- AC-102 [Ubiquitous] (US-6): The API shall order finding groups by file and then by start line.
  Verify: unit — a fixture with groups in two files gives file order, then line order.
- AC-35 [Ubiquitous] (US-6): The API shall compute groups from persisted findings on every read, and include accepted and dismissed findings together with their triage state (Q-7).
  Verify: unit — the same findings give equal groups across two calls; a dismissed finding appears with `dismissed` state.

### PR page picker (client)
- AC-36 [Event] (US-1): WHEN the reviewer opens Run Review on the PR page, the PR page shall show a "Pick agents to run" list. The list has a checkbox per workspace agent, with enabled agents pre-checked, disabled agents labelled "disabled", and each agent's mean-duration hint ("~6s"), or "—" with no history (Q-11).
  Verify: unit — `RunReviewDropdown.test.tsx` (or its successor): 3 agents (2 enabled) → 2 checked; the disabled one is labelled; a sample-0 agent shows "—".
- AC-37 [Event] (US-1): WHEN the reviewer selects Clear, the PR page picker shall uncheck every agent.
  Verify: unit — click Clear → 0 checked; the run button is disabled.
- AC-38 [State] (US-1): WHILE no agent is checked, the PR page picker shall disable its run button.
  Verify: unit — 0 checked → the button is disabled.
- AC-39 [Event] (US-1): WHEN exactly one agent is checked and the reviewer starts the run, the PR page shall start a single run through `POST /pulls/:id/review` with that agent's id (Q-3).
  Verify: unit — fetch mock records one call to `/pulls/:id/review` with `{agentId}` and none to the multi-run route.
- AC-40 [Event] (US-1): WHEN two or more agents are checked and the reviewer selects "Run multi-agent review (N)", the PR page shall start a multi-run through `POST /pulls/:id/multi-agent-run` and show a link to `/multi-agent/<id>`.
  Verify: unit — fetch mock returns a `MultiAgentRun` → link href `/multi-agent/<id>`; the button label shows the checked count.
- AC-41 [State] (US-1): WHILE a run started from the picker is in progress, the PR page shall show each agent's live status in its existing run-status area (REUSE of `RunStatus` + `LiveLogStream`).
  Verify: unit — after start, the run-status component receives every returned run id.
- AC-42 [Event] (US-1): WHEN the reviewer selects "Configure agents…", the PR page shall navigate to `/multi-agent?pr=<prId>`.
  Verify: unit — router mock is called with `/multi-agent?pr=<prId>`.
- AC-43 [Unwanted] (US-1): IF the workspace has no agents, THEN the PR page picker shall show "No agents yet — create one", linking to `/agents`, instead of the list.
  Verify: unit — empty agents → the link is present, no checkboxes.
- AC-44 [State] (US-1): WHILE the PR is merged or closed, the PR page picker shall show the existing merged warning above the list and still allow runs.
  Verify: unit — `warnMerged` → warning text present; the run button is enabled with 2 checked.
- AC-45 [Unwanted] (US-1): IF starting a multi-run returns 409 `multi_run_active`, THEN the PR page picker and the Configure run page shall show "A multi-agent review is already running for this PR" with a link to the active multi-run.
  Verify: unit — in both components, a 409 mock → the message and a link to the id from `details`.
- AC-46 [Unwanted] (US-1): IF starting a run fails for any other reason (422, 404, 429, network), THEN the PR page picker and the Configure run page shall show the API error message and keep the current selection.
  Verify: unit — a 429 mock → the error text is shown and the checked boxes are unchanged.

### Configure run page (client)
- AC-47 [Event] (US-2): WHEN the reviewer opens `/multi-agent` without a `pr` parameter, the Configure run page shall show step 1 with the PR picker and step 2 with a "Pick a pull request first" placeholder, with the run button disabled.
  Verify: unit — renders the placeholder; the button is disabled. e2e — new flow: sidebar → Multi-Agent Review → placeholder visible.
- AC-48 [Event] (US-2): WHEN the reviewer opens `/multi-agent?pr=<id>` for a PR of the active repo, the Configure run page shall preselect that PR.
  Verify: unit — search param set → the picker shows "#482 · title"; the agent cards render.
- AC-49 [Ubiquitous] (US-2): The Configure run page PR picker shall list the active repo's imported PRs, newest first, as "#number · title", with merged and closed PRs marked.
  Verify: unit — a pulls-hook mock with open and merged PRs → order and markers.
- AC-50 [Unwanted] (US-2): IF the active repo has no imported PRs, THEN the Configure run page shall show "No pull requests yet" with a link to the PR list.
  Verify: unit — empty list → message and link.
- AC-51 [Event] (US-2): WHEN a PR is selected, the Configure run page shall show one card per agent. Each card has a checkbox, the name, the estimate "{mean duration} · {mean cost}" and the agent's last summary on this PR, and enabled agents are pre-checked.
  Verify: unit — estimate mock → "8.2s · $0.06" and the summary text; disabled agents unchecked. e2e — select PR #482 → seeded agent cards visible.
- AC-52 [Unwanted] (US-2): IF an agent has no past runs, THEN its card shall show "No past runs — no estimate" in place of the estimate, and no summary line when the last summary is null.
  Verify: unit — sample 0 + null summary → text present, no summary node. e2e — seeded agents show "No past runs" (seed has no `agent_runs`).
- AC-53 [Event] (US-2): WHEN the reviewer selects "Select all", the Configure run page shall check every agent card.
  Verify: unit — click → all checked; the button count equals the agent count.
- AC-54 [Ubiquitous] (US-2): The Configure run page shall show next to the run button the line "≈ {time} · {cost} · parallel fan-out". The time is the larger of the biggest checked mean duration and (sum of checked mean durations ÷ concurrency cap). The cost is the sum of checked mean costs.
  Verify: unit — durations 8.2/7.4/6.9/7.1 s, cap 4 → "≈ 8.2s"; costs 0.06+0.05+0.04+0.05 → "$0.20"; 6 agents of 4 s, cap 4 → "≈ 6.0s".
- AC-55 [Unwanted] (US-2): IF some checked agents have no estimate, THEN the Configure run page shall compute the line over the agents that have one and append "+ {n} without estimate", or show "No estimate yet" when none has one.
  Verify: unit — one agent at sample 0 → suffix "+ 1 without estimate"; all at 0 → "No estimate yet".
- AC-56 [State] (US-2): WHILE fewer than two agents are checked, the Configure run page shall disable the run button and show "Pick at least 2 agents".
  Verify: unit — 1 checked → disabled with the hint.
- AC-57 [Event] (US-2): WHEN the reviewer selects "Run multi-agent review (N)", the Configure run page shall start the multi-run and navigate to `/multi-agent/<id>`.
  Verify: unit — fetch mock → router push `/multi-agent/<id>`.
- AC-58 [Event] (US-7): WHEN the selected PR has an earlier multi-run, the Configure run page shall show a "View latest multi-agent review" link with its relative start time.
  Verify: unit — `GET /pulls/:id/multi-agent` mock returns a run → link to it; `null` → no link.
- AC-59 [Unwanted] (US-2): IF the workspace has no agents, THEN the Configure run page shall show the "Enable agents to run reviews" empty state with a "Go to Agents" action (existing strings `runs.page.noAgents`).
  Verify: unit — empty agents → empty state.
- AC-60 [Unwanted] (US-2): IF the estimate request fails, THEN the Configure run page shall show the agent cards without estimates, show a retry action, and keep the run button usable.
  Verify: unit — rejected estimate mock → cards render; retry present; button enabled with 2 checked.

### Results page — header and Columns (client)
- AC-61 [Event] (US-4): WHEN `/multi-agent/<id>` opens, the results page shall show in Columns mode: a "Configure run" link, the title "Multi-Agent Review", "{N} selected agents · parallel", the PR number and title, and the line "{N} agents · parallel fan-out · {duration} total · {cost}".
  Verify: unit — `MultiAgentRun` fixture → header texts; the Columns view is active; no "worktrees" text.
- AC-62 [Event] (US-4): WHEN the reviewer switches between Columns and Tabs, the results page shall show the chosen mode and store it in the `view` URL parameter.
  Verify: unit — click Tabs → `?view=tabs`; loading with `?view=tabs` opens Tabs.
- AC-63 [Ubiquitous] (US-4): In Columns mode the results page shall show one column per agent in request order. Each column header has the agent name, status, score (only when `done`), duration and cost. The body lists findings ordered by severity (critical, warning, suggestion) and then file and line, each with title and `file:line`. The footer has "View trace" and the finding count.
  Verify: unit — a fixture with 4 columns → order, header values and finding order.
- AC-64 [State] (US-4): WHILE a column is `queued`, the results page shall show "Queued" in that column and no findings.
  Verify: unit — a queued column fixture → "Queued".
- AC-65 [State] (US-4): WHILE a column is `running`, the results page shall show "Running", the elapsed time updated every second, and the latest live log message for that run.
  Verify: unit — `useRunEvents` mock emits an event → its message shows; fake timers advance the elapsed time.
- AC-66 [Unwanted] (US-4): IF a column is `failed`, THEN the results page shall show "Failed" and the run's error message as plain text in that column.
  Verify: unit — failed fixture → "Failed" + error text.
- AC-67 [Unwanted] (US-4): IF a column is `cancelled`, THEN the results page shall show "Cancelled" in that column.
  Verify: unit — cancelled fixture → "Cancelled".
- AC-68 [Event] (US-4): WHEN a column finishes `done` with zero findings, the results page shall show its score and "No findings".
  Verify: unit — done, empty findings → score and "No findings".
- AC-69 [Event] (US-4): WHEN the SSE stream of any column reports completion, the results page shall refetch the multi-run.
  Verify: unit — the done event from the `useRunEvents` mock → the multi-run query is invalidated once.
- AC-70 [Event] (US-4): WHEN the reviewer selects "View trace" on a column in Columns mode, the results page shall open the Run Trace side drawer used by the PR page Agent runs tab (`RunTraceDrawer`, not a new drawer) for that column's run, and set the `trace` URL parameter to its run id. See AC-90 to AC-101 for the drawer's behaviour.
  Verify: unit — click "View trace" in column 2 → the drawer renders with column 2's `runId`, that agent's name, that column's findings, and `running` true exactly when the column is `queued` or `running`; URL has `?trace=<runId>`.
- AC-71 [Event] (US-4): WHEN the reviewer selects Cancel on a `queued` or `running` column, the results page shall call `POST /runs/:id/cancel` for that run.
  Verify: unit — fetch mock records the cancel call for that run id only.
- AC-72 [Event] (US-4): WHEN the reviewer selects a finding in Columns mode, the results page shall switch to Tabs on that agent with that finding expanded and focused.
  Verify: unit — click a finding → `?view=tabs`, the agent tab is selected, the finding card is expanded and has focus.
- AC-73 [Ubiquitous] (US-4): The results page shall format every cost with the existing cost rule: null or 0 shows "—", otherwise 3 significant figures (`client/insights.md` RunCostBadge entry, `client/src/lib/format.ts:7`).
  Verify: unit — a null-cost column and a null total → "—".

### Results page — Tabs and actions (client)
- AC-74 [Event] (US-5): WHEN Tabs mode is shown, the results page shall show one tab per agent labelled with its name and its score (or its status when not `done`), with the first tab selected.
  Verify: unit — fixture → 4 tabs; a running column's tab shows "Running".
- AC-75 [Ubiquitous] (US-5): The selected tab shall show an agent summary card (score, summary, "View trace", duration, cost) above that agent's findings, each as an expandable finding card with severity, category, `file:line`, confidence, rationale and suggested fix (REUSE of `FindingCard`).
  Verify: unit — expand a finding → confidence, rationale and suggested fix are visible.
- AC-76 [Event] (US-5): WHEN the reviewer selects Accept or Dismiss on a finding, the results page shall call the existing `POST /findings/:id/accept` or `/dismiss` route and show the new triage state everywhere the finding appears on the page.
  Verify: unit — accept mock → the card shows "Accepted" and the group take for that finding shows the accepted state.
- AC-77 [Event] (US-5): WHEN a finding action succeeds, the results page shall invalidate the PR list and PR review queries so other pages show current counts (`client/insights.md`: invalidate the `["pulls"]` prefix).
  Verify: unit — spy on the query client → the `["pulls"]` prefix and the PR reviews key are invalidated.
- AC-78 [Event] (US-5): WHEN the reviewer selects "Turn into eval case" on a finding, the results page shall run the existing SPEC-03 conversion (`POST /findings/:id/eval-case`, `EvalCaseAction`).
  Verify: unit — the existing `EvalCaseAction` renders for an accepted finding and posts to the eval-case route.
- AC-79 [Ubiquitous] (US-5): The results page shall offer exactly three enabled finding actions (Accept, Dismiss, Turn into eval case) plus a disabled Learn action with the tooltip "Coming soon", and no "Reply to author" (Q-10).
  Verify: unit — the Learn button has `aria-disabled` and a tooltip; no "Reply to author" text.

### Where agents disagree (client)
- AC-80 [Ubiquitous] (US-6): In both modes, the results page shall show a "Where agents disagree" section listing the finding groups. Each group has a header with `file:line` and the title, and one cell per column of the multi-run with the agent name and either the severity plus finding title, "did not flag", or the column status.
  Verify: unit — fixture with a group of 3 takes → 3 cells with "SUGGESTION", "did not flag" and "Failed"; no cell for an agent outside the multi-run.
- AC-81 [Event] (US-6): WHEN the reviewer turns on "Show only conflicts", the results page shall show only groups marked as conflicts. The toggle is off by default.
  Verify: unit — 3 groups (2 conflicts) → 3 shown by default, 2 after toggling.
- AC-82 [Unwanted] (US-6): IF "Show only conflicts" is on and no group is a conflict, THEN the results page shall show "Agents agree on every flagged location".
  Verify: unit — no-conflict fixture + toggle → the message.
- AC-83 [Unwanted] (US-6): IF the multi-run has no finding groups, THEN the results page shall show "No findings to compare" in the section.
  Verify: unit — empty groups → the message.
- AC-84 [State] (US-6): WHILE any column is `queued` or `running`, the results page shall show "Waiting for {n} agent(s) — groups update as they finish" above the groups.
  Verify: unit — 1 running column → "Waiting for 1 agent(s)".

### Navigation and page states (client)
- AC-85 [Ubiquitous] (US-7): The sidebar shall show a GLOBAL section with a "Multi-Agent Review" item linking to `/multi-agent`, marked active on every `/multi-agent` path (REUSE of `activeKeyFor`, `client/src/components/app-shell/helpers.ts:28`).
  Verify: unit — nav render → item present with href `/multi-agent`. e2e — new flow clicks it and lands on Configure run.
- AC-86 [Event] (US-7): WHEN `/multi-agent/<id>` is reloaded while the multi-run is running, the results page shall restore every column's status from the server and resume live statuses for running columns.
  Verify: unit — fixture with a running column → `useRunEvents` is subscribed with that run id on mount.
- AC-87 [State] (US-4): WHILE the multi-run is loading, the results page shall show placeholder columns.
  Verify: unit — pending query → skeleton columns.
- AC-88 [Unwanted] (US-7): IF `GET /multi-agent-runs/:id` returns 404, THEN the results page shall show "Multi-agent review not found" with a link to Configure run.
  Verify: unit — 404 mock → the message and link.
- AC-89 [Unwanted] (US-4): IF `GET /multi-agent-runs/:id` fails with another error, THEN the results page shall show an error state with a retry action and no automatic retries.
  Verify: unit — 500 mock → retry button; the query uses `retry: false`.

### Run Trace drawer on the results page (client; added on user request)
The user requires every "View trace" on the results page, in both modes, to open the **existing** per-agent trace drawer from the PR page Agent runs tab, with all of its contents. A new drawer must not be built. The drawer today has a Trace tab (Configuration, Stats, Findings, Prompt assembly, Tool calls, Raw output), a Live log tab streaming over SSE into `LiveLogStream`, and a "Copy raw output" footer action (`RunTraceDrawer.tsx:1-5,45-59,81-84`; `_components/TraceBody/TraceBody.tsx:31-167`). It is mounted by the PR page through `?trace=<runId>` (`PrDetailView.tsx:54,162-167`).

- AC-90 [Event] (US-5): WHEN the reviewer selects "View trace" on the agent summary card in Tabs mode, the results page shall open the same Run Trace drawer for that agent's run and set the `trace` URL parameter to its run id.
  Verify: unit — Tabs mode, select "View trace" on the Security tab → the drawer renders with the Security run id; `?trace=<runId>`.
- AC-91 [State] (US-4): WHILE the drawer's run is `queued` or `running`, the Run Trace drawer shall open on the Live log tab and stream that run's events into the live log, replaying buffered events first and then live ones (REUSE of `useRunEvents` + `LiveLogStream`, `server/src/platform/sse.ts:62-66`).
  Verify: unit — running column, `useRunEvents` mock emits 2 events → the Live log tab is selected and shows both lines in order.
- AC-92 [Event] (US-4): WHEN the drawer's run finishes while the drawer is open, the Run Trace drawer shall load the persisted trace and make the Trace tab show the Configuration, Stats (duration, tokens, cost, grounding pass count), Findings, Prompt assembly, Tool calls and Raw output sections.
  Verify: unit — the event mock emits done, `useRunTrace` mock resolves → switching to Trace shows all six section titles.
- AC-93 [Event] (US-4): WHEN the drawer is opened for a run that is already `done`, `failed` or `cancelled`, the Run Trace drawer shall open on the Trace tab with the persisted trace sections and keep the Live log tab available with the persisted log.
  Verify: unit — done column → the Trace tab is selected and sections render; the Live log tab shows the persisted log lines.
- AC-94 [Event] (US-4): WHEN the reviewer selects "Copy raw output" in the drawer, the Run Trace drawer shall copy the run's raw model output to the clipboard and briefly show "Copied" (REUSE; the action stays disabled until the trace has raw output).
  Verify: unit — clipboard mock receives `raw_output`; the button reads "Copied"; with no trace loaded the button is disabled.
- AC-95 [Event] (US-4): WHEN the reviewer selects the drawer's Close button or its backdrop, the results page shall close the drawer and remove the `trace` URL parameter.
  Verify: unit — click Close → drawer absent, no `trace` param; same for a backdrop click.
- AC-96 [Ubiquitous] (US-4): The results page shall show at most one Run Trace drawer at a time.
  Verify: unit — open the trace for column 1, then select "View trace" for column 3 → exactly one dialog is in the document, showing column 3's run.
- AC-97 [Event] (US-4): WHEN the reviewer selects "View trace" for another agent while the drawer is open, the results page shall show that agent's run in the drawer in place of the previous one.
  Verify: unit — as AC-96; the drawer title shows the second agent's name and the `trace` param holds its run id.
- AC-98 [Event] (US-7): WHEN the results page is opened with `trace=<runId>` for a run of this multi-run, the results page shall open the Run Trace drawer for that run.
  Verify: unit — load with `?trace=<column-2 runId>` → the drawer is open for column 2.
- AC-99 [Unwanted] (US-7): IF the `trace` URL parameter names a run that is not part of this multi-run, THEN the results page shall not open a drawer.
  Verify: unit — `?trace=<foreign id>` → no dialog rendered.
- AC-100 [Ubiquitous] (US-4): The Run Trace drawer shall live in a shared client location used by both the PR page and the results page, with unchanged props, tabs, sections and behaviour (`client/insights.md`: a route must not import another route's private `_components`).
  Verify: unit — the existing `RunTraceDrawer.test.tsx` and `TraceBody` tests pass with only their import paths changed; no file under `client/src/app/multi-agent/**` imports from `client/src/app/repos/**/_components/**` (import-path test or grep in the test suite).
- AC-101 [Event] (US-4): WHEN the reviewer selects a run's trace on the PR page Agent runs tab after the move, the PR page shall open the same drawer through its `trace` URL parameter as before.
  Verify: unit — existing `PrDetailView` tests that open the trace pass unchanged; e2e — flow `04-pr-findings` still passes.

## Edge cases
- EC-1: The existing in-flight logic recognises only `status='running'`. That covers the active-runs read (`server/src/modules/reviews/repository/run.repo.ts:28`), cancel (`:119-120`) and the boot reaper (`:127-133`). A new `queued` status would be invisible to all three → AC-11, AC-16, AC-17, AC-4 (source: code `run.repo.ts:28,120,131`).
- EC-2: A `done` agent run has no `run_traces` row for a moment → AC-70 (the drawer loads the trace only after the SSE completion event); server tests must poll for the trace row (source: insights: server/insights.md#A `done` agent_run does not yet have a run_traces row).
- EC-3: Shared pre-work (diff, intent) is logged into every column's live log, so a failing optional step would show as an error in every column → AC-13; intent failure stays an info line (source: insights: server/insights.md#RunLogger.step fan-out; `run-executor.ts:120-133`).
- EC-4: A column with null cost makes the total unknown and must not under-report → AC-21, AC-73 (source: insights: server/insights.md PR-list cost aggregation).
- EC-5: Each agent in a multi-run still writes its own review, so the PR-list score (latest review per agent, then MIN) keeps working unchanged → AC-7 (source: insights: server/insights.md "aggregate per agent first, then MIN").
- EC-6: A finding is accepted or dismissed on the results page while the PR list is cached → AC-77 (source: insights: client/insights.md `["pulls"]` invalidation).
- EC-7: `RunTraceDrawer` and `FindingCard` live in the PR route's private `_components`, and a route must not import another route's private components → AC-100 (reuse from a shared location, see Module interactions; source: insights: client/insights.md RunCostBadge entry).
- EC-8: The server restarts during a multi-run. The in-memory SSE replay buffer is lost (`server/src/platform/sse.ts:21`) → AC-16, AC-86.
- EC-9: The user deletes one column's run from the PR run history → AC-23.
- EC-10: An agent is deleted after the multi-run → AC-24.
- EC-11: The PR is deleted → the multi-run is removed with it (FK `on delete cascade`, `server/src/db/schema/runs.ts:48-50`); AC-19 then answers 404.
- EC-12: Two findings from the **same** agent fall into one group → AC-31 (the take uses the highest severity and lists every finding id).
- EC-13: A chain of near-matches merges into a wide group → AC-30, AC-34 (the label uses the lowest line).
- EC-14: A selected agent's provider has no API key → its run fails at the LLM call and the column shows the error → AC-12, AC-66.
- EC-15: A selected agent is disabled → it can still be run when explicitly checked (as today, `RunReviewDropdown.tsx:51-53`) → AC-36.
- EC-16: The concurrency cap is lower than the number of selected agents → AC-11, AC-54.
- EC-17: A second tab or double click starts the same multi-run twice → AC-4, AC-45.
- EC-18: Rate limit is hit → AC-5, AC-46.
- EC-19: The user opens `/multi-agent?pr=<id>` for a PR of another repo or a bad id → AC-47 (the picker stays empty) and AC-48 (only PRs of the active repo are preselected).
- EC-20: The diff is larger than an agent's token budget, the LLM times out, or structured output is invalid → existing per-run failure, isolated → AC-12, AC-66.
- EC-21: All of an agent's findings are dropped by the grounding gate → the column is `done` with zero findings → AC-68.
- EC-22: The repo is not indexed or `REPO_INTEL_ENABLED` is off → runs fall back to diff-only as single runs do → AC-14.
- EC-23: Very long finding lists or titles in a column → AC-63 (each column scrolls on its own; titles wrap); long error messages → AC-66 (shown as text).
- EC-24: Postgres or Docker is down → the start request fails with a server error → AC-46; the results page shows an error → AC-89.
- EC-25: Seeded data has reviews but no `agent_runs` (`server/src/db/seed.ts:298`), so every e2e estimate shows "No past runs" → AC-52, NG-11.
- EC-26: The drawer is open on a running agent when it finishes, and the trace row is written just after the run turns `done` → AC-92 (load after the SSE completion event, which fires after the save; source: insights: server/insights.md#A `done` agent_run does not yet have a run_traces row).
- EC-27: The reviewer presses Escape in the drawer → nothing happens, because the kit `Drawer` has no Escape handling; Close and backdrop work → AC-95, NG-12 (source: code `client/src/vendor/ui/kit/Drawer.tsx:22,55`).
- EC-28: The reviewer opens a trace, then switches between Columns and Tabs → the `trace` parameter is kept, so the same drawer stays open → AC-96, AC-98.
- EC-29: Moving the drawer could break the PR page import or its colocated tests → AC-100, AC-101 (source: code `PrDetailView.tsx:22,162-167`; insights: client/insights.md RunCostBadge entry).

## Non-functional
- NFR-1 [performance — parallelism]: With 4 agents, cap 4 and a mock LLM taking 300 ms per review, the multi-run shall finish in ≤ 600 ms wall time (≤ 2 × one agent), versus ≥ 1200 ms sequentially.
  Verify: unit — executor timing test with fake LLM delays; assert wall time ≤ 600 ms.
- NFR-2 [performance — reads]: `GET /multi-agent-runs/:id` shall respond in ≤ 300 ms p95 for 10 columns × 50 findings, and grouping alone shall take ≤ 50 ms for 500 findings on a developer laptop.
  Verify: unit — grouping benchmark over a 500-finding fixture (soft assertion, logged); it — timed request (soft, logged).
- NFR-3 [performance — estimates]: `GET /pulls/:id/agent-estimates` shall respond in ≤ 200 ms p95 for 20 agents with 1000 `agent_runs` rows.
  Verify: it — timed request over inserted rows (soft, logged).
- NFR-4 [responsiveness]: The results page shall show a column's new status ≤ 2 s after the SSE event that changes it.
  Verify: unit — mock event then refetch; assert the status text within the test's 2 s fake-timer window.
- NFR-5 [LLM token cost]: A multi-run shall make exactly one review LLM pass per selected agent. Estimates and grouping shall make zero LLM calls.
  Verify: unit — `MockLLMProvider` call count equals the agent count; estimate and group code paths leave it unchanged.
- NFR-6 [security — OWASP A01 Broken Access Control]: Every new route shall resolve the caller's workspace and answer 404 for PRs, agents and multi-runs outside it.
  Verify: it — ids from a second workspace → 404 on every new route.
- NFR-7 [security — OWASP A06 Insecure Design]: Fan-out shall be bounded: at most 10 agents per request (AC-2), 10 start requests per minute (AC-5), at most 8 reviews in progress per multi-run (AC-9), and one active multi-run per PR (AC-4).
  Verify: it — the AC-2/AC-4/AC-5 tests; unit — the AC-9/AC-10 tests.
- NFR-8 [security — OWASP A05 Injection]: LLM-written text (finding titles, rationale, suggested fixes, summaries) and run error messages shall render as plain text or through the existing sanitising Markdown component, never as raw HTML, and shall never be fed into another prompt.
  Verify: unit — a fixture title `<img src=x onerror=alert(1)>` renders as literal text in Columns, Tabs and groups.
- NFR-9 [a11y — WCAG 2.2 AA]: All of the following shall hold:
  - every agent checkbox has an accessible name (agent name plus estimate);
  - the Columns/Tabs switch exposes its selected state;
  - agent tabs follow the tablist pattern with arrow-key navigation;
  - "Show only conflicts" is a named switch with state;
  - column status changes, not every log line, are announced through a polite live region;
  - severity, "did not flag" and column status use text and icons, not colour alone;
  - focus moves to the expanded finding when jumping from Columns (AC-72);
  - each "View trace" control is named with its agent ("View trace — Security"), and when the drawer closes, focus returns to the control that opened it;
  - score-ring and progress animations stop under `prefers-reduced-motion`.
  Verify: unit — queries by role/name for checkboxes, switch, tabs, live region and "View trace — <agent>" buttons; `aria-pressed`/`aria-selected` asserted; after Close, `document.activeElement` is the opening button; the reduced-motion media mock disables the animation class.
- NFR-10 [observability]: The API shall log one line when a multi-run starts and one when it finishes, with multi-run id, PR id, agent count, final status, wall time and total cost, and with no diff text, prompt text or secrets.
  Verify: unit — a logger spy records both lines with those fields only.
- NFR-11 [consistency]: Severity badges, score ring, finding cards and cost display shall reuse the existing components and cost rule, so they look the same as on the PR page.
  Verify: unit — the results page renders the existing severity badge and `FindingCard`, and the AC-73 cost format.
- NFR-12 [contract parity]: New and changed contracts shall be byte-identical in `server/src/vendor/shared` and `client/src/vendor/shared`.
  Verify: unit — the existing shared-contract parity test (SPEC-03 AC-74) passes.

## Inputs (provenance)
| Input | Source tag | Notes |
|-------|-----------|-------|
| selected PR | [user: Configure run PR picker / PR page] | `?pr=` or the PR page context |
| selected agents and order | [user: picker checkboxes] | 2–10 ids, validated (AC-2) |
| view mode, conflicts toggle | [user: results page] | URL `view` param; local toggle |
| agent list, enabled flag, provider, model | [deterministic: `agents` table] | |
| PR list of the active repo | [deterministic: `pull_requests` via existing pulls hooks] | |
| per-agent mean duration and cost | [deterministic: last 5 `done` `agent_runs` rows] | cost may be null (AC-27) |
| last summary on this PR | [llm: that agent's previous review] | untrusted |
| concurrency cap | [deterministic: `MULTI_AGENT_CONCURRENCY` env, default 4] | AppConfig |
| live run events | [reused: SSE RunBus replay buffer, `server/src/platform/sse.ts`] | in memory |
| per-run trace | [reused: `run_traces` + `RunTraceDrawer`] | |
| findings, verdict, score, summary | [llm: each selected agent] → [reused: reviewer-core grounding gate] | untrusted; grounded |
| finding groups, conflict flag | [deterministic: grouping rule AC-29–AC-35] | no LLM |
| run error messages | [deterministic: executor / provider errors] | may contain provider text |
| triage actions | [user: Accept / Dismiss / Turn into eval case] | existing routes |

## Untrusted inputs
- Finding titles, rationale, suggested fixes, summaries and last summaries are written by an LLM that read PR content, so they may carry injected instructions or markup. They are treated as data: produced under `INJECTION_GUARD` and the grounding gate (`reviewer-core/src/prompt.ts`), rendered as text or sanitised Markdown, and never fed back into a prompt. Grouping compares them only as tokens (AC-29, AC-35, NFR-5, NFR-8).
- Run error messages may contain provider or GitHub response text → rendered as plain text (AC-66, NFR-8).
- `agent_ids` and route ids come from the client → validated by `MultiAgentRunRequest` (Zod, 422) and scoped to the workspace (AC-2, AC-3, NFR-6).
- `pr` URL parameter → used only to preselect a PR of the active repo (AC-48, EC-19).

## Module interactions
| Module | Interaction | Contract / surface | Change? |
|--------|-------------|--------------------|---------|
| server (DB) | link agent runs to a multi-run; `queued` run status | `agent_runs.multi_agent_run_id` (nullable FK to `multi_agent_runs`, on delete set null) + migration; `multi_agent_runs` (`server/src/db/schema/runs.ts:43-52`) | changed (new column), table first written |
| server (reviews module) | concurrent capped execution; `queued` status; reaper and cancel cover `queued` | run executor (`run-executor.ts:67-163`), `run.repo.ts:28,119-133` | changed (BUILD) |
| server (multi-agent routes) | start, read, latest-for-PR, estimates | `POST /pulls/:id/multi-agent-run`, `GET /multi-agent-runs/:id`, `GET /pulls/:id/multi-agent`, `GET /pulls/:id/agent-estimates` | new |
| server (existing review route) | unchanged; MCP `run_agent` keeps using it | `POST /pulls/:id/review`, `RunRequest` | read-only (NG-7) |
| server (finding actions, eval) | reused from the results page | `POST /findings/:id/accept|dismiss`, `POST /findings/:id/eval-case` | read-only |
| server (SSE, trace) | live statuses and trace per column | `GET /runs/:id/events`, `GET /runs/:id/trace`, `POST /runs/:id/cancel` | read-only |
| server (config) | concurrency cap | `MULTI_AGENT_CONCURRENCY` in `AppConfig` | new |
| shared contracts (`@devdigest/shared`) | request, response, groups, estimates | new `MultiAgentRunRequest`, `AgentRunEstimate`; changed `MultiAgentRun` (status, PR title, error per column, groups), `AgentColumn` (status adds `queued`, `cancelled`; `error`), `Conflict`/`ConflictTake` reshaped into groups with line range, conflict flag, finding ids, `did_not_flag` and column status (`observability.ts:22-86`) | new / changed; both copies; consumers: server, client (mcp does not alias `@devdigest/shared`) |
| reviewer-core | review pass, grounding, `INJECTION_GUARD` per agent | `reviewPullRequest()` | read-only |
| client (PR page) | picker replaces "one or all" dropdown; link to results | `RunReviewDropdown` (`.../RunReviewDropdown/RunReviewDropdown.tsx`), `PrDetailHeader`, `RunStatus` | changed |
| client (new route) | Configure run and results pages | `/multi-agent`, `/multi-agent/[multiRunId]`; new hooks for the four routes; `messages/en/runs.json` `page.*` (copy "fan-out via p-queue" replaced with "parallel fan-out") | new |
| client (shared components) | Run Trace drawer (with `TraceBody` and its sections), finding card and eval-case action reused outside the PR route | `RunTraceDrawer`, `FindingCard`, `EvalCaseAction` moved to a shared location with no behaviour change; the PR page imports them from there (AC-100, AC-101, EC-7) | changed (placement only) |
| client (PR page) | keeps opening the drawer via `?trace=` after the move | `PrDetailView` (`PrDetailView.tsx:22,54,162-167`) | changed (import path only) |
| client (shell) | GLOBAL section with "Multi-Agent Review" | `client/src/vendor/ui/nav.ts:21-40`; active key already mapped (`helpers.ts:28`); label in `messages/en/shell.json:26` | changed |
| e2e | sidebar item → Configure run placeholder → select PR #482 → seeded agent cards with "No past runs"; PR page picker shows checkboxes | new flow against the hermetic seed (no run started; e2e has no LLM) | new flow |
| mcp | none | — | none (NG-7) |

## Traceability
| US | AC / NFR | EC | Verify (level) | Design ref | Build / Reuse (evidence) |
|----|----------|----|----------------|------------|--------------------------|
| US-1 | AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, NFR-9 | EC-15, EC-17, EC-18 | unit, e2e | 1.png: Run Review → Pick agents to run | BUILD picker (replaces `RunReviewDropdown.tsx:41-82`); REUSE single-run route (`routes.ts:28-45`) and live status (`RunStatus.tsx:38`) |
| US-2 | AC-47, AC-48, AC-49, AC-50, AC-51, AC-52, AC-53, AC-54, AC-55, AC-56, AC-57, AC-59, AC-60, AC-25, AC-26, AC-27, AC-28, NFR-3, NFR-9 | EC-16, EC-19, EC-25 | unit, it, e2e | 2.png: empty Configure run; 3.png: agent cards + estimate | BUILD page and estimates (no estimate exists); data from `agent_runs.duration_ms/cost_usd` (`runs.ts:18,22`) and `reviews.summary` (`reviews.ts:23`) |
| US-3 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15, AC-16, NFR-1, NFR-5, NFR-6, NFR-7, NFR-10, NFR-12 | EC-1, EC-3, EC-5, EC-8, EC-14, EC-20, EC-22 | it, unit | 4.png: "parallel" header | BUILD concurrency (today sequential, `run-executor.ts:135`), multi-run service, routes, link column; REUSE failure isolation (`run-executor.ts:153-161`), diff pre-work (`:84-117`) |
| US-4 | AC-11, AC-17, AC-18, AC-19, AC-21, AC-22, AC-23, AC-24, AC-61, AC-62, AC-63, AC-64, AC-65, AC-66, AC-67, AC-68, AC-69, AC-70, AC-71, AC-72, AC-73, AC-87, AC-89, AC-91, AC-92, AC-93, AC-94, AC-95, AC-96, AC-97, AC-100, AC-101, NFR-2, NFR-4, NFR-8, NFR-11 | EC-2, EC-4, EC-9, EC-10, EC-11, EC-21, EC-23, EC-24, EC-26, EC-27, EC-28, EC-29 | unit, it, e2e | 4.png: columns, View trace; 5.png: View trace | BUILD Columns view and one-drawer `?trace=` state; REUSE SSE replay (`sse.ts:62-66`), `RunTraceDrawer` moved as-is (`RunTraceDrawer.tsx:36-84`, `TraceBody.tsx:31-167`, mounted at `PrDetailView.tsx:162-167`), kit `Drawer` close (`client/src/vendor/ui/kit/Drawer.tsx:22,55`), cancel (`routes.ts:115-119`), cost rule (`format.ts:7`) |
| US-5 | AC-74, AC-75, AC-76, AC-77, AC-78, AC-79, AC-90, NFR-9, NFR-11 | EC-6, EC-7 | unit | 5.png: tabs + finding detail, View trace | BUILD Tabs view; REUSE `FindingCard` (`FindingCard.tsx:72-113`), accept/dismiss (`routes.ts:153-160`), eval case (`eval/routes.ts:37`), `RunTraceDrawer` |
| US-6 | AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-35, AC-102, AC-80, AC-81, AC-82, AC-83, AC-84, NFR-2, NFR-5, NFR-8 | EC-12, EC-13 | unit | 4.png / 5.png: Where agents disagree | BUILD grouping (only positional overlap exists, `eval/scoring.ts:11-18`; no substance rule); contracts reshaped from `observability.ts:51-72` |
| US-7 | AC-20, AC-58, AC-85, AC-86, AC-88, AC-98, AC-99 | EC-8, EC-19 | unit, it, e2e | 2.png–5.png: sidebar, breadcrumbs | BUILD sidebar item (absent from `nav.ts:21-40`), routes; REUSE active key (`helpers.ts:28`) |

## Design review
| # | Screen / element | Finding | Kind | Decision |
|---|------------------|---------|------|----------|
| D-1 | 1.png: agent list | Unclear whether disabled agents are listed and pre-checked | interaction | Accepted → AC-36 (all agents, enabled pre-checked) |
| D-2 | 1.png: run button | No state for 0 or 1 checked | missing state | Accepted → AC-38, AC-39 |
| D-3 | 1.png: "Configure agents…" | Today it opens `/agents` | interaction | Accepted → AC-42 (opens `/multi-agent?pr=`) |
| D-4 | 1.png: after start | No pointer to the results page | missing state | Accepted → AC-40, AC-41 |
| D-5 | 2.png: run button | Enabled "(4)" while no PR is selected | edge case | Accepted → AC-47, AC-56 |
| D-6 | 2.png: PR picker | No empty state for a repo without PRs | missing state | Accepted → AC-50 |
| D-7 | 3.png: cards | No state for an agent without past runs, null cost or no summary | missing state | Accepted → AC-52, AC-27, AC-55 |
| D-8 | 3.png: estimate line | Total rule and history window undefined | edge case | Accepted → AC-25, AC-54 |
| D-9 | 3.png / 2.png | No state for zero agents or failing estimates | missing state | Accepted → AC-59, AC-60 |
| D-10 | 4.png: columns | Only finished states drawn; queued, running, failed, cancelled and 0 findings missing | missing state | Accepted → AC-64, AC-65, AC-66, AC-67, AC-68 |
| D-11 | 4.png: columns | No cancel control | interaction | Accepted → AC-71 |
| D-12 | 4.png: header "fan-out via worktrees" | Copy is inaccurate; agents share one diff, no worktrees | consistency | Accepted → AC-61 ("parallel fan-out"), NG-9 |
| D-13 | 4.png / 5.png: disagree block | Lists "Architecture", which was not in the multi-run | consistency | Accepted → AC-31, AC-80 (only agents in the multi-run appear) |
| D-14 | 4.png / 5.png: "did not flag" | Shows a reason ("Not a security concern") that agents never produce | edge case | Accepted → AC-31, AC-80 ("did not flag" without reason); NG-5 |
| D-15 | 4.png: "Show only conflicts" | Conflict rule and empty results undefined | edge case | Accepted → AC-33, AC-81, AC-82, AC-83 |
| D-16 | 4.png: disagree block while running | Groups shown as final while agents still run | missing state | Accepted → AC-84, AC-32 |
| D-17 | 5.png: Learn / Reply to author | No backend for either | interaction | Accepted → AC-79; backends rejected as out of scope (NG-2) |
| D-18 | 4.png → 5.png | Clicking a column finding should open its detail, saving a mode switch and search | UX improvement | Accepted → AC-72 |
| D-19 | 2.png / 3.png | Link to the latest multi-run of the selected PR, so past results stay reachable without a history page | UX improvement | Accepted → AC-58; history page rejected (NG-4) |
| D-20 | 3.png | Pre-check enabled agents so the common case is one click | UX improvement | Accepted → AC-51 |
| D-21 | all results screens | Reload, deep link and not-found behaviour undefined | missing state | Accepted → AC-62, AC-86, AC-88, AC-89, AC-87 |
| D-22 | 1.png–5.png: sidebar | Shows Memory, Agent Performance and CI Runs, which don't exist | consistency | Rejected: out of scope (NG-3); only "Multi-Agent Review" added → AC-85 |
| D-23 | 3.png checkboxes, 4.png/5.png switch, tabs, live lanes, severity colours | Accessible names, selected state, live announcements, colour-only cues, motion | a11y | Accepted → NFR-9 |
| D-24 | all screens | Severity colours, score ring, finding card and cost must match the PR page | consistency | Accepted → NFR-11, AC-73 |
| D-25 | 1.png: merged PR | Existing merged warning must remain | consistency | Accepted → AC-44 |
| D-26 | 4.png column footer, 5.png summary card: "View trace" | Must open the existing per-agent trace drawer (live log while running; trace sections and copy raw output after), not a new one; one drawer at a time (user requirement) | interaction | Accepted → AC-70, AC-90 to AC-101 |
| D-27 | Trace drawer | Escape does not close it; no list of grounding-rejected findings with reasons | a11y / missing state | Rejected: drawer is moved without behaviour change (NG-12); Close button and backdrop stay keyboard/pointer reachable (AC-95) |

## [NEEDS CLARIFICATION]
None. The user approved every recommended default (2026-12-19). The questions are kept struck through so references stay valid:
- ~~Q-1~~ resolved: a) real concurrency with a configurable cap, default 4 → AC-8, AC-9, AC-10, NFR-1.
- ~~Q-2~~ resolved: a) new `POST /pulls/:id/multi-agent-run {agent_ids[]}` returning `MultiAgentRun`; the single-agent route is unchanged → AC-1, AC-7, NG-7.
- ~~Q-3~~ resolved: b) a multi-run needs at least 2 agents; one checked agent in the PR picker uses the existing single-run path → AC-2, AC-39, AC-56.
- ~~Q-4~~ resolved: a) deterministic match: same file + overlapping lines + same category or title-token similarity ≥ 0.5 → AC-29, NG-6.
- ~~Q-5~~ resolved: a) "did not flag" carries no reason → AC-31, AC-80, NG-5.
- ~~Q-6~~ resolved: a) conflict = a done agent did not flag, or severities differ; only multi-run agents appear; failed columns show "failed" → AC-32, AC-33.
- ~~Q-7~~ resolved: groups are computed on read, not stored → AC-35.
- ~~Q-8~~ resolved: a) estimate = mean of the agent's last 5 done runs across all PRs; no history → "no estimate", partial total; last summary = latest review on this PR → AC-25 to AC-28, AC-52, AC-54, AC-55.
- ~~Q-9~~ resolved: `/multi-agent` (Configure run, `?pr=`) and `/multi-agent/:multiRunId` (results, deep-linkable); only the Multi-Agent Review sidebar item; no history list, but a latest-run link → AC-47, AC-48, AC-58, AC-85, NG-3, NG-4.
- ~~Q-10~~ resolved: a) Learn shown disabled with "Coming soon"; Reply hidden → AC-79, NG-2.
- ~~Q-11~~ resolved: the PR picker lists all agents with enabled ones pre-checked, has Clear, "Run multi-agent review (N)" (disabled at 0) and "Configure agents…" → `/multi-agent?pr=`; inline live status kept plus a results link → AC-36 to AC-42.
- ~~Q-12~~ resolved: per-column cancel through the existing route; 409 for a second active multi-run on the same PR; multi-run status derived from columns → AC-4, AC-15, AC-17, AC-71.

## Verification
Status set to `implemented` on 2026-12-19 after the final plan-verifier run (`docs/plans/PLAN-04/reports/final-with-tests.md`, VERIFIED_WITH_GAPS). The user accepted the gaps below in chat.

**Verified by** (feature-level map; ACs per test file are in each file's `// Covers:` block and in `docs/plans/PLAN-04/reports/tests.md`):

| Area | ACs / NFRs | Tests |
|------|-----------|-------|
| Contracts, config, helpers, grouping | AC-2, AC-9, AC-10, AC-15, AC-21, AC-22, AC-26, AC-27, AC-29–AC-35, AC-102, EC-12, NFR-2 (soft benchmark), NFR-12 | `server/test/multi-agent-{contracts,config,helpers,grouping}.test.ts`, `server/test/shared-parity.test.ts` |
| Capped executor, service logs | AC-8, AC-11–AC-14, AC-17, NFR-1, NFR-5, NFR-10 | `server/test/multi-agent-executor.test.ts`, `server/test/multi-agent-service.test.ts` |
| Routes, DB, boot reaper, isolation | AC-1–AC-7, AC-16, AC-18–AC-20, AC-23–AC-26, AC-28, NFR-3, NFR-6, REC9 regression | `server/test/multi-agent.it.test.ts` (Docker) |
| Picker, nav, RunHistory | AC-36–AC-40, AC-42–AC-46, AC-85, queued row, NFR-9 (names) | `RunReviewDropdown.test.tsx`, `client/src/vendor/ui/nav.test.ts`, `RunHistory.test.tsx` |
| Configure run | AC-45–AC-60 | `ConfigureRunView.test.tsx`, `ConfigureRunView/helpers.test.ts` |
| Results page | AC-61–AC-76, AC-78–AC-90, AC-95–AC-99, NFR-4, NFR-8, NFR-9, NFR-11, EC-28 | `MultiAgentResultsView.test.tsx`, `MultiAgentResultsView/helpers.test.ts` |
| Hooks, import boundary | AC-100, `multiRunActiveId` | `client/src/lib/hooks/multi-agent.test.tsx`, `client/src/app/multi-agent/import-boundary.test.ts` |

**Known coverage gaps (accepted):**
- NFR-2: the timed `GET` (10 × 50 findings) is not written; only the soft grouping benchmark exists.
- AC-41: live status on the PR page after a multi start is not asserted (`RunStatus` / `LiveLogStream`).
- AC-77: no hook-level test that a finding action invalidates `["pulls"]` and the multi-run key.
- AC-91–AC-94: drawer internals are mocked in the results test; no multi-run-specific assertion.
- NFR-9: reduced-motion behaviour is implemented but untested.
- AC-101 and e2e flow `13-multi-agent.flow.json`: not run (`./scripts/e2e.sh`); the flow's `<select>` option-label matching is unverified.
