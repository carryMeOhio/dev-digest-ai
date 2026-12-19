# Spec: Export to CI | Spec ID: SPEC-05 | Status: approved
Supersedes: none
Module: cross-package · Packages touched: server, client, agent-runner, shared contracts (`server/src/vendor/shared` + `client/src/vendor/shared`), repo scripts (`scripts/dev.sh`, `scripts/e2e.sh`) · Designs: agent CI tab (`images/1.png`), wizard Target (`images/2.png`), Preview (`images/3.png`), Configure (`images/4.png`), Install (`images/5.png`); CI Runs page: text in request only · Reuses: `agent-runner` package (commit a014d60), L06 CI contracts (`server/src/vendor/shared/contracts/eval-ci.ts:53-163`), GitHub `commitFiles` / `openPullRequest` / `findOpenPr` (`server/src/vendor/shared/adapters.ts:155-163`), reviewer-core review pipeline (through the runner)

> Worktree boundary: this spec owns the server `ci` engine and its routes, the CI Runs page and the agent's CI tab. It does **not** touch the multi-run / multi-agent review service, `multi_agent_runs`, or the PR feed (PR list), which are built in parallel in worktree feature-a (NG-5).

> Scope: this is the simplest base that delivers the request: the wizard, the self-contained workflow, PR/zip install, ingest, the CI Runs page and the CI tab. Items deferred to follow-ups are listed in NG-11. Removed IDs are kept, struck through, so references stay valid.

## Problem & why
A DevDigest agent tuned in the studio only reviews PRs when someone runs it by hand on a laptop. Teams want the same agent to run on every pull request and, if they choose, to block merges. Today that means copying prompts and skills into a CI config by hand, and nothing reports back. Most of the pieces exist but aren't connected:
- a bundled CI runner that executes the same reviewer-core pipeline and gate (`agent-runner/src/run.ts:83-173`);
- shared export contracts (`eval-ci.ts:57-163`);
- `ci_installations` / `ci_runs` tables (`server/src/db/schema/ci.ts:4-26`);
- `agent_runs.source` with `'local' | 'ci'` (`server/src/db/schema/runs.ts:26`);
- an atomic multi-file commit in the GitHub adapter (`server/src/adapters/github/octokit.ts:283-349`).

There is no `server/src/modules/ci/`, no route, no CI tab and no CI Runs page (`client/src/app/agents/[id]/_components/AgentEditor/constants.ts:10-16`). This feature connects them, so an agent can ship as a reviewed PR and its CI results come back to the studio.

## Goals / Non-goals
**Goals**
- G-1: From the agent's CI tab, deploy an agent to the selected repo's GitHub Actions in four wizard steps. Deployment is a PR on branch `devdigest/ci` and never a direct write to the default branch.
- G-2: The generated workflow is self-contained: GitHub-owned `actions/*` only, plus the bundled runner committed in the same PR. The CI review runs the same reviewer-core pipeline and deterministic gate as the studio.
- G-3: CI results (verdict, findings, cost, duration, job link) show up in DevDigest on a global CI Runs page and on the agent's CI tab, recorded as `agent_runs` rows with `source='ci'`.
- G-4: Users can block merges with a required status check and a non-zero exit code, with no GitHub App.

**Non-goals**
- NG-1: Publishing a marketplace action. `uses: devdigest/review-action@v1` in the design is a placeholder, and the generated workflow never references it (AC-38).
- NG-2: A GitHub App, webhooks, or any inbound endpoint the target repo's CI must reach. Results are pulled on Refresh with the local GitHub token (AC-50).
- NG-3: Working CircleCI, Jenkins or Generic CLI exports. They show as "coming soon" (AC-3), and the API accepts only `gha` (AC-27). The runner reads GitHub Actions env and posts through the GitHub API only (`agent-runner/src/context.ts:63-94`).
- NG-4: Memory content. `.devdigest/memory.jsonl` ships empty; memory comes in a later homework.
- NG-5: Any change to the multi-run / multi-agent review service, `multi_agent_runs` (`server/insights.md#multi_agent_runs is declared but never written`), the PR feed / PR list (`server/src/modules/pulls/routes.ts`), or local review runs. Those belong to worktree feature-a.
- NG-6: The Stats tab, Memory, Multi-Agent Review and Agent Performance screens visible in the design's chrome.
- NG-7: Repo-intel map, project context or intent in CI reviews. The runner reviews the diff, PR title/body and skills only (`agent-runner/src/run.ts:118-127`). Accepted limitation; the UI doesn't call it out in this base.
- NG-8: Uninstalling (removing the workflow from a repo) and automatically configuring branch protection. Deferred; the user does both manually.
- NG-9: Filters (date range, agent, repo, status) and auto-refresh on the CI Runs page (user declined). Refresh is manual only.
- NG-10: Exporting agents whose provider isn't OpenRouter, and provider-specific CI secrets (AC-4, AC-90).
- NG-11: Deferred to follow-ups (simplified base):
  - staleness detection for installations (agent version, skill set or generator version changed since export);
  - a confirm prompt when a Configure change replaces an edited workflow (a note is shown instead, AC-17);
  - the runner SHA-256 in the workflow header;
  - refresh throttling and partial-refresh results;
  - CI runs pagination beyond the latest 100;
  - a repo picker for "+ Add repository" / "Update CI config" (both use the repo selected in the shell);
  - activating an installation by detecting the workflow file on the default branch;
  - per-section error states on the CI tab, and a Settings link on refresh errors;
  - a distinct GitHub permission error code (`github_permission_denied`);
  - a zip shortcut on install error, and line numbers in the client YAML error;
  - performance budgets, a GitHub API call budget and a refresh log line;
  - an e2e flow for the CI tab, wizard and CI Runs page;
  - the model name in the CI result artifact and on ingested CI runs;
  - a Preview notice that CI reviews are diff-only (NG-7);
  - disabling Back and close while an install is in flight.

## User stories
- US-1: As an agent author, I want to pick where my agent runs in CI, so that it runs in the CI system my repo already uses.
- US-2: As an agent author, I want to preview every file that will ship and edit the workflow, so that nothing lands in my repo that I haven't seen.
- US-3: As an agent author, I want to choose the PR events that trigger a review and how results are posted, so that CI noise matches my team's habits.
- US-4: As an agent author, I want DevDigest to open a PR with the generated files on a dedicated branch, so that the CI config goes through code review like any other change.
- US-5: As an agent author whose token can't push, I want to download the files as a zip, so that I can add them by hand.
- US-6: As a repo maintainer, I want the workflow to be self-contained and safe against tampering by the PR under review, so that the review can't be disabled by the change it reviews.
- US-7: As a team lead, I want a global CI Runs page, so that I can see every CI review with its verdict, findings, cost, duration and job link.
- US-8: As an agent author, I want the agent's CI tab to show where the agent is installed and its recent CI runs, so that I know where it is active and whether it works.
- US-9: As an agent author, I want to set the severity at which CI fails, so that I can pair it with a required status check to block merges.
- US-10: As an agent author, I want to re-export the CI config for a repo, so that CI runs the agent as I configured it now.
- US-11: As a DevDigest user running the studio locally, I want CI results to reach my local studio without exposing it to the internet, so that CI runs appear next to local runs.

## Acceptance criteria (EARS)

