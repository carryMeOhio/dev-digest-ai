# Spec: User Evals | Spec ID: SPEC-03 | Status: approved
Supersedes: none (repurposes the unused `eval_cases` / `eval_runs` tables and the unused eval contracts in `@devdigest/shared`; no earlier spec covers them)
Module: cross-package · Packages touched: server, client, shared contracts (`server/src/vendor/shared` + `client/src/vendor/shared`); reviewer-core read-only · Designs: `images/1.png` (FindingCard actions), `images/2.png` (Eval Dashboard), `images/3.png` (per-agent eval page), `images/4.png` (Compare runs modal), `images/5.png` (Agents → Evals tab), `images/6.png` (Eval case editor) — session image dir supplied with the request · Reuses: reviewer-core review + grounding gate (`reviewer-core/src/review/run.ts:126`, `reviewer-core/src/grounding.ts:52`), run cost rule (server insights "PR-list cost aggregation"), agent versions; lesson tags not confirmed (feature branch `l06_user_evals`)

> The request referenced `specs/eval-pipeline.md`. That file does not exist in the repo, so this spec is based on the request text and the six screenshots. The repo's other "evals" (`.claude/skill-evals/`, `.github/workflows/evals.yml`) measure Claude Code skills. They are a separate concept and are not affected (NG-8).

## Problem & why
Users change an agent's system prompt, model or linked skills and cannot tell whether reviews got better or worse. Today the only feedback is to re-run the agent on live PRs and judge findings by eye. That is slow and noisy, and it can't be repeated, because `pr_files` is replaced on every PR refresh. Users already label findings by accepting or dismissing them (`server/src/db/schema/reviews.ts:45`, `:46`), but those labels are never reused. The schema already has `eval_cases` / `eval_runs` (`server/src/db/schema/eval.ts:7`, `:22`) and eval contracts (`server/src/vendor/shared/contracts/eval-ci.ts:20`–`:89`, `contracts/knowledge.ts:49`–`:84`), but nothing reads or writes them. `eval_runs` is per case and records no model, prompt version or dataset version. That means two configurations cannot be compared today.

## Goals / Non-goals
**Goals**
- G-1: Turn an accepted or dismissed finding into a reusable eval case whose input (the diff) is frozen when the case is created.
- G-2: Run an agent's current configuration on a fixed snapshot of its confirmed cases and score the run deterministically, with no LLM calls during scoring.
- G-3: Report recall, precision, citation accuracy, the number of invalid citations, cases passed/total, cost and duration for every run and every case.
- G-4: Keep a run history and compare any two completed runs: metric deltas plus config differences.
- G-5: Record for every run the provider, model, agent version, prompt version, dataset version and cost.
- G-6: Provide a workspace Eval Dashboard that shows every agent's latest results and the most recent runs.
- G-7: Prove that the pipeline works with no model: a model-free verification command, a sensitivity test, and byte-identical shared contracts.

**Non-goals**
- NG-1: A "Promote vN" action in the Compare modal (`images/4.png`). The Compare modal is read-only (Q-4 answer). Users roll back a config in the agent editor.
- NG-2: The "Learn" and "Reply to author" buttons on FindingCard (`images/1.png`). They belong to other features.
- NG-3: Skill-owned eval cases (`owner_kind = 'skill'`). The column stays, but API and UI handle only `owner_kind = 'agent'`.
- NG-4: The "Run all agents" button on the Eval Dashboard (`images/2.png`). Out of scope (Q-5 answer); runs are started per agent.
- NG-10: Repo map, project context and PR intent in eval runs. Eval prompts use only the frozen diff, the snapshot system prompt and the snapshot enabled skills, so results are reproducible (Q-3 answer).
- NG-11: Seeded eval data. The seed stays unchanged, so e2e covers only the sidebar item, the empty dashboard and the FindingCard button (Q-9 answer).
- NG-5: LLM-as-judge or semantic matching. Matching is positional only: same file and overlapping lines. Severity, category and title in an expectation are informational and are not matched.
- NG-6: Cancelling a running eval run. Deferred; a run ends as `completed` or `failed`.
- NG-7: MCP tools, CI/GitHub execution of evals, and posting results to GitHub.
- NG-8: Changes to the Claude Code skill-eval harness (`.claude/skill-evals/`, `evals.yml`).
- NG-9: Line-level validation that an expectation sits inside a diff hunk. Only the file is validated (AC-20); see EC-39.

## User stories
- US-1: As an agent author, I want to turn an accepted or dismissed finding into an eval case, so that my real triage decisions become a regression set.
- US-2: As an agent author, I want to view, create, edit, confirm and delete eval cases and their expectations, so that the set says exactly what the agent must and must not flag.
- US-3: As an agent author, I want to run an agent on a fixed snapshot of its cases, so that results don't move while I edit cases or config.
- US-4: As an agent author, I want recall, precision, citation accuracy and the number of invalid citations per run and per case, so that I know what a change did.
- US-5: As an agent author, I want to see run history and compare two runs, so that I can choose between two configurations.
- US-6: As an agent author, I want each run to show its model, prompt version, dataset version and cost, so that I know exactly what was measured and what it cost.
- US-7: As a workspace user, I want an Eval Dashboard of all agents and recent runs, so that I can spot regressions without opening each agent.
- US-8: As a maintainer, I want the eval pipeline to be verifiable with no model and with contract parity enforced, so that CI can guard it at zero cost.

## Acceptance criteria (EARS)

### US-1: Finding → eval case
- AC-1 [Event] (US-1): WHEN a client calls `POST /findings/:id/eval-case` for an accepted finding in its workspace, the API shall create a `confirmed` eval case of kind `must_find`, owned by the agent of the finding's review, with one expectation copied from the finding (`file`, `start_line`, `end_line`, `severity`, `category`, `title`), and return it as an `EvalCase` with 201.
  Verify: it — seeded PR finding set accepted → 201; the row in `eval_cases` has `expectation_kind = must_find`, `status = confirmed`, `source_finding_id` = the finding id, and the expectation equals the finding's location.
- AC-2 [Event] (US-1): WHEN a client calls `POST /findings/:id/eval-case` for a dismissed finding, the API shall create a `draft` eval case of kind `must_not_flag` with the same expectation fields.
  Verify: it — dismissed finding → 201, `status = draft`, `expectation_kind = must_not_flag`.
- AC-3 [Ubiquitous] (US-1): The API shall store in every finding-derived case, at creation time, the PR's unified diff rebuilt from the database, the PR's head SHA, and PR meta (repo full name, PR number, title), without calling GitHub or reading the clone.
  Verify: it — create a case, replace the PR's `pr_files`, re-read the case → `input_diff` and `input_meta.head_sha` are unchanged; `MockGitHubClient` and `MockGitClient` record zero calls.
- AC-4 [Unwanted] (US-1): IF the finding is neither accepted nor dismissed, THEN the API shall respond 409 `finding_not_triaged` and create no case.
  Verify: unit — service with a repository mock returning an untriaged finding → `AppError` 409, insert not called.
