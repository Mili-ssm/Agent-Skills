# Memory plugin hooks: characterization for the Python port

Status: done (2026-12-04, read-only study by an agent for the [native Windows port plan](../2026-12-04-native-windows-port.md) task 7; verify each line reference before relying on it)

Plugin: `plugins/memory` (P = `plugins/memory`). Engine: `packages/memory-cli/memory_cli` (E). Line refs are to the files named.
Read-only study; nothing in the repo was changed.

## 0. Registration (what actually runs)

| Event | Matcher | Timeout (s) | Claude `hooks/hooks.json` | Codex `hooks/codex.json` (`MEM_HOST=codex`) |
|---|---|---|---|---|
| SessionStart | none | 5 | `session-env.sh` (hooks.json:9) | not registered |
| SessionStart | `startup\|clear\|compact` | 10 | `session-index.sh` (:19) | `session-index.sh` (codex.json:109) |
| SessionStart | `resume` | 5 | `session-index.sh status` (:29) | not registered |
| SessionStart | `startup\|clear\|compact` | 5 | `offload-policy.sh` (:39) | `offload-policy.sh` (codex.json:114) |
| SessionStart | `startup` | 5 | `session-start-sync.sh` (:49) | not registered (its Codex branch is dead code) |
| SubagentStart | none | 5 | `subagent-start.sh` (:60) | `subagent-start.sh` (codex.json:125) |
| PreCompact | none | 5 | `pre-compact.sh` (:71) | `pre-compact.sh` (codex.json:147) |
| PostCompact | none | 5 | `post-compact.sh` (:82) | not registered |
| SessionEnd | none | 6 | `session-end.sh` (:93) | `session-end.sh`, timeout 3 (codex.json:136) |

- `signal.sh` is registered nowhere: no `PreToolUse` key in either file (hooks.json; test_plugin_shell.py:281-283 asserts it; docs/studies/2026-11-24-project-review.md:34 A11).
- Hook command strings are `"${CLAUDE_PLUGIN_ROOT}"/hooks/<name>` (Claude) and `MEM_HOST=codex "${PLUGIN_ROOT}"/hooks/<name>` (Codex).
- Claude hooks receive JSON on stdin (the event payload). Hooks do not get the env from session-env.sh; each re-exports what it needs.

## 1. Hook scripts

### session-env.sh (P/hooks/session-env.sh, 101 lines) — SessionStart, Claude only
1. Trigger: SessionStart, all sources, timeout 5. Args: none. Stdin: not read.
2. Inputs: env `CLAUDE_ENV_FILE` (write target, lines 16-21), `CLAUDE_PLUGIN_OPTION_{STORE,MEMORIES,RUNNER,RESEARCH_DEPTH,RULES_LAYOUT,AUTO_SETTLE,AUTO_SETTLE_MINUTES}`, `XDG_CONFIG_HOME`/`HOME` (cfg dir, line 10), `XDG_DATA_HOME`/`HOME` (store), `CLAUDE_CODE_EXECPATH`, `/proc/$PPID/exe` (via find-claude.sh), `SECONDS` (line 9). Files: `$cfg/store`, `$cfg/memories` (+ `.hook` records), `$XDG_DATA_HOME/agent-memory/store/mem-store.yaml` (marker, store-env.sh:188).
3. Behavior:
   - Sources store-env.sh (line 12) and find-claude.sh (68, 81).
   - `handle` (22-37) for option `store` (line 55) and `memories` (62): option set → write `$cfg/<name>` and `$cfg/<name>.hook` if the file is empty or equals its record, then export. Option empty → remove the file only if it equals its record; always remove the record (27-32). Export = `printf 'export %s=%q\n' >> $CLAUDE_ENV_FILE` (18), silent on failure.
   - No `store` option: a config-file store (`config_store`) is exported (line 60) else `default_store` (38-53): if no marker, runs `timeout 3 mem init` (44; no timeout cmd: plain call), then exports `MEM_STORE` = default store dir if marker present.
   - `MEM_RUNNER_OPTION` exported when `RUNNER` set (65). `MEM_CLAUDE` = find_claude (68-72). `MEM_RESEARCH_DEPTH` if in {memory,contrast,deep} (73-75). `MEM_RULES_LAYOUT` if {grouped,digest} (77).
   - If `AUTO_SETTLE` == "true" (80): exports `MEM_SETTLE_AUTO=1`, `MEM_SETTLE_MINUTES` (default 30), `MEM_SETTLE_CLAUDE`; then runs `MEM_STORE=<store> MEM_MEMORIES=<m> timeout <min(2,4-SECONDS)> mem-settle-launcher`: precisely `bin/mem settle log </dev/null` (92-98), only if >=1 s left.
   - Exit 0 always. No stdout.
