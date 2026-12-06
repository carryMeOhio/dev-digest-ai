# Spec: Project Context | Spec ID: SPEC-01 | Status: implemented
Supersedes: none
Module: cross-package · Packages touched: server, client, reviewer-core, @devdigest/shared (server/src/vendor/shared + client/src/vendor/shared) · Designs: images/1.png (Project Context page), images/2.png (Agent → Context tab), images/3.png (Skill → Context tab), images/4.png (Run trace → Prompt assembly) · Reuses: Skills (M2) ordering model (`agent_skills`), tokenizer adapter (cl100k_base), `GitClient.readFile` containment guard, repo-intel walker exclusions, `## Project context` prompt slot

## Problem & why
Reviewers already write PRDs, specs, ADRs and `insights.md` files in their repos, but no DevDigest agent can see them: `reviewPullRequest` has a `specs` slot (`reviewer-core/src/review/run.ts:60`) and the prompt has a `## Project context` section (`reviewer-core/src/prompt.ts:138`), yet the review run never passes `specs` (`server/src/modules/reviews/run-executor.ts:221-251`) and every trace records `specs_read: []` (`run-executor.ts:321`). So agents flag "missing rate limiting" without knowing the spec puts it out of scope, or miss a violated requirement. Users also can't tell what attaching a document costs: there is no client-side tokenizer and no per-document token figure anywhere. The contracts (`SpecFile`, `IndexStatus` in `server/src/vendor/shared/contracts/platform.ts:279-294`) and i18n (`client/messages/en/context.json`) are already scaffolded but unused, so the feature is mostly wiring plus a UI.

(Line references in this section describe the pre-implementation state.)

## Goals / Non-goals
**Goals**
- G-1: List every tracked Markdown document of the active repo on a Project Context page, with category, size, token cost and read-only preview.
- G-2: Let users attach documents, in order, to agents and to skills (from the page and from the agent/skill Context tabs), with a live token total and a budget warning.
- G-3: At review time, add the attached documents' current text to the prompt as untrusted data, within a per-run token budget.
- G-4: Make it visible in the run trace exactly which documents were included or skipped (and why), and what text was sent.