- AC-5 [Unwanted] (US-1): IF the finding does not exist in the caller's workspace, THEN the API shall respond 404 and create no case.
  Verify: it — a finding id from another workspace → 404; `eval_cases` count unchanged.
- AC-6 [Unwanted] (US-1): IF an eval case already exists for the same source finding and agent, THEN the API shall respond 409 `eval_case_exists` with the existing case id and create no second case.
  Verify: it — convert twice → second call 409; body carries the first case id; one row.
- AC-7 [Unwanted] (US-1): IF the finding's review has no agent (agent deleted or `agent_id` null), THEN the API shall respond 409 `agent_missing` and create no case.
  Verify: unit — review context mock with `agentId: null` → 409.
- AC-8 [Unwanted] (US-1): IF the PR's stored diff is empty or no longer contains the finding's file, THEN the API shall respond 409 `diff_unavailable` and create no case.
  Verify: unit — diff mock without the finding's file → 409; it — PR with no `pr_files` → 409.
- AC-9 [Event] (US-1): WHEN the conversion succeeds, the FindingCard shall show inline text ("Saved as eval case", or "Saved as draft: confirm it in the agent's Evals tab" for a dismissed finding) with a link to that agent's Evals tab, without opening a modal.
  Verify: unit — FindingCard test with a mocked mutation → each text appears; the link href targets the agent's Evals tab; no `role="dialog"` is present.
- AC-10 [State] (US-1): WHILE the finding is neither accepted nor dismissed, the FindingCard shall render "Turn into eval case" as disabled, with the visible hint "Accept or dismiss first".
  Verify: unit — untriaged finding → button `disabled`, hint text visible; e2e — flow on seeded PR #482 asserts the button is present (read-only, no click).
- AC-11 [Unwanted] (US-1): IF the API answers 409 `eval_case_exists`, THEN the FindingCard shall show "Already an eval case" with a link to the existing case.
  Verify: unit — mutation mock rejects with 409 + id → text and link rendered.

### US-2: View, create, edit, confirm and delete cases
- AC-12 [Event] (US-2): WHEN the Evals tab of the agent editor opens, the agent editor shall list the agent's eval cases, each showing name, kind, state (`passed` / `failed` / `never run` / `draft`), "expected N findings, got M" from the latest result, and the first expectation's `severity · category`, or `empty []` when there are no expectations.
  Verify: unit — EvalsTab test with a hook mock containing one case of each state → four state labels, `empty []` badge, "expected 1 finding, got 0".
- AC-13 [Event] (US-2): WHEN the user opens a case, the case editor shall show the name, a kind selector (`must_find` / `must_not_flag`), input tabs (Diff, Files = paths parsed from the diff, PR meta = repo, PR number, title, head SHA), the expected-output JSON, and a last-result banner (passed / failed / error / never run / draft).
  Verify: unit — EvalCaseEditor test renders each tab's content and each banner variant from fixtures.
- AC-14 [Event] (US-2): WHEN the user saves valid edits, the API `PUT /eval-cases/:id` shall persist them and increase the case `version` by exactly 1.
  Verify: it — PUT twice → `version` goes 1 → 2 → 3; `updated_at` advances.
- AC-15 [Unwanted] (US-2): IF the submitted case fails `EvalCaseInput` validation (expectations not an array, missing `file`/`start_line`, `start_line` < 1, `end_line` < `start_line`, unknown `kind`, `severity` or `category`, or bounds from NFR-6), THEN the API shall respond 422 and persist nothing.
  Verify: unit — route inject with each invalid shape → 422; repository `update` not called.
- AC-16 [Unwanted] (US-2): IF the expected-output editor content is not valid JSON or fails the expectation schema, THEN the case editor shall disable Save while showing the first validation error in place of the "valid JSON" badge.
  Verify: unit — type `[{"file":1}]` → Save `disabled`, error text visible; type a valid array → "valid JSON" badge.
- AC-17 [Event] (US-2): WHEN the user confirms a draft case, the API `POST /eval-cases/:id/confirm` shall set its status to `confirmed`.
  Verify: it — draft → confirm → `status = confirmed`; it is included in the next run's snapshot.
- AC-18 [Event] (US-2): WHEN the user submits "New eval case", the API `POST /agents/:id/eval-cases` shall create a `confirmed` case with the given name, kind, input diff and expectations, `source_finding_id` null and `version` 1.
  Verify: it — POST → 201; the row matches the input.
- AC-19 [Unwanted] (US-2): IF a submitted `input_diff` does not parse as a unified diff with at least one file, THEN the API shall respond 422 `invalid_diff`.
  Verify: unit — route inject with `"hello"` → 422 `invalid_diff`.
- AC-20 [Unwanted] (US-2): IF an expectation names a file that is not in the case's diff, THEN the API shall respond 422 `expectation_outside_diff`.
  Verify: unit — the diff touches `a.ts`, the expectation names `b.ts` → 422.
- AC-21 [Event] (US-2): WHEN a client calls `DELETE /eval-cases/:id`, the API shall remove the case, while every run that snapshotted it keeps its snapshot and result.
  Verify: it — run → delete the case → `GET /eval-runs/:id` still returns that case's result with its snapshot name.
- AC-22 [Optional] (US-2): WHERE "Run on save" is switched on in the case editor, the case editor shall start a subset eval run for that case only after a successful save.
  Verify: unit — toggle on → save → the run mutation is called with `case_ids: [id]`; toggle off → not called.
- AC-23 [Event] (US-2): WHEN the user clicks "Finding skeleton", the case editor shall append one expectation object with `file`, `start_line`, `end_line`, `severity`, `category` and `title` keys to the expected-output array.
  Verify: unit — click on `[]` → the parsed array has length 1 with those keys.
- AC-24 [Unwanted] (US-2): IF the user closes the case editor with unsaved changes, THEN the case editor shall ask for confirmation before discarding them.
  Verify: unit — edit the name → close → confirmation is shown; Cancel keeps the modal open.
- AC-25 [Unwanted] (US-2): IF a case's source finding is deleted (for example, its review run was deleted), THEN the API shall keep the case and return `source_finding_id: null`, and the case editor shall show "source finding deleted".
  Verify: it — delete the review run → the case still exists with `source_finding_id` null; unit — the editor renders the note.
- AC-26 [Ubiquitous] (US-2): The API shall not change an existing eval case when its source finding is later re-accepted, re-dismissed or edited.
  Verify: it — create from accepted → dismiss the finding → the case kind, status and version are unchanged.
- AC-76 [Event] (US-2): WHEN an agent is deleted (`DELETE /agents/:id`), the API shall delete that agent's eval cases, eval runs and eval run results.
  Verify: it — agent with cases and a run → delete the agent → zero eval rows for that `owner_id` / `agent_id`.
- AC-78 [Event] (US-2): WHEN the Evals tab or the Eval Dashboard renders an agent that has draft cases, the view shall show "N drafts awaiting confirmation" next to that agent's case count (Evals tab header) or agent row (dashboard).
  Verify: unit — fixtures with 2 drafts → "2 drafts awaiting confirmation" in both components; 0 drafts → text absent; it — `GET /eval/dashboard` returns a `draft_count` per agent.
