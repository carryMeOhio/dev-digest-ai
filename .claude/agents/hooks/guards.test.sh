#!/usr/bin/env bash
# Self-test for the agent guard hooks. Run from the repo root:
#   CLAUDE_PROJECT_DIR="$PWD" bash .claude/agents/hooks/guards.test.sh
# Each case: <guard> <profile|-> <expected exit 0|2> <tool> <arg> [session_id]
#   tool Bash -> arg is the command; tool Edit/Write/... -> arg is the file_path.
#   session_id (optional) is added to the hook JSON; spec-creator's module lock keys on it.
set -u

here="$(cd "$(dirname "$0")" && pwd)"
export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(cd "$here/../../.." && pwd)}"
pass=0; fail=0

# Isolated lock dir for spec-creator's module lock, removed on exit.
SPEC_LOCK_DIR="$(mktemp -d)"; export SPEC_LOCK_DIR
trap 'rm -rf "$SPEC_LOCK_DIR"' EXIT

t() {
  local guard="$1" profile="$2" expected="$3" tool="$4" arg="$5" sid="${6:-}" json actual
  if [ "$tool" = "Bash" ]; then
    json="$(jq -nc --arg t "$tool" --arg c "$arg" '{tool_name:$t, tool_input:{command:$c}}')"
  else
    json="$(jq -nc --arg t "$tool" --arg p "$arg" '{tool_name:$t, tool_input:{file_path:$p}}')"
  fi
  [ -n "$sid" ] && json="$(printf '%s' "$json" | jq -c --arg s "$sid" '. + {session_id:$s}')"
  if [ "$profile" = "-" ]; then
    printf '%s' "$json" | "$here/$guard" >/dev/null 2>&1; actual=$?
  else
    printf '%s' "$json" | "$here/$guard" "$profile" >/dev/null 2>&1; actual=$?
  fi
  if [ "$actual" = "$expected" ]; then
    pass=$((pass+1)); printf 'PASS  %-18s %-12s %-5s %s\n' "${guard%.sh}" "$profile" "$tool" "$arg"
  else
    fail=$((fail+1)); printf 'FAIL  %-18s %-12s %-5s %s  (expected %s, got %s)\n' "${guard%.sh}" "$profile" "$tool" "$arg" "$expected" "$actual"
  fi
}

I=implementer-guard.sh; R=readonly-guard.sh; W=write-scope-guard.sh

# implementer regression
t $I - 2 Bash  'git commit -m x'
t $I - 0 Write 'server/src/x.ts'
t $I - 2 Write '.claude/agents/x.md'
t $I - 0 Bash  'cd server && pnpm typecheck'

# test-writer: paths
t $W test-writer 0 Write 'server/test/foo.test.ts'
t $W test-writer 0 Write 'server/test/helpers/new-helper.ts'
t $W test-writer 0 Write 'client/src/app/x/_components/A/A.test.tsx'
t $W test-writer 0 Edit  'client/src/app/x/_components/A/fixtures.test-data.ts'
t $W test-writer 0 Write 'reviewer-core/test/grounding.test.ts'
t $W test-writer 0 Edit  'server/insights.md'
t $W test-writer 2 Write 'server/src/modules/reviews/service.ts'
t $W test-writer 2 Edit  'server/src/adapters/mocks.ts'
t $W test-writer 2 Edit  'client/vitest.config.ts'
t $W test-writer 2 Edit  'client/package.json'
t $W test-writer 2 Write 'e2e/specs/99.flow.json'
t $W test-writer 2 Write 'server/test/../src/app.ts'
t $W test-writer 2 Write '/tmp/x.test.ts'
t $W test-writer 2 MultiEdit 'client/src/lib/format.ts'
t $W test-writer 2 NotebookEdit 'server/test/x.ipynb'
# test-writer: bash
t $W test-writer 0 Bash  'cd server && pnpm exec vitest run test/foo.test.ts'
t $W test-writer 0 Bash  'cd client && pnpm test -- src/lib/format.test.ts 2>&1 | tail -40'
t $W test-writer 2 Bash  'echo x > server/src/a.ts'
t $W test-writer 2 Bash  "node -e \"require('fs').writeFileSync('a','b')\""
t $W test-writer 2 Bash  'pnpm exec vitest run -u'
t $W test-writer 2 Bash  'sed -i "" s/a/b/ client/src/lib/format.ts'
t $W test-writer 2 Bash  'cp a.ts server/src/b.ts'
t $W test-writer 2 Bash  'git checkout -- .'
t $W test-writer 2 Bash  'pnpm db:migrate'
t $W test-writer 2 Bash  'pnpm add -D @testing-library/user-event'

