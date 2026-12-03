#!/usr/bin/env bash
# SessionStart hook (source `startup` only, so a session makes one network call): starts `mem history commit --hook
# --detached --point start` detached. It commits what the store holds and, for a store listed for sync (ADR 0050),
# fetches, merges and pushes. Silent, always exit 0, and quick: git and the network run after the hook returns, in the
# wrapper (the pattern of session-end.sh); mem logs a `session-start` record in the hook log. It stays apart from
# session-index.sh, which prints the session text and must not own a background network call.
# Nothing starts without a configured store or with MEM_SANDBOX=1 (a sandboxed run touches no real store).
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)" || here=""
[ -n "$here" ] || exit 0
[ "${MEM_SANDBOX:-}" = 1 ] && exit 0
[ "${MEM_HOST:-}" = codex ] && { . "$here/codex-options.sh" 2>/dev/null; type codex_options >/dev/null 2>&1 && codex_options; }   # Codex: options from config files (ADR 0038)
. "$here/store-env.sh" 2>/dev/null; type export_store_env >/dev/null 2>&1 && export_store_env
[ -n "${MEM_STORE:-}" ] || exit 0
wrapper='here=$1
  if command -v timeout >/dev/null 2>&1; then
    timeout 30 "$here/../bin/mem" history commit --hook --detached --point start
  else
    "$here/../bin/mem" history commit --hook --detached --point start
  fi'
if command -v setsid >/dev/null 2>&1; then
  (setsid nohup bash -c "$wrapper" _ "$here" >/dev/null 2>&1 </dev/null &)
else
  (nohup bash -c "$wrapper" _ "$here" >/dev/null 2>&1 </dev/null &)
fi
exit 0