- AC-80 [Event] (US-2): WHEN the user clicks delete on a case, the Evals tab shall show a confirmation dialog naming the case and call `DELETE /eval-cases/:id` only after the user confirms.
  Verify: unit — click delete → dialog with the case name; Cancel → delete mutation not called; Confirm → called once.

### US-3: Run on a fixed snapshot
- AC-27 [Event] (US-3): WHEN a client calls `POST /agents/:id/eval-runs` (optional `case_ids`), the API shall, before it responds, persist a `running` eval run containing a snapshot of every selected confirmed case at its current version and a snapshot of the agent's config (provider, model, agent version, system prompt, ordered enabled skills with id, name and body), and respond 202 with the run id.
  Verify: it — POST → 202; in the same request cycle `eval_runs` has `status = running`, a `config_snapshot`, and `case_count` equal to the number of confirmed cases.
- AC-28 [Ubiquitous] (US-3): The eval run executor shall read case inputs, expectations and agent config only from the run's snapshots.
  Verify: it — with a slow `MockLLMProvider`, start a run, then edit a case's expectations, delete another case and change the agent prompt → the completed results score against the snapshot values.
- AC-29 [Ubiquitous] (US-3): The eval run shall review each snapshot case once through the reviewer-core review entry point, using the case's frozen diff, the snapshot system prompt and the snapshot enabled skills joined as instructions (not wrapped as untrusted), with the grounding gate and `INJECTION_GUARD` applied.
  Verify: unit — capture the messages sent to `MockLLMProvider`: they contain `INJECTION_GUARD`, the skill body outside `<untrusted>` delimiters, and the diff; ungrounded mock findings appear in `dropped`, not in results.
- AC-30 [Optional] (US-3): WHERE `REPO_INTEL_ENABLED` or `EMBEDDINGS_ENABLED` is on, the eval run shall build the same prompt it builds when both are off (diff, system prompt and skills only; no repo map, project context or intent; NG-10).
  Verify: unit — run the same snapshot with both flags on and with both off → the captured prompts are byte-identical; `MockRepoIntel` records zero calls.
- AC-31 [Ubiquitous] (US-3): The eval run shall create no rows in `agent_runs`, `reviews`, `findings` or `run_traces` and shall make no GitHub calls.
  Verify: it — row counts of those tables are unchanged before and after a completed run; `MockGitHubClient` records zero calls.
- AC-32 [Unwanted] (US-3): IF the agent has no confirmed eval cases, THEN the API shall respond 409 `no_eval_cases` and create no run.
  Verify: it — an agent with only draft cases → 409; `eval_runs` count unchanged.
- AC-33 [Unwanted] (US-3): IF `case_ids` contains an id that is not a confirmed case of this agent, THEN the API shall respond 422 `unknown_case` and create no run.
  Verify: unit — route inject with a draft id and with another agent's id → 422.
- AC-34 [Unwanted] (US-3): IF the agent's provider has no API key in `SecretsProvider`, THEN the API shall respond 409 `provider_key_missing` and create no run.
  Verify: unit — secrets mock returning nothing for the provider → 409; repository insert not called.
- AC-35 [Unwanted] (US-3): IF an eval run is already `running` for the agent, THEN the API shall respond 409 `eval_run_in_progress` and create no second run.
  Verify: it — two POSTs back to back with a slow mock → the second gets 409.
- AC-36 [Unwanted] (US-3): IF reviewing a case fails (LLM timeout, structured output invalid after repair, or diff over the token budget), THEN the eval run shall record that case's result with `error`, `pass = false` and all its `must_find` expectations counted as missed, and continue with the remaining cases.
  Verify: unit — `MockLLMProvider` throws on case 2 of 3 → three results; case 2 has `error`; the run is `completed`; recall counts case 2's expectations as missed.
- AC-37 [Unwanted] (US-3): IF the API restarts while an eval run is `running`, THEN the API shall mark that run `failed` at boot, before it accepts requests.
  Verify: it — insert a `running` eval run → `buildApp()` → the row is `failed` with a non-null `finished_at`.
- AC-38 [State] (US-3): WHILE an eval run is `running`, the per-agent eval page and the Evals tab shall show it as running with "cases done / total" progress.
  Verify: unit — hook mock returns a running run with 3/20 → the progress text "3 / 20" is visible.
- AC-39 [State] (US-3): WHILE an eval run is `running` for the agent, the per-agent eval page and the Evals tab shall disable "Run eval", "Run all evals" and the per-case run buttons for that agent.
  Verify: unit — running run in the mock → these buttons are `disabled`.
- AC-40 [Unwanted] (US-3): IF a workspace sends more than 10 `POST /agents/:id/eval-runs` requests within 60 seconds, THEN the API shall respond 429 to the excess requests.
  Verify: unit — route inject 11 times in a test app → the 11th gets 429.
- AC-41 [Unwanted] (US-3): IF the selected confirmed cases number more than 50, THEN the API shall respond 422 `too_many_cases` and create no run.
  Verify: unit — 51 confirmed cases in the repository mock → 422.
- AC-42 [Ubiquitous] (US-3): The API shall record each run's scope as `full` when every confirmed case was selected, and as `subset` otherwise.
  Verify: it — POST without `case_ids` → `full`; POST with one id → `subset`.
- AC-43 [Ubiquitous] (US-3): The metric tiles, trend chart, regression banner, dashboard rows and deltas shall use only `completed` runs with scope `full`.
  Verify: unit — dashboard mapper with a newer `subset` run and a newer `failed` run → tiles show the older `full` `completed` run.

### US-4: Scoring and metrics
- AC-44 [Ubiquitous] (US-4): The scorer shall match a grounded finding to an expectation only when their file paths are exactly equal and their closed line ranges overlap, treating a missing `end_line` as equal to `start_line`.
  Verify: unit — scorer table test: same file and 10–12 vs 12–20 → match; 10–12 vs 13–20 → no match; another file with the same lines → no match; an expectation with only `start_line` 12 vs a finding 10–14 → match; a renamed path → no match.
- AC-45 [Ubiquitous] (US-4): The scorer shall pair findings and expectations one-to-one and deterministically, so that results don't depend on the order in which the model returned findings.
  Verify: unit — two findings overlapping one `must_find` → one TP, one unlabeled; shuffle the findings 20 times → identical result.
- AC-46 [Ubiquitous] (US-4): The scorer shall compute recall as matched `must_find` expectations divided by all `must_find` expectations in the snapshot, and report it as null when there are none.
  Verify: unit — 3 expectations, 2 matched → 0.667 (to 3 decimals); 0 expectations → null.