4. Engine: nothing. `mem init` (engine entry, no line ref checked) and `mem settle log` are the only engine calls. Export logic is bash-only.
5. Tests: test_hooks_store_env.py:60-97 (option handed to mem; default store marked/unmarked; no HOME), :119-132 (session-end gets option/default), :149-293 (session env: option set/cleared, hand-written file kept, record semantics, memories), test_settle_hooks.py:102 (exports + init state only when on), test_runner_hooks.py:102-127 (MEM_RUNNER_OPTION not MEM_RUNNER; none without option), test_rules_hooks.py:141-181 (export of MEM_LOADED_RULES / layout / digest), test_rules_hooks.py:268 (fits 5 s).

### session-index.sh (P/hooks/session-index.sh, 174 lines) — SessionStart
1. Trigger: Claude `startup|clear|compact` (timeout 10, no args) and `resume` with arg `status` (timeout 5). Codex SessionStart (timeout 10, `MEM_HOST=codex`, no arg). Stdin: JSON (not read in `status` mode).
2. Inputs: stdin JSON (fields used by engine: `cwd`, `source`); env `MEM_HOST`, `CLAUDE_PLUGIN_OPTION_{LOADED_RULES,RULES_LAYOUT,AUTO_CAPTURE,RUNNER,STORE,MEMORIES}`, `CLAUDE_PLUGIN_OPTION_*` set by codex_options on Codex; `MEM_DATA`, `XDG_STATE_HOME`, `HOME` (cli state dir, cli.sh:15-20); files: `<state>/cli-status`, `<state>/cli-check`.
3. Behavior:
   - `status` arg (121): print only the cli-status line (print_cli_status, 110-118), exit 0. Does NOT forget a cached fail.
   - Codex: source codex-options.sh and call codex_options (122).
   - export_store_env (123, store-env.sh:200); `MEM_LOADED_RULES=off` if option `LOADED_RULES`=="false" (124); `MEM_RULES_LAYOUT` if grouped|digest (125).
   - Read stdin with `timeout 2 cat` (126); without timeout cmd, plain `cat`.
   - If `AUTO_CAPTURE`=="true": find_claude; `bin/mem-capture sweep [--claude P]` detached: `setsid nohup ... <<<"$input" &` in a subshell (133-139), `MEM_RUNNER_OPTION` passed.
   - `cli_forget_fail` (145): drops a cached `fail` verdict so the launcher re-checks.
   - Runs `timeout 4 bin/mem session-index --hook <<<"$input"` (147; `out=""` on failure).
   - `print_cli_status` (152): prints `<state>/cli-status` first line if present (stdout, so the host sees it).
   - If `out` nonempty: print it (154). Else print a fixed fallback (158-171): Codex text (no auto memory clause) or Claude text, the same as E `_INDEX_RULES` (test_rules_hooks.py:249 compares them).
   - Exit 0 always.
   - Stdout: plain text (not JSON) that Claude Code adds to context. The text is the engine's session text plus the status line, if any.
4. Engine: `mem session-index --hook` does nearly everything: stdin JSON, cwd project, notices, counts, relatives, registration, `install.record_root()`, Codex launcher-missing line, hook log `session-index` (E commands/hooks.py:563-597, text at :33-58, limit 1500 at :58). Bash keeps: stdin read, codex/store/rules env exports, sweep start, timeouts, cli discovery and status line, fallback text.
5. Tests: test_plugin_shell.py:307 (spaced store, log), :486 (default store), :518 (clearing store option), :549 (no CLI: status line then fixed rules), :910 (text same with capture on/off), :919 (sweep only when on), :931 (exits 0 when mem-capture missing), :952 (fast with capture on), :966 (Codex without CLI: no auto memory); test_rules_hooks.py:110 (real script with only MEM_STORE), :141 (switch exported only for false), :161 (layout passed), :181 (digest), :249 (shell fallback = engine text + status line); test_hooks_store_env.py:327 (status line when mem did not answer); test_codex_options.py:110-130 (codex reads files only on codex; helper missing never fails). Engine: packages/memory-cli/tests/mem/test_session_index_golden.py, tests/session/test_session_index*.py.

