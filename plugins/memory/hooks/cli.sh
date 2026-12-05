# shellcheck shell=bash
# Sourced by every bin/ launcher (ADR 0043): cli_launch NAME PLUGIN_ROOT ARGS... execs the installed memory-cli
# console script NAME when one is found and verified (cli_check, which hooks/run also uses), and returns otherwise,
# with the reason in CLI_LAST_STATUS;
# cli_unavailable then prints it to stderr and exits 127 (there is no bundled copy).
# A refused or missing CLI, or one older than hooks/cli-min-version, leaves one line in <state>/cli-status, which
# session-index.sh prints (hooks discard stderr). An older CLI that speaks protocol 1 is still run.
# Candidates: $MEM_CLI_BIN/NAME, uv's tool bin folder, then PATH; in each folder NAME, then NAME.exe under Git Bash or MSYS only (there
# `uv tool install` puts mem.exe in %USERPROFILE%\.local\bin, which is checked after $HOME/.local\bin; `C:\x` and `C:/x` folders become `/c/x`). The first
# usable file decides: a rejected one ends the search. Shell builtins only on the warm path; `NAME protocol` runs once per candidate and cache entry (cli-check; a failed check is dropped at session start).
CLI_STATUS_MISSING='memory: the memory CLI is not installed, so memory commands and capture are off. Install it: uvx --from memory-cli mem install-command --remove; uv tool install memory-cli'
# The numeric part only: a `.devN` or `rcN` suffix is dropped here, so cli_version_lt never sees it.
CLI_VERSION_RE='"version"[[:space:]]*:[[:space:]]*"([0-9]+(\.[0-9]+)*)(\.?(rc|dev)[0-9]+)?"'
CLI_PROTOCOLS_KEY_RE='"protocols"[[:space:]]*:'
CLI_PROTOCOL2_RE='"protocols"[[:space:]]*:[[:space:]]*\[([^]]*[^0-9])?2([^0-9][^]]*)?\]'
CLI_EVENTS_RE='"hook_events"[[:space:]]*:[[:space:]]*\[([^]]*)\]'
CLI_PROTOCOL_RE='"protocols"[[:space:]]*:[[:space:]]*\[([^]]*[^0-9])?1([^0-9][^]]*)?\]'

cli_state_dir() {
  if [ -n "${MEM_DATA:-}" ]; then printf '%s' "$MEM_DATA"; return 0; fi
  local base="${XDG_STATE_HOME:-${HOME:+$HOME/.local/state}}"
  [ -n "$base" ] && printf '%s' "$base/agent-memory"
  return 0
}

# cli_status STATE LINE: overwrite cli-status only when its content changes.
cli_status() {
  CLI_LAST_STATUS="$2"
  local file="$1/cli-status" old=""
  [ -f "$file" ] && IFS= read -r old < "$file"
  [ "$old" = "$2" ] && return 0
  (umask 077; mkdir -p "$1" && printf '%s\n' "$2" > "$file") 2>/dev/null
  return 0
}