### Wizard: Target (US-1)
- AC-1 [Event] (US-1): WHEN the user clicks "Add to CI" on the agent's CI tab, the CI tab shall open the "Export to CI" wizard at step 1 (Target), with GitHub Actions selected and labelled "recommended".
  Verify: unit — CI tab test: click "Add to CI" → `getByRole("dialog", { name: "Export to CI" })`, Target step current, GitHub Actions radio checked.
- AC-2 [Ubiquitous] (US-1): The wizard shall show a four-step indicator (Target, Preview, Configure, Install) that marks each step as completed, current or pending by text or icon in addition to colour.
  Verify: unit — the step list exposes `aria-current="step"` on the current step and a "completed" check icon/label on earlier steps.
- AC-3 [Unwanted] (US-1): IF the user selects CircleCI, Jenkins or Generic CLI, THEN the wizard shall label that target "coming soon" and keep Continue disabled.
  Verify: unit — select CircleCI → "coming soon" text, Continue `disabled`.
- AC-4 [Unwanted] (US-1): IF the agent's provider is not `openrouter`, THEN the wizard shall state on the Target step that CI runs use OpenRouter only, and keep Continue disabled.
  Verify: unit — agent fixture with `provider: "openai"` → message visible, Continue disabled.
- AC-86 [Event] (US-1): WHEN the wizard opens from "Add to CI", it shall target the repository selected in the app shell and show that repo's full name.
  Verify: unit — shell repo `acme/payments-api` → the wizard and the Install card name `acme/payments-api`.
- AC-87 [Unwanted] (US-1): IF the workspace has no connected repository, THEN the CI tab shall disable "Add to CI" and show "Connect a repository first".
  Verify: unit — empty repos list → button `disabled`, text visible.
- ~~AC-91~~ removed: simplified (the `CiExportInput.target` contract accepts only `gha`, so Zod rejects other values with 422 before the handler; see AC-27).

### Wizard: Preview (US-2)
- AC-5 [Event] (US-2): WHEN the wizard enters Preview, the API shall return the generated files as `CiFile[]` without making any GitHub write and without creating a `ci_installations` row.
  Verify: it — preview request for a seeded agent → 200, body parses as `CiFile[]`; `MockGitHubClient` records zero `commitFiles`/`openPullRequest` calls; `ci_installations` row count unchanged.
- AC-6 [Ubiquitous] (US-2): The generated file list shall contain:
  - `.devdigest/agents/<slug>.yaml`;
  - one `.devdigest/skills/<skill-slug>.md` per skill enabled for the agent;
  - `.devdigest/memory.jsonl`;
  - the runner bundle `.devdigest/runner/index.js`;
  - the workflow `.github/workflows/devdigest-review-<slug>.yml`.

  It shall mark only the workflow file as editable.
  Verify: unit (server) — generator over an agent with 2 enabled skills and 1 disabled skill → exactly these 6 paths; only the workflow has `editable: true`. unit (client) — Preview lists every path, and only the workflow viewer shows the "editable" badge and accepts input.
- AC-7 [Ubiquitous] (US-2): The generated agent manifest shall pass `AgentManifest` validation and carry the agent's current name, provider, model, system prompt, enabled skill slugs, strategy and `ci_fail_on`.
  Verify: unit — parse the YAML, `AgentManifest.safeParse` succeeds, and every field equals the agent row. Includes a system prompt containing `:`, `#`, quotes and a line that looks like an instruction, which round-trips byte-for-byte.
- AC-8 [Ubiquitous] (US-2): The generated `.devdigest/memory.jsonl` shall be empty (0 bytes).
  Verify: unit — file `contents === ""`.
- AC-9 [Event] (US-2): WHEN the user selects a file in the Preview list, the wizard shall show that file's full contents in the viewer, with its path as the viewer header.
  Verify: unit — click a skill file → header shows its path, viewer shows its contents.
- AC-10 [Unwanted] (US-2): IF the edited workflow is not parseable YAML, THEN the wizard shall show a YAML parse error and disable Continue.
  Verify: unit — type `on: [` into the workflow viewer → error text visible, Continue disabled.
- AC-11 [Unwanted] (US-2): IF the preview request fails, THEN the wizard shall show an error state with a "Try again" action, keep Continue disabled and not retry automatically.
  Verify: unit — rejecting fetch mock → "Try again" button, one request only.
- AC-12 [Unwanted] (US-2): IF the built runner bundle `agent-runner/dist/index.js` is absent, THEN the API shall reject preview and install requests with error code `runner_bundle_missing` and a message naming the build command `cd agent-runner && pnpm build`.
  Verify: unit — service with the bundle source returning nothing → `AppError` with code `runner_bundle_missing` and that command in the message.
- ~~AC-13~~ removed: simplified (NG-7 records the diff-only limitation; notice deferred, NG-11).
- AC-83 [Ubiquitous] (US-2): The dev start script and the hermetic e2e runner shall build the runner bundle before they start the API.
  Verify: unit — a static check reads `scripts/dev.sh` and `scripts/e2e.sh` and asserts that each runs `pnpm build` in `agent-runner` before the API start command.
- AC-88 [Unwanted] (US-2): IF the user closes the wizard (header X, Escape or backdrop) with unsaved workflow edits, THEN the wizard shall ask for confirmation before discarding them, and stay open with the edits kept when the user cancels.
  Verify: unit — edit the workflow, press Escape → confirm prompt; cancel → dialog still open, edited text unchanged; confirm → dialog closed.

### Wizard: Configure (US-3)
- AC-14 [Event] (US-3): WHEN the wizard enters Configure for the first time in a session, it shall select the triggers `pull_request:opened` and `pull_request:synchronize`, leave `pull_request:reopened` unselected, and select "GitHub review" labelled "recommended".
  Verify: unit — the opened/synchronize checkboxes are `aria-checked="true"`, reopened is `"false"`, and the GitHub review radio is checked.
- AC-15 [Unwanted] (US-3): IF no trigger is selected, THEN the wizard shall disable Continue and show "Select at least one trigger".
  Verify: unit — uncheck both defaults → message shown, Continue disabled.
- AC-16 [Event] (US-3): WHEN the user changes the triggers or "Post results as", the wizard shall regenerate the workflow so that its `on.pull_request.types` list and its post-mode setting match the selection.
  Verify: unit (server) — generator with `triggers: ["opened"]`, `post_as: "none"` → parsed YAML has `types: [opened]` and the post-mode env equals `none`.
- AC-17 [Ubiquitous] (US-3): The Configure step shall show the note "Changing these options regenerates the workflow and replaces your edits."
  Verify: unit — note text present on Configure.
- AC-18 [Ubiquitous] (US-3): The Configure step shall show the hint "To block merges: set Fail CI on (CI tab) so the run exits non-zero, then add a required status check in the repo's GitHub branch protection. No GitHub App needed."
  Verify: unit — hint text present, and no rendered text contains "Requires a GitHub App".

### Wizard: Install and the export API (US-4)
- AC-19 [Event] (US-4): WHEN the wizard enters Install, it shall show two options:
  - "Open a PR with these files", selected and labelled "recommended", naming the target repo, the title "Add DevDigest CI review" and the number of generated files (the length of the Preview list);
  - "Copy files as a zip", with the note "add them manually".

  Verify: unit — the PR option card text includes the repo, the title and the count `6` for a 6-file fixture.