### offload-policy.sh (P/hooks/offload-policy.sh, 34 lines) — SessionStart `startup|clear|compact` (Claude), `startup|clear|compact` Codex (timeout 5)
1. Trigger: as above; no args.
2. Inputs: env `MEM_HOST`, `CLAUDE_PLUGIN_OPTION_OFFLOAD_TABLE`, `CLAUDE_CODE_EVAL_CONFINED` (set even if empty), `EVAL_OFFLOAD_HOOK`, `CLAUDE_CONFIG_DIR`, `HOME`, `CODEX_HOME`. Files: `$CLAUDE_CONFIG_DIR/CLAUDE.md` or `$HOME/.claude/CLAUDE.md` (Claude; line 30); `$CODEX_HOME/AGENTS.md` or `$HOME/.codex/AGENTS.md` (Codex; line 15); `P/user-config/offload-policy.md` (read in place).
3. Behavior (Claude): exit 0 silently if option `OFFLOAD_TABLE`=="false" (27); if `CLAUDE_CODE_EVAL_CONFINED` is set (any value) unless `EVAL_OFFLOAD_HOOK`=="on" (28); if the config CLAUDE.md has the exact line `### Offload policy: memory plugin (main conversation only)` (grep -qxF, 30-31); else `cat` the policy file (33). Plain text to stdout.
   Behavior (Codex): codex_options (11-12); prints only when option `OFFLOAD_TABLE`=="true" (opt-in, 13); skip if AGENTS.md has the heading (15-17); else `sed` the policy file: `memory:memory-` → `memory-`, drop the "in the background ..." clauses (19-23); then appends `\nUse a listed role when available. If it is unavailable, do that work inline with mem.` (24).
   Exit 0 always. No `mem` call.
4. Engine: none. Pure file/grep/sed logic. Port target: `mem hook offload-policy` (read file, string checks, no subprocess).
5. Tests: test_offload_hook.py:60 (prints verbatim), :64 (option false silent), :68/:72/:77/:109 (eval marker rules), :82/:87 (CLAUDE.md heading skip / print), :92/:97 (HOME vs CLAUDE_CONFIG_DIR), :113 (no HOME), :117 (missing policy silent), :124 (Codex opt-in, role names), :136 (Codex skips pasted table), :148 (manifest and fallback text).

### session-start-sync.sh (P/hooks/session-start-sync.sh, 25 lines) — SessionStart `startup` only (Claude, timeout 5)
1. Trigger: Claude `startup` only. Not in codex.json (Codex branch at line 11 is dead).
2. Inputs: env `MEM_SANDBOX` (=1 → exit), `MEM_HOST`, store env (`CLAUDE_PLUGIN_OPTION_STORE`, `config_store`, default marker) → `MEM_STORE` must be set (line 47), `XDG_*`/`HOME`.
3. Behavior: exit 0 if no `MEM_SANDBOX=1` violation; no MEM_STORE → exit 0. Starts, detached and returning at once, a bash wrapper (48-58): `timeout 30 bin/mem history commit --hook --detached --point start` (or without timeout). Detach: `setsid nohup bash -c WRAPPER _ <here> >/dev/null 2>&1 </dev/null &` in a subshell (54-57), `nohup` fallback without setsid. No stdout. Exit 0.
4. Engine: `mem history commit --hook --detached --point start` (E commands/admin.py:137-165): skips when `auto_state.run_lock_held` (:142), commits the store (git), for a store listed for sync (ADR 0050) fetch/merge/push, logs `session-start` `started`/`done` to hooks/log.jsonl. Bash keeps only the detach.
5. Tests: test_session_start_sync.py:63 (exact command, silent), :69 (returns while the command sleeps), :77 (marked default store counts), :86 (no store or sandbox → nothing started), :96 (only `startup` registered).

