#!/usr/bin/env bash
# PreToolUse guard for write-capable, path-scoped agents (registered in each agent's frontmatter only).
#   write-scope-guard.sh test-writer  -> may write test files only
#   write-scope-guard.sh doc-writer   -> may write docs Markdown only; Bash is read-only (inspect)
#   write-scope-guard.sh spec-creator -> may write *.md under ONE module's specs/ folder per session
#                                        (module lock) + the global registry docs/specs/README.md;
#                                        Bash is read-only (inspect)
# Layering: implementer-guard.sh runs first (VCS, installs, DB, secrets, .claude/ ...), then the
# profile's path allowlist and extra Bash denials.
# Input: hook JSON on stdin. Exit 2 = block (stderr is shown to the agent). Exit 0 = allow.
# Compatible with macOS bash 3.2 (no realpath -m: paths are normalised in pure bash).
set -u

profile="${1:-}"
here="$(cd "$(dirname "$0")" && pwd)"
project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"
project_dir="$(cd "$project_dir" 2>/dev/null && pwd -P)" || project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"

case "$profile" in
  test-writer) report="Test Report" ;;
  doc-writer)  report="Documentation Report" ;;
  spec-creator) report="Spec Report" ;;
  *) echo "write-scope-guard: blocked: unknown profile '$profile'." >&2; exit 2 ;;
esac

block() {
  echo "write-scope-guard($profile): blocked: $1. Stop and report this in the $report (Blockers) instead of working around it." >&2
  exit 2
}

command -v jq >/dev/null 2>&1 || block "jq is not installed, cannot inspect the tool call"
input="$(cat)"
tool="$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null)" || block "unparseable hook input"
[ -z "$tool" ] && block "hook input has no tool_name"

# doc-writer's and spec-creator's Bash is strictly read-only.
if { [ "$profile" = "doc-writer" ] || [ "$profile" = "spec-creator" ]; } && [ "$tool" = "Bash" ]; then
  printf '%s' "$input" | "$here/readonly-guard.sh" inspect
  exit $?
fi

# Base layer: everything the implementer may not do, this agent may not do either.
printf '%s' "$input" | GUARD_REPORT="$report" CLAUDE_PROJECT_DIR="$project_dir" "$here/implementer-guard.sh" || exit 2

# Collapse ., .. and duplicate slashes; resolve symlinks in the deepest existing parent dir.
normalize() {
  local p="$1" seg out="" dir rest=""
  case "$p" in /*) ;; *) p="$project_dir/$p" ;; esac
  local IFS='/'
  set -f
  for seg in $p; do
    case "$seg" in
      ''|.) ;;
      ..) out="${out%/*}" ;;
      *) out="$out/$seg" ;;
    esac
  done
  set +f
  unset IFS
  [ -z "$out" ] && out="/"
  dir="$out"
  while [ "$dir" != "/" ] && [ ! -d "$dir" ]; do
    rest="/${dir##*/}$rest"
    dir="${dir%/*}"
    [ -z "$dir" ] && dir="/"
  done
  dir="$(cd "$dir" 2>/dev/null && pwd -P)" || dir="$dir"
  [ "$dir" = "/" ] && dir=""
  printf '%s' "$dir$rest"
}