- AC-20 [Ubiquitous] (US-4): The Install step shall tell the user to add `OPENROUTER_API_KEY` to the repo's Actions secrets before the workflow runs, and that `GITHUB_TOKEN` is provided by GitHub automatically.
  Verify: unit — secret note text contains both names and no secret value.
- AC-21 [Ubiquitous] (US-4): The Install step shall show a "GitHub Action setup docs" link that opens GitHub's documentation on Actions secrets and required status checks in a new tab, with `rel="noopener noreferrer"`.
  Verify: unit — link has `target="_blank"`, the `rel` attribute, and an `https://docs.github.com/` href.
- AC-89 [Event] (US-4): WHEN the user clicks the copy button next to the secret name, the client shall copy `OPENROUTER_API_KEY` to the clipboard and announce "Copied" in a polite live region.
  Verify: unit — `navigator.clipboard.writeText` mock called with `"OPENROUTER_API_KEY"`; `getByRole("status")` contains "Copied".
- AC-22 [Event] (US-4): WHEN the user confirms Install with "Open a PR with these files", the API shall commit every generated file, including the user-edited workflow, to branch `devdigest/ci` as one commit based on the repo's default branch.
  Verify: it — `MockGitHubClient` records exactly one `commitFiles` call with `branch: "devdigest/ci"`, `base` equal to `repos.default_branch`, and files equal to the preview files with the edited workflow contents.
- AC-23 [Unwanted] (US-4): IF branch `devdigest/ci` exists but no open PR has it as head, THEN the API shall base the new commit on the current head of the default branch rather than on the old branch head.
  Verify: unit — GitHub mock with an existing branch and `findOpenPr → null` → the commit's parent is the default branch head.
- AC-24 [Event] (US-4): WHEN the commit succeeds, the API shall return in `CiExport.pr_url` the URL of the open PR whose head is `devdigest/ci`: an existing one is reused, otherwise a new PR into the default branch titled "Add DevDigest CI review" is opened.
  Verify: it — first install → `openPullRequest` called once with that title; second install with `findOpenPr` returning a URL → `openPullRequest` not called and the same `pr_url` returned.
- AC-25 [Ubiquitous] (US-4): During export, the API shall write to no branch other than `devdigest/ci`.
  Verify: unit — across all export tests, every `commitFiles.branch` equals `devdigest/ci` and no call targets the default branch.
- AC-26 [Ubiquitous] (US-4): The export API shall accept user-supplied contents only for the workflow file and shall regenerate every other file on the server at install time.
  Verify: unit — a request that tries to override the manifest or add a path outside the generated set → 422, or the override is ignored and the manifest equals the generator output (contract decides; assert no foreign path reaches `commitFiles`).
- AC-27 [Unwanted] (US-4): IF an export request's `target` is not `gha`, or its workflow contents exceed 64 KB or are not parseable YAML, THEN the API shall respond 422 and make no GitHub call. The `target` check is done by the `CiExportInput` Zod schema, which accepts only `gha`, before the handler runs.
  Verify: unit — `target: "circle"`, a 65 KB workflow and an invalid-YAML workflow → each 422; GitHub mock not called.
- AC-28 [Event] (US-4): WHEN an install succeeds, the API shall create or update the `ci_installations` row for (agent, repo, target), recording the install time, the exported agent version, the triggers and the post mode; a new row starts as `pending`, and an existing row keeps its status.
  Verify: it — install twice for the same agent and repo → one row; status `pending` after the first install; an `active` row stays `active` after re-install; `installed_at` advanced; stored agent version equals `agents.version`; stored triggers and post mode equal the request.
- AC-29 [State] (US-4): WHILE an install request is in flight, the wizard shall show "Installing…" on a disabled Install button. Back and close stay enabled.
  Verify: unit — pending mutation → button text "Installing…", `disabled`; Back stays enabled.
- AC-30 [Event] (US-4): WHEN an install succeeds, the wizard shall show a success state with a "View pull request" link to `pr_url`, and the CI tab installation list shall refetch.
  Verify: unit — resolved mutation → link href equals `pr_url`; the installations query is invalidated.
- AC-31 [Unwanted] (US-4): IF no GitHub token is configured, THEN the API shall reject install and refresh requests with error code `github_token_missing`, naming the secret key and never its value.
  Verify: unit — `SecretsProvider` mock without a token → `AppError` code `github_token_missing`; the message contains `GITHUB_TOKEN` and no token-shaped string.
- AC-32 [Unwanted] (US-4): IF any GitHub call fails during install (branch, commit or PR), THEN the API shall return error code `github_error` with GitHub's message and create no `ci_installations` row.
  Verify: unit — table test: `commitFiles` throws 403, `openPullRequest` throws 422 → each returns `github_error` with the mock's message; row count unchanged.
- ~~AC-33~~ merged into AC-32.
- ~~AC-34~~ merged into NFR-6.
- AC-35 [Unwanted] (US-4): IF an install fails, THEN the wizard shall show the API error message with "Try again", and keep every wizard selection and workflow edit.
  Verify: unit — rejected mutation → error text and "Try again" present; edited workflow text and selections preserved.
- AC-90 [Unwanted] (US-4): IF the agent's provider is not `openrouter`, THEN the export API shall reject preview and install requests with error code `provider_not_supported` and make no GitHub call.
  Verify: it — seeded agent switched to `provider: "openai"` → preview and install both return that code; GitHub mock not called.