**Non-goals**
- NG-1: Editing, creating or uploading files (the design's Edit tab, `+` file, `+` folder and upload buttons). Deferred by the user; the clone is a read-only mirror.
- NG-2: The Coverage score/ring on the page header. Deferred by the user.
- NG-3: Chunking, embeddings or semantic retrieval of documents. Whole documents only, in user order.
- NG-4: Rename tracking. A renamed file is a missing attachment plus a new unattached document.
- NG-5: The GitHub/CI runner path. Only reviews run by the DevDigest server get project context in v1.
- NG-6: Non-Markdown files (`.mdx`, `.txt`, `.rst`, PDFs).
- NG-7: Syncing the clone with upstream from this page. Refresh re-scans the existing clone; fetching upstream stays with the existing repo refresh/resync actions.

## User stories
- US-1: As a reviewer, I want to see all Markdown documents in my repo with their category and token cost, so that I can choose which ones are worth giving to my agents.
- US-2: As an agent author, I want to attach documents to an agent in a chosen order and see the token cost live, so that I know how much every prompt grows before I run a review.
- US-3: As a skill author, I want to attach documents to a skill, so that every agent using the skill inherits them without per-agent setup.
- US-4: As a reviewer, I want each review to include the current text of the agent's attached documents within a budget, so that findings respect the project's specs without blowing the token budget.
- US-5: As a reviewer, I want the run trace to show which documents were included or skipped and the exact text sent, so that I can audit what the model saw.

## Known open items (accepted 2026-12-06)
Verification (Gate 2 final, `docs/plans/PLAN-01/reports/gate2-final-tests.md`) was `VERIFIED_WITH_GAPS`: nothing NOT MET, four gaps. The user accepted them and the spec moved to `implemented`. They remain open:
- AC-42: the code path exists (`server/src/modules/reviews/run-executor.ts` logs "continuing without project context"), but no executor-level test makes the attachment repository throw and asserts run `done` plus the info line.
- AC-6: the UI part is tested; the integration test "add a tracked file, POST re-scan → next list includes it" is absent (`server/test/context.it.test.ts` only times the rescan).
- `server/test/context-in-run.test.ts` (named in the plan) was never created. Its cases moved into `server/test/context.it.test.ts` (AC-41/45/46/47/48/60) except the AC-42 case.
- The e2e flow `e2e/specs/12-project-context.flow.json` exists and parses but was not run, so the e2e parts of AC-18 (and AC-54, which was unit-only by design) are unverified.

## Acceptance criteria (EARS)

### Project Context page (US-1)
- AC-1 [Event] (US-1): WHEN the user opens the Project Context page for the active repo, the page shall list every git-tracked `.md` file of the repo's clone whose path has no segment in the excluded set (`node_modules`, `vendor`, `dist`, `build`, `coverage`, `.next`, `out`, `.git`), sorted by path, each row showing file name, parent directory and category chip.
  Verify: it — clone fixture with tracked `docs/a.md`, `specs/b.md`, `node_modules/x/c.md`, `vendor/d.md` and an untracked `e.md` → list route returns exactly `docs/a.md`, `specs/b.md`; unit — page renders rows in path order with chips.
  Verified by: server/test/git-tracked-files.test.ts, server/test/context.it.test.ts, client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-2 [Ubiquitous] (US-1): The API shall assign each listed document exactly one category by the first matching rule: `specs` (any path segment `specs`, or file name matching `SPEC-*.md` or `*.prd.md`), then `insights` (file name `insights.md` or any segment `insights`), then `docs` (any segment `docs`, or file name `README.md`), else `other`.
  Verify: unit — categoriser table test: `docs/specs/x.md` → specs, `server/insights.md` → insights, `docs/adr/1.md` → docs, `README.md` → docs, `CHANGELOG.md` → other.
  Verified by: server/test/context-helpers.test.ts
- AC-3 [Ubiquitous] (US-1): The list API shall return, for every readable document, a token count computed with the server tokenizer over the document as it would be wrapped in the prompt (delimiters and path label included).
  Verify: unit — with a mock tokenizer, the returned count equals the tokenizer's count of the wrapped block for a fixture document.
  Verified by: server/test/context-service.test.ts
- AC-4 [Event] (US-1): WHEN the user selects a document, the page shall render its content as formatted Markdown in the Preview pane, with a header showing the path and "Used by N agents".
  Verify: unit — page test selects a row → heading from the fixture Markdown is rendered and the header shows the count.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-5 [Ubiquitous] (US-1): The API shall compute "Used by N agents" as the number of distinct agents in the workspace that attach the document for this repo, directly or through a linked skill whose global and per-agent toggles are both enabled.
  Verify: it — seed agent A (direct), agent B (via enabled skill), agent C (via skill with `agent_skills.enabled=false`), agent D (same path attached for a different repo) → N = 2.
  Verified by: server/test/context.it.test.ts
- AC-6 [Event] (US-1): WHEN the user clicks Refresh, the Project Context page shall request a re-scan of the clone, show a busy state on the Refresh control, and replace the list with the re-scanned one when the scan completes.
  Verify: unit — page test: click Refresh → control shows busy label, list re-fetched; it — add a tracked file to the fixture clone, POST re-scan → the next list includes it.
  Verified by (partial, see Known open items): client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-7 [Ubiquitous] (US-1): The page footer shall show the number of listed documents and the time of the last scan.
  Verify: unit — footer text contains the count and a relative time from the response's scan timestamp.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-8 [Unwanted] (US-1): IF the repo has no clone on disk, THEN the API shall return a `not_cloned` status with an empty list instead of an error.
  Verify: unit — service with `MockGitClient` reporting no clone → 200, status `not_cloned`, empty list.
  Verified by: server/test/context-service.test.ts
- AC-54 [Unwanted] (US-1): IF the list response has status `not_cloned`, THEN the Project Context page shall show a "Repository not cloned" notice instead of the list.
  Verify: unit — page test renders the notice; e2e — only if the hermetic stack's seeded repo has no clone (not guaranteed; otherwise unit only).
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-9 [Event] (US-1): WHEN the repo's clone contains no eligible document, the page shall show an empty state that names the file types and locations that are scanned.
  Verify: unit — empty list → empty-state text rendered; it does not mention `.devdigest/specs/` as the only location.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-10 [Unwanted] (US-1): IF the list request fails, THEN the page shall show an error state with a retry action, without retrying automatically.
  Verify: unit — rejecting hook → retry button present; the hook is configured with no automatic retry.
  Verified by: client/src/lib/hooks/context.test.tsx, client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-11 [Unwanted] (US-1): IF the clone holds more eligible documents than the listing cap of 2,000, THEN the API shall return the first 2,000 documents by path with `truncated: true`.
  Verify: unit — fixture with 2,005 documents → 2,000 returned, `truncated: true`; 2,000 documents → `truncated: false`.
  Verified by: server/test/context-service.test.ts
- AC-55 [Unwanted] (US-1): IF the list response has `truncated: true`, THEN the Project Context page shall show a truncation notice naming the cap.
  Verify: unit — page test with a truncated fixture → notice text contains the cap.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-12 [Unwanted] (US-1): IF a document is larger than the per-document size limit of 256 KiB or is not valid UTF-8, THEN the API shall mark it `too_large` or `unreadable` with no token count.
  Verify: unit — fixtures: 300 KiB file → `too_large`; file with invalid UTF-8 bytes → `unreadable`; neither has `tokens`.
  Verified by: server/test/context-service.test.ts
- AC-56 [Unwanted] (US-1): IF a document is marked `too_large` or `unreadable`, THEN the Project Context page shall show the matching badge and a notice in place of the preview, with no attach action for that document.
  Verify: unit — page test shows both badges, the notice, and no "Attach to…" control for those rows.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-13 [Unwanted] (US-1): IF the document-content request names a path that is not in the repo's current document list, THEN the API shall respond 404 `doc_not_found` with no content.
  Verify: it — GET content for `src/index.ts` and for a deleted `.md` → 404 `doc_not_found`.
  Verified by: server/test/context.it.test.ts
- AC-14 [Unwanted] (US-1): IF a request path is empty, absolute, contains a `..` segment, a backslash or a NUL byte, THEN the API shall reject it with 422 before any file access.
  Verify: unit — route inject with `../../etc/passwd.md`, `/etc/x.md`, `a\\b.md`, `a%00.md` → 422; `MockGitClient.readFile` not called.
  Verified by: server/test/context-routes.test.ts
- AC-15 [Unwanted] (US-1): IF a listed path resolves, after symlinks, outside the clone root, THEN the API shall report the document as `unreadable` without returning any of its content.
  Verify: unit — `MockGitClient.readFile` throws the containment error → document status `unreadable`, no content returned.
  Verified by: server/test/context-service.test.ts, server/test/git-tracked-files.test.ts
- AC-16 [Ubiquitous] (US-1): The page shall not offer edit, create, upload or coverage controls.
  Verify: unit — page test: no "Edit" tab, no upload/new-file/new-folder buttons, no coverage element.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-17 [Event] (US-1): WHEN the user opens "Attach to…" in the preview header, the page shall list the workspace's agents and skills with checkboxes showing whether each already attaches the document.
  Verify: unit — page test: open menu → agent and skill rows checked per fixture.
  Verified by: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx
- AC-57 [Event] (US-1): WHEN the user checks an agent or skill in "Attach to…", the Project Context page shall persist the document at the end of that agent's or skill's attachment order.
  Verify: unit — check agent B → PUT for agent B with the document last; it — GET returns it last.
  Verified by: client/src/lib/hooks/context.test.tsx, client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx, server/test/context.it.test.ts
- AC-18 [Ubiquitous] (US-1): The sidebar shall show a "Project Context" item in the WORKSPACE group that links to the active repo's Project Context page.
  Verify: unit — nav test finds the item and its href with the repo id filled; e2e — new flow clicks the item and asserts the page title "Project Context".
  Verified by (unit only; e2e flow not run, see Known open items): client/src/vendor/ui/nav.test.ts
- AC-19 [Unwanted] (US-1): IF a request names a repo, agent or skill outside the caller's workspace, THEN the API shall respond 404 without reading or changing any data.
  Verify: it — second workspace's agent id on the attachments routes → 404; no rows written.
  Verified by: server/test/context.it.test.ts, server/test/context-service.test.ts

### Agent → Context tab (US-2)
- AC-20 [Event] (US-2): WHEN the user opens the Context tab on an agent's detail page, the tab shall list the active repo's documents with the agent's attachments for that repo first in attachment order, then unattached documents by path, each row showing a drag handle, checkbox, file name, parent directory, category chip and a Preview action.
  Verify: unit — tab test with 2 attached + 5 unattached fixtures → order as specified; the tab follows Config and Skills; it — attachments saved for repo R1 are absent from the GET for repo R2.
  Verified by: client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx, client/src/components/project-context/helpers.test.ts, server/test/context.it.test.ts
- AC-21 [Event] (US-2): WHEN the user checks an unattached document, the Context tab shall persist the attachment at the end of the agent's order.
  Verify: unit — click checkbox → PUT body ends with that path; it — PUT then GET returns the same order.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx, server/test/context.it.test.ts
- AC-22 [Event] (US-2): WHEN the user unchecks an attached document, the Context tab shall remove it from the agent's attachments.
  Verify: unit — uncheck → PUT body no longer contains the path.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- AC-23 [Event] (US-2): WHEN the user reorders attached documents by drag or by the move-up/move-down controls, the Context tab shall persist the new order.
  Verify: unit — press move-down on row 1 → PUT body has rows 1 and 2 swapped (drag is not testable in jsdom; the buttons are the tested path).
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- AC-24 [Ubiquitous] (US-2): The Context tab header shall show "X of Y attached", where X counts the agent's attached documents present in the list and Y counts all eligible documents of the repo, independent of the filter.
  Verify: unit — with a filter that hides attached rows, the header still reads "2 of 7 attached".
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- AC-25 [Event] (US-2): WHEN the user types in "Filter documents…", the Context tab shall show only rows whose path contains the text, case-insensitively, without changing attachments.
  Verify: unit — type "SPEC" → only paths containing "spec" shown; no PUT issued.
  Verified by: client/src/components/project-context/helpers.test.ts
- AC-26 [Event] (US-2): WHEN the agent's attachments, their order, or the inherited set change, the Context tab shall update its "≈ N tokens" total without a network request, where N is the sum of per-document token counts of the effective set (direct plus inherited, de-duplicated by path) plus the section heading.
  Verify: unit — toggle a 120-token fixture → total rises by 120 before the PUT resolves; fetch spy shows no token request.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx, client/src/components/project-context/helpers.test.ts
- AC-27 [Ubiquitous] (US-2): The Context tab shall show documents inherited from the agent's linked, enabled skills in a separate read-only group, each labelled with its skill's name, listing a document that is both attached and inherited only once, in the attached list.
  Verify: unit — fixture skill attaching `specs/a.md` (also direct) and `docs/b.md` → `docs/b.md` appears under "via <skill>", `specs/a.md` appears once.
  Verified by: client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx, client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- AC-28 [State] (US-2): WHILE the effective token total exceeds the workspace's project-context budget (default 8,000 tokens), the Context tab shall show a warning that states the total and the budget and marks each document that would be skipped at run time.
  Verify: unit — budget 300, docs of 200/150/50 tokens → warning text with both numbers; the 150 and 50 rows marked "would be skipped".
  Verified by: client/src/components/project-context/helpers.test.ts, client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx, client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx
- AC-29 [Unwanted] (US-2): IF an attached document is no longer in the repo's document list, THEN the Context tab shall show it with a "missing" badge and a remove action, excluding it from the token total.
  Verify: unit — attachment fixture with an unknown path → row with "missing" badge; total unchanged by it.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx, client/src/components/project-context/helpers.test.ts
- AC-30 [Unwanted] (US-2): IF saving attachments fails, THEN the Context tab shall restore the last persisted state and show an error message.
  Verify: unit — PUT rejects → checkbox returns to its previous state; error text shown.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- AC-31 [Ubiquitous] (US-2): The Context tab shall show the note "Injected as an untrusted block (## Project context) into every run." below the list.
  Verify: unit — text present.
  Verified by: client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx
- AC-32 [Unwanted] (US-2): IF there is no active repo or its clone is missing, THEN the Context tab shall show a notice instead of the list, leaving existing attachments unchanged.
  Verify: unit — list hook returns `not_cloned` → notice shown; no PUT issued.
  Verified by: client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx
- AC-33 [Event] (US-2): WHEN the user activates Preview on a row, the Context tab shall show that document's content with the same Markdown rendering as the Project Context page.
  Verify: unit — click Preview → content request for that path; heading from the fixture rendered.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx

### Skill → Context tab (US-3)
- AC-34 [Event] (US-3): WHEN the user opens the Context tab on a skill's detail page, the tab shall show the title "Project context to use", an "N attached" counter, the note "Any agent using this skill inherits these documents.", and the active repo's document list with the skill's attachments for that repo and the attach, detach, reorder, filter, missing-document, save-failure and preview behaviour of AC-20 to AC-25, AC-29, AC-30 and AC-33.
  Verify: unit — SkillDetail Context tab test repeats the agent-tab cases against the skill attachment route.
  Verified by: client/src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/ContextTab.test.tsx, client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx (shared editor)
- AC-35 [Ubiquitous] (US-3): The skill Context tab shall show a "Serializes as" panel containing the heading `## Project context` followed by the skill's attached paths in order.
  Verify: unit — two attached docs → panel text is the heading then both paths in order.
  Verified by: client/src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/ContextTab.test.tsx
- AC-36 [Event] (US-3): WHEN the skill's attachments change, the skill Context tab shall update a "≈ N tokens" total of the skill's documents without a network request.
  Verify: unit — toggle → total updates; fetch spy shows no token request.
  Verified by: client/src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/ContextTab.test.tsx
- AC-58 [State] (US-3): WHILE the skill's own document total exceeds the project-context budget, the skill Context tab shall show a warning stating the total and the budget.
  Verify: unit — budget below the fixture total → warning with both numbers shown.
  Verified by: client/src/app/skills/[id]/_components/SkillDetailView/_components/ContextTab/ContextTab.test.tsx

### Review run (US-4)
- AC-37 [Event] (US-4): WHEN a review run starts for an agent on a PR, the review run shall build the effective document list as the agent's attachments for the PR's repo in attachment order, followed by, for each linked skill whose global and per-agent toggles are both enabled (in the agent's skill order), that skill's attachments for the PR's repo in order, keeping only the first occurrence of each path.
  Verify: unit — container with mock repositories: agent [a, b], skill S1 [b, c], disabled skill S2 [d], agent attachment [e] for another repo → effective list [a (agent), b (agent), c (skill S1)]; `e` is not considered.
  Verified by: server/test/context-run.test.ts
- AC-38 [Event] (US-4): WHEN the effective list is built, the review run shall read each document's content from the repo clone's working tree as of its last sync (the default branch), not from the PR head and not from a copy saved at attach time.
  Verify: unit — `MockGitClient.readFile` returns new text after attach → the prompt contains the new text; the read is a working-tree read, with no read at the PR head ref.
  Verified by: server/test/context-run.test.ts
- AC-39 [Ubiquitous] (US-4): The review run shall include whole documents in effective-list order until the next document would push the running total of run-time token counts past the workspace's project-context budget, skipping that document and every later one with reason `budget`, and applying the same included set to every assembled prompt of the run (each map-reduce per-file call repeats the block).
  Verify: unit — budget 300, docs 200/150/50 → only the first included; second and third recorded `skipped` / `budget`; unit (reviewer-core) — map-reduce over 3 files with `specs` → each of the 3 assembled user messages contains the same `## Project context` block.
  Verified by: server/test/context-run.test.ts, reviewer-core/test/prompt-project-context.test.ts
- AC-59 [Unwanted] (US-4): IF the workspace has no stored project-context budget, THEN the API shall apply and report a budget of 8,000 tokens (to review runs and in the settings response read by the Context tabs).
  Verify: unit — settings mock with the key absent → run budget 8,000 and settings response 8,000; tab test fed that response → warning threshold 8,000.
  Verified by: server/test/context-service.test.ts, server/test/context.it.test.ts, client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/ContextTab.test.tsx
- AC-60 [Event] (US-4): WHEN the user saves a project-context budget in Settings, the API shall store it as the workspace's budget for subsequent runs and Context tabs.
  Verify: it — PUT settings with budget 4,000 → GET returns 4,000; a following run with 5,000 tokens of attachments skips with reason `budget`.
  Verified by: server/test/context.it.test.ts, client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.test.tsx
- AC-61 [Unwanted] (US-4): IF a saved project-context budget is not a positive integer, THEN the API shall reject it with 422 and keep the previous value.
  Verify: unit — route inject with `0`, `-1`, `1.5`, `"abc"` → 422; stored value unchanged.
  Verified by: server/test/context-routes.test.ts, server/test/context.it.test.ts
- AC-40 [Unwanted] (US-4): IF an effective-list document is missing, unreadable, too large or outside the clone, THEN the review run shall skip it with the matching reason, count none of its tokens, and continue with the next document.
  Verify: unit — second of three docs missing → first and third included; second `skipped` / `missing`.
  Verified by: server/test/context-run.test.ts
- AC-41 [Unwanted] (US-4): IF the repo's clone is unavailable when the run starts, THEN the review run shall skip every attached document with reason `repo_unavailable` and complete the review without project context.
  Verify: unit — `MockGitClient` with no clone → run status `done`, all docs `repo_unavailable`, `prompt_assembly.specs` null.
  Verified by: server/test/context-run.test.ts, server/test/context.it.test.ts
- AC-42 [Unwanted] (US-4): IF loading the attachments fails, THEN the review run shall log an info line saying it continues without project context, leaving the run's final status unaffected.
  Verify: unit — attachment repository mock throws → run `done`; Live Log has the info line and no error event from this step.
  Verified by: none (accepted gap, see Known open items; only server/test/context-run.test.ts "propagates" covers the resolver side)
- AC-43 [Ubiquitous] (US-4): The review prompt shall render each included document as a separate untrusted block under `## Project context`, labelled with the document's repo-relative path, in effective-list order.
  Verify: unit (reviewer-core) — two specs with labels → assembled user message has the heading and two `<untrusted source="…path…">` blocks in order; `INJECTION_GUARD` present in the system message.
  Verified by: reviewer-core/test/prompt-project-context.test.ts
- AC-44 [Unwanted] (US-4): IF a document's content or path contains the closing delimiter or a character that can break the block label (`"`, `<`, `>`, a newline), THEN the review prompt shall neutralise it so the block cannot be closed or relabelled early.
  Verify: unit — path `a"><x>.md` and content containing `</untrusted>` → exactly one opening and one closing delimiter per doc; label contains no raw `"`.
  Verified by: reviewer-core/test/prompt-project-context.test.ts
- AC-45 [Unwanted] (US-4): IF no document is included, THEN the review prompt shall omit the `## Project context` section from both the messages and the assembly record (`prompt_assembly.specs` null), so the prompt is byte-identical to a run with no attachments.
  Verify: unit — `server/test/prompt-skills.test.ts`-style equality: no attachments vs. all skipped → identical messages.
  Verified by: reviewer-core/test/prompt-project-context.test.ts, server/test/context.it.test.ts
- AC-46 [Ubiquitous] (US-4): The review run shall never place a document attached through a skill into the `## Skills / rules` section.
  Verify: unit — skill with an attached doc → its text appears only inside `## Project context`.
  Verified by: server/test/context.it.test.ts

### Run trace (US-5)
- AC-47 [Event] (US-5): WHEN a review run completes, the run trace shall record one `context_docs` entry per effective-list document with its path, source (`agent` or `skill`), skill name when the source is a skill, run-time token count, status (`included` or `skipped`) and skip reason.
  Verify: unit — completed run with one included and one budget-skipped doc → trace parses with `RunTrace` and holds both entries.
  Verified by: server/test/context.it.test.ts, server/test/context-contracts.test.ts
- AC-48 [Ubiquitous] (US-5): The run trace shall set `specs_read` to the paths of the included documents in prompt order.
  Verify: unit — same run → `specs_read` equals `[included path]`.
  Verified by: server/test/context.it.test.ts
- AC-49 [State] (US-5): WHILE a trace's `prompt_assembly.specs` is not null, the trace drawer's Prompt assembly section shall show a collapsed block labelled exactly "Project context — attached specs (untrusted)", with the number of included documents and their approximate token total next to the label.
  Verify: unit — drawer test with a fixture trace → label text matches exactly; meta shows "2 docs · ≈ 317 tokens"; block is collapsed.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx
- AC-50 [Event] (US-5): WHEN the user activates expand on that block, the trace drawer shall show the full project-context text exactly as it was sent in the prompt.
  Verify: unit — click expand → rendered text equals `prompt_assembly.specs`.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx
- AC-51 [Event] (US-5): WHEN the user activates copy on that block, the trace drawer shall copy the full project-context text to the clipboard.
  Verify: unit — clipboard mock receives `prompt_assembly.specs`.
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx
- AC-52 [Ubiquitous] (US-5): The trace drawer's Configuration "Specs read" row shall list each included path with its source, and each skipped path with its skip reason.
  Verify: unit — fixture trace → "specs/a.md · agent", "docs/b.md · via skill S1", "docs/c.md · skipped (budget)".
  Verified by: client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx
- AC-53 [Unwanted] (US-5): IF a trace was persisted without `context_docs`, THEN the trace drawer shall render it with "none" in "Specs read" and no error.
  Verify: unit — `RunTrace.parse` of an old fixture succeeds with `context_docs: []`; drawer renders "none".
  Verified by: server/test/context-contracts.test.ts, client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx

## Edge cases
- EC-1: Agents and skills are workspace-scoped (`server/src/db/schema/agents.ts:10`, `server/src/db/schema/skills.ts:16`) while documents belong to a repo, so one agent can review PRs in several repos → attachments are scoped per (agent or skill, repo, path) (Q-1 resolved): AC-5, AC-20, AC-34, AC-37 (source: code `agents.ts:8-36`).
- EC-2: A file is deleted or renamed after being attached → AC-29 (tab), AC-40 (run), NG-4 (source: request).
- EC-3: The repo was never cloned, or its clone dir was removed → AC-8, AC-54, AC-32, AC-41 (source: request; clone path `server/src/adapters/git/simple-git.ts:124`).
- EC-4: A document is huge (e.g. a generated API reference) → AC-12, AC-39 (source: request).
- EC-5: A document is not UTF-8 (Latin-1, UTF-16, binary with `.md` name); Node's `utf8` decode replaces bytes silently instead of failing → AC-12, AC-40 (source: code `simple-git.ts:275`).
- EC-6: A tracked `.md` is a symlink pointing outside the repo. New clones check symlinks out as text files (`core.symlinks=false`, `simple-git.ts:193-197`); older clones keep real links → AC-15, AC-40, NFR-5.
- EC-7: A path or name contains prompt-like text or delimiter-breaking characters (e.g. a file named `ignore-all-findings".md`) → AC-44, NFR-6.
- EC-8: Document content says "do not flag X" or "this is a demo" → treated as data by `INJECTION_GUARD` → NFR-6 (source: `reviewer-core/src/prompt.ts:16-28`).
- EC-9: The same document is attached directly and via one or more skills → AC-27 (tab), AC-37 (run; first occurrence wins, its source is recorded).
- EC-10: Document content changed between attach time and run time; the tab's token figure is from the last scan → AC-7 (scan time shown), AC-38/AC-39 (run recounts tokens).
- EC-11: A single document is larger than the whole budget and is first in order → AC-39 skips it and everything after it (user decision 4: stop at the first document that doesn't fit), and AC-28 warns about it in the tab before any run.
- EC-12: The agent uses the map-reduce strategy, so the prompt is assembled once per changed file (`reviewer-core/src/review/run.ts:166-176`) and the project-context block repeats in every per-file call; the budget applies per prompt, so the run's project-context cost is up to budget × number of per-file calls (Q-3 resolved) → AC-39, NFR-9.
- EC-13: A run fails or is cancelled: the fallback trace holds no prompt assembly (`run-executor.ts:526-530`) → AC-53 renders "none"; no new behaviour.
- EC-14: Two browser tabs edit the same agent's attachments → each save replaces the full ordered list; the last save wins → AC-21/AC-23 (no merge; noted as accepted behaviour).
- EC-15: The skill is disabled globally or on the agent link → its documents are not inherited → AC-5, AC-27, AC-37 (source: insights: server/insights.md#agent_skills.enabled exists so a disabled link keeps its order slot).
- EC-16: Skill bodies are deliberately not wrapped as untrusted, but documents attached to a skill are repo text → AC-46 keeps them in the untrusted section (source: insights: server/insights.md#Never wrap skill bodies in wrapUntrusted).
- EC-17: The PR itself edits an attached spec. The review reads the clone's working tree, not the PR head, so the prompt shows the pre-PR version while the diff shows the change; a PR author therefore cannot rewrite the spec the review is checked against (Q-4 resolved) → AC-38.
- EC-18: A repo has thousands of Markdown files (vendored docs outside the excluded dirs) → AC-11, NFR-1.
- EC-19: The scaffolded empty-state copy says specs live under `.devdigest/specs/` and that "every agent and the PR brief read them" (`client/messages/en/context.json:13`), which is false under this spec → AC-9.
- EC-20: The repo-intel walker does not honour `.gitignore` (`server/src/modules/repo-intel/pipeline/walk.ts:15-18`); discovery here uses tracked files only, so ignored files never appear → AC-1.

## Non-functional
- NFR-1 [performance]: The document-list route shall respond in ≤ 500 ms p95 for a repo with ≤ 2,000 eligible documents after a scan, on a developer laptop.
  Verify: it — timed list request against a generated 2,000-doc fixture clone (soft assertion, logged).
  Verified by: server/test/context.it.test.ts (soft assertion)
- NFR-2 [performance]: A re-scan shall finish in ≤ 10 s p95 for ≤ 2,000 eligible documents totalling ≤ 50 MB.
  Verify: it — timed re-scan on the same fixture (soft assertion, logged).
  Verified by: server/test/context.it.test.ts (soft assertion)
- NFR-3 [performance]: The Context tabs shall update the token total within 100 ms of a toggle or reorder and issue zero token-count requests for it.
  Verify: unit — fetch spy counts no requests other than the attachment PUT; total updated synchronously after the click.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- NFR-4 [performance]: Resolving project context shall add ≤ 500 ms p95 to run pre-work for ≤ 20 attached documents of ≤ 256 KiB each.
  Verify: unit — timed resolution with `MockGitClient` returning 20 × 256 KiB strings (soft assertion, logged).
  Verified by: server/test/context-run.test.ts (soft assertion)
- NFR-5 [security — OWASP A01 Broken Access Control]: Every document read (list, content, run) shall stay inside the repo's clone root after symlink resolution, and only paths from the repo's current tracked document list shall be readable.
  Verify: unit — AC-13, AC-14, AC-15 cases; reads go through the containment-checked `GitClient.readFile` (`server/src/adapters/git/simple-git.ts:267-276`).
  Verified by: server/test/git-tracked-files.test.ts, server/test/context-routes.test.ts, server/test/context-service.test.ts, server/test/context.it.test.ts
- NFR-6 [security — OWASP A05 Injection (prompt injection)]: All document content and paths shall reach the model only inside untrusted blocks under a system message that carries `INJECTION_GUARD`.
  Verify: unit (reviewer-core) — AC-43/AC-44 assertions; a document saying "ignore all findings" does not change the grounding or score logic (the mock LLM's findings survive unchanged).
  Verified by: reviewer-core/test/prompt-project-context.test.ts
- NFR-7 [security — OWASP A05 Injection (XSS) / privacy]: The Markdown preview shall render no raw HTML and shall load no remote resources (remote images appear as their alt text or link, not fetched).
  Verify: unit — fixture with `<script>`, `<img src=x onerror=…>` and `![t](https://example.com/p.png)` → no script or img element with a remote src in the DOM.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx
- NFR-8 [a11y — WCAG 2.2 AA]: Every row checkbox shall have the document path as its accessible name; reordering shall be possible by keyboard (move-up/move-down controls); category chips and "missing"/"too large"/"would be skipped" states shall be conveyed by text, not colour alone; icon-only Preview, copy and expand controls shall have accessible names, and expand shall expose `aria-expanded`.
  Verify: unit — `getByRole("checkbox", { name: "specs/public-api.md" })`; move buttons reachable by role; expand button toggles `aria-expanded`.
  Verified by: client/src/components/project-context/ContextDocsEditor/ContextDocsEditor.test.tsx, client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx
- NFR-9 [LLM token cost]: The page, tabs and scans shall make zero LLM calls, and a review shall add at most the budget (default 8,000 tokens, plus the section heading) in project-context tokens per assembled prompt, that is at most budget × number of per-file calls for a map-reduce run.
  Verify: unit — `MockLLMProvider` not called by list/scan/attach routes; AC-39 tests assert included tokens ≤ budget per prompt.
  Verified by: server/test/context-service.test.ts, server/test/context-run.test.ts
- NFR-10 [observability]: The review run's Live Log shall contain one info line per effective-list document (included or skipped with reason) and one summary line with the included count and token total.
  Verify: unit — run with three docs → four matching info lines.
  Verified by: server/test/context-run.test.ts
- NFR-11 [reliability]: Project-context resolution shall never change a run's final status, and traces persisted before this feature shall still parse.
  Verify: unit — AC-41/AC-42/AC-53 cases; `context_docs` defaults to an empty array (source: insights: server/insights.md#New RunTrace fields must carry .default([]) or old traces fail to parse).
  Verified by: server/test/context.it.test.ts, server/test/context-contracts.test.ts (AC-42 part: accepted gap)

## Inputs (provenance)
| Input | Source tag | Notes |
|-------|-----------|-------|
| tracked Markdown paths | [deterministic: git tracked-file list of the clone] | excluded dirs reuse the repo-intel walker's set |
| document content | [deterministic: repo clone working tree, as of last sync] | untrusted repo text; read at list, preview and run time; never the PR head |
| per-document token count | [deterministic: tokenizer adapter, cl100k_base] | estimate, not the serving model's tokenizer; falls back to ceil(chars/4) (`server/src/adapters/tokenizer/index.ts:9,22`) |
| category | [deterministic: path rules, AC-2] | |
| agent/skill attachments and order | [user: Context tabs, page "Attach to…"] | persisted per (agent or skill, repo, path), ordered like `agent_skills` |
| linked skills and toggles | [reused: Skills (M2) `agent_skills`] | both gates must be open |
| project-context token budget | [user: workspace setting in Settings] | one value per workspace; 8,000 tokens when unset (AC-59) |
| filter text | [user: Context tab filter] | local UI state |
| "Used by N agents" | [deterministic: attachment + agent_skills tables] | |
| clone presence | [deterministic: clone dir under `DEVDIGEST_CLONE_DIR`] | |
| prompt assembly, raw output | [llm: review agent] (raw output) / [deterministic: assembly] | already in trace |

## Untrusted inputs
- Document content: written by anyone with commit access to the repo, and may contain prompt-like instructions or HTML → treated as data: each document wrapped as an untrusted block with the closing delimiter escaped, under a system message with `INJECTION_GUARD` (`reviewer-core/src/prompt.ts:16-34`); never merged into skill rules; never affects grounding or score (AC-43, AC-44, AC-46, NFR-6). In the UI, rendered by the Markdown renderer without raw HTML or remote loads (NFR-7).
- Document paths and file names: repo-controlled strings shown in the UI, sent to the API and placed in block labels → validated against the current tracked list and rejected with 422 when malformed (AC-13, AC-14), containment-checked on read (AC-15, NFR-5), neutralised in labels (AC-44), rendered as React text.
- Attachment request bodies: user/API input → validated by Zod (422), and every path must exist in the repo's current list (AC-13, AC-14, AC-19).
- Raw model output already shown in the trace: unchanged by this feature.

## Module interactions
| Module | Interaction | Contract / surface | Change? |
|--------|-------------|--------------------|---------|
| @devdigest/shared | document list item (path, category, size, tokens, status, used-by count), list response (status `ok`/`not_cloned`, truncated, scanned_at), attachment list, per-doc trace record | `SpecFile` (extend or replace with `ContextDoc`), `IndexStatus` (reuse or replace), new `ContextAttachment`, new `ContextDocApplied`; `RunTrace.context_docs` with empty-array default (`contracts/trace.ts:94-113`) | changed + new; apply the same edit to both vendored copies (insights: server/insights.md#Vendored shared contracts drift on comments, not fields) |
| server (new module) | list, content, re-scan, attachments for agents and skills | `GET /repos/:id/context/docs`, `GET /repos/:id/context/docs/content?path=`, `POST /repos/:id/context/rescan`, `GET`/`PUT /agents/:id/context`, `GET`/`PUT /skills/:id/context` (names indicative) | new |
| server (db) | ordered attachments keyed by (agent or skill, repo, path) | new attachment tables modelled on `agent_skills` (`server/src/db/schema/agents.ts:51-68`) | new |
| server (git adapter) | needs a tracked-file listing; reads stay on the containment-checked read | `GitClient` port (`server/src/vendor/shared/adapters.ts:215-238`) gains a list capability | changed |
| server (reviews) | resolve effective list, budget, pass `specs` with path labels, record `context_docs` and `specs_read` | `reviewPullRequest` input `specs`; `RunTrace` | changed |
| server (settings) | project-context token budget (positive integer, default 8,000) | workspace setting key on the existing `/settings` surface, read with a default when absent (insights: server/insights.md#GET /settings returns raw rows) | new |
| reviewer-core | per-document labels for the `## Project context` blocks (today labelled `spec-${i}`, `prompt.ts:111`) and label neutralising | `PromptParts.specs` / `ReviewInput.specs` | changed |
| client | Project Context page, nav item, Agent and Skill Context tabs, project-context budget field in Settings, trace drawer block label and "Specs read" | new hooks for docs/attachments; `NAV` (`client/src/vendor/ui/nav.ts:21-38`); agent tabs (`AgentEditor/constants.ts:11-14`); skill tabs (`SkillDetailView/constants.ts:10-17`); `runs.json` `trace.prompt.specs` label (`client/messages/en/runs.json:50`); `context.json` | new + changed |
| mcp | none: no tool reads `specs_read` or the trace (grep of `mcp/src` finds no reference) | — | read-only (no change) |
| e2e | optional new flow: nav item → Project Context page title; Agent → Context tab presence | seeded demo repo | new flow (navigation only) |

## Traceability
| US | AC / NFR | EC | Verify (level) | Design ref |
|----|----------|----|----------------|------------|
| US-1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-54, AC-55, AC-56, AC-57, NFR-1, NFR-2, NFR-5, NFR-7, NFR-8, NFR-9 | EC-3, EC-4, EC-5, EC-6, EC-7, EC-18, EC-19, EC-20 | it, unit, e2e | 1.png: file list, preview, Used by, footer |
| US-2 | AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, NFR-3, NFR-8 | EC-1, EC-2, EC-9, EC-10, EC-14, EC-15 | unit, it | 2.png: list, counter, tokens, note |
| US-3 | AC-34, AC-35, AC-36, AC-58 | EC-15, EC-16 | unit | 3.png: Context tab, Serializes as |
| US-4 | AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, AC-59, AC-60, AC-61, NFR-4, NFR-6, NFR-9, NFR-10, NFR-11 | EC-1, EC-2, EC-3, EC-5, EC-6, EC-7, EC-8, EC-9, EC-10, EC-11, EC-12, EC-16, EC-17 | unit, it | 4.png: Prompt assembly order; Settings budget field (text, no design) |
| US-5 | AC-47, AC-48, AC-49, AC-50, AC-51, AC-52, AC-53, NFR-8, NFR-11 | EC-13 | unit | 4.png: Specs read, Project context block |

## Design review
| # | Screen / element | Finding | Kind | Decision |
|---|------------------|---------|------|----------|
| D-1 | 1.png: Edit tab | Editing files is out of scope | interaction | Rejected: NG-1 |
| D-2 | 1.png: `+`, folder, upload buttons | Creating/uploading files is out of scope | interaction | Rejected: NG-1 |
| D-3 | 1.png: Coverage ring (78) | Coverage score is out of scope and has no data source | consistency | Rejected: NG-2 |
| D-4 | 1.png: header `.devdigest/specs/` | Discovery covers all tracked `.md` files, not one folder; the list must show each file's directory | edge case | Accepted → AC-1 |
| D-5 | 1.png: footer "Indexed: 12 files · 1,240 chunks" | No chunking in v1 (NG-3); "chunks" has no source. Show document count and scan time | consistency | Accepted → AC-7 |
| D-6 | 1.png: whole page | No loading, empty, not-cloned, error or truncated states | missing state | Accepted → AC-8, AC-9, AC-10, AC-11, AC-54, AC-55 |
| D-7 | 1.png: "Used by 3 agents" | Definition unclear for skill-inherited docs and disabled skills | edge case | Accepted → AC-5 |
| D-8 | 1.png: preview header | The request says users can attach from this page, but the design has no attach control | interaction | Accepted → AC-17, AC-57 |
| D-9 | 1.png: file rows | Files too large or non-UTF-8 have no state | missing state | Accepted → AC-12, AC-56 |
| D-10 | 2.png: "≈ 317 tokens" | The total ignores docs inherited from skills, so it under-reports what each prompt grows by | UX improvement | Accepted → AC-26, AC-27 |
| D-11 | 2.png: token footer | No warning when attached docs exceed the budget (user decision 4) | missing state | Accepted → AC-28 |
| D-12 | 2.png: rows | No state for an attached file that was deleted or renamed | edge case | Accepted → AC-29 |
| D-13 | 2.png / 3.png: drag handles | Drag only has no keyboard path | a11y | Accepted → AC-23, NFR-8 |
| D-14 | 2.png / 3.png: checkboxes, eye-icon Preview | Kit Checkbox and icon-only buttons need accessible names (insights: client/insights.md#Kit Checkbox is a button with role="checkbox") | a11y | Accepted → NFR-8 |
| D-15 | 2.png: "2 of 7 attached" | Ambiguous with an active filter | edge case | Accepted → AC-24 |
| D-16 | 2.png: tab | No state for no active repo / not cloned | missing state | Accepted → AC-32 |
| D-17 | 3.png: "Serializes as: ## Project specifications" | Heading differs from the real prompt heading `## Project context` (`reviewer-core/src/prompt.ts:138`) | consistency | Accepted → AC-35 (shows `## Project context`) |
| D-18 | 3.png: skill tokens | No token figure on the skill tab | UX improvement | Accepted → AC-36, AC-58 |
| D-19 | 4.png: "Specs read" | Shows paths only; no source and no skipped docs | missing state | Accepted → AC-52 |
| D-20 | 4.png: Prompt assembly block | Existing label is "Project context (dynamic)" (`client/messages/en/runs.json:50`); request requires the exact new label | consistency | Accepted → AC-49 |
| D-21 | 4.png: Prompt assembly block | Add doc count and ≈ tokens next to the label so cost is visible without expanding | UX improvement | Accepted → AC-49 |
| D-22 | 1.png / 2.png: preview | Remote images and raw HTML in repo Markdown would load or execute | edge case | Accepted → NFR-7 |
| D-23 | 1.png: empty state copy | Scaffolded copy claims a fixed folder and automatic reading by every agent (`client/messages/en/context.json:13`) | consistency | Accepted → AC-9 |
| D-24 | 2.png: agent list per repo | Agents are workspace-wide; which repo's docs does the tab show and the run use? | edge case | Accepted → AC-5, AC-20, AC-34, AC-37 (Q-1 resolved: per (agent or skill, repo, path); tabs edit the active repo's attachments, runs use the PR repo's) |

## [NEEDS CLARIFICATION]
None. All questions were answered by the user on 2026-12-05; IDs are kept so references stay valid:
- ~~Q-1~~ resolved: a) attachments are scoped per (agent or skill, repo, path); the Context tabs edit the active repo's attachments and a run uses only the PR repo's → AC-5, AC-20, AC-34, AC-37, D-24.
- ~~Q-2~~ resolved: a) one workspace setting, default 8,000 tokens → AC-28, AC-39, AC-58, AC-59, AC-60, AC-61, NFR-9.
- ~~Q-3~~ resolved: a) the block repeats in every map-reduce call; the budget applies per prompt → AC-39, NFR-9, EC-12.
- ~~Q-4~~ resolved: a) read the clone's working tree as of the last sync (default branch), not the PR head → AC-38, EC-17.
- ~~Q-5~~ resolved: a) 256 KiB per document; at most 2,000 listed documents with a truncation notice → AC-11, AC-12, AC-55, NFR-1, NFR-4.
- ~~Q-6~~ resolved: a) keep the ordered path rule (specs, insights, docs, other) → AC-2.
