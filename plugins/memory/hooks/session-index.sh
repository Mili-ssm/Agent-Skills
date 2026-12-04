#!/usr/bin/env bash
# SessionStart hook: prints the memory index that opens the session. The hook's JSON on standard input
# goes to `mem`, which finds the project from its `cwd`. Hook processes do not get the variables that
# session-env.sh exports for shell commands, so the options are passed on here.
# Always exit 0, also when mem fails: a failing hook would disturb every session. When the memory CLI is missing or
# refused, the session text carries the launcher's status line (cli.sh); otherwise no error reaches the session.
# The launchers leave one line in <state>/cli-status when the installed memory-cli is missing, refused, did not answer
# or is older than hooks/cli-min-version (cli.sh); it is printed here because hooks discard stderr.
print_cli_status() {
  [ -n "$here" ] || return 0
  . "$here/cli.sh" 2>/dev/null
  if type cli_state_dir >/dev/null 2>&1; then
    status_file="$(cli_state_dir)/cli-status"
    [ -f "$status_file" ] && { IFS= read -r status_line < "$status_file"; [ -n "$status_line" ] && printf '%s\n' "$status_line"; }
  fi
  return 0
}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)" || here=""
# `session-index.sh status` (hooks.json, a resumed session): only that line, not the index again.
[ "${1:-}" = status ] && { print_cli_status; exit 0; }
[ "${MEM_HOST:-}" = codex ] && [ -n "$here" ] && { . "$here/codex-options.sh" 2>/dev/null; type codex_options >/dev/null 2>&1 && codex_options; }   # Codex: options from config files (ADR 0038)
. "$here/store-env.sh" 2>/dev/null; type export_store_env >/dev/null 2>&1 && export_store_env
[ "${CLAUDE_PLUGIN_OPTION_LOADED_RULES:-}" = "false" ] && export MEM_LOADED_RULES=off   # option loaded_rules, default on
case "${CLAUDE_PLUGIN_OPTION_RULES_LAYOUT:-}" in grouped|digest) export MEM_RULES_LAYOUT="$CLAUDE_PLUGIN_OPTION_RULES_LAYOUT" ;; esac   # option rules_layout, default flat
if command -v timeout >/dev/null 2>&1; then input=$(timeout 2 cat 2>/dev/null); else input=$(cat 2>/dev/null); fi   # read once, never wait on an input left open
# Sweep (option auto_capture, exactly "true"): start mem-capture sweep detached, as session-end.sh starts `auto`. It
# captures sessions of this folder that were left open and never ended; nothing here waits on it.
if [ "${CLAUDE_PLUGIN_OPTION_AUTO_CAPTURE:-}" = "true" ] && [ -n "$here" ]; then
  . "$here/find-claude.sh" 2>/dev/null
  type find_claude >/dev/null 2>&1 || find_claude() { :; }   # the helper is missing: no claude path, never a failure
  claude="$(find_claude)"
  set -- sweep
  [ -n "$claude" ] && set -- "$@" --claude "$claude"
  if command -v setsid >/dev/null 2>&1; then
    (MEM_RUNNER_OPTION="${CLAUDE_PLUGIN_OPTION_RUNNER:-}" setsid nohup "$here/../bin/mem-capture" "$@" <<<"$input" >/dev/null 2>&1 &) 2>/dev/null
  else
    (MEM_RUNNER_OPTION="${CLAUDE_PLUGIN_OPTION_RUNNER:-}" nohup "$here/../bin/mem-capture" "$@" <<<"$input" >/dev/null 2>&1 &) 2>/dev/null
  fi
fi
out=""
if [ -n "$here" ]; then
  # A cached failed protocol check lasts one session: forget it so the launcher checks the CLI again.
  . "$here/cli.sh" 2>/dev/null
  type cli_forget_fail >/dev/null 2>&1 && { cli_state="$(cli_state_dir)"; [ -n "$cli_state" ] && cli_forget_fail "$cli_state"; }
  if command -v timeout >/dev/null 2>&1; then
    out="$(timeout 4 "$here/../bin/mem" session-index --hook 2>/dev/null <<<"$input")" || out=""   # bounded, like the first-run init
  else
    out="$("$here/../bin/mem" session-index --hook 2>/dev/null <<<"$input")" || out=""
  fi
fi
print_cli_status
if [ -n "$out" ]; then
  printf '%s\n' "$out"
else
  # mem did not answer (no CLI, a cold cache, a time-out): the rules still open the session, without the counts. The
  # text is the engine's `_INDEX_RULES` plus its status line (tests/hooks/test_rules_hooks.py compares them).
  if [ "${MEM_HOST:-}" = "codex" ]; then   # Codex has no auto memory: the same rules without that clause
    cat <<'TXT'
memory: the mem command searches notes and memories (skill: memory).
- Before you act on this project, change something or research a topic: mem search "<topic in English>". It returns decisions, constraints and pitfalls recorded earlier that the files do not show.
- To remember: what a later session would need (a decision, constraint, pitfall or finding) -> mem remember, in English, with --global if it holds in any project and names no business; the project's current situation -> mem remember too.
- Resuming earlier work, or asked where things stand: read the project's state memories with `mem memories --kind state` before reading plans or the backlog yourself.
TXT
  else
    cat <<'TXT'
memory: the mem command searches notes and memories (skill: memory).
- Before you act on this project, change something or research a topic: mem search "<topic in English>". It returns decisions, constraints and pitfalls recorded earlier that the files do not show.
- To remember: preferences and personal matters -> auto memory; what a later session would need (a decision, constraint, pitfall or finding) -> mem remember, in English, with --global if it holds in any project and names no business; the project's current situation -> both.
- Resuming earlier work, or asked where things stand: dispatch memory:memory-status-checker before reading plans or the backlog yourself.
TXT
  fi
fi
exit 0
