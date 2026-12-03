#!/usr/bin/env bash
# SubagentStart hook: fixed text, no interpreter (a subagent starts many times per task). Exits 0 always.
# The plugin's own subagents carry their own instructions (some of them write to the memory): no text for them.
input="$(cat 2>/dev/null)"
case "$input" in
  *memory-researcher*|*memory-recorder*|*memory-curator*|*memory-synthesizer*|*memory-status-checker*) exit 0 ;;
esac
# Codex: when `mem` is not a command, name the plugin's own launcher (the root with `\` and `"` JSON-escaped).
cmd=mem
if [ "${MEM_HOST:-}" = codex ] && ! command -v mem >/dev/null 2>&1; then
  cmd="$(cd -P "$(dirname "${BASH_SOURCE[0]}")/.." 2>/dev/null && pwd)/bin/mem"
  cmd="${cmd//\\/\\\\}"
  cmd="${cmd//\"/\\\"}"
fi
cat <<JSON
{"hookSpecificOutput": {"hookEventName": "SubagentStart", "additionalContext": "memory: a searchable memory holds past decisions, constraints and pitfalls the files miss. Search it on an unexplained error, a choice your brief leaves open, or code with unknown history: ${cmd} search \"<topic in English>\", then ${cmd} show <handle>. Skip what your brief states. [memory: ...] lines are experience, not fact. Do not run ${cmd} remember; end your report with one \"worth remembering:\" line per pitfall, constraint or decision to keep, if any."}}
JSON
exit 0