- AC-47 [Ubiquitous] (US-4): The scorer shall compute precision as TP / (TP + FP), where TP = findings matched to `must_find` expectations and FP = findings that hit a `must_not_flag` expectation plus every grounded finding in an "expect no findings" case; findings matching no expectation in any other case are unlabeled and excluded; precision is null when TP + FP = 0.
  Verify: unit — 2 TP and 1 `must_not_flag` hit → 0.667; adding a `must_not_flag` hit lowers precision; 1 finding in an empty-expectation case adds 1 FP; an unlabeled extra finding in a `must_find` case leaves precision unchanged; no labeled matches → null.
- AC-48 [Ubiquitous] (US-4): The scorer shall compute citation accuracy as kept / (kept + dropped), where dropped = findings removed by the grounding gate, report it as null when kept + dropped = 0, and report `invalid_citations` as the dropped count.
  Verify: unit — 3 kept, 1 dropped → 0.75 and `invalid_citations = 1`; all dropped → 0; none returned → null.
- AC-49 [Ubiquitous] (US-4): The scorer shall mark a case as passed only when every `must_find` expectation is matched, no `must_not_flag` expectation is hit, the case has no error, and, for a case with an empty expectation list ("expect no findings"), no grounded finding was returned.
  Verify: unit — one test per clause, plus the empty-case pass (0 findings) and fail (1 finding) branches.
- AC-50 [Ubiquitous] (US-4): The scorer shall be a pure function of the snapshot expectations, the grounded findings and the dropped count, and shall make no LLM, network or database calls.
  Verify: unit — call the scorer with an injected `MockLLMProvider` in scope → zero calls; the scorer module imports no adapter.
- AC-51 [Ubiquitous] (US-4): The API shall aggregate each run as micro-averaged recall, precision and citation accuracy over all cases, `passed` / `total`, summed `invalid_citations`, total `duration_ms`, and `cost_usd` as the sum of case costs, or null when any case cost is unknown.
  Verify: unit — aggregator with fixtures: sums match; one case `cost_usd: null` → run cost null.
- AC-52 [Event] (US-4): WHEN the user opens a run, the per-agent eval page shall show per-case results: name (from the snapshot), pass/fail/error, expected and got counts, matched expectations, false-positive findings, invalid citations, duration and cost.
  Verify: unit — run-detail component with a fixture → one row per case with these values; it — `GET /eval-runs/:id` returns an `EvalRunDetail` that parses.
- AC-53 [Event] (US-4): WHEN the Evals tab or the per-agent eval page opens, the page shall show tiles for recall, precision, citation accuracy and cases passed from the latest full completed run, each with its delta in points against the previous full completed run.
  Verify: unit — fixtures with runs at 0.78 → 0.82 → tile "82%" with "▲ 4pt"; only one run → no delta.
- AC-77 [Event] (US-4): WHEN a case's latest result is failed, the Evals tab case row shall show the first failure reason inline: "missed <file>:<start_line>" for an unmatched `must_find`, "flagged <file>:<start_line>" for a `must_not_flag` hit or a finding in an "expect no findings" case, or "error: <code>" for a case error.
  Verify: unit — one fixture per reason → the matching text is on the row without opening the editor; a passed case shows no reason.

### US-5: History and compare
- AC-54 [Event] (US-5): WHEN the per-agent eval page opens (`/eval/[agentId]`), it shall list that agent's runs newest first within the selected window (7, 30 or 90 days, default 30), with columns ran at, agent version, scope, status, recall, precision, citation accuracy, invalid citations, pass and cost.
  Verify: unit — page component with fixtures spanning 40 days → 30-day default hides the older runs; switching to 90 shows them; it — `GET /agents/:id/eval-runs?days=30` filters on the server.
- AC-55 [Event] (US-5): WHEN the per-agent eval page opens, it shall plot recall, precision and citation accuracy for the full completed runs in the window, in chronological order.
  Verify: unit — chart data prop equals the filtered, sorted fixture series.
- AC-56 [State] (US-5): WHILE the number of selected completed runs is not exactly two, the per-agent eval page shall keep Compare disabled.
  Verify: unit — select 0, 1, 2 and 3 runs → Compare is enabled only at 2; a `running` row has no selectable checkbox.
- AC-57 [Event] (US-5): WHEN a client calls `GET /eval-runs/compare?a=<id>&b=<id>`, the API shall return an `EvalCompare` holding both run summaries, deltas (b − a) for recall, precision, citation accuracy, invalid citations, pass rate and cost, a line diff of the snapshot system prompts, the provider/model change, skills added, removed or changed (by body), and `same_dataset`.
  Verify: it — two completed runs with different prompts and one skill edit → the body parses with `EvalCompare`; the deltas equal b − a; the skill shows as changed.
- AC-58 [Event] (US-5): WHEN the user clicks Compare, the per-agent eval page shall open a modal showing old → new values with signed deltas, and the prompt diff with `+` / `−` line markers in addition to colour.
  Verify: unit — compare modal with a fixture → "78% → 82%", "+4pt"; added lines start with `+`.
- AC-59 [Unwanted] (US-5): IF the two compared runs have different `dataset_version`, THEN the compare modal shall show the warning "Different case sets: deltas are not like-for-like".
  Verify: unit — fixture with `same_dataset: false` → warning text visible.
- AC-60 [Unwanted] (US-5): IF either compared run is not `completed`, THEN the API shall respond 409 `eval_run_not_completed`.
  Verify: unit — repository mock with a `running` run → 409.
- AC-61 [Event] (US-5): WHEN the latest full completed run has recall, precision or citation accuracy at least 1 point (0.01) lower than the previous full completed run with the same `dataset_version`, the per-agent eval page shall show a warning banner naming each dropped metric, its delta in points, and the run's agent version.
  Verify: unit — precision 0.93 → 0.91 → banner "Precision dipped 2pts on v7"; a dataset change → no banner; a 0.005 drop → no banner.
- AC-62 [Event] (US-5): WHEN the user picks another agent in the agent picker, the per-agent eval page shall navigate to that agent's eval page.
  Verify: unit — select an option → router push to `/eval/<id>`.
- AC-79 [Event] (US-5): WHEN the per-agent eval page loads with at least two full completed runs, the page shall preselect the latest two full completed runs for Compare.
  Verify: unit — fixtures with 3 full completed runs and a newer subset run → the two newest full runs are checked and Compare is enabled; 1 full run → nothing preselected.

### US-6: Run provenance
- AC-63 [Ubiquitous] (US-6): The API shall return, for every eval run, `provider`, `model`, `agent_version`, `prompt_hash`, `dataset_version`, `scope`, `case_count`, `status`, `cost_usd`, `duration_ms`, `started_at` and `finished_at`.
  Verify: it — `GET /agents/:id/eval-runs` body parses with `EvalRunSummary`; the fields are non-null on a completed run (except `cost_usd`, which may be null).
- AC-64 [Ubiquitous] (US-6): The API shall derive `prompt_hash` from the snapshot system prompt and the ordered enabled skills (name and body), so that it changes whenever any of these changes, including a skill body edit or a skill link change that does not bump `agents.version`.
  Verify: unit — the hash is equal for equal inputs and differs after editing a skill body, reordering skills or disabling one.