### Wizard: zip fallback (US-5)
- AC-36 [Event] (US-5): WHEN the user confirms Install with "Copy files as a zip", the client shall build in the browser and download `devdigest-ci-<agent-slug>.zip`, containing exactly the previewed files, including workflow edits, at their repo-relative paths.
  Verify: unit — the zip helper returns bytes whose entry list equals the preview paths and whose workflow entry equals the edited text. Assert on a `Uint8Array`, not `Blob.arrayBuffer` (client/insights.md#jsdom has no Blob.prototype.arrayBuffer).
- AC-37 [Ubiquitous] (US-5): The zip path shall send no export or install request to the API, make no GitHub write and create no `ci_installations` row.
  Verify: unit — zip action → no export mutation fired, fetch mock records no install request.

### Generated workflow and runner (US-6)
- AC-38 [Ubiquitous] (US-6): The generated workflow shall reference no action outside the GitHub-owned `actions/` namespace, and shall run the bundled runner with `node .devdigest/runner/index.js`.
  Verify: unit — parse the YAML; every `uses:` value starts with `actions/`; one step's `run` invokes `node .devdigest/runner/index.js`; the string `devdigest/review-action` is absent.
- AC-39 [Ubiquitous] (US-6): The generated workflow shall declare `permissions` limited to `contents: read` and `pull-requests: write`.
  Verify: unit — parsed `permissions` deep-equals `{ contents: "read", "pull-requests": "write" }`.
- AC-40 [Ubiquitous] (US-6): The generated workflow shall trigger only on `pull_request` with the selected types, and shall never use `pull_request_target`.
  Verify: unit — `Object.keys(on)` equals `["pull_request"]`; the raw text has no `pull_request_target`.
- AC-41 [Unwanted] (US-6): IF the PR's head repository differs from its base repository (a fork PR), THEN the generated review job shall be skipped.
  Verify: unit — the job's `if:` compares `github.event.pull_request.head.repo.full_name` with `github.repository`.
- AC-42 [Ubiquitous] (US-6): The generated workflow shall load the runner, the agent manifest and the skills from the PR's base commit, not from the PR head.
  Verify: unit — the checkout step's `ref` resolves to `github.event.pull_request.base.sha`.
- AC-43 [Unwanted] (US-6): IF the base commit has no `.devdigest/runner/index.js` (for example on the install PR itself, before it merges), THEN the job shall finish successfully with a notice and run no review.
  Verify: unit — the review step is guarded by a presence check on `.devdigest/runner/index.js`, and the else-branch prints a `::notice::`.
- AC-44 [Ubiquitous] (US-6): The generated workflow shall pass these environment variables to the runner step:
  - `OPENROUTER_API_KEY` from `secrets.OPENROUTER_API_KEY`;
  - `GITHUB_TOKEN` from `secrets.GITHUB_TOKEN`;
  - `PR_NUMBER`;
  - the selected post mode as `DEVDIGEST_POST_AS`;
  - the agent slug as `DEVDIGEST_AGENT`.

  Verify: unit — the runner step `env` contains these five keys; secret values are only `${{ secrets.* }}` expressions; `DEVDIGEST_AGENT` equals the slug in the workflow filename.
- AC-45 [Ubiquitous] (US-6): The generated workflow shall upload `devdigest-result.json` as an artifact named `devdigest-result` even when the review step exits non-zero.
  Verify: unit — the upload step uses `actions/upload-artifact@v4` with `if: always()` and that name.
- AC-46 [Ubiquitous] (US-6): The generated workflow shall start with a comment header that carries the DevDigest generator version, the agent slug and the exported agent version.
  Verify: unit — the first lines match the header pattern; the agent version equals `agents.version`.
- AC-47 [Event] (US-6): WHEN `DEVDIGEST_POST_AS` is `github_review`, `pr_comment` or `none`, the runner shall post the result in that mode.
  Verify: unit — existing `agent-runner/src/run.test.ts` post-mode cases stay green; add a `main()` env test per value.
- AC-48 [Event] (US-6): WHEN `DEVDIGEST_AGENT` is set to a slug, the runner shall use `.devdigest/agents/<slug>.yaml` as its only manifest, so that several agents can be installed in one repo. If that file is absent, the runner fails with exit code 1, posts nothing, and prints an error naming the expected path.
  Verify: unit — fixture dir with two manifests and `DEVDIGEST_AGENT=security-reviewer` → that manifest is loaded and no "Expected exactly one agent manifest" error occurs. `DEVDIGEST_AGENT=missing` → `exitCode: 1`, `posted: null`, error contains `.devdigest/agents/missing.yaml`. With `DEVDIGEST_AGENT` unset, the existing single-manifest lookup is unchanged.
- ~~AC-85~~ merged into AC-48.

### Ingest of CI results (US-11)
- AC-49 [Ubiquitous] (US-11): The `CiResultArtifact` written by the runner shall also carry the deterministic verdict and the blocker count, as optional fields.
  Verify: unit — `buildResultArtifact` output includes both; `CiResultArtifact.safeParse` accepts both an artifact with them and a version-1 artifact without them.
- AC-50 [Event] (US-11): WHEN the user triggers Refresh on the CI Runs page or the CI tab, the API shall use the local GitHub token to fetch, for each GitHub Actions installation in the workspace, the completed runs of that agent's DevDigest workflow newer than the last one ingested, with their `devdigest-result` artifacts.
  Verify: unit — GitHub mock with 3 completed runs, 1 already ingested → 2 artifact fetches; it — refresh route persists 2 runs.
- AC-51 [Ubiquitous] (US-11): The API shall validate every artifact with `CiResultArtifact` before it persists any of its values.
  Verify: unit — the artifact parse path is the only source of persisted numbers; a fixture with `findings_count: "7"` is rejected.
- AC-52 [Unwanted] (US-11): IF a completed run's artifact is missing (including expired), larger than 1 MB or invalid, THEN the API shall record the run as `failed` with a reason, null findings and cost, and its GitHub run URL.
  Verify: unit — one table test: no artifact, 2 MB artifact, invalid JSON, schema-invalid JSON → four `failed` rows with distinct reasons; a following valid run is still ingested.
- AC-53 [Event] (US-11): WHEN a valid artifact is ingested, the API shall insert one `agent_runs` row with:
  - `source='ci'`;
  - the installation's workspace and agent;
  - status `done`;
  - findings count, cost, duration and blockers from the artifact;
  - `model` null (the artifact carries no model);
  - `pr_id` null, so CI runs stay out of PR run history, in-flight runs and the PR-list cost total.

  Verify: it — after refresh, `agent_runs` has the row with these values, `model IS NULL` and `pr_id IS NULL`; `GET /pulls/:id/runs` and the PR list `cost_usd` for seeded PR #482 are unchanged.
- AC-54 [Event] (US-11): WHEN a CI run is ingested, the API shall store its CI metadata in a `ci_runs` row linked to the `agent_runs` row: installation, PR number, GitHub run id, Actions job URL, CI status and verdict.
  Verify: it — the `ci_runs` row references the new `agent_runs` id and holds the job URL and verdict.
- AC-55 [Ubiquitous] (US-11): The API shall store each GitHub workflow run at most once, keyed on its GitHub run id, including when refreshes overlap.
  Verify: it — two concurrent refresh calls over the same mock runs → one `ci_runs` and one `agent_runs` row per run.
- ~~AC-56~~ removed: simplified (redundant; ingest writes only `done` or `failed`, per AC-52 and AC-53).
- ~~AC-57~~ removed: simplified (redundant; AC-53 leaves `pr_id` null).
- AC-58 [Unwanted] (US-11): IF GitHub returns a rate-limit or network error during a refresh, THEN the API shall stop the refresh, keep every run already stored, and return the error.
  Verify: unit — mock throws a rate-limit error on the 2nd installation → error response; runs from the 1st installation are persisted.
- ~~AC-59~~ removed: simplified (deferred; NG-11).
- AC-60 [Ubiquitous] (US-11): The API shall attribute an ingested run to the agent of the installation it came from, never to the `agent` name inside the artifact.
  Verify: unit — artifact with `agent: "Other Agent"` → row `agent_id` equals the installation's agent.

### CI Runs page (US-7)
- AC-61 [Event] (US-7): WHEN the user opens CI Runs from the global nav (`/ci-runs`), the page shall list the workspace's latest 100 CI runs, newest first. Each row shall show:
  - timestamp;
  - PR number, linking to the PR on GitHub;
  - repository;
  - agent;
  - verdict;
  - findings count;
  - cost;
  - duration;
  - a "View" link to the Actions job.

  Verify: unit — page test with 2 runs → rows in `ran_at` desc order with all columns; it — with 110 CI runs seeded, the list route returns `CiRun[]` of length 100, workspace-scoped, newest first.
- AC-62 [State] (US-7): WHILE the workspace has no CI runs, the CI Runs page shall show "No CI runs yet" and "Once you export an agent to CI, every automated review shows up here."
  Verify: unit — empty list → both strings.
- AC-63 [State] (US-7): WHILE a refresh is in flight, the CI Runs page shall show "Refreshing…" on a disabled Refresh button.
  Verify: unit — pending refresh mutation → disabled button with that text.
- AC-64 [Unwanted] (US-7): IF the CI runs list request fails, THEN the page shall show an error state with "Try again" and shall not retry automatically.
  Verify: unit — rejecting hook → retry button; the hook uses `retry: false`.
- AC-65 [Unwanted] (US-7): IF a refresh returns an error, THEN the page shall show the error message.
  Verify: unit — refresh mutation rejects with `{ code: "github_token_missing", message }` → the message is visible.
- AC-66 [Unwanted] (US-7): IF a run's cost, verdict or duration is null, or its agent was deleted, THEN the row shall show "—" for the missing value and "Deleted agent" for the agent.
  Verify: unit — fixture with nulls and `agent: null` → "—" and "Deleted agent".
- ~~AC-67~~ merged into AC-61 (latest 100 runs, no pagination).

### Agent CI tab (US-8)
- AC-68 [Ubiquitous] (US-8): The agent editor shall show a "CI" tab after the existing tabs, selected by `?tab=ci`.
  Verify: unit — `AgentEditor` with `tab="ci"` renders the CI tab panel; the tab label is "CI".
- AC-69 [Event] (US-8): WHEN the CI tab opens, it shall show the heading "CI deployment", a badge "Active in N repos" (N = the agent's installations with status `active`, meaning at least one CI run ingested), and the buttons "Update CI config" and "Add to CI".
  Verify: unit — 2 active and 1 pending installation → "Active in 2 repos"; both buttons present.
- AC-70 [Ubiquitous] (US-8): Each installation row shall show:
  - the repo full name;
  - a "GitHub Actions" badge;
  - the installation status as text: "Pending — no runs yet", or "Active" followed by the last run status (text with an icon) and the time since that run;
  - the exported agent version.

  Verify: unit — active row for `acme/payments-api` with a `succeeded` run 4 min ago → "Active", "succeeded", "4m ago", the badge and "v4"; a pending row → "Pending — no runs yet" and no run status.
- ~~AC-71~~ merged into AC-70.
- AC-72 [Event] (US-8): WHEN the user clicks the dashed "+ Add repository" row that closes the list, the CI tab shall open the same wizard as "Add to CI", for the repo selected in the app shell.
  Verify: unit — click → the same dialog as AC-1 opens, naming the shell repo.
- AC-73 [State] (US-8): WHILE the agent has no installations, the CI tab shall hide the "Active in N repos" badge, show "Not deployed to CI yet" and keep "Add to CI" enabled.
  Verify: unit — empty installations → no badge, empty text, enabled button.
- AC-74 [Ubiquitous] (US-8): The CI tab shall list the agent's 20 most recent CI runs below the installations, with the CI Runs page columns minus the agent column.
  Verify: unit — 25 runs for the agent → 20 rows, no agent column.
- AC-75 [Unwanted] (US-8): IF loading the CI tab data fails, THEN the CI tab shall show one error state with "Try again".
  Verify: unit — the CI tab data hook rejects → a single error state with a retry button.
- AC-84 [Event] (US-8): WHEN the first CI run of a `pending` installation is ingested, the API shall set that installation's status to `active`.
  Verify: unit — ingest the first run for a pending installation → status `active`, and the CI tab row (AC-70) changes from "Pending — no runs yet" to "Active"; an installation with no ingested runs stays `pending`.

### Fail CI on (US-9)
- AC-76 [Ubiquitous] (US-9): The CI tab shall show a "Fail CI on" single-choice control with Critical / Warning + / Never, mapped to the agent's `ci_fail_on` values `critical` / `warning` / `never`. It shall show the microcopy "Exit non-zero when a finding at or above this severity lands. Pair with a required status check to block merges."
  Verify: unit — `getByRole("radiogroup", { name: "Fail CI on" })` with 3 radios; the microcopy is present.
- AC-77 [Event] (US-9): WHEN the user picks a "Fail CI on" value, the client shall save it as `ci_fail_on` through `PUT /agents/:id` and mark the chosen option as checked.
  Verify: unit — click "Warning +" → request body `{ ci_fail_on: "warning" }`; radio `aria-checked="true"`. it — existing agents route persists the value (`server/src/modules/agents/routes.ts:55`).
- AC-78 [Unwanted] (US-9): IF the agent's stored `ci_fail_on` is `any`, THEN the control shall show a fourth option "Any" as checked; it shall not show "Any" for any other stored value.
  Verify: unit — agent with `ci_fail_on: "any"` → 4 radios, "Any" checked; `critical` → 3 radios.
- AC-79 [Unwanted] (US-9): IF saving "Fail CI on" fails, THEN the control shall revert to the previous value and show an error message.
  Verify: unit — rejected mutation → previously checked radio checked again, error text visible.

### Update CI config (US-10)
- ~~AC-80~~ removed: simplified (deferred; staleness detection, NG-11).
- AC-81 [Event] (US-10): WHEN the user clicks "Update CI config", the CI tab shall open the wizard for the repo selected in the app shell, with triggers and post mode prefilled from that repo's installation. Re-export reuses the open `devdigest/ci` PR (AC-24).
  Verify: unit — click → dialog names the shell repo; Configure shows the installation's stored triggers and post mode.
- AC-82 [State] (US-10): WHILE the agent has no installations, the CI tab shall disable "Update CI config".
  Verify: unit — empty installations → button `disabled`.

## Edge cases
- EC-1: The install PR triggers the new workflow before the runner exists on the base branch → AC-43 (source: design flow; AC-42 base-commit rule).
- EC-2: A repo already holds another agent's manifest. The runner requires exactly one `*.yaml` in `.devdigest/agents/` unless a slug is given → AC-48 (source: `agent-runner/src/manifest.ts:40-44`).
- EC-3: A classic PAT without the `workflow` scope can't create `.github/workflows/*` → AC-32, which surfaces GitHub's message (source: GitHub contents/Git Data API rule for workflow files).
- EC-4: Re-export while the `devdigest/ci` PR is still open → AC-24. The commit layers on the existing branch head (source: `server/src/adapters/github/octokit.ts:294-343`, `server/src/vendor/shared/adapters.ts:162`).
- EC-5: `devdigest/ci` exists from an earlier, closed or merged PR. The adapter would parent the new commit on the stale branch head → AC-23 (source: `server/src/adapters/github/octokit.ts:297-300`).
- EC-6: The repo's default branch isn't `main`, but `CiExportInput.base` defaults to `'main'` → AC-22 (source: `server/src/vendor/shared/contracts/eval-ci.ts:105`, `server/src/db/schema/repos.ts:15`).
- EC-7: A fork PR gets no secrets and a read-only token, and the runner leaves fork filtering to the workflow → AC-41 (source: `agent-runner/src/context.ts:30-32`).
- EC-8: The PR under review edits `.devdigest/agents/<slug>.yaml` (for example `ci_fail_on: never`) or the runner to switch off the gate → AC-42, NFR-4.
- EC-9: The runner hard-fails (bad manifest, LLM error) and writes no artifact → AC-52 (source: `agent-runner/src/run.ts:167-171`).
- EC-10: The gate triggers, so the job fails but the artifact exists. "Job failed" must not read as "run failed" → AC-49, AC-53 (source: `agent-runner/src/run.ts:159-166`).
- EC-11: `agent-runner/dist/` is gitignored, so a fresh clone has no bundle to ship → AC-12, AC-83 (source: `agent-runner/.gitignore:2`).
- EC-12: `post_as` isn't wired from the export to the runner; the runner falls back to `github_review` → AC-44 (source: insights: agent-runner/insights/INSIGHTS.md#Open Questions; `agent-runner/src/index.ts:25-33`).
- EC-13: An agent whose provider is `openai` or `anthropic` would still be run through `OpenRouterProvider` with its model id → AC-4, AC-90 (source: `agent-runner/src/index.ts:39`).
- EC-14: A CI row with `pr_id` set would join the PR-list cost total and the PR run history, which are feature-a surfaces → AC-53 (`pr_id` null) (source: `server/src/modules/pulls/routes.ts:184-192`, `server/src/modules/reviews/repository/run.repo.ts:79-91`; insights: server/insights.md#PR-list cost aggregation: sum latest completed run per distinct agent).
- EC-15: The boot reaper fails every `running` row regardless of source. Ingest writes only `done` or `failed` → AC-52, AC-53 (source: `server/src/modules/reviews/repository/run.repo.ts:127-134`).
- EC-16: The agent is deleted after install. `ci_installations` cascades, `ci_runs.ci_installation_id` and `agent_runs.agent_id` go null → AC-66 (source: `server/src/db/schema/ci.ts:8,16`, `server/src/db/schema/runs.ts:13`).
- ~~EC-17~~ removed: simplified (pointed only at removed AC-80; staleness detection deferred, NG-11).
- EC-18: The user edits the workflow in Preview, then changes Configure, which regenerates it → AC-17 (note).
- EC-19: GitHub rate limit during refresh → AC-58.
- EC-20: Artifact retention expired, or the user's workflow edit removed the upload step → AC-52.
- EC-21: Two refreshes overlap (Refresh on the page plus Refresh on the tab) → AC-55.
- EC-22: Two agents are exported to the same repo. Each gets its own workflow file and manifest, and both commit to `devdigest/ci`, sharing one open PR → AC-6, AC-24, AC-48.
- EC-23: The scaffolded i18n says the merge block "Requires a GitHub App", which contradicts the design → AC-18 (source: `client/messages/en/ci.json` `exportWizard.blockMergeDesc`).
- EC-24: `CiExportInput.triggers` defaults to `opened, synchronize, reopened`, but the design default leaves `reopened` off → AC-14 (source: `server/src/vendor/shared/contracts/eval-ci.ts:104`).
- EC-25: The vendored shared contracts are two hand-synced copies with known export drift → NFR-11 (source: insights: server/insights.md#Vendored shared contracts drift on comments, not fields — check fields, not files).
- EC-26: The kit Modal has no Escape handling and its header X is named "Close" → NFR-7 (source: insights: client/insights.md#Kit Modal: no Escape handling, header X is labelled "Close").
- EC-27: The stored `ci_fail_on` can be `any`, which the 3-option design lacks → AC-78 (source: `server/src/db/schema/agents.ts:25`).
- EC-28: An artifact's `agent` field is author-controlled text → AC-60.
- ~~EC-29~~ removed: simplified (skill-link staleness deferred, NG-11).
- EC-30: CI reviews lack repo-intel and project context, so they can differ from studio runs on the same PR → NG-7, an accepted limitation with no AC (source: `agent-runner/src/run.ts:118-127`).
- EC-31: Ingested CI runs have no `run_traces` row, so a trace drawer opened on one would find nothing → AC-53 (`pr_id` null) keeps them out of the PR surfaces that open traces (source: insights: server/insights.md#A `done` agent_run does not yet have a run_traces row).
- EC-32: The user closes the wizard by X, Escape or backdrop after editing the workflow → AC-88.
- EC-33: The workspace has no connected repository to export into → AC-87 (source: `client/messages/en/ci.json` `ciTab.noRepo`).
- EC-34: The install PR is still open, was closed unmerged, or no PR has triggered the workflow yet, so no CI run exists → the installation stays `pending`, and its row shows "Pending — no runs yet", until its first run is ingested (AC-84, AC-69, AC-70).
- EC-35: The workflow's `DEVDIGEST_AGENT` names a manifest that was renamed or removed → AC-48.

## Non-functional
- ~~NFR-1~~ removed: simplified (deferred; NG-11).
- ~~NFR-2~~ removed: simplified (deferred; NG-11).
- NFR-3 [security — OWASP A05 Injection]: Text from GitHub and from artifacts (agent name, run status, PR number, URLs) shall be rendered as React text. The client shall render a job or PR URL as a link only if it starts with `https://github.com/`.
  Verify: unit — a run with `github_url: "javascript:alert(1)"` renders no anchor; an agent name with `<img>` renders literally.
- NFR-4 [security — OWASP A08 Software and Data Integrity]: The runner, manifest and skills a CI job executes shall come from the PR's base commit, never from the PR head (AC-42).
  Verify: unit — the AC-42 test.
- NFR-5 [security — OWASP A02 Security Misconfiguration]: No secret value (LLM keys, GitHub token) shall appear in any generated file, the zip, an API response or a log line. The workflow shall reference secrets only as `${{ secrets.NAME }}`.
  Verify: unit — `SecretsProvider` mock with sentinel values; the generated files, preview/export response bodies and captured logs contain no sentinel.
- NFR-6 [security — OWASP A01 Broken Access Control]: Every CI route shall be workspace-scoped. An agent, repo, installation or run outside the caller's workspace shall get a not-found response, and the export routes shall then make no GitHub call.
  Verify: it — a second workspace's ids → 404 on the export, CI tab and run-list routes; GitHub mock not called on export.
- NFR-7 [a11y — WCAG 2.2 AA]:
  - The wizard shall be a labelled dialog that traps focus, closes on Escape (subject to AC-88) and returns focus to the button that opened it.
  - Targets and post modes shall be radio groups operable with arrow keys.
  - Trigger chips shall be named checkboxes.
  - The step indicator shall expose `aria-current`.
  - The copy button shall be named "Copy secret name".
  - Run and installation statuses shall use text, not colour only.

  Verify: unit — Escape closes the unedited dialog and focus returns to the trigger button; `getByRole("radio"|"checkbox"|"button", { name })` queries succeed; status badges contain text.
- NFR-8 [reliability]: Export shall be atomic. Either all generated files land in one commit on `devdigest/ci`, or the branch is unchanged.
  Verify: unit — GitHub mock that fails at commit creation → no ref create or update recorded.
- NFR-9 [LLM cost]: Preview, export and refresh shall make zero LLM calls from the studio.
  Verify: unit — container with `MockLLMProvider`; assert zero calls across the export and ingest tests.
- ~~NFR-10~~ removed: simplified (deferred; NG-11).
- NFR-11 [compatibility]: The `CiResultArtifact` additions shall be optional, so that artifacts from runner version 1 still parse. Every contract change shall be applied to both `server/src/vendor/shared` and `client/src/vendor/shared`.
  Verify: unit — a version-1 fixture parses; `grep -n` for each new field finds it in both vendored copies.
- ~~NFR-12~~ removed: simplified (deferred; NG-11).

## Inputs (provenance)
| Input | Source tag | Notes |
|-------|-----------|-------|
| Agent config (name, provider, model, system prompt, strategy, `ci_fail_on`, version) | [deterministic: `agents` table] | exported into the manifest |
| Enabled skill slugs and bodies | [deterministic: `agent_skills` + `skills` tables] | user-vetted instructions, exported raw |
| Runner bundle | [reused: `agent-runner/dist/index.js` build output] | built by the dev/e2e scripts (AC-83) |
| Target repo, default branch | [deterministic: `repos` table] | `default_branch` drives the PR base |
| Repo selection | [user: app shell repo selector] | the shell-selected repo; connected repos only |
| Target selection, triggers, post mode | [user: Export wizard] | Zod-validated |
| Edited workflow YAML | [user: Export wizard Preview editor] | ≤ 64 KB, YAML-parsed (AC-27) |
| "Fail CI on" value | [user: CI tab control] | saved via `PUT /agents/:id` |
| GitHub token | [deterministic: `SecretsProvider`] | never echoed (NFR-5) |
| Workflow run list, conclusions, job URLs | [deterministic: GitHub REST API] | foreign data |
| `devdigest-result.json` artifact | [llm: reviewer agent in CI, via agent-runner] | foreign, Zod-validated (AC-51) |
| PR title/body seen by the runner in CI | [user: PR author on GitHub] | wrapped as untrusted by reviewer-core |

## Untrusted inputs
- `devdigest-result.json` is produced in the target repo's CI from LLM output and could be crafted by anyone who can change that repo's workflow → treated as data: validated with `CiResultArtifact` before use (AC-51), size-capped and failed closed (AC-52), the agent attributed from the installation, not the artifact (AC-60), and rendered as text (NFR-3).
- GitHub workflow-run metadata (status, URLs) and GitHub error messages are foreign → URLs rendered as links only under `https://github.com/`, and messages rendered as text (NFR-3); runs stored once per GitHub run id (AC-55).
- The edited workflow YAML is user text committed to the user's own repo and never executed by the studio → size and YAML check (AC-27); only that file accepts user content (AC-26).
- Agent system prompts and skill bodies are user-authored and may contain prompt-like text → serialized as data into the manifest so that YAML round-trips exactly (AC-7). Skill bodies stay unwrapped, matching studio behaviour (server/insights.md#Never wrap skill bodies in wrapUntrusted).
- PR diff, title and body in CI are author-controlled → the runner uses reviewer-core's `assemblePrompt` / `wrapUntrusted` with `INJECTION_GUARD`, plus the mandatory grounding gate (`agent-runner/src/run.ts:111-127`). The gate and exit code come from grounded findings and `ci_fail_on`, never the model's verdict (`agent-runner/src/run.ts:130-138`). Fork PRs are excluded (AC-41) and the gate config comes from the base commit (AC-42).

## Module interactions
| Module | Interaction | Contract / surface | Change? |
|--------|-------------|--------------------|---------|
| server (new `ci` module) | preview, export/install, CI tab data, run list, refresh/ingest | `POST /agents/:id/export-ci` (`CiExportInput` → `CiExport`), a preview surface returning `CiFile[]`, `GET /agents/:id/ci`, `GET /ci/runs` (`CiRun`, latest 100), `POST /ci/runs/refresh` | new |
| server (agents) | "Fail CI on" save; agent version recorded at export | `PUT /agents/:id` (`ci_fail_on`), `agents.version` | read-only (reused) |
| server (db) | installation record; CI run metadata; CI rows in the shared runs model | `ci_installations` (+ status `pending`/`active`, exported agent version, triggers, post mode); `ci_runs` (+ link to `agent_runs`, GitHub run id, verdict); `agent_runs` rows with `source='ci'`, `pr_id` null (no schema change) | changed |
| server (adapters) | commit, PR open/reuse; list workflow runs and download artifacts | `GitHubClient.commitFiles` / `openPullRequest` / `findOpenPr` (reused); new workflow-run and artifact methods on `GitHubClient` (`@devdigest/shared` `adapters.ts`) | changed |
| shared contracts (`@devdigest/shared`, both vendored copies) | see the list below | `CiExportInput`, `CiExport`, `CiInstallation`, `CiRun`, `CiResultArtifact` (`contracts/eval-ci.ts`). Consumers: server, client, agent-runner (via alias to the server copy). mcp does not consume them | changed |
| agent-runner | manifest by `DEVDIGEST_AGENT` slug, with a missing-manifest failure; extended artifact (verdict, blockers); post mode from `DEVDIGEST_POST_AS` (existing) | runner env contract, `CiResultArtifact` | changed |
| reviewer-core | review pipeline used by the runner in CI | `reviewPullRequest`, `toReviewPayload`, `countBlockers`, `gateTriggered` | read-only |
| client | agent CI tab, Export wizard (browser-built zip, copy button, discard confirm), `/ci-runs` page, CI hooks, i18n | new hooks over the routes above; `messages/<locale>/ci.json`; nav key `ci-runs` already wired (`client/src/components/app-shell/helpers.ts:38`) | new |
| repo scripts | build the runner bundle before the API starts | `scripts/dev.sh`, `scripts/e2e.sh` | changed |
| feature-a surfaces (PR list, multi-run service) | must stay unaffected by CI rows | `server/src/modules/pulls/routes.ts`, `multi_agent_runs` | none (guarded by AC-53: `pr_id` null) |
| mcp | none | — | none |

The shared contract changes in `contracts/eval-ci.ts` are:
- `CiExportInput`: `target` accepts only `gha`; a workflow override field; default triggers `opened` + `synchronize`; base taken from the repo's default branch;
- `CiInstallation`: status, exported agent version, triggers, post mode;
- `CiRun`: verdict, repo, agent;
- `CiResultArtifact`: optional verdict and blockers;
- new error codes `runner_bundle_missing`, `provider_not_supported`, `github_token_missing`, `github_error`.

## Traceability
| US | AC / NFR | EC | Verify (level) | Design ref |
|----|----------|----|----------------|------------|
| US-1 | AC-1, AC-2, AC-3, AC-4, AC-86, AC-87, NFR-7 | EC-13, EC-26, EC-33 | unit | 2.png: target tiles, stepper |
| US-2 | AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-83, AC-88, NFR-9 | EC-11, EC-30, EC-32 | unit, it | 3.png: file list, editable workflow |
| US-3 | AC-14, AC-15, AC-16, AC-17, AC-18 | EC-18, EC-23, EC-24 | unit | 4.png: triggers, post-as, hint |
| US-4 | AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-35, AC-89, AC-90, NFR-5, NFR-6, NFR-8 | EC-3, EC-4, EC-5, EC-6 | unit, it | 5.png: install options, secret note, docs link |
| US-5 | AC-36, AC-37 | — | unit | 5.png: "Copy files as a zip" |
| US-6 | AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, AC-47, AC-48, NFR-4 | EC-1, EC-2, EC-7, EC-8, EC-12, EC-22, EC-35 | unit | 3.png: workflow body |
| US-7 | AC-61, AC-62, AC-63, AC-64, AC-65, AC-66, NFR-3 | EC-16 | unit, it | text: CI Runs page |
| US-8 | AC-68, AC-69, AC-70, AC-72, AC-73, AC-74, AC-75, AC-84 | EC-34 | unit | 1.png: header, repo rows, "+ Add repository" |
| US-9 | AC-76, AC-77, AC-78, AC-79 | EC-27 | unit, it | 1.png: "Fail CI on" |
| US-10 | AC-81, AC-82 | — | unit | 1.png: "Update CI config" |
| US-11 | AC-49, AC-50, AC-51, AC-52, AC-53, AC-54, AC-55, AC-58, AC-60, NFR-11 | EC-9, EC-10, EC-14, EC-15, EC-19, EC-20, EC-21, EC-25, EC-28, EC-31 | unit, it | text: ingest into `agent_runs` `source='ci'` |

Removed or merged, so not traced: AC-13, AC-33 (→ AC-32), AC-34 (→ NFR-6), AC-56, AC-57, AC-59, AC-67 (→ AC-61), AC-71 (→ AC-70), AC-80, AC-85 (→ AC-48), AC-91, NFR-1, NFR-2, NFR-10, NFR-12, EC-17, EC-29.

## Design review
| # | Screen / element | Finding | Kind | Decision |
|---|------------------|---------|------|----------|
| D-1 | 1.png CI tab | No state for an agent with zero installations | missing state | Accepted → AC-73, AC-82 |
| D-2 | 1.png CI tab | The request asks for CI run history, but the design shows none | missing state | Accepted → AC-74 |
| D-3 | 1.png CI tab | No loading or error states for the tab data or the "Fail CI on" save | missing state | Accepted → AC-75, AC-79 |
| D-4 | 1.png repo rows | The request asks for workflow version, but the design shows none; no row for "installed, no runs yet" | missing state | Accepted → AC-70 ("Pending — no runs yet"), AC-84 |
| D-5 | 1.png status pills | "succeeded" is green text; failed and blocked states need non-colour cues | a11y | Accepted → NFR-7 |
| D-6 | 1.png "Fail CI on" | Three options, but the stored enum has four (`any`); the same field is also editable in the Config tab (`ConfigTab.tsx:118`) | consistency | Accepted → AC-76, AC-78 (shared `agents.ci_fail_on`; "Any" only when stored) |
| D-7 | 1.png tabs | A "Stats" tab appears in the design but isn't built (`AgentEditor/constants.ts:10`) | consistency | Rejected: out of scope (NG-6) |
| D-8 | 2.png Target | CircleCI, Jenkins and Generic CLI tiles look as selectable as GitHub Actions | interaction | Accepted → AC-3 ("coming soon"); the API accepts only `gha` (AC-27) |
| D-9 | 3.png Preview list | The bundled runner isn't in "Files to create", though it ships in the same PR | edge case | Accepted → AC-6, AC-19 |
| D-10 | 3.png workflow body | Runs `node .devdigest/runner.mjs review --agent …`, while the runner documents `.devdigest/runner/index.js` and takes no CLI args (`agent-runner/README.md`, `agent-runner/src/index.ts:30-33`) | consistency | Accepted → AC-6, AC-38, AC-44, AC-48 (keep `.devdigest/runner/index.js`, slug via `DEVDIGEST_AGENT`; the design's `runner.mjs` command is not used) |
| D-11 | 3.png editable workflow | No validation state for a broken edit | missing state | Accepted → AC-10, AC-27 |
| D-12 | 3.png workflow body | Shows `types: [opened, synchronize, reopened]`, but Configure defaults `reopened` off | consistency | Accepted → AC-14, AC-16 |
| D-13 | 3.png/4.png step order | Preview comes before Configure, so a Configure change regenerates a workflow the user may have edited | interaction | Accepted → AC-17 (note). Confirm prompt deferred (NG-11). Swapping the step order: Rejected: user declined |
| D-14 | 4.png hint | The design says "No GitHub App needed", but scaffolded i18n `blockMergeDesc` says "Requires a GitHub App" | consistency | Accepted → AC-18 |
| D-15 | 4.png/5.png | No step tells the user to add the LLM key to the repo's Actions secrets; the first CI run would fail | missing state | Accepted → AC-20 |
| D-16 | 5.png Install | No in-flight, success or error states | missing state | Accepted → AC-29, AC-30, AC-35 |
| D-17 | 5.png PR card | "with the 5 generated files" must count every file that ships, runner included | edge case | Accepted → AC-19 |
| D-18 | 5.png docs link | Link target unspecified | interaction | Accepted → AC-21 |
| D-19 | wizard close (X) | Closing after editing the workflow silently discards the edits | UX improvement | Accepted → AC-88 |
| D-20 | wizard chrome | The stepper uses colour only; no focus trap or Escape (the kit Modal lacks Escape) | a11y | Accepted → AC-2, NFR-7 |
| D-21 | CI Runs page (no screenshot) | The scaffolded i18n carries filters (last 7 days, agent, repo, status) and an "auto-refresh on" label that the request doesn't mention | UX improvement | Rejected: user declined (NG-9) |
| D-22 | nav "CI Runs" | Nav key and route `/ci-runs` already wired (`app-shell/helpers.ts:38`, `messages/en/shell.json:28`) | consistency | Accepted → AC-61 |
| D-23 | nav chrome | Memory, Multi-Agent Review and Agent Performance items belong to other features (and feature-a) | consistency | Rejected: out of scope (NG-5, NG-6) |
| D-24 | 1.png repo rows | Nothing shows that an installed config is stale after the agent changes | edge case | Rejected: simplified, deferred (NG-11) |
| D-25 | 5.png secret note | A "copy" button for the secret name `OPENROUTER_API_KEY` would remove a typo-prone step | UX improvement | Accepted → AC-89 |

## [NEEDS CLARIFICATION]
None.

Resolved by the user on 2026-12-19; each kept here for traceability, with the item it now drives (simplified on the same day, see NG-11):
- ~~Q-1~~ resolved: pull on Refresh with the local GitHub token → AC-45, AC-50, AC-58, NG-2.
- ~~Q-2~~ resolved: one `agent_runs` row (`source='ci'`) plus a linked `ci_runs` row → AC-53, AC-54, AC-55.
- ~~Q-3~~ resolved: `pr_id` stays null → AC-53.
- ~~Q-4~~ resolved, then simplified: `pending` at install, `active` once the first CI run is ingested; version = agent version plus generator version in the header; staleness deferred → AC-28, AC-46, AC-69, AC-70, AC-84.
- ~~Q-5~~ resolved: CircleCI, Jenkins and Generic CLI show "coming soon" → AC-3, AC-27 (`target` accepts only `gha`), NG-3.
- ~~Q-6~~ resolved: zip built in the browser, no installation row → AC-36, AC-37.
- ~~Q-7~~ resolved: `agents.ci_fail_on` with three options; "Any" only when stored → AC-76, AC-77, AC-78.
- ~~Q-8~~ resolved: `OPENROUTER_API_KEY` only; export blocked for agents not on OpenRouter → AC-4, AC-20, AC-44, AC-90, NG-10.
- ~~Q-9~~ resolved: `.devdigest/runner/index.js`, one `devdigest-review-<slug>.yml` per agent, manifest picked by slug → AC-6, AC-38, AC-44, AC-48.
- ~~Q-10~~ resolved: read `agent-runner/dist/index.js`, `runner_bundle_missing` when absent; the dev and e2e scripts build it → AC-12, AC-83.
- ~~Q-11~~ resolved, then simplified: optional `verdict` and `blockers` on the artifact (`model` deferred, NG-11) → AC-49, AC-53, AC-54, AC-61.
- ~~Q-12~~ resolved, then simplified: the shell-selected repo everywhere, with no picker → AC-72, AC-81, AC-86, AC-87.
- ~~Q-13~~ resolved: discard confirm (AC-88) and secret copy button (AC-89) accepted; step-order swap and CI Runs filters/auto-refresh declined (D-13, D-21, NG-9).
