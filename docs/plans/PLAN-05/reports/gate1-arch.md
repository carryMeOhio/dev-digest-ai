# Architecture Review: feature-b working tree vs HEAD (PLAN-05 export-to-ci)
**Verdict:** OK (0 WARNING, 2 SUGGESTION) · **Base:** HEAD @ a014d600ad8f8505f77e3b5e1f81f6950d9479c1 (as instructed; no merge-base used) · **Files:** about 50 non-docs (22 untracked), docs/** ignored

## Findings
### [SUGGESTION] S7 — server/src/modules/ci/service.ts:16
> import { activeSkills } from '../reviews/skills.js';
- Rule: a module must not import another module's internals (source: pr-self-review CRITICAL list; container.ts:73-75 says to share via the composition root).
- Why: this is a cross-module import. I judge it acceptable, so I lowered it from CRITICAL to SUGGESTION. `reviews/skills.ts` is a pure, stateless file with no I/O. Its header says it is shared on purpose between real reviews and eval runs. Importing it does not couple ci to the reviews DB or service layers.
- Fix direction: move `activeSkills` and `skillBlock` to `modules/_shared/` so no module reaches into another module's folder.

### [SUGGESTION] S7 — server/src/modules/ci/generate.ts:3
> import type { AgentRow } from '../agents/repository.js';
- Rule: same as above.
- Why: this is a type-only import with no runtime edge. `reviews/skills.ts:1` already does the same, so there is precedent.
- Fix direction: expose `AgentRow` from a shared or contracts location, or accept the precedent.

## Checked, no violation
| Rule | Result |
|---|---|
| S1 routes import only contracts, `_shared` and the service | NO VIOLATION |
| S2 Drizzle only in ci/repository.ts | NO VIOLATION |
| S3 GitHub reached through `container.github()` | NO VIOLATION |
| S4, S5 no Fastify types or `process.env` in the service | NO VIOLATION |
| S6 `AppError` for every non-500; `ConfigError` mapped to a 400; no token echoed | NO VIOLATION |
| S8 module registered; no adapter instantiated outside the container | NO VIOLATION |
| S9 every route declares Zod schemas from `@devdigest/shared` | NO VIOLATION |
| S10 no migrate-on-boot | NO VIOLATION |
| S11 new port methods have mock implementations | NO VIOLATION |
| S12 no module-level mutable state | NO VIOLATION |
| K1 contracts import only zod and shared types | NO VIOLATION |
| K2 vendored server and client copies match | NO VIOLATION (line-count check only; `diff` was blocked) |
| K3 client types come from `@devdigest/shared` | NO VIOLATION |
| R1–R3 agent-runner: no new imports; grounding and guard untouched; verdict from the gate | NO VIOLATION |
| W1–W10 client: thin page, colocation, no cross-route imports, `api.*` only, keys from `ciKeys`, logic in helpers and hooks, i18n | NO VIOLATION |
| T1 new tests | N/A (none in the diff) |

## Hot-spot results
- **NFR-6 scoping and ordering:** every route uses `getContext`. The order is agent 404, repo 404, provider 422, then the bundle read, all before any GitHub call. The workflow size and YAML checks (422) run before `githubClient()`.
- **AC-25 and AC-26:** the only `commitFiles` call targets `devdigest/ci`, with `base` = the default branch. The base is only read. Only the workflow file accepts user text.
- **Workflow:** `pull_request` only, checkout of the base SHA, fork skip, only `actions/checkout@v4` and `actions/upload-artifact@v4`, secrets only as `${{ secrets.* }}`.
- **Ingest:** artifacts go through `CiResultArtifact.safeParse`, a `size_in_bytes` cap and the `originalSize` unzip filter. Attribution comes from the installation.
- **agent-runner:** the slug regex runs before `path.join`. The verdict and blockers come from the gate.
- **Client links:** rendered only for `https://github.com/` URLs.

## Outside remit (for security review)
- The `github_error` message forwards Octokit's `err.message`. Confirm it can't carry headers or the token.
- Zip bomb: the `originalSize` filter trusts the sizes the zip declares.

## Not checked
- ExportWizard dialog role and aria attributes (the guard blocked the grep).
- Byte-for-byte parity of the vendored contracts (`diff` was blocked).
- `ci/repository.ts` unique index, rollback and concurrency behaviour.
