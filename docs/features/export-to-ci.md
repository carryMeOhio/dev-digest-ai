# Export to CI

> Type: reference · Packages: server, client, agent-runner · Last verified: 2026-12-19 @ a014d60 (uncommitted working tree; tests pending)

## Summary
An agent author deploys an agent to GitHub Actions through a four-step wizard (Target, Preview, Configure, Install). The server generates the files, then opens or updates a `devdigest/ci` pull request, or the client offers a zip instead. The generated workflow runs the bundled `agent-runner` on pull requests. On **Refresh**, the server pulls completed workflow runs and their `devdigest-result` artifact back into `agent_runs` (`source='ci'`) and `ci_runs`. Results show on the global CI Runs page (`/ci-runs`) and on the agent's CI tab (`/agents/<id>?tab=ci`). Spec: [`SPEC-05`](../specs/SPEC-05-export-to-ci.md).

## How it works
```mermaid
sequenceDiagram
  participant UI as Wizard / CI tab
  participant R as ci/routes.ts
  participant S as CiService
  participant G as generate.ts
  participant GH as GitHubClient
  participant DB as Postgres
  UI->>R: POST /agents/:id/export-ci/preview
  R->>S: preview(ws, agentId, input)
  S->>G: generateFiles (no GitHub call, no DB write)
  S-->>UI: CiFile[] (5 + n files)
  UI->>R: POST /agents/:id/export-ci
  R->>S: install(ws, agentId, input)
  S->>GH: findOpenPr, commitFiles, openPullRequest (branch devdigest/ci)
  S->>DB: upsert ci_installations
  S-->>UI: CiExport (pr_url)
  UI->>R: POST /ci/runs/refresh
  R->>S: refresh(ws)
  loop each gha installation
    S->>GH: listWorkflowRuns, getRunArtifact
    S->>DB: ingestRun (agent_runs + ci_runs, one transaction)
  end
  S-->>UI: { ingested }
```

- **Guard before any GitHub call:** the agent must exist in the workspace (404 `agent_not_found`), the repo must be known (404 `repo_not_found`), the provider must be `openrouter` (422 `provider_not_supported`), and the runner bundle must be readable (500 `runner_bundle_missing`, message names `cd agent-runner && pnpm build`) ([`service.ts`](../../server/src/modules/ci/service.ts) `prepare`).
- **Generated files:** the manifest `.devdigest/agents/<slug>.yaml`, one `.devdigest/skills/<skill-slug>.md` per enabled skill (`activeSkills`), an empty `.devdigest/memory.jsonl`, the bundle `.devdigest/runner/index.js`, and `.github/workflows/devdigest-review-<slug>.yml`. Only the workflow is editable ([`generate.ts`](../../server/src/modules/ci/generate.ts)). Slugs derive from the agent name.
- **Install:** a user-edited workflow must be at most 64 KB and parse as YAML, else 422 `invalid_workflow`. A missing token maps to 400 `github_token_missing`. Any GitHub failure becomes 502 `github_error` and no installation row is written. Commits target only `devdigest/ci`, based on the repo's default branch. When no PR is open, `resetToBase` re-parents the branch on the base head; an open PR is reused ([`service.ts`](../../server/src/modules/ci/service.ts) `install`). Re-install keeps an existing installation's status (a new row starts `pending`).
- **Ingest:** the workflow run list is filtered to run ids not yet stored, then processed oldest first. The artifact is size-capped at 1 MB and validated with `CiResultArtifact`. A valid artifact gives `succeeded` (findings above 0) or `no_findings`. A missing, oversized or invalid artifact gives a `failed` record. The artifact's own `agent` field is ignored; attribution comes from the installation ([`ingest.ts`](../../server/src/modules/ci/ingest.ts)). The unique index on `ci_runs.github_run_id` keeps overlapping refreshes from double-inserting. A GitHub error stops the refresh; runs already stored stay. Preview, install and refresh make no LLM calls.
- **Generated workflow:** triggers on `pull_request` only (never `pull_request_target`), checks out the base commit, skips fork PRs, uses only `actions/*` actions, and references secrets only as `${{ secrets.NAME }}` (`OPENROUTER_API_KEY`; `GITHUB_TOKEN` is automatic). It selects the manifest with `DEVDIGEST_AGENT=<slug>` and uploads `devdigest-result.json` with `if: always()`.
- **Runner:** `loadManifest` takes an optional slug, validated against `^[a-z0-9][a-z0-9-]*$`. The artifact gains optional `verdict` and `blockers`, derived from the deterministic gate, not the model ([`agent-runner/src/`](../../agent-runner/src/)).