# doc-writer
t $W doc-writer 0 Write 'docs/features/x.md'
t $W doc-writer 0 Write 'server/docs/features/x.md'
t $W doc-writer 0 Write 'client/specs/x.md'
t $W doc-writer 0 Edit  'docs/README.md'
t $W doc-writer 2 Write 'CLAUDE.md'
t $W doc-writer 2 Edit  'server/CLAUDE.md'
t $W doc-writer 2 Edit  'server/insights.md'
t $W doc-writer 2 Edit  'docs/agent-prompts/security-reviewer.md'
t $W doc-writer 2 Write 'docs/skills/api-contract-pack/SKILL.md'
t $W doc-writer 2 Write 'e2e/specs/x.flow.json'
t $W doc-writer 2 Write '.claude/agents/x.md'
t $W doc-writer 2 Write 'docs/features/x.ts'
t $W doc-writer 2 Write 'server/src/notes.md'
t $W doc-writer 0 Bash  'git log --oneline -5'
t $W doc-writer 2 Bash  'echo hi > docs/x.md'

# spec-creator: module lock (session s1 locks to server/specs on its first write)
S=spec-creator
t $W $S 0 Write 'server/specs/SPEC-01-x.md'          s1
t $W $S 0 Edit  'server/specs/SPEC-01-x.md'          s1
t $W $S 0 Write 'server/specs/assets/SPEC-01/notes.md' s1
t $W $S 2 Write 'client/specs/SPEC-02-y.md'          s1
t $W $S 2 Write 'docs/specs/SPEC-03-z.md'            s1
t $W $S 0 Edit  'docs/specs/README.md'               s1
t $W $S 0 Write 'client/specs/SPEC-02-y.md'          s2
t $W $S 2 Write 'server/specs/SPEC-01-x.md'          s2
t $W $S 0 Write 'docs/specs/SPEC-03-z.md'            s3
t $W $S 0 Write 'mcp/specs/SPEC-04-m.md'             s4
# spec-creator: path and type rules
t $W $S 2 Write 'server/specs/x.ts'                  s5
t $W $S 2 Write 'e2e/specs/x.md'                     s5
t $W $S 2 Write 'server/src/a.md'                    s5
t $W $S 2 Write 'server/docs/features/x.md'          s5
t $W $S 2 Write 'server/specs/../src/a.md'           s5
t $W $S 2 Write '.claude/agents/x.md'                s5
t $W $S 2 Write 'CLAUDE.md'                          s5
t $W $S 2 Write '/tmp/server/specs/x.md'             s5
t $W $S 2 NotebookEdit 'server/specs/x.ipynb'        s5
t $W $S 2 Write 'server/specs/SPEC-09-nosession.md'
# spec-creator: Bash is read-only
t $W $S 0 Bash  'git log --oneline -5'
t $W $S 0 Bash  'grep -rn "SPEC-" docs/specs'
t $W $S 2 Bash  'echo x > server/specs/a.md'
t $W $S 2 Bash  'cp a.md client/specs/a.md'

# readonly inspect
t $R inspect 0 Bash  'git diff $(git merge-base HEAD origin/main) --name-only'
t $R inspect 0 Bash  'git ls-files --others --exclude-standard'
t $R inspect 0 Bash  'cd server && git grep -n "from .drizzle" -- src/modules | head -20'
t $R inspect 0 Bash  'git status --porcelain 2>/dev/null | wc -l'
t $R inspect 0 Bash  'find server/src -name "*.ts" -newer package.json'
t $R inspect 0 Bash  'BASE=$(git merge-base HEAD origin/main) && git diff --name-only "$BASE"'
t $R inspect 0 Bash  "git grep -n \"from ['\\\"].*repository\" -- 'server/src/modules/*/routes.ts'"
t $R inspect 2 Bash  'BASE=x git diff'
t $R inspect 2 Bash  'X=$(rm -rf y)'
t $R inspect 2 Bash  'git diff --output=a'
t $R inspect 2 Bash  'git checkout main'
t $R inspect 2 Bash  'pnpm test'
t $R inspect 2 Bash  'cat a > b'
t $R inspect 2 Bash  'cat a & rm b'
t $R inspect 2 Bash  'cat $(rm -rf x)'
t $R inspect 2 Bash  'find . -name x -delete'
t $R inspect 2 Bash  'sort -o out.txt in.txt'
t $R inspect 2 Bash  'GIT_EXTERNAL_DIFF=x git diff'
t $R inspect 2 Edit  'docs/x.md'
t $R inspect 0 Read  'server/src/app.ts'

# readonly verify
t $R verify 0 Bash  'cd client && pnpm test'
t $R verify 0 Bash  'cd server && pnpm exec vitest run .it.test'
t $R verify 0 Bash  "cd server && pnpm exec vitest run --exclude '**/*.it.test.ts' 2>&1 | tail -30"
t $R verify 0 Bash  'cd reviewer-core && npm run typecheck && npm test'
t $R verify 0 Bash  'docker info >/dev/null 2>&1'
t $R verify 2 Bash  'pnpm add x'
t $R verify 2 Bash  'pnpm exec vitest'
t $R verify 2 Bash  'pnpm exec vitest run -u'
t $R verify 2 Bash  'pnpm db:migrate'
t $R verify 2 Write 'server/test/x.test.ts'

echo "---"
echo "passed: $pass  failed: $fail"
[ "$fail" -eq 0 ]