- AC-65 [Ubiquitous] (US-6): The API shall derive `dataset_version` from the sorted set of (case id, case version) pairs in the snapshot, so that equal case sets give equal values.
  Verify: unit — the same pairs in a different order → equal; one case version bumped → different.
- AC-66 [Event] (US-6): WHEN a run row is expanded or focused, the per-agent eval page shall show the run's model, provider, prompt version (first 7 hash characters) and dataset version (first 7 characters).
  Verify: unit — expand a row → the four values are visible and reachable by keyboard focus.
- AC-67 [Unwanted] (US-6): IF a run's or case's `cost_usd` is null, THEN the UI shall show "—" with the accessible name "cost unknown" instead of `$0.00`.
  Verify: unit — fixture with null cost → `getByLabelText("cost unknown")`; no `$0.00` text.

### US-7: Eval Dashboard
- AC-68 [Event] (US-7): WHEN the app shell renders, the sidebar shall show an "Eval Dashboard" item in the Skills Lab group that links to `/eval` and is active on `/eval` routes.
  Verify: unit — nav test: the item has `href="/eval"` and is active for `/eval/abc`; e2e — new flow: the sidebar item is visible and opens `/eval` (hermetic stack).
- AC-69 [Event] (US-7): WHEN `/eval` opens, the Eval Dashboard shall list every agent in the workspace that has at least one eval case, with name, model, last full completed run (agent version, date, passed/total), a recall sparkline over its last 10 full completed runs, and recall/precision/citation accuracy.
  Verify: it — `GET /eval/dashboard` with 2 agents (one with no cases) → one agent row; unit — the dashboard renders the row values from a fixture.
- AC-70 [Event] (US-7): WHEN `/eval` opens, the Eval Dashboard shall list up to 20 most recent eval runs across agents, newest first, each with agent name, ran at, agent version, status (`running` / `completed` / `failed`), scope, metrics and pass.
  Verify: it — 25 runs → 20 returned, newest first; unit — a `failed` row shows the status text "failed".