### subagent-start.sh (P/hooks/subagent-start.sh, 23 lines) — SubagentStart (Claude timeout 5; Codex timeout 5)
1. Trigger: SubagentStart, no matcher. No args. Stdin: JSON, read with `timeout 2 cat`.
2. Inputs: stdin `agent_type` (regex line 67) else whole input (line 70); env `MEM_HOST`, `PATH` (`command -v mem`, line 74), `BASH_SOURCE`.
3. Behavior: exit 0 silently when `agent_type` (optional `memory:` prefix) is one of memory-researcher|memory-recorder|memory-curator|memory-synthesizer|memory-status-checker (line 68); no agent_type field: same name matched anywhere in input (70). Codex: if `mem` not on PATH, the command name is `<plugin>/bin/mem` with `\` and `"` JSON-escaped (74-78). Prints one JSON line (79-81): `{"hookSpecificOutput":{"hookEventName":"SubagentStart","additionalContext":"memory: ... ${cmd} search ... ${cmd} show <handle> ... Never run ${cmd} remember. ..."}}`. Exit 0. No mem call, no interpreter.
4. Engine: none (text is fixed; test asserts length ≤ SUBAGENT_TEXT_LIMIT).
5. Tests: test_subagent_start.py:20 (every mem command named by agents/skills has a launcher), :48 (Codex names plugin launcher without mem), :72 (Claude output byte-identical), :103 (own agents skipped by agent_type); test_plugin_shell.py:291 (JSON text), :459 (silent for own agents), :472 (speaks to others). No test for the input-read timeout.

### pre-compact.sh (P/hooks/pre-compact.sh, 37 lines) — PreCompact (Claude and Codex, timeout 5)
1. Trigger: PreCompact, no matcher. No args. Stdin: JSON, read only when `AUTO_CAPTURE`=="true", `timeout 2 cat`.
2. Inputs: env `MEM_HOST` (Codex → codex_options, line 6), `CLAUDE_PLUGIN_OPTION_{AUTO_CAPTURE,RUNNER}`, `CLAUDE_CODE_EXECPATH`, `/proc/$PPID/exe`.
3. Behavior: Claude: prints the fixed HANDOFF instruction (90-100): "End the summary with this block..." with fields task/state/next/verified/unverified/plan and "not yet recorded:" lines. Codex: prints nothing (90). If `AUTO_CAPTURE`=="true" (103): reads stdin (107), find_claude (105-109), then detached `setsid nohup bin/mem-capture auto --trigger pre-compact [--claude P] <<<input &` with `MEM_RUNNER_OPTION` (112-116); no wait. Exit 0.
   No `mem` call in the shell. The engine's `auto --trigger pre-compact` does the work (capture/auto.py:98, "Never raises and never prints").
4. Engine: `mem-capture auto` (E entry/capture.py, capture/auto.py). The text is not in the engine (handoff.INSTRUCTION is the engine copy, kept equal by a test).
5. Tests: test_plugin_shell.py:300 (prints handoff instruction), :829 (text unchanged with capture on), :842 (starts capture only when on), :877 (returns fast with capture on); test_codex_hooks.py:82 (Codex prints nothing), :89 (Claude output unchanged), :95 (reads option files on Codex). Engine: packages/memory-cli/tests/session/ (handoff), tests/capture/test_capture_auto.py.

### post-compact.sh (P/hooks/post-compact.sh, 13 lines) — PostCompact (Claude only, timeout 5)
1. Trigger: PostCompact, no matcher. Stdin JSON is forwarded to mem.
2. Inputs: stdin `compact_summary` (string), `trigger`, `session_id`, `cwd`; env store options via store-env.sh; `PATH`.
3. Behavior: store-env export (line 7). `timeout 4 bin/mem compact-log --hook` (line 128; no timeout command → plain call). stdout = mem's output (lines of mismatches / nudge, max 300 chars) passed through by mem. Exit 0 always. `2>/dev/null || true`.
4. Engine: `mem compact-log --hook` (E commands/hooks.py:629-654, `_compact_log` parses the handoff block with `handoff.parse`, `handoff.mismatches`, `handoff.unrecorded`; prints `_COMPACT_OUT_LIMIT`=300 chars; logs `post-compact` counts only, `_compact_entry` :605-622). Bash is a forwarder only.
5. Tests: tests/hooks/test_compact_log.py:54 (one log line without text), :78 (mismatch printed), :92 (bad input silent), :111 (unsafe session id logged null), :124 (large summary fast), :134 (free text in trigger not logged), :148 (no block → prints the request); test_plugin_shell.py:345 (no CLI → silent).

