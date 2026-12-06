# Project Context

> Type: reference · Packages: server, client, reviewer-core, @devdigest/shared · Last verified: 2026-12-06 @ 3bacd2a (uncommitted working tree)

## Summary
Project Context lets a reviewer attach Markdown documents from a repo (specs, ADRs, `insights.md`, READMEs) to agents and skills. At review time the current text of the attached documents goes into the prompt as untrusted data, within a per-run token budget. The run trace records which documents were included or skipped, and why. It is a read-only mirror of the clone: no editing, no chunking, no embeddings, no LLM calls. Spec: [SPEC-01](../specs/SPEC-01-project-context.md).

## How it works
```mermaid
sequenceDiagram
    participant UI as Client (page and Context tabs)
    participant API as server modules/context
    participant DB as Postgres
    participant Git as GitClient (clone)
    participant RX as RunExecutor
    participant RC as reviewer-core

    UI->>API: GET /repos/:id/context/docs
    API->>Git: listTrackedFiles, readFileBytes
    API-->>UI: docs with category, tokens, status
    UI->>API: PUT /agents/:id/context/:repoId (ordered paths)
    API->>DB: replace agent_context_docs rows
    RX->>API: resolveProjectContext (run-context.ts)
    API->>DB: agent docs, linked enabled skills, skill docs
    API->>Git: readFileBytes per doc
    API-->>RX: docs, applied[], tokens
    RX->>RC: reviewPullRequest(specs = included docs)
    RC-->>RX: prompt with ## Project context
    RX->>RX: trace.context_docs, trace.specs_read
```

Run-time resolution (`server/src/modules/context/run-context.ts`):
1. Effective list = the agent's attachments for the PR's repo in order, then each linked skill's attachments (only when both the skill and the agent-skill link are enabled), keeping the first occurrence of each path (`run-context.ts:39-55`).
2. Each doc is read from the clone's working tree (last sync), never the PR head. A doc is skipped with a reason: `repo_unavailable`, `missing`, `too_large`, `unreadable`, `outside_clone` or `budget` (`run-context.ts:88-123`).
3. Tokens are counted on the doc as wrapped for the prompt. The first doc that would exceed the budget, and every later doc, is skipped with `budget` (`run-context.ts:119-123`).
4. The Live Log gets one info line per doc and one summary line (`run-context.ts:84,128,131`).

Failure in the attachment lookup does not fail the run: `run-executor.ts:223-231` logs that it continues without project context. When no doc is included, `specs` is not passed, so the prompt is unchanged (`run-executor.ts:253`). The trace gets `specs_read` (included paths) and `context_docs` (every effective doc) at `run-executor.ts:339-341`.

## Components
| Path | Role |
|------|------|
| `server/src/modules/context/routes.ts` | Routes (below) |
| `server/src/modules/context/service.ts` | List, content, rescan, attachments, budget |
| `server/src/modules/context/repository.ts` | Only file that uses Drizzle in this module |
| `server/src/modules/context/scan-cache.ts` | Cached scan snapshot (`scanned_at`) |
| `server/src/modules/context/helpers.ts`, `constants.ts` | Eligibility, categoriser, strict UTF-8 decode; limits |
| `server/src/modules/context/run-context.ts` | Run-time resolution and budget |
| `server/src/modules/reviews/run-executor.ts` | Calls the resolver, fills the trace |
| `server/src/adapters/git/simple-git.ts` | `listTrackedFiles`, `readFileBytes` on the `GitClient` port |
| `reviewer-core/src/prompt.ts` | Labelled untrusted block per doc (`renderProjectContextDoc`, `PROJECT_CONTEXT_HEADING`), label escaping |
| `client/src/app/repos/[repoId]/context/` | Project Context page (`ProjectContextView`, `AttachToMenu`) |
| `client/src/components/project-context/` | Shared `ContextDocsEditor`, `DocPreview`, `CategoryChip` |
| `client/src/lib/hooks/context.ts` | Data hooks |
| `client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/` | Agent Context tab |
| `client/src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/` | Skill Context tab |
| `client/src/vendor/ui/nav.ts:26` | "Project Context" nav item |
| `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/` | Prompt block and "Specs read" in the trace drawer |