case "$tool" in
  NotebookEdit) block "NotebookEdit is not allowed" ;;

  Edit|Write|MultiEdit)
    path="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
    [ -z "$path" ] && block "$tool call without file_path"
    abs="$(normalize "$path")"
    case "$abs" in
      "$project_dir"/*) rel="${abs#"$project_dir"/}" ;;
      *) block "write outside the project directory ($path)" ;;
    esac

    if [ "$profile" = "test-writer" ]; then
      case "$rel" in
        */mocks.ts|*vitest.config.*|*package.json|*tsconfig*.json|e2e/*|.claude/*)
          block "test-writer may not edit $rel (mocks, configs, manifests and e2e are outside test scope; file a request)" ;;
        client/src/*.test.ts|client/src/*.test.tsx|client/src/*/fixtures.test-data.ts|client/src/test/*) exit 0 ;;
        server/test/*|server/src/*.test.ts) exit 0 ;;
        reviewer-core/test/*|reviewer-core/src/*.test.ts) exit 0 ;;
        client/insights.md|server/insights.md|reviewer-core/insights.md) exit 0 ;;
        *) block "test-writer may write only test files, test helpers and insights.md, not $rel (production code changes go to the caller)" ;;
      esac
    elif [ "$profile" = "spec-creator" ]; then
      case "$rel" in
        *.md) ;;
        *) block "spec-creator may write only Markdown (*.md), not $rel" ;;
      esac
      # The global ID registry is shared by every module, so it is always writable.
      [ "$rel" = "docs/specs/README.md" ] && exit 0
      case "$rel" in
        server/specs/*)        root="server/specs" ;;
        client/specs/*)        root="client/specs" ;;
        reviewer-core/specs/*) root="reviewer-core/specs" ;;
        mcp/specs/*)           root="mcp/specs" ;;
        docs/specs/*)          root="docs/specs" ;;
        e2e/specs/*) block "e2e/specs holds JSON test flows, not specs" ;;
        *) block "spec-creator may write only under server/specs, client/specs, reviewer-core/specs, mcp/specs or docs/specs (cross-package), not $rel" ;;
      esac
      # Module lock: the first spec write of a session pins the session to that specs root.
      session="$(printf '%s' "$input" | jq -r '.session_id // empty')"
      [ -z "$session" ] && block "hook input has no session_id, cannot enforce the module lock"
      agent="$(printf '%s' "$input" | jq -r '.agent_id // empty')"
      key="$(printf '%s' "${session}${agent:+-$agent}" | tr -c 'A-Za-z0-9_-' '_')"
      lock_dir="${SPEC_LOCK_DIR:-${TMPDIR:-/tmp}/devdigest-spec-lock}"
      mkdir -p "$lock_dir" 2>/dev/null || block "cannot create lock dir $lock_dir"
      lock="$lock_dir/$key"
      if [ -f "$lock" ]; then
        locked="$(cat "$lock")"
        [ "$locked" = "$root" ] && exit 0
        block "this session is locked to $locked/; $rel is in another module. One module per session: return the spec for this module and start a new session for $root"
      fi
      printf '%s' "$root" > "$lock" || block "cannot write lock file $lock"
      exit 0
    else
      case "$rel" in
        docs/agent-prompts/*-reviewer.md) block "docs/agent-prompts/*-reviewer.md mirror DB-stored prompts; change them via PUT /agents/:id, not here" ;;
        docs/skills/*) block "docs/skills/ holds sample skill fixtures, not prose docs" ;;
        CLAUDE.md|*/CLAUDE.md|insights.md|*/insights.md) block "CLAUDE.md / insights.md are not doc-writer's to edit; put the proposal under 'Suggested edits for the main thread'" ;;
        e2e/specs/*) block "e2e/specs are test flows, not docs" ;;
      esac
      case "$rel" in
        docs/*.md) exit 0 ;;
        server/docs/*.md|client/docs/*.md|reviewer-core/docs/*.md|e2e/docs/*.md) exit 0 ;;
        server/specs/*.md|client/specs/*.md|reviewer-core/specs/*.md|mcp/specs/*.md) exit 0 ;;
        *) block "doc-writer may write only *.md under docs/, <package>/docs/ or <package>/specs/, not $rel" ;;
      esac
    fi
    ;;

  Bash)
    # test-writer only (doc-writer handled above). implementer-guard already blocked VCS/installs/DB/network.
    cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"
    B='(^|[[:space:];&|(`])'
    stripped="$(printf '%s' "$cmd" | sed -E 's/[0-9]?>&[0-9]//g; s/[0-9&]?> ?\/dev\/null//g')"
    case "$stripped" in *'>'*) block "output redirection (write files with the Write/Edit tools so the path allowlist applies)" ;; esac
    printf '%s' "$cmd" | grep -Eq "${B}(tee|cp|mv|rm|chmod|chown|ln|truncate|dd|install)([[:space:]]|$)" \
      && block "file-modifying shell command (use Write/Edit on test paths)"
    printf '%s' "$cmd" | grep -Eq "${B}sed[[:space:]]+(-[a-zA-Z]*i|--in-place)" && block "sed in-place edit"
    printf '%s' "$cmd" | grep -Eq "db:|drizzle-kit" && block "database/migration command"
    printf '%s' "$cmd" | grep -Eq "${B}(pnpm|npm)[[:space:]]+(run[[:space:]]+)?(dev|build|start)([[:space:]]|$)" && block "starting or building the app"
    printf '%s' "$cmd" | grep -Eq "${B}npx([[:space:]]|$)" && block "npx (use pnpm exec)"
    printf '%s' "$cmd" | grep -Eq "vitest" && printf '%s' "$cmd" | grep -Eq -- "(^|[[:space:]])(-u|--update)([[:space:]=]|$)" \
      && block "snapshot update (-u) rewrites expectations instead of checking them"
    printf '%s' "$cmd" | grep -Eq "${B}(bash|sh|zsh)[[:space:]]+-c|${B}eval([[:space:]]|$)" && block "nested shell / eval"
    printf '%s' "$cmd" | grep -Eq "${B}node[[:space:]]+(-e|--eval|-p|--print)|${B}(python3?|perl|ruby)([[:space:]]|$)" \
      && block "inline interpreter (can write arbitrary files)"
    ;;
esac

exit 0