### session-end.sh (P/hooks/session-end.sh, 59 lines) — SessionEnd (Claude timeout 6; Codex timeout 3)
1. Trigger: SessionEnd, no matcher. No args. Stdin JSON read only when `AUTO_CAPTURE`=="true" (timeout 2 cat); mem commit reads no stdin.
2. Inputs: env `MEM_HOST`, store options (`CLAUDE_PLUGIN_OPTION_{STORE,MEMORIES,RUNNER,AUTO_CAPTURE,AUTO_CURATION,AUTO_SETTLE}`), `MEM_STORE` (set by store-env), `CLAUDE_CODE_EXECPATH`, `/proc/$PPID/exe`, `PATH`.
3. Behavior, in order:
   a. Codex codex_options (line 7). store-env export (8).
   b. If `AUTO_CAPTURE`=="true": read stdin (timeout 2), find_claude, then detached `bin/mem-capture auto --trigger session-end [--claude P]` (146-156). Starts before the commit.
   c. Detached wrapper (163-190), one `bash -c` process, started with `setsid nohup ... </dev/null &` (186) or `nohup` (188), env `MEM_RUNNER_OPTION`. Wrapper body (170-184):
      - `timeout 30 bin/mem history commit --hook --detached` (or no timeout).
      - if `auto`=1 (MEM_STORE set and `AUTO_CURATION`=="true"): `bin/mem-auto run --store "$MEM_STORE" [--claude P] &`.
      - if `settle`=1 (MEM_STORE set and `AUTO_SETTLE`=="true"): `bin/mem-settle run --store "$MEM_STORE" --minutes 0 [--claude P] &`.
      - `wait`.
   d. Exit 0 immediately; no stdout.
   Exit codes: 0 always. Failure of commit (git missing or hang) is absorbed by the 30 s timeout and the detached child.
   Reason for detach: Claude Code gives all SessionEnd hooks one shared 1.5 s budget (comment lines 157-162).
4. Engine: `mem history commit --hook --detached` (E commands/admin.py:137-165: `started` record, lock skip, commit, `done` record; `session-end` name, `_history_message`); `mem-auto run` (E entry/auto.py, curation run, own lock/threshold); `mem-settle run` (E entry/settle.py); `mem-capture auto` (E capture/auto.py). The orchestration (ordering, detachment, option gating) is bash only.
5. Tests: test_plugin_shell.py:605 (commits store), :647 (commits a valid note through the gate), :672 (exits 0 when git fails), :681 (exits 0 when git hangs), :727 (returns before commit finishes, <1 s; marker within 5 s), :743 (commit before auto/settle; both start), :757 (declares auto_capture), :855 (capture starts when commit hangs), :877 (returns fast with capture on); test_auto_hooks.py:111 (detached run only when option true), :128 (below threshold starts no model), :154 (commit skips while run holds lock); test_settle_hooks.py:139 (run only when option true); test_codex_hooks.py:25 (codex.json declares SessionEnd and PreCompact), :95 (reads option files on Codex); test_hooks_store_env.py:119-132.

### signal.sh (P/hooks/signal.sh, 9 lines) — UNREGISTERED (intended PreToolUse matcher Agent)
1. Trigger: none in either json. Would be PreToolUse, matcher `Agent`. No timeout set.
2. Inputs: stdin JSON (`tool_name`=="Agent", `tool_input.prompt`, `tool_input.subagent_type`); env store options.
3. Behavior: export store env (line 7), then `bin/mem signal --hook 2>/dev/null || true` (line 219); exit 0. Engine prints `{"hookSpecificOutput":{"hookEventName":"PreToolUse","updatedInput":{...,"prompt": brief + signal}}}` only when there are strong matches (E commands/hooks.py:698-765). No permissionDecision. Log line `signal` (:729-743). Limits: 400 chars, 3 handles (:657-658).
4. Engine: `mem signal --hook` (E commands/hooks.py:756-776; `signal_text` :661-686) implements all of it. Shell is a forwarder.
5. Tests (run only by direct invocation, not hooks.json): test_plugin_shell.py:403 (prints updated input), :419 (silent on bad input), :426 (silent without match), :436 (silent without CLI), :408 (no permissionDecision); test_hooks_store_env.py:14 (PRINTING list).
   Note: docs/studies/2026-11-28-google-copilot-parity-audit.md:118 (S10) and 2026-11-23-memory-plugin-structure.md:22: dead code. Decide before porting: drop, or keep as unregistered.