# cli_version_lt A B: succeeds when dotted version A is numerically older than B (0.9.0 < 0.10.0; missing parts are 0).
cli_version_lt() {
  local -a a b
  local i x y
  IFS=. read -r -a a <<< "$1"
  IFS=. read -r -a b <<< "$2"
  for ((i = 0; i < ${#a[@]} || i < ${#b[@]}; i++)); do
    x=$((10#${a[i]:-0})); y=$((10#${b[i]:-0}))
    [ "$x" -lt "$y" ] && return 0
    [ "$x" -gt "$y" ] && return 1
  done
  return 1
}

# cli_usable CANDIDATE LAUNCHER_DIR: succeeds for an executable file that is not a plugin launcher (a bin/ folder
# beside hooks/, or this launcher's own folder) and does not carry the install-command marker.
cli_usable() {
  local cand="$1" dir head l1="" l2="" l3=""
  [ -f "$cand" ] && [ -x "$cand" ] || return 1
  dir="$(cd -P "${cand%/*}" 2>/dev/null && pwd)" || return 1
  [ -d "$dir/../hooks" ] && return 1
  [ "$dir" = "$2" ] && return 1
  { IFS= read -r l1; IFS= read -r l2; IFS= read -r l3; } < "$cand" 2>/dev/null   # the marker is on line 2 (bash 3.2 has no read -N)
  head="$l1$l2$l3"
  case "$head" in *"agent-memory launcher"*) return 1 ;; esac
  return 0
}

# cli_interpreter_gone CANDIDATE: succeeds when its shebang names an absolute interpreter that is not executable.
cli_interpreter_gone() {
  local line interp
  IFS= read -r line < "$1" 2>/dev/null
  case "$line" in '#!/'*) ;; *) return 1 ;; esac
  interp="${line#\#!}"
  interp="${interp%% *}"
  [ -x "$interp" ] && return 1
  return 0
}

# cli_posix_dir DIR: sets CLI_DIR to DIR as a bash path (no subshell: it runs once per candidate folder): a Windows
# `C:\x`, `c:/x` becomes `/c/x` and a UNC `\\host\share` becomes `//host/share`; anything else is unchanged.
CLI_LOWER=abcdefghijklmnopqrstuvwxyz
cli_posix_dir() {
  local d="$1" drive up
  case "$d" in
    [A-Za-z]:[\\/]*|[A-Za-z]:)
      drive="${d:0:1}"
      d="${d:2}"
      case "$drive" in [A-Z]) up="ABCDEFGHIJKLMNOPQRSTUVWXYZ"; up="${up%%"$drive"*}"; drive="${CLI_LOWER:${#up}:1}" ;; esac
      CLI_DIR="/$drive${d//\\//}" ;;
    '\\'*) CLI_DIR="${d//\\//}" ;;
    *) CLI_DIR="$d" ;;
  esac
}

# cli_try DIR NAME LAUNCHER_DIR: prints DIR/NAME when it is usable, else DIR/NAME.exe under Git Bash or MSYS (on
# POSIX a `.exe` is no console script, so it is never probed); DIR must be absolute.
cli_try() {
  local dir="$1" f
  case "$dir" in /*) ;; *) return 1 ;; esac
  cli_usable "${dir%/}/$2" "$3" && { printf '%s' "${dir%/}/$2"; return 0; }
  case "${OSTYPE:-}" in
    msys*|cygwin*) cli_usable "${dir%/}/$2.exe" "$3" && { printf '%s' "${dir%/}/$2.exe"; return 0; } ;;
  esac
  return 1
}

# cli_find NAME LAUNCHER_DIR: prints the first usable candidate path. With no UV_TOOL_BIN_DIR or XDG_BIN_HOME, uv's
# default folder is $HOME/.local/bin and then, under Git Bash where HOME and USERPROFILE can differ,
# $USERPROFILE/.local/bin (run.cmd has only the latter).
cli_find() {
  local name="$1" dir rest uvbin="${UV_TOOL_BIN_DIR:-${XDG_BIN_HOME:-}}" home="" prof=""
  if [ -z "$uvbin" ]; then
    [ -n "${HOME:-}" ] && home="$HOME/.local/bin"
    [ -n "${USERPROFILE:-}" ] && prof="$USERPROFILE/.local/bin"
  fi
  for dir in "${MEM_CLI_BIN:-}" "$uvbin" "$home" "$prof"; do
    cli_posix_dir "$dir"
    cli_try "$CLI_DIR" "$name" "$2" && return 0
  done
  rest="${PATH:-}:"
  while [ -n "$rest" ]; do
    dir="${rest%%:*}"
    rest="${rest#*:}"
    cli_posix_dir "$dir"
    cli_try "$CLI_DIR" "$name" "$2" && return 0
  done
  return 1
}

# cli_verified STATE DIR: the install folder's verdict, from the cache or from one `protocol` run of its `mem` (only
# `mem` has that subcommand; the other console scripts of the install share its version). Verdicts: `ok`; `bad` (the
# answer parsed and lacks protocol 1); `fail` (a crash, empty or unparseable output). All three are cached until `DIR/mem`
# changes, so the warm path never runs `mem`; a time-out is not cached. session-index.sh clears a `fail` at each new
# session (cli_forget_fail), so a transient failure costs one session, not a reinstall.
# The cache line is `DIR<TAB>ok|bad|fail<TAB>VERSION[<TAB>EVENTS]` (`-` when the answer names no version); sets CLI_VERSION
# on acceptance. EVENTS is the comma-separated `hook_events` of a protocol 2 answer (hooks/run reads it as CLI_HOOK_EVENTS);
# the field is `-` for a verified CLI that lists none. An `ok` line without it, or without the version field (earlier
# plugin release), is checked again once; `bad` and `fail` lines never carry it.
# Returns 0 accepted, 1 refused (bad), 2 time-out (not cached), 3 failed check (fail).
cli_verified() {
  local state="$1" dir="$2" mem="$2/mem" cache="$1/cli-check" cdir="" verdict="" cver="" cevents="" out code=0 new=fail ver=-
  [ -f "$mem" ] || mem="$mem.exe"   # Windows: mem.exe
  if [ -f "$cache" ]; then
    IFS=$'\t' read -r cdir verdict cver cevents < "$cache"
    if [ "$cdir" = "$dir" ] && ! [ "$mem" -nt "$cache" ] && { [ "$verdict" != ok ] || { [ -n "$cver" ] && [ -n "$cevents" ]; }; }; then
      CLI_VERSION="${cver#-}"
      CLI_HOOK_EVENTS="${cevents#-}"
      case "$verdict" in ok) return 0 ;; fail) return 3 ;; *) return 1 ;; esac
    fi
  fi
  [ -f "$mem" ] && [ -x "$mem" ] || return 1
  if command -v timeout >/dev/null 2>&1; then
    out="$(unset MEM_REQUIRE_PROTOCOL; MEM_LAUNCHER_ACTIVE=check timeout 3 "$mem" protocol 2>/dev/null </dev/null)" || code=$?
  else
    out="$(unset MEM_REQUIRE_PROTOCOL; MEM_LAUNCHER_ACTIVE=check "$mem" protocol 2>/dev/null </dev/null)" || code=$?
  fi
  [ "$code" -eq 124 ] && return 2
  if [ "$code" -eq 0 ]; then
    [[ $out =~ $CLI_VERSION_RE ]] && { ver="${BASH_REMATCH[1]}"; new=bad; }
    [[ $out =~ $CLI_PROTOCOLS_KEY_RE ]] && new=bad
    [[ $out =~ $CLI_PROTOCOL_RE ]] && new=ok
  fi
  local events=""
  if [ "$new" = ok ]; then
    CLI_VERSION="${ver#-}"
    if [[ $out =~ $CLI_PROTOCOL2_RE ]] && [[ $out =~ $CLI_EVENTS_RE ]]; then
      events="${BASH_REMATCH[1]//[[:space:]\"]/}"
    fi
  fi
  CLI_HOOK_EVENTS="$events"
  local field=""
  [ "$new" = ok ] && field=$'\t'"${events:--}"
  (umask 077; mkdir -p "$state" && printf '%s\t%s\t%s%s\n' "$dir" "$new" "$ver" "$field" > "$cache") 2>/dev/null
  case "$new" in ok) return 0 ;; fail) return 3 ;; *) return 1 ;; esac
}

# cli_forget_fail STATE: drops a cached `fail` verdict, so the next launcher call checks the CLI again.
cli_forget_fail() {
  local cache="$1/cli-check" cdir verdict cver cevents
  [ -f "$cache" ] || return 0
  IFS=$'\t' read -r cdir verdict cver cevents < "$cache"
  [ "$verdict" = fail ] && rm -f "$cache"
  return 0
}

# cli_unavailable: the launcher's end when cli_launch returned.
cli_unavailable() {
  printf '%s\n' "${CLI_LAST_STATUS:-$CLI_STATUS_MISSING}" >&2
  exit 127
}

# cli_check NAME PLUGIN_ROOT: finds the console script NAME, checks its interpreter and protocol, and refreshes or clears
# the cli-status line (the minimum-version warning included). Returns 0 with the verified path in CLI_CAND, else 1 with
# the reason in CLI_LAST_STATUS. Shared by cli_launch and hooks/run, so both paths keep the status line current.
cli_check() {
  local name="$1" root="$2" state here floor=""
  CLI_CAND=""
  CLI_LAST_STATUS=""
  CLI_VERSION=""
  CLI_HOOK_EVENTS=""
  [ -f "$root/hooks/cli-min-version" ] && IFS= read -r floor < "$root/hooks/cli-min-version"
  floor="${floor%$'\r'}"   # a Windows checkout may convert the file to CRLF
  state="$(cli_state_dir)"
  if [ -z "$state" ]; then
    CLI_LAST_STATUS="memory: neither MEM_DATA nor HOME is set, so the memory CLI cannot be checked; memory commands are off."
    return 1
  fi
  here="$(cd -P "$root/bin" 2>/dev/null && pwd)" || { CLI_LAST_STATUS="memory: the plugin folder $root/bin is missing."; return 1; }
  if ! CLI_CAND="$(cli_find "$name" "$here")"; then
    CLI_CAND=""
    cli_status "$state" "$CLI_STATUS_MISSING"
    return 1
  fi
  if cli_interpreter_gone "$CLI_CAND"; then
    cli_status "$state" "memory: $CLI_CAND points to a Python that no longer exists. Reinstall: uv tool install --reinstall memory-cli"
    return 1
  fi
  cli_verified "$state" "${CLI_CAND%/*}"
  case $? in
    0) ;;
    2) cli_status "$state" "memory: ${CLI_CAND%/*}/mem did not answer its protocol check in time, so memory commands are off this time."
       return 1 ;;
    3) cli_status "$state" "memory: $CLI_CAND failed its protocol check, so memory commands are off. It will be checked again at the next session start."
       return 1 ;;
    *) cli_status "$state" "memory: $CLI_CAND is not a compatible memory-cli (needs protocol 1, memory-cli ${floor:-0.2.0} or later). Upgrade: uv tool install --upgrade 'memory-cli>=${floor:-0.2.0}'"
       return 1 ;;
  esac
  if [ -n "$floor" ] && [ -n "$CLI_VERSION" ] && cli_version_lt "$CLI_VERSION" "$floor"; then
    cli_status "$state" "memory: memory-cli $CLI_VERSION is installed; this plugin needs $floor or later, and commands the skills name may fail. Upgrade: uv tool install --upgrade 'memory-cli>=$floor'"
  else
    [ -f "$state/cli-status" ] && rm -f "$state/cli-status"
  fi
  return 0
}

cli_launch() {
  local name="$1" root="$2"
  shift 2
  CLI_LAST_STATUS=""
  CLI_VERSION=""
  CLI_HOOK_EVENTS=""
  # Loop guard: the CLI is exec'd with MEM_LAUNCHER_ACTIVE=<this PID> (exec keeps it), so a launcher reached again
  # through an exec chain sees its own PID and stops. A child process has another PID: an inherited value is no loop
  # (the CLI's background sessions run bin/* from their own shells). `check` marks the protocol check: never resolve.
  case "${MEM_LAUNCHER_ACTIVE:-}" in
    check) CLI_LAST_STATUS="memory: $name was started during a protocol check, so the call stops here."; return 0 ;;
    "$$") CLI_LAST_STATUS="memory: $name started itself again (an exec loop through the CLI), so the call stops here."; return 0 ;;
  esac
  cli_check "$name" "$root" || return 0
  MEM_PLUGIN_ROOT="$(cd -P "$root" && pwd)" MEM_REQUIRE_PROTOCOL=1 MEM_LAUNCHER_ACTIVE=$$ exec "$CLI_CAND" "$@"
}