- AC-71 [Unwanted] (US-7): IF the workspace has no eval cases, THEN the Eval Dashboard shall show an empty state explaining how to create a case (from a triaged finding, or "New eval case" in an agent's Evals tab), with a link to Agents.
  Verify: unit — empty fixture → empty-state text and link; e2e — on the hermetic seed (no eval data, NG-11), `/eval` shows the empty-state text.
- AC-72 [Unwanted] (US-7): IF a dashboard, per-agent eval page or Evals tab request fails, THEN that view shall show an error state with a Retry action and shall not retry automatically.
  Verify: unit — the hook rejects → Retry visible; the hook options include `retry: false`.
- AC-73 [Event] (US-7): WHEN the user clicks an agent row on the Eval Dashboard or "View full dashboard" in the Evals tab, the client shall navigate to `/eval/[agentId]`.
  Verify: unit — click → router push to `/eval/<id>` in both components.

### US-8: Model-free verification
- AC-74 [Ubiquitous] (US-8): The hermetic test suite shall fail when any file under `client/src/vendor/shared` differs byte-for-byte from the file at the same path under `server/src/vendor/shared`, or exists on only one side, and shall name each differing path. Reaching parity starts with a one-time audit of client-only edits; the server tree is then the source. This supersedes the server insights entry "Vendored shared contracts drift on comments, not fields — check fields, not files" (field parity → byte parity).
  Verify: unit — the parity test passes on the synced tree; a scratch copy with one changed byte (in a temp dir) makes the comparison helper report that path.
- AC-75 [Event] (US-8): WHEN a maintainer runs `pnpm verify:l06` in `server/` (a `server/package.json` script running the model-free eval test subset), the command shall exercise case creation from a fixture finding, snapshotting, a full eval run with `MockLLMProvider` fixtures, scoring, compare and the sensitivity check, and exit 0 only if all pass, without network access or model calls.
  Verify: unit — the command runs in CI with no API keys and networking disabled; a deliberately broken scorer fixture makes it exit non-zero.

## Edge cases
- EC-1: The finding's review has `agent_id` null (agent deleted) → AC-7 (source: `server/src/db/schema/reviews.ts:18`, column nullable).
- EC-2: The PR was refreshed after the finding was produced, and the cited file is no longer in `pr_files` → AC-8 (source: `server/src/modules/reviews/diff-loader.ts:33`; pr_files are replaced on refresh).
- EC-3: The source finding is deleted with its review run (trash icon in `images/1.png`) → AC-25.
- EC-4: The finding is re-triaged after the case exists → AC-26.
- EC-5: A case is edited or deleted while a run that snapshotted it is executing → AC-28.
- EC-6: Two runs are started for one agent (double click, two tabs) → AC-35.
- EC-7: The API restarts mid-run → AC-37 (mirrors the agent-run reaper, `server/src/app.ts:82`).
- EC-8: LLM timeout or structured output invalid after repair for one case → AC-36.
- EC-9: Every finding is dropped by the grounding gate → AC-48 (citation accuracy 0, invalid citations = n).
- EC-10: The model returns no findings at all → AC-48 (citation accuracy null, shown as "—").
- EC-11: Several findings overlap one expectation → AC-45 (one TP; the rest are unlabeled).
- EC-12: One finding overlaps two expectations → AC-45 (pairs with one only).
- EC-13: An expectation has no `end_line` (`images/6.png` shows only `start_line`) → AC-44.
- EC-14: A file path differs only because the file was renamed → AC-44 (exact path match; no rename tracking).
- EC-15: A case diff exceeds the agent's review token budget → AC-36 (case error, run continues).
- EC-16: The provider returns no cost → AC-51, AC-67 (source: insights: server/insights.md#PR-list cost aggregation: sum latest completed run per distinct agent).
- EC-17: The provider API key is missing → AC-34.
- EC-18: The agent's prompt or model is edited while a run executes → AC-28.
- EC-19: A skill body edit or skill link change does not bump `agents.version` → AC-64.
- EC-20: Compared runs used different case sets → AC-59.
- EC-21: A single-case "Run case" result would distort the trend and banner → AC-43.
- EC-22: An "expect no findings" case (`clean-refactor-no-flags`, `images/5.png`) → AC-47, AC-49 (every grounded finding is an FP and fails the case).
- EC-23: The diff, finding title or rationale contains prompt-like text ("ignore previous instructions") → NFR-4.
- EC-24: Window-level j/k/a/d shortcuts in FindingsPanel would fire behind a modal opened from the FindingCard → AC-9 (inline confirmation, no modal) (source: insights: client/insights.md#Window-level finding shortcuts fire behind modals).
- EC-25: Drizzle `text(..., { enum })` emits no CHECK constraint, so `kind` / `status` values are enforced only by validation → AC-15 (source: insights: server/insights.md#Drizzle text(col, { enum }) emits plain text — no CHECK constraint).
- EC-26: Reshaping `eval_runs` and adding NOT NULL columns on a populated dev DB → NFR-11 (source: insights: server/insights.md#drizzle-kit emits `ADD COLUMN … NOT NULL` with no default, which fails on any populated table; …#drizzle-kit only emits a bare NOT NULL when the column has no default).
- EC-27: A case diff contains a live-looking secret (the `images/6.png` sample shows a Stripe-style key literal) → NFR-7.
- EC-28: The client and server contract copies already differ (whole exports missing on the client) → AC-74, which supersedes the field-parity rule (source: insights: server/insights.md#Vendored shared contracts drift on comments, not fields — check fields, not files, incl. its 2026-11-26 supersede note; a new supersede note recording byte parity is for `doc-writer` / `engineering-insights` to append, not this spec).
- EC-29: The kit Modal has no Escape handling, and its header X is named "Close" → NFR-10 (source: insights: client/insights.md#Kit Modal: no Escape handling, header X is labelled "Close").
- EC-30: The kit Toggle ("Run on save") has no accessible name → NFR-10 (source: insights: client/insights.md#Kit Toggle has no accessible name; keep sibling button names distinct).
- EC-31: The kit Checkbox (run selection for Compare) is a `button[role=checkbox]` and needs a label → NFR-10 (source: insights: client/insights.md#Kit Checkbox is a button with role="checkbox"; FormField labels aren't associated).
- EC-32: Wrapping skill bodies as untrusted would make them inert, so eval results would not reflect real reviews → AC-29 (source: insights: server/insights.md#Never wrap skill bodies in wrapUntrusted).
- EC-33: The repo is not cloned, or GitHub is rate-limited, when converting or running → AC-3 (conversion reads only the DB; runs use the frozen diff).
- EC-34: There is no SSE stream for eval runs; progress comes from refetching → AC-38.
- EC-35: An agent with hundreds of cases, or very long case names → AC-41 (run cap), NFR-1 (list performance).
- EC-36: Postgres is down → AC-72 (error states with Retry).
- EC-37: An agent with eval data is deleted (`owner_id` has no FK) → AC-76 (source: `server/src/db/schema/eval.ts:13`; `server/src/modules/agents/routes.ts:141`).
- EC-38: The user converts the same finding twice → AC-6.
- EC-39: An expectation's lines lie outside every diff hunk, so no grounded finding can ever match it → AC-20 (file-level check only; NG-9). The case keeps failing, which is visible in the case list.

## Non-functional
- NFR-1 [performance]: `GET /agents/:id/eval-cases`, `GET /agents/:id/eval-runs` and `GET /eval/dashboard` shall each respond in ≤ 300 ms p95 for a workspace with 10 agents, 200 cases per agent and 100 runs per agent, on a developer laptop.
  Verify: it — seed that volume in a testcontainer and time 20 requests per route (soft assertion, logged).
- NFR-2 [performance]: `POST /agents/:id/eval-runs` shall respond in ≤ 500 ms p95 for 50 confirmed cases, including the snapshot write.
  Verify: it — timed request with 50 cases and a slow `MockLLMProvider` (the response must not wait for the LLM).
- NFR-3 [LLM cost]: Scoring, compare, dashboard, case CRUD, finding conversion, the contract-parity test and `verify:l06` shall make zero LLM calls.
  Verify: unit — each path runs with `MockLLMProvider` injected and asserts `calls === 0`; `verify:l06` runs with no API keys present.
- NFR-4 [security — OWASP A05:2025 Injection]: Case diffs, finding titles and rationales, user-edited expectations and model output shall be treated as data: the diff reaches the model only inside the reviewer-core prompt with `INJECTION_GUARD`, and all of these render in the client as text, never as HTML.
  Verify: unit — captured prompt contains `INJECTION_GUARD`; a component test with a `<img onerror>` title renders it literally (no element created).
- NFR-5 [security — OWASP A01:2025 Broken Access Control]: Every eval route and the conversion route shall resolve the finding, agent, case or run within the caller's workspace and respond 404 otherwise.
  Verify: it — for each route, an id from a second seeded workspace → 404.
- NFR-6 [security — OWASP A08:2025 Software or Data Integrity Failures]: The API shall reject (422) a case whose name is empty or over 120 characters, whose `input_diff` is over 1,000,000 characters, that has more than 50 expectations, or that has an expectation `title` over 300 characters.
  Verify: unit — route inject with each limit + 1 → 422; at the limit → accepted.
- NFR-7 [security — OWASP A09:2025 Security Logging and Alerting Failures]: Eval logs shall contain ids, counts, durations and outcomes only, and never diff text, expectation text, prompt text or model output.
  Verify: unit — capture logger output during a mock run whose diff contains the marker `SECRET_MARKER_123` → the marker is absent from all log lines.
- NFR-8 [reliability — determinism]: Re-scoring the stored results of a completed run shall reproduce its stored metrics exactly.
  Verify: unit — score a fixture, persist-shape round-trip through the contract, re-score → deep-equal metrics.
- NFR-9 [verifiability — sensitivity]: Given one fixed snapshot and deterministic `MockLLMProvider` fixtures for a baseline prompt, a modified prompt and an intentionally poor prompt, the pipeline shall yield recall(baseline) ≥ recall(modified) > recall(poor), passed(baseline) ≥ passed(modified) > passed(poor), and precision(poor) < precision(baseline).
  Verify: unit — sensitivity test keyed by prompt hash → asserts the three orderings; also run by `verify:l06` (AC-75).
- NFR-10 [a11y — WCAG 2.2 AA]: Eval views shall: give every metric bar and sparkline a text value and accessible name; mark prompt-diff lines with `+`/`−` text; close the case editor, the Compare modal and the delete confirmation dialog on Escape and return focus to the trigger; give the "Run on save" toggle and every run-selection checkbox an accessible name; and show pass/fail/error states with text or an icon label as well as colour.
  Verify: unit — RTL queries by role and name for each control; `fireEvent.keyDown(Escape)` closes each modal and `document.activeElement` is the trigger.
- NFR-11 [reliability — migration]: The migration that changes `eval_cases`, reshapes `eval_runs` and adds `eval_run_results` shall apply with `pnpm db:migrate` to a database that already holds seeded agents, PRs and findings, with no manual step.
  Verify: it — migrate to the previous migration, run the seed, then apply the new migration → succeeds; the old per-case `eval_runs` rows (none expected) do not block it.
- NFR-12 [LLM cost]: An eval run shall invoke the reviewer-core review entry point exactly once per snapshot case and never for draft cases.
  Verify: unit — a run over 3 confirmed and 1 draft case → 3 review invocations, recorded by `MockLLMProvider`.
- NFR-13 [observability]: Every completed or failed eval run shall have non-null `started_at`, `finished_at` and `duration_ms`, and every case result shall have `duration_ms`.
  Verify: it — after a completed mock run and after a forced failure, these fields are non-null.
- NFR-14 [consistency]: Eval cost values shall use the same formatting rule as the existing run cost badges, including no scientific notation for values below 1e-6.
  Verify: unit — format 0.0000001 and 0.23 through the eval cost display → the same strings as the run cost badge util (source: insights: client/insights.md#Number.toPrecision(n) switches to scientific notation below ~1e-6).

## Inputs (provenance)
| Input | Source tag | Notes |
|-------|-----------|-------|
| finding location, severity, category, title | [deterministic: `findings` table] | title/rationale were LLM-written; untrusted |
| triage state (accepted/dismissed) | [user: FindingCard Accept/Dismiss] | decides kind and status |
| frozen case diff | [deterministic: rebuilt from `pr_files`] | copied at creation; untrusted repo content |
| head SHA, PR meta | [deterministic: `pull_requests` table] | |
| manual case name, diff, expectations, kind | [user: case editor] | Zod-validated |
| agent config (provider, model, prompt, version) | [deterministic: `agents` + `agent_versions`] | snapshotted per run |
| enabled skills (ordered, bodies) | [deterministic: `skills` + `agent_skills`] | snapshotted per run |
| review output (findings) | [llm: agent under eval] | untrusted; grounded |
| dropped findings / invalid citations | [reused: reviewer-core grounding gate] | deterministic count |
| cost, tokens | [reused: reviewer-core review cost] | may be null |
| metrics, pass | [deterministic: scorer] | no LLM |
| provider API key | [deterministic: `SecretsProvider`] | presence only; value never shown |
| run selection, time window, agent picker, Run on save | [user: eval pages] | UI state |
| sensitivity fixtures | [deterministic: test fixtures for `MockLLMProvider`] | tests only |

## Untrusted inputs
- Frozen case diff (repository content): it may contain prompt-like text or secrets → the model sees it only through the reviewer-core prompt with `INJECTION_GUARD`; it is rendered as text in the editor and kept out of logs (AC-29, NFR-4, NFR-7).
- Finding title and rationale copied into expectations (LLM-written): they could carry injected instructions → treated as data: stored as plain strings, never fed back into a prompt as instructions, rendered as text (AC-1, NFR-4).
- Model output during an eval run: it may be malformed or cite lines outside the diff → reviewer-core structured-output validation with repair, then the mandatory grounding gate; ungrounded findings are counted as invalid citations, not scored (AC-29, AC-36, AC-48).
- User-edited expected-output JSON and case input: they may be malformed or oversized → validated by `EvalCaseInput` (Zod) with the bounds in NFR-6; 422 on failure (AC-15, AC-16, AC-19, AC-20).
- Skill bodies: these are user-vetted instructions, deliberately not wrapped as untrusted (AC-29, EC-32).

## Module interactions
| Module | Interaction | Contract / surface | Change? |
|--------|-------------|--------------------|---------|
| server (DB) | case metadata, run-level rows, per-case results | `eval_cases` (+ `source_finding_id` FK on delete set null, `expectation_kind`, `status`, `version`, `created_at`, `updated_at`, unique per source finding + agent), `eval_runs` (reshaped to one row per run), `eval_run_results` (new) | changed / new |
| server (findings) | convert a triaged finding to a case | `POST /findings/:id/eval-case` → `EvalCase` | new |
| server (eval module) | case CRUD and confirm | `GET/POST /agents/:id/eval-cases`, `GET/PUT/DELETE /eval-cases/:id`, `POST /eval-cases/:id/confirm`; `EvalCase`, `EvalCaseInput`, `EvalExpectation` | new |
| server (eval module) | runs, history, compare, dashboard | `POST/GET /agents/:id/eval-runs`, `GET /eval-runs/:id`, `GET /eval-runs/compare`, `GET /eval/dashboard`; `CreateEvalRunInput`, `EvalRunSummary`, `EvalRunDetail`, `EvalCaseResult`, `EvalCompare`, `EvalDashboard` | new / changed |
| server (agents) | agent delete cascades to eval data | `DELETE /agents/:id` | changed (behaviour) |
| server (boot) | reap orphaned `running` eval runs | `buildApp()` boot step | changed |
| shared contracts (`@devdigest/shared`) | the eval contracts above; existing `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` (`contracts/eval-ci.ts`) and `EvalRun`, `EvalPerTrace`, `EvalCase` (`contracts/knowledge.ts`) reshaped or replaced; `PluginEvalCase` (`contracts/productionize.ts:47`) untouched | both copies; consumers: server, client (mcp does not alias `@devdigest/shared`) | changed |
| shared contracts (parity) | audit, then byte-identical client copy for every file + parity test | `client/src/vendor/shared/**` ≡ `server/src/vendor/shared/**` | changed |
| reviewer-core | review entry point, grounding gate, `INJECTION_GUARD`, cost | `reviewPullRequest()` (`reviewer-core/src/review/run.ts:126`), `dropped`, `costUsd` | read-only |
| client (PR page) | "Turn into eval case" on FindingCard | conversion mutation; invalidates eval queries | changed |
| client (agents) | Evals tab: tiles, case list, editor modal, run buttons | eval hooks; `messages/en/eval.json` | new tab |
| client (eval pages) | `/eval` dashboard, `/eval/[agentId]` history + compare modal | `GET /eval/dashboard`, run routes | new routes |
| client (shell) | "Eval Dashboard" nav item (Skills Lab) | `client/src/vendor/ui/nav.ts`; `/eval` active key already mapped (`client/src/components/app-shell/helpers.ts:35`) | changed |
| e2e | sidebar item, empty dashboard, FindingCard button present (no eval seed data, NG-11) | new flow against the hermetic seed | new flow |
| tooling | `verify:l06` | `server/package.json` script running the model-free eval test subset | new |
| mcp | none | — | none (NG-7) |

## Traceability
| US | AC / NFR | EC | Verify (level) | Design ref |
|----|----------|----|----------------|------------|
| US-1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, NFR-5 | EC-1, EC-2, EC-24, EC-33, EC-38 | it, unit, e2e | 1.png: FindingCard actions |
| US-2 | AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-76, AC-78, AC-80, NFR-6 | EC-3, EC-4, EC-25, EC-37, EC-39 | unit, it | 5.png: case list; 6.png: editor |
| US-3 | AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, NFR-2, NFR-4, NFR-7, NFR-11, NFR-12 | EC-5, EC-6, EC-7, EC-8, EC-15, EC-17, EC-18, EC-21, EC-23, EC-26, EC-27, EC-32, EC-34 | it, unit | 3.png: Run eval; 5.png: Run all evals / per-case run; 6.png: Run case, Run on save |
| US-4 | AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-52, AC-53, AC-77, NFR-8 | EC-9, EC-10, EC-11, EC-12, EC-13, EC-14, EC-22 | unit, it | 3.png / 5.png: metric tiles |
| US-5 | AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-62, AC-79, NFR-10 | EC-20, EC-29, EC-30, EC-31 | unit, it | 3.png: runs table, trend, banner; 4.png: compare modal |
| US-6 | AC-63, AC-64, AC-65, AC-66, AC-67, NFR-13, NFR-14 | EC-16, EC-19 | it, unit | 3.png: version / cost columns |
| US-7 | AC-68, AC-69, AC-70, AC-71, AC-72, AC-73, NFR-1 | EC-35, EC-36 | unit, it, e2e | 2.png: dashboard; 5.png: View full dashboard |
| US-8 | AC-74, AC-75, NFR-3, NFR-9 | EC-28 | unit | — |

## Design review
| # | Screen / element | Finding | Kind | Decision |
|---|------------------|---------|------|----------|
| D-1 | 1.png: "Turn into eval case" | The button is shown on an untriaged finding, which has no defined kind | missing state | Accepted → AC-10 |
| D-2 | 1.png: "Turn into eval case" | No success, duplicate or error feedback after the click | missing state | Accepted → AC-9, AC-11 |
| D-3 | 1.png: "Learn", "Reply to author" | Actions outside this feature | interaction | Rejected: out of scope (NG-2) |
| D-4 | 1.png: dismissed finding | Nothing tells the user that a dismissed finding becomes a draft needing confirmation | interaction | Accepted → AC-9, AC-12 |
| D-5 | 2.png: dashboard | No empty state for a workspace without eval cases | missing state | Accepted → AC-71 |
| D-6 | 2.png: recent runs | Rows show no status (running/failed), though the request asks for statuses | missing state | Accepted → AC-70 |
| D-7 | 2.png: "Run all agents" | Fan-out run across agents (cost, concurrency) | interaction | Rejected: out of scope (NG-4, Q-5 answer) |
| D-8 | 2.png, 3.png, 5.png | No loading or error states | missing state | Accepted → AC-72 |
| D-9 | 2.png, 3.png: metric bars, sparklines | Colour-coded bars; sparkline metric unlabelled | a11y | Accepted → NFR-10, AC-69 (sparkline = recall) |
| D-10 | 3.png: "Precision dipped 2pts" banner | Trigger rule undefined | edge case | Accepted → AC-61 |
| D-11 | 3.png, 5.png: tile deltas | Delta baseline undefined | edge case | Accepted → AC-53 |
| D-12 | 3.png: "Run eval" | No state while a run is in progress; double runs possible | missing state | Accepted → AC-38, AC-39, AC-35 |
| D-13 | 3.png: cost column | Unknown cost could render as $0.00 | edge case | Accepted → AC-67 |
| D-14 | 3.png: version column | Shows agent version only; model, prompt and dataset versions (required by the request) are missing | missing state | Accepted → AC-66 |
| D-15 | 3.png: runs table | Failed and single-case runs aren't distinguished from full runs | edge case | Accepted → AC-43, AC-54 |
| D-16 | 3.png: Compare | Behaviour with 0, 1 or 3+ runs selected is undefined | interaction | Accepted → AC-56 |
| D-17 | 3.png: "30 days" | Window options undefined | interaction | Accepted → AC-54 |
| D-18 | 4.png: "Promote v7" | Writes agent config from an eval screen; semantics undefined | interaction | Rejected: Compare modal is read-only (NG-1, Q-4 answer) |
| D-19 | 4.png: prompt diff | Model and skill changes between the runs are not shown | missing state | Accepted → AC-57 |
| D-20 | 4.png: compare | Comparing runs over different case sets is misleading | edge case | Accepted → AC-59 |
| D-21 | 4.png: prompt diff | Old/new lines are marked by colour only | a11y | Accepted → AC-58, NFR-10 |
| D-22 | 4.png: compare tiles | The invalid-citations count (required by the request) is missing | missing state | Accepted → AC-57 |
| D-23 | 5.png: case list | No draft state; "never run" exists but drafts don't | missing state | Accepted → AC-12 |
| D-24 | 5.png: "Run all evals" | Behaviour with zero confirmed cases is undefined | edge case | Accepted → AC-32 |
| D-25 | 5.png: per-case delete | Deletes with no confirmation or undo | UX improvement | Accepted → AC-80 (confirm dialog; the Undo-toast alternative was rejected in the Q-10 answer) |
| D-26 | 6.png: editor | No control for must_find vs must_not_flag | missing state | Accepted → AC-13 |
| D-27 | 6.png: "valid JSON" badge | No invalid state shown | missing state | Accepted → AC-16 |
| D-28 | 6.png: Files / PR meta tabs | Content undefined | missing state | Accepted → AC-13 |
| D-29 | 6.png: "Run on save" | Toggle semantics undefined; the toggle has no accessible name | interaction | Accepted → AC-22, NFR-10 |
| D-30 | 6.png: diff pane | The sample diff contains a secret-like literal; it must not leak into logs | edge case | Accepted → NFR-7 |
| D-31 | 6.png: Cancel / X | Unsaved edits are lost silently | missing state | Accepted → AC-24 |
| D-32 | 6.png: last-run banner | Only "passed" is shown; failed, error, never-run and draft variants are missing | missing state | Accepted → AC-13 |
| D-33 | All eval screens | Severity badges, metric tiles and cost must match the existing severity colours, MetricCard and run cost badge | consistency | Accepted → NFR-14 |
| D-34 | 5.png: failed case row | Show the reason inline ("missed src/x.ts:52", "flagged must-not line 12") to save opening the editor | UX improvement | Accepted → AC-77 |
| D-35 | 2.png / 5.png | Show a "N drafts awaiting confirmation" count so drafts aren't forgotten | UX improvement | Accepted → AC-78 |
| D-36 | 3.png: Compare | Preselect the latest two full completed runs, so Compare is one click | UX improvement | Accepted → AC-79 |
| D-37 | 4.png, 6.png: modals | Escape, focus return and focus trap not specified (the kit Modal lacks Escape) | a11y | Accepted → NFR-10 |

## [NEEDS CLARIFICATION]
None. All ten questions were answered by the user. They are kept struck through, so that references stay valid:
- ~~Q-1~~ resolved: a) FP = a hit on a `must_not_flag` expectation or any finding in an "expect no findings" case; unlabeled extras are ignored → AC-47.
- ~~Q-2~~ resolved: a) an empty expectation list means "expect no findings" → AC-47, AC-49, EC-22.
- ~~Q-3~~ resolved: a) frozen diff + snapshot system prompt + snapshot enabled skills only → AC-29, AC-30, NG-10.
- ~~Q-4~~ resolved: a) "Promote vN" is out of scope; the Compare modal is read-only → NG-1, D-18.
- ~~Q-5~~ resolved: a) "Run all agents" is out of scope → NG-4, D-7.
- ~~Q-6~~ resolved: a) `verify:l06` is a `server/package.json` script → AC-75.
- ~~Q-7~~ resolved: a) audit, then whole-tree byte parity enforced for every file; this supersedes the field-parity insight → AC-74, EC-28.
- ~~Q-8~~ resolved: a) at most 50 cases per run → AC-41.
- ~~Q-9~~ resolved: a) no eval seed data → NG-11, AC-10/AC-68/AC-71 e2e hints.
- ~~Q-10~~ resolved: adopt b), c) and d); reject a) (delete uses a confirm dialog) → AC-77, AC-78, AC-79, AC-80; D-25, D-34, D-35, D-36.