### find-claude.sh (P/hooks/find-claude.sh, 10 lines) — sourced helper
- Function `find_claude`: prints `$CLAUDE_CODE_EXECPATH` if set (224). Else `readlink /proc/$PPID/exe` (226) and keeps it only if basename is `claude` or `claude.exe` (227); else `command -v claude` (227).
- Must run in the hook's own shell (PPID is the host). Output used as `MEM_CLAUDE` (session-env.sh:70-71, :83-86) and `--claude` argument (session-index, pre-compact, session-end, sweep).
- Windows: no `/proc`. Needs `CLAUDE_CODE_EXECPATH` or `shutil.which("claude")`. Note the `$PPID` of the hook is not the Python PID.
- Tests: no direct test (study Q9 in docs/studies/2026-11-24-project-review.md:50 says so). Indirect: test_plugin_shell.py:771 (fake claude via CLAUDE_CODE_EXECPATH); test_hooks_store_env.py via session-end.

### store-env.sh (P/hooks/store-env.sh, 32 lines) — sourced helper
- `default_store_dir` (186-190): `$XDG_DATA_HOME` or `$HOME/.local/share`, printed as `<data>/agent-memory/store` only if `mem-store.yaml` exists in it (the marker).
- `config_store` (191-199): first line of `$XDG_CONFIG_HOME` or `$HOME/.config` + `/agent-memory/store`, trimmed. Empty if none.
- `export_store_env` (200-211): `MEM_STORE` = `CLAUDE_PLUGIN_OPTION_STORE` if set; else config_store; else default_store_dir; exported only if non-empty. `MEM_MEMORIES` = `CLAUDE_PLUGIN_OPTION_MEMORIES` if set. Matches `memory_cli.core.config` precedence (line 184-185).
- Tests: test_hooks_store_env.py:60-293 (see above); test_session_start_sync.py:77.

### codex-options.sh (P/hooks/codex-options.sh, 19 lines) — sourced when MEM_HOST=codex
- `CODEX_OPTION_NAMES` (235): memories auto_curation auto_curation_budget auto_curation_threshold auto_settle auto_settle_minutes auto_capture auto_reword loaded_rules rules_layout auto_capture_budget offload_table research_depth. (`store`, `runner` excluded: engine reads their files.)
- `codex_options` (236-249): for each name, `CLAUDE_PLUGIN_OPTION_<UPPER>` is set from `${XDG_CONFIG_HOME:-$HOME/.config}/agent-memory/<name>` (first line, trimmed), only when the variable is unset or empty. Silent if no base dir.
- Tests: test_codex_options.py:31 (file sets unset option), :35 (env wins), :45 (missing file leaves unset), :49 (whitespace stripped), :58 (XDG honoured), :68 (names equal plugin.json userConfig keys), :110 (hook reads files only on codex), :115 (missing helper never fails hook), :130 (HOME config without XDG).

## 2. Launcher and engine-side helpers

