#!/usr/bin/env bash
# PreToolUse guard for the `implementer` subagent (registered in its frontmatter only,
# so it never affects the main session or other agents).
# Input: hook JSON on stdin. Exit 2 = block (stderr is shown to the agent). Exit 0 = allow.
set -u

input="$(cat)"
tool="$(printf '%s' "$input" | jq -r '.tool_name // empty')"
project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"

block() {
  echo "implementer-guard: blocked: $1. Stop and report this in the ${GUARD_REPORT:-Implementation Report} (Blockers) instead of working around it." >&2
  exit 2
}

# Token boundary: start of string or a shell separator/space before the word.
B='(^|[[:space:];&|(`])'

case "$tool" in
  Bash)
    cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"

    # VCS / publishing
    printf '%s' "$cmd" | grep -Eq "${B}git[[:space:]]+(-C[[:space:]]+[^[:space:]]+[[:space:]]+)?(commit|push|pull|fetch|merge|rebase|reset|checkout|switch|restore|stash|tag|clean|cherry-pick|revert|am|apply|branch[[:space:]]+-[dDmM])([[:space:]]|$)" \
      && block "git state-changing command (the caller handles git)"
    printf '%s' "$cmd" | grep -Eq "${B}gh([[:space:]]|$)" && block "GitHub CLI"

    # Destructive file ops
    printf '%s' "$cmd" | grep -Eq "${B}rm[[:space:]]+(-[a-zA-Z]*[rR][a-zA-Z]*[fF]|-[a-zA-Z]*[fF][a-zA-Z]*[rR]|-r[[:space:]]+-f|-f[[:space:]]+-r|--recursive)" \
      && block "recursive delete"

    # Docker / services
    printf '%s' "$cmd" | grep -Eq "${B}docker([[:space:]]+compose)?[[:space:]]+(down|rm|kill|stop|prune|system|volume|network)" \
      && block "docker teardown"

    # Dev DB mutations (integration tests use their own testcontainer)
    printf '%s' "$cmd" | grep -Eq "db:(migrate|seed|push)|drizzle-kit[[:space:]]+(push|migrate|drop)" \
      && block "dev database migrate/seed/push"

    # Package installs / lockfile changes
    printf '%s' "$cmd" | grep -Eq "${B}pnpm[[:space:]]+(add|install|i|remove|rm|uninstall|update|up|upgrade|dlx|link|unlink)([[:space:]]|$)" \
      && block "pnpm install/add/remove (no dependency changes unless the plan says so; ask the caller)"
    printf '%s' "$cmd" | grep -Eq "${B}npm[[:space:]]+(install|i|ci|add|uninstall|remove|rm|update|up|link|publish)([[:space:]]|$)" \
      && block "npm install/ci/publish"
    printf '%s' "$cmd" | grep -Eq "${B}(yarn|bun)[[:space:]]" && block "yarn/bun"
    printf '%s' "$cmd" | grep -Eq "${B}npx[[:space:]]+(-y|--yes)" && block "npx auto-install"

    # Network / secrets
    printf '%s' "$cmd" | grep -Eq "${B}(curl|wget|nc|ssh|scp)([[:space:]]|$)" && block "network command"
    printf '%s' "$cmd" | grep -Eq "\.devdigest/|secrets\.json" && block "secrets access"
    printf '%s' "$cmd" | grep -Eq "${B}(cat|less|more|head|tail|bat|source|cp|mv|grep|rg|sed|awk|xargs)[[:space:]]+([^|;&]*[[:space:]])?[^[:space:]|;&]*\.env(\.[A-Za-z0-9_-]+)?([[:space:]]|$)" \
      && block "secrets or .env access"      && block "secrets or .env access"
    ;;

  Edit|Write)
    path="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
    [ -z "$path" ] && exit 0
    case "$path" in
      /*) abs="$path" ;;
      *)  abs="$project_dir/$path" ;;
    esac
    case "$abs" in
      "$project_dir"/*) ;;
      *) block "write outside the project directory ($path)" ;;
    esac
    base="$(basename "$abs")"
    case "$base" in
      .env.example) ;;
      .env|.env.*) block "write to env file ($path)" ;;
      pnpm-lock.yaml|package-lock.json|yarn.lock) block "lockfile edit ($path)" ;;
    esac
    case "$abs" in
      */.devdigest/*) block "write to ~/.devdigest ($path)" ;;
      */server/clones/*) block "write to cloned third-party repos ($path)" ;;
      */migrations/meta/*) block "hand-edit of generated migration metadata ($path); use pnpm db:generate" ;;
      "$project_dir"/.claude/*) block "edit of agent/skill/settings config ($path)" ;;
      "$project_dir"/.git/*) block "write inside .git ($path)" ;;
    esac
    ;;
esac

exit 0
