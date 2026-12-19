# PLAN-05 run rules (user decisions, 2026-12-19)

## No migration on the shared dev database
- Do **not** run `pnpm db:migrate`, or anything else that applies migrations, against the shared dev Postgres `localhost:5432/devdigest`.
- Integration tests (`*.it.test.ts`) are fine: they use testcontainers, which start their own throwaway database.
- Do **not** edit, renumber or regenerate `server/src/db/migrations/0018_careless_darwin.sql`. It is renumbered at merge time.
- If a step needs the migration applied, such as the manual smoke test in *Final verification*, **skip it or mark it BLOCKED** and say so in the report. Don't work around it.

Why: branch `feature-a` has its own `0018_tearful_mentor.sql`, and both branches start from `0017`. Drizzle decides what to apply by timestamp. If one `0018` reaches the shared database first, the other can be skipped later without any error.

## Guard hook false positive
`.claude/agents/hooks/implementer-guard.sh` line 50 blocks any Bash command whose text contains the literal `.devdigest/`. Make code edits with the Edit/Write tools, and keep that literal out of Bash command strings. Never read `~/.devdigest` or any secrets file.