### cli.sh (P/hooks/cli.sh, 179 lines) — sourced by bin/* and by session-index.sh
- Entry: `bin/mem` (bin/mem:10) and the other bin/* sources `hooks/cli.sh` and calls `cli_launch NAME PLUGIN_ROOT ARGS`, then `cli_unavailable` (exit 127, prints CLI_LAST_STATUS to stderr). If cli.sh is missing: echo and exit 127 (bin/mem:11-12).
- Discovery order (cli_find, 72-85): (1) `$MEM_CLI_BIN/NAME` if absolute; (2) `${UV_TOOL_BIN_DIR:-${XDG_BIN_HOME:-$HOME/.local/bin}}/NAME`; (3) each absolute PATH entry. The first usable file decides: a rejected one ends the search (cli_launch 155-157 when none).
- `cli_usable` (48-58): executable regular file; not in a dir with `../hooks` (a plugin bin/ folder); not the launcher's own dir; first 3 lines do not contain `agent-memory launcher` (install marker).
- `cli_interpreter_gone` (61-69): shebang interpreter absolute and not executable → status "points to a Python that no longer exists" (159-161).
- Version / protocol check (`cli_verified`, 95-119): runs `timeout 3 <dir>/mem protocol` with `MEM_LAUNCHER_ACTIVE=check`, `MEM_REQUIRE_PROTOCOL` unset, stdin /dev/null (106). Exit 124 → time-out (return 2, not cached). Exit 0 and output matches `"protocols": [... 1 ...]` → ok (return 0); matching `"version"` captured; `protocols` key without 1 → bad (return 1); crash/empty/unparseable → fail (return 3). E `mem protocol` prints `{"version": ..., "protocols": [1]}` (commands/diagnostics.py:127); protocol 1 defined in core/protocol.py:10.
- Version floor: `hooks/cli-min-version` = `0.8.0` (one line). `cli_version_lt` (33-44) numeric per component. Lines 173-174: if installed version < floor, status line "memory-cli X is installed; this plugin needs Y..." (but CLI still runs).
- Cache: `<state>/cli-check`, one line `DIR<TAB>ok|bad|fail<TAB>VERSION|-`. Hit when cached DIR equals, `DIR/mem` is not newer than the cache file (`-nt`), and the line is not `ok` without a version field (line 99). Lines without the version field from an older release are re-checked. `fail` is removed at each session-index.sh run (cli_forget_fail, cli.sh:122-128; session-index.sh:145). Time-outs are not cached.
- State dir (cli_state_dir, 15-20): `$MEM_DATA` else `${XDG_STATE_HOME:-$HOME/.local/state}/agent-memory`. Empty → status "neither MEM_DATA nor HOME is set" (150-152).
- Status file `<state>/cli-status`: one line, rewritten only when changed (cli_status 23-30); removed when the CLI is fine (176). Printed by session-index.sh (print_cli_status) and by `session-index.sh status`.
- Status lines (verbatim anchors): missing (9, from CLI_STATUS_MISSING: "memory: the memory CLI is not installed ... uv tool install memory-cli"); pointing to missing Python (160); time-out (166); failed check (168); not compatible, needs protocol 1 (170); older than floor (174).
- Loop guard: `MEM_LAUNCHER_ACTIVE`. Value `check` (during the protocol run) → stop, "started during a protocol check" (146). Value equal to the launcher's `$$` → stop, "started itself again" (147). Exec keeps the PID, so the loop is detected; a child process has another PID and resolves. The exec: `MEM_PLUGIN_ROOT=<root> MEM_REQUIRE_PROTOCOL=1 MEM_LAUNCHER_ACTIVE=$$ exec <cand> ARGS` (178).
- Fallback: when cli_launch returns, bin launcher exits 127 with the status line on stderr. Hooks discard stderr; session-index.sh then prints status line + fixed rules. session-env/post-compact/session-end/pre-compact/session-start-sync are silent in that case.
- No state dir / no `bin` folder: status message (151, 154).
- Tests: tests/launchers/test_cli_launch.py (names at :28 candidate order; :51 marker skipped; :64 marker does not hide later; :74 plugin bin on PATH skipped; :82 exec loop detected; :93 check-run refuses; :102 child resolves; :115 cache skips second check; :137 refused exits 127 (parametrized protocol); :169 failed check cached in session, dropped at next start; :195 session start keeps refused verdict; :203 refused not re-checked until it changes; :216 list containing 1 accepted; :223 missing shebang interpreter refused; :231 gets plugin root, protocol var, argv; :247 status line written once and shown; :286 at floor no version line; :293 older engine still runs, names both versions; :306 non-protocol-1 refused with floor text; :330 numeric compare; :340 floor file matches the host suite; :346 warm path reads cached version; :356 status mode prints only the status line).
  tests/launchers/test_bin_launchers.py:33 (every bin file is a launcher of its name), :43 (console scripts of installed package), :51 (settle write path starts installed package), :68 (no CLI → 127 with status line), :85 (help through installed CLI).
  tests/cli-version/: empty directory.

### Engine: `mem hook` does not exist yet
- Subcommands the hooks call: `session-index --hook`, `compact-log --hook`, `signal --hook`, `history commit --hook [--detached] [--point start|end]`, `init`, `settle log`, `protocol`. Also mem-capture `auto --trigger {pre-compact,session-end} [--claude P]` and `sweep [--claude P]`; mem-auto `run --store S [--claude P]`; mem-settle `run --store S --minutes 0 [--claude P]`.
- Hook log: `<data>/hooks/log.jsonl`, names in diagnostics.py:36 (`session-index`, `session-start`, `session-end`, `post-compact`, `signal`). `_log_hook` never raises (common.py:298-315).
- `install.record_root()` (session-index --hook) writes the plugin-root record for launchers (commands/install.py:50-53).
- Protocol: `MEM_REQUIRE_PROTOCOL` refusal exits 78 (core/protocol.py:35-54).

## 3. Hidden hazards noticed (for the port)
1. `signal.sh` and its `PreToolUse` path are unregistered; porting it is optional.
2. session-start-sync.sh Codex branch and `hooks/codex.json` disagree: Codex never runs it.
3. `session-index.sh` timeout nesting: hook 10 s, inner `mem` 4 s, stdin 2 s. A port must keep the 2 s stdin read and the 4 s bound, or the host's 10 s is the only bound.
4. `timeout` is optional in the shell (`command -v timeout`); on Windows there is none, so bounds vanish unless Python enforces them.
5. Detached runs: `setsid nohup ... &` in a subshell so the hook exits at once (session-end 186-188, session-start-sync 54-57). Windows needs `DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP` (and `CREATE_BREAKAWAY_FROM_JOB` per docs/superpowers/plans/2026-12-04-native-windows-port.md:61).
6. SessionEnd: shared 1.5 s budget (session-end.sh:157-162). The Python hook must detach before any git work.
7. `CLAUDE_ENV_FILE` lines use bash `printf %q` (session-env.sh:18). A Python port must write quoting that the host's shell accepts; on Windows the format is not verified in the repo.
8. find-claude.sh reads `/proc/$PPID/exe`; Windows has none.
9. Hook names `session-start` / `session-end` in the log come from `history commit`, not the hook scripts.
10. cli.sh `cli_verified` cache and cli-check file mode 077 (umask), not Windows-safe as written.

## 4. Proposed split: "port hook logic into `mem hook <event>`"
Constraint: the shell launcher (cli.sh discovery and protocol check, bin/* wrappers) must stay until the Python hook can run without bash. The first thing that runs is the shell, because `mem` may be absent. Hosts still call the `.sh` files; each task flips one hooks.json/codex.json entry to `mem hook <event>` only when its tests pass on all three systems.

Tasks (each ≤ ~400 changed lines, shippable alone, in order):
1. Characterization (test only, ~350 lines): golden tests for every hook (stdin, stdout, exit, env exports, detached commands) under a stub `mem`, pinned to the current behavior, shared by bash and the future Python. No behavior change.
2. Dispatcher and stdin (~250): `mem hook <event> [--host claude|codex]`, lazy imports (dispatch before heavy imports), stdin read with a thread deadline (Windows has no select; tested with stdin left open), protocol revision 2 that still lists 1 (cli.sh needs `1`). Keeps launcher unchanged.
3. Shared helpers (~300): `store-env` and `codex-options` in Python (same precedence and file rules: option > config file > marked default; the `.hook` record rules of session-env). Unit tests against the bash helpers' outputs.
4. Pure-text hooks (~200): `offload-policy` (file/grep/sed reproduced in Python). `subagent-start` stays in shell (per-subagent start cost; no interpreter). Decide.
5. `post-compact` → `mem hook post-compact` forwarder (~80). Output unchanged (compact-log already in E).
6. `session-index` → `mem hook session-index`: call E session_index in-process, keep the stdin timeout, the sweep start, the cli-status print and the fallback text. The shell keeps discovery; the fallback text stays bash (it prints when mem is missing).
7. `session-start-sync` → Python detached `history commit --hook --detached --point start` (~150). Detach per platform (setsid / DETACHED_PROCESS).
8. `pre-compact` → Python: handoff text (must equal engine handoff.INSTRUCTION, tested) plus detached `mem-capture auto` (~150).
9. `session-env` → Python exports to CLAUDE_ENV_FILE with the same record rules and the `mem init` bounded to 3 s and `mem settle log` bounded to min(2, 4-elapsed) s (~380). Quoting: keep bash %q output on POSIX; a separate writer for Windows (open question).
10. `session-end` → Python orchestrator: detach first (1.5 s shared budget), then commit, mem-auto, mem-settle, capture with the same options gating (~380). Hardest part on Windows: detached child must survive hook exit; measure cold start (plan line 61: 1.2 s gate).
11. `find-claude` → Python: CLAUDE_CODE_EXECPATH, then which("claude"); the /proc route only on Linux (~60).
12. Decide on `signal` (unregistered): port or delete (~120 if ported).
13. Switch hooks.json/codex.json entries to `mem hook …` (~100 lines of JSON plus tests). Only after 2–11 pass on Linux, macOS, Windows. Keep bin/* and cli.sh (they run before Python exists and for bin/mem-* wrappers).

Must stay in shell: cli.sh discovery, the protocol check, cli-status file writing, the fallback text when `mem` is absent (session-index), and the bin/* launchers. Hard to reproduce on Windows: detached children after hook exit; the 1.5 s SessionEnd budget; stdin read with timeout (no select); `/proc/$PPID/exe`; `printf %q` env-file quoting; `timeout` absent; umask 077 file modes.

Left out: CLI fallback text lengths per host, the full engine session-index internals (golden tests exist in packages/memory-cli/tests/mem/test_session_index_golden.py).
