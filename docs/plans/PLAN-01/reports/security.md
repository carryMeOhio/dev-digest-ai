# Security Review: l05_project_context (working tree)
**Verdict:** No HIGH or MEDIUM findings with confidence ≥ 0.8.

## Checked and found clean
- Path traversal on `GET /repos/:id/context/docs/content?path=`: `ContextDocPath` rejects a leading `/`, `\`, NUL and `..`; the path must be in the scan snapshot with status `ok`; reads go through `containedTarget` (realpath containment, `E_PATH_ESCAPE`) on every read.
- `listTrackedFiles`: only `lstat`s for size; contents are always read through the contained reader.
- Command injection: `git ls-files` runs with a fixed argument array.
- `PUT /agents|skills/:id/context/:repoId`: UUID ids, workspace checks on repo and owner before writes, path allow-list, parameterised Drizzle inserts in a transaction.
- Attachment reads: owner workspace verified before `agentDocs`/`skillDocs`/`inheritedForAgent`; `usedByCounts`/`directAttachers` filter on workspace; no raw SQL.
- Run-time loading (`run-context.ts`): same containment, escape recorded as `outside_clone`, strict UTF-8.
- `wrapUntrusted`: hardened (label escaping, case- and whitespace-tolerant closing-delimiter escape).
- Client XSS: `DocPreview` uses the `Markdown` primitive (no `rehype-raw`, URL allow-list, inert images, `rel="noopener noreferrer nofollow"`); no `dangerouslySetInnerHTML`.
- Client URLs: `encodeURIComponent(path)`, UUID ids.
- Data exposure: only local clone docs and same-workspace attacher ids; logs carry paths and token counts only.

## Excluded by the review rules (noted, not reported)
- No rate limit on `POST /repos/:id/context/rescan` (DoS / rate limiting).
- Theoretical symlink-swap race inside the clone.
- `inheritedForAgent` has no workspace filter on the skills join; not exploitable because the owner's workspace is checked first.
