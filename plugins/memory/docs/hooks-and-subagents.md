# Hooks and subagents

How the plugin's hooks start, what they do around a compaction, and the five `memory-*` subagents with the offload table that tells the main model when to delegate to them. Back to the [overview](../README.md).

## Hook launcher

Every hook command starts `hooks/run <event>`, which runs `mem hook <event>` when the installed memory-cli supports it, else the bundled bash `<event>.sh` (ADR 0059 for Windows).

| Piece | Behavior |
|---|---|
| `hooks/hooks.json` (Claude Code) | `cd "${CLAUDE_PLUGIN_ROOT}/hooks"; ./run <event>` |
| `hooks/codex.json` (Codex) | `cd "${PLUGIN_ROOT}/hooks" && MEM_HOST=codex ./run <event>` (stops if `cd` fails); `commandWindows`: `"${PLUGIN_ROOT}\hooks\run.cmd" <event> --host codex`, run through `cmd.exe` |
| `run` (bash) | Uses `mem hook <event>` when `mem protocol` lists the event; the verdict and event list are cached as the 4th field of `cli-check` in the state folder (the warm path never runs `mem protocol`). Otherwise, or on an unknown or unusable CLI, runs `<event>.sh` from the host's folder |
| `run.cmd` (Windows) | Goes to `mem hook` only: no bash fallback, no cached verdict; every failure exits 0 |
| `mem hook` dispatcher | Exit code 0 always, output as UTF-8 bytes (engine contract, memory-cli) |

`run` and `run.cmd` keep the same event list and candidate order for `mem`; `tests/launchers/test_run_cmd_parity.py` compares them statically on every OS; `tests/launchers/test_windows_hooks.py` runs the registered command under each Windows shell in CI. Windows install, requirements, folders and limits: [README § Windows](../README.md#windows).

## Subagents

They keep the main conversation's context on the task. To have the main model delegate to them, the plugin's `SessionStart` hook prints [`user-config/offload-policy.md`](../user-config/offload-policy.md) at session start, after `/clear` and after a compaction (implemented and measured, ADR 0032 Measurement 2026-11-26): one row per subagent with when to delegate, the call and what comes back. The hook is silent when the option `offload_table` is `false` (`/plugin configure memory@mili-ssm`) and when `~/.claude/CLAUDE.md` already holds the table's heading; turn the option off if the table reaches the session another way (an `@import`, a project `CLAUDE.md`, account instructions), or it loads twice. On Codex set `~/.config/agent-memory/offload_table` to `true` to print the table at session start. The hook uses Codex role names and skips it when the heading already appears in `$CODEX_HOME/AGENTS.md` (default `~/.codex/AGENTS.md`). Re-trust the changed SessionStart hook after updating. Codex users can also paste the table into their user instructions with the `memory:` prefixes removed. When a role is unavailable, work inline. Copilot CLI users, and users who prefer the pasted copy, paste it into their user-level instructions file. With agent-skills installed, paste it right below that plugin's offload block, between the same kind of markers (`<!-- Pasted unchanged from Agent-Skills plugins/memory/user-config/offload-policy.md at <commit> -->` … `<!-- End of memory offload-policy.md -->`), and paste it again after an update that changes it. A table in the system prompt is what made delegation reliable for agent-skills (ADR 0010); descriptions alone did not.

| Subagent | Given | Does | Returns |
|---|---|---|---|
| `memory-researcher` (Haiku) | A question | Answers from the memory, deeper sources if needed, outside research only for what is missing, which it records as findings | Conclusions with their references, and what is new and unchecked |
| `memory-recorder` (Sonnet) | An account of what happened, or logs and files | Writes the few memories worth keeping, each in its scope; optionally lists the curation queue | What it recorded |
| `memory-curator` (Haiku) | Nothing | Reads the curation queue | A table of proposed actions; asked to apply, it applies only the guarded safe subset (`mem curate apply --safe`) |
| `memory-synthesizer` (Haiku) | A topic and a slug | Writes one synthesis from the topic's notes, only through `mem synthesis`; stops when the topic has too few notes | Parts, notes left out, `mem check` result and the notes to attach |
| `memory-status-checker` (Haiku) | Optionally a task or topic | Reads git, the open-work and plan documents, state memories and project syntheses; checks the written state against git since it was written | A status card with a source per line, drift (stale memories included, changed by none), next steps as written; answers follow-up questions (`SendMessage`) from what it read |

Every other subagent receives a start text of at most 450 characters in its `mem` form (`hooks/subagent-start.sh`, ADR 0054; longer on Codex when `mem` is not on the PATH): with a shell, search the memory on an unexplained error or code, or a choice its brief leaves open; skip what the brief states; never write; after any required report format, add a `worth remembering: <what>` line only for a pitfall, constraint or decision a later session needs, which the caller can hand to `memory-recorder`. These five do not receive it: they carry their own instructions.

## Compaction hooks

| Hook | What it does |
|---|---|
| `PreCompact` | Asks the summary to end with a handoff block: task, state, next step, verified, unverified, plan file |
| `PostCompact` | Reads the block from the summary and checks that the plan file it names exists. Logs one line per compaction to `hooks/log.jsonl` (counts, booleans, field names, the trigger and the session id; no text of the summary and no path). Speaks to the agent in three cases only: no handoff block, the block names a plan file that does not exist, or the summary lists items marked "not yet recorded" (memory-cli 0.7.0 or later; it prints `The summary lists N items marked "not yet recorded": record each with mem remember before you continue.` first; a line saying `none (…)` or `none — …` is no item, so a clean handoff stays silent) |

In the transcript (observed in Claude Code 2026-12-06) both hooks show as `PreCompact [command hook] completed successfully: <text>` and the same for `PostCompact`. The `PreCompact` text is the instruction to the model that writes the summary, so its `<…>` values are placeholders that model fills in; the filled block is in the summary, not in that line. Memories and lessons are not in either line: the `session-index` hook runs again on `SessionStart` with source `compact`, before `PostCompact` ([event order](../../../docs/superpowers/plans/done/2026-11-21-memory-handoff-and-compact-log.md#results)).

`docs/studies/scripts/memory_usage.py` reads these logs.