## Components
| Path | Role |
|------|------|
| `server/src/modules/ci/routes.ts` | HTTP surface, workspace-scoped through `getContext` |
| `server/src/modules/ci/service.ts` | Guard, preview, install, tab data, run list, refresh |
| `server/src/modules/ci/generate.ts`, `constants.ts` | Pure file generation; branch, title and size limits |
| `server/src/modules/ci/ingest.ts` | Artifact to record mapping (pure) |
| `server/src/modules/ci/repository.ts` | Drizzle access, including the ingest transaction |
| `server/src/adapters/github/octokit.ts`, `mocks.ts` | `resetToBase`, `listWorkflowRuns`, `getRunArtifact`; mock options |
| `agent-runner/src/{manifest,run,artifact,index}.ts` | Slug-selected manifest, verdict and blockers in the artifact |
| `scripts/dev.sh`, `scripts/e2e.sh` | Build the runner before the API starts |
| `client/src/lib/hooks/ci.ts` | Data hooks (keys in `keys.ts`) |
| `client/src/components/ci/CiRunsTable/` | Table shared by the CI Runs page and the CI tab |
| `client/src/app/ci-runs/` | `/ci-runs` page and `CiRunsView` (Refresh, empty, error states) |
| `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/` | Installations, Fail CI on, run list |
| `.../CiTab/_components/ExportWizard/` | Four-step wizard, zip fallback, discard confirm |

## Contracts / API
Zod schemas: [`server/src/vendor/shared/contracts/eval-ci.ts`](../../server/src/vendor/shared/contracts/eval-ci.ts) and `adapters.ts` in the same tree. The client copy is kept identical.

| Method | Path | Notes |
|--------|------|-------|
| POST | `/agents/:id/export-ci/preview` | Body `CiExportInput`; returns `CiFile[]` |
| POST | `/agents/:id/export-ci` | Body `CiExportInput`; returns `CiExport` |
| GET | `/agents/:id/ci` | `CiTabData`: installations plus the 20 latest runs |
| GET | `/ci/runs` | `CiRun[]`, latest 100 |
| POST | `/ci/runs/refresh` | `CiRefreshResult` (`{ ingested }`) |

## Data model
Migration `0018_careless_darwin.sql`:
- `ci_installations` gained `status` (default `pending`), `agent_version`, `triggers`, `post_as`, `workflow_file`, and a unique index on (agent, repo, target).
- `ci_runs` gained `agent_run_id` (FK to `agent_runs`, cascade), `github_run_id` (unique), `verdict`, `repo`.
- `agent_runs` is unchanged; CI rows have `source='ci'`, no PR and no model.

Migrations are not applied on boot; run `pnpm db:migrate`.

## Configuration
No new env vars. Needs `GITHUB_TOKEN` (through `SecretsProvider`) for install and refresh. The target repo needs an `OPENROUTER_API_KEY` Actions secret. `agent-runner/dist/index.js` must exist, so run `cd agent-runner && pnpm build` (the dev and e2e scripts do this). A classic token without the `workflow` scope can't create workflow files; GitHub's message is returned as `github_error`.

## Limitations
- OpenRouter agents only; CircleCI, Jenkins and Generic CLI are shown as coming soon.
- Two agents with the same name in one repo share a slug, so the second export overwrites the first.
- "View" links to the workflow run, not a job.
- Runs are pulled on demand only (Refresh); no auto-refresh and no filters.
- Known security notes (from `/security-review`, no high-confidence findings):
  - Fork PRs use the PR's own workflow file, so they can upload a fake but schema-valid result artifact. The impact is misleading dashboard data only.
  - The runner's diff parser ([`agent-runner/src/diff.ts:39`](../../agent-runner/src/diff.ts)) can be tricked by crafted file names into skipping a file from the AI review.
- Tests are pending: 94 checks are deferred, so no acceptance criterion is marked verified and SPEC-05 stays `approved`. Eight items (migrate, runner `pnpm build`, manual smoke) couldn't be verified in the run.
- Some `ci.json` keys are unused (`exportWizard.blockMergeTitle`, `installCardTitle`, `runs.autoRefresh`, `runs.filters.*`).

## Sources
PLAN-05 (Export to CI), Gate 2 final (`gate2-final-2.md`): `VERIFIED_WITH_GAPS` (tests pending; typecheck and existing suites pass: server 580 unit and 126 integration, agent-runner 23, client 507). Base commit a014d60, uncommitted changes. Code read: `server/src/modules/ci/*`, `server/src/db/migrations/0018_careless_darwin.sql`, `agent-runner/src/diff.ts`.