## Contracts / API
Schemas live in `@devdigest/shared` (`contracts/platform.ts`, `contracts/trace.ts`; edited identically in both vendored copies): `ContextDocList`, `ContextDocContent`, `ContextDocQuery`, `ContextAttachments`, `ContextAttachmentsUpdate`, `ContextDocApplied`, and `RunTrace.context_docs` (`.default([])`, so old traces still parse).

| Route | Purpose |
|-------|---------|
| `GET /repos/:id/context/docs` | Tracked `.md` docs, path-sorted, up to 2,000 (`truncated` flag); status `not_cloned` with an empty list when there is no clone (`service.ts:115`) |
| `GET /repos/:id/context/docs/content?path=` | One doc's content; 404 `doc_not_found` if not in the current list |
| `POST /repos/:id/context/rescan` | Fresh scan; returns the list |
| `GET`/`PUT /agents/:id/context/:repoId` | Ordered attachments of an agent for a repo (PUT replaces the full list) |
| `GET`/`PUT /skills/:id/context/:repoId` | Same for a skill |

Categories (first match wins): `specs`, `insights`, `docs`, `other`. Excluded path segments reuse the repo-intel set (`node_modules`, `vendor`, `dist`, `build`, `coverage`, `.next`, `out`, `.git`). Docs over 256 KiB are `too_large`; invalid UTF-8 is `unreadable` (`constants.ts`).

The budget is the workspace setting `project_context_budget` on `/settings`, default 8,000 tokens when unset (`settings/routes.ts:28`).

## Data model
Migration `server/src/db/migrations/0014_broken_scorpion.sql` creates two tables and changes no existing table.

```mermaid
erDiagram
    agents ||--o{ agent_context_docs : "cascade"
    skills ||--o{ skill_context_docs : "cascade"
    repos ||--o{ agent_context_docs : "cascade"
    repos ||--o{ skill_context_docs : "cascade"
    agent_context_docs {
        uuid agent_id PK
        uuid repo_id PK
        text path PK
        int order
    }
    skill_context_docs {
        uuid skill_id PK
        uuid repo_id PK
        text path PK
        int order
    }
```

## Configuration
- Workspace setting `project_context_budget` (Settings, Models section).
- No new env vars. Clone location uses the existing `DEVDIGEST_CLONE_DIR`.

## Limitations
- Read-only: no edit, create or upload; no coverage score.
- Whole documents only; no chunking, embeddings or retrieval.
- A renamed file shows as a missing attachment plus a new unattached doc.
- Only reviews run by the DevDigest server get project context (not the GitHub/CI runner).
- Markdown only (`.md`). Reads come from the clone as of its last sync; this page does not fetch upstream.
- With map-reduce agents the block repeats in every per-file prompt, so cost is up to budget times the number of calls.
- Known open items (accepted by the user 2026-12-06, also listed in the spec):
  - AC-42 has no executor-level test (the code path logs "continuing without project context" and the run stays `done`, but nothing asserts it).
  - AC-6 has no integration test for "add a tracked file, POST rescan, list includes it". Only the UI part is tested.
  - `server/test/context-in-run.test.ts` from the plan was not created. Its cases live in `server/test/context.it.test.ts`.
  - The e2e flow `e2e/specs/12-project-context.flow.json` exists but was not run.

## Sources
- Plan: [PLAN-01](../plans/PLAN-01-project-context.md). Spec: [SPEC-01](../specs/SPEC-01-project-context.md), `implemented`, with a `Verified by` line per AC/NFR.
- Gate 2 final with tests: VERIFIED_WITH_GAPS ([report](../plans/PLAN-01/reports/gate2-final-tests.md)). Server unit 445 pass, `.it.test` 98 pass, client 351 pass, reviewer-core 29 pass. Nothing NOT MET; the four gaps above were accepted by the user on 2026-12-06.
- Base: origin/main @ 3bacd2a; changes were uncommitted when this page was written.
