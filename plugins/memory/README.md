# memory

Notes and memories reachable from every repository and subagent, through the `mem` command.
ADR 0023; see the [stage plan](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/superpowers/plans/2026-11-17-memory-plugin.md).

Privacy: [what it reads, stores and sends](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md).

## What it does

The plugin keeps two kinds of record (notes: general statements with a source; memories: experience from one project or global), searchable with `mem` from any repository, terminal or subagent. At session start it prints a short text: the memory index, the lessons that qualify as rules, and lines about curation and the store. Five `memory-*` subagents keep memory work out of the main conversation. Optional background passes (curation, settling, capture, corroboration, rewording) spend model usage and are off by default; `mem-research` checks notes and questions against the web when called. Claude Code and Codex share one store on the same machine.

## Features and state

State: **measured** = a trial or gate recorded on the linked page; **not measured** = implemented and tested, no recorded trial; **planned** = not built. Options named here are in [Configuration](#configuration).

| Feature | State | Detail |
|---|---|---|
| Notes, memories, scopes, stores, import | implemented, not measured | [store-and-records](docs/store-and-records.md) |
| Memories of parent folders in search and show (memory-cli 0.3.0 or later) | implemented; search latency measured (ADR 0047 Review 2026-12-02), value in use not measured | [folders](docs/store-and-records.md#folders-and-how-they-are-set) |
| Store history (git commits at four points); opt-in two-way sync with a remote at each commit point and at session start (memory-cli 0.6.0 or later) | implemented, not measured | [history](docs/store-and-records.md#history) |
| Memory end dates: lifetimes, `--for` and `--until`, renewal on observe and confirm, cold and forgotten stages (memory-cli 0.7.0 or later, ADR 0051) | implemented, not measured | [end dates](docs/store-and-records.md#memory-end-dates) |
| Linked projects: a project's memories in the store under `projects/<slug>/` (`mem projects`, memory-cli 0.7.0 or later, ADR 0052) | implemented, not measured | [linked projects](docs/store-and-records.md#linked-projects) |
| Memories of child projects (`mem search --children`, `mem projects children`; session start names parents and children) and `mem move` of one memory to the parent or a child, undone with `mem restore` (memory-cli 0.7.0 or later, ADR 0053) | implemented, not measured | [memory skill](skills/memory/SKILL.md) |
| Session start lines about the store | implemented, not measured | [store-and-records](docs/store-and-records.md#session-start-lines-about-the-store) |
| Syntheses, project syntheses, `split` | implemented; `split` measured (2026-11-28, seeded trial, 2 of 2) | [syntheses](docs/syntheses.md) |
| Joining loose notes to syntheses (`mem-integrate`) | implemented and measured (2026-11-27, seeded trial); sibling updates closed on 2026-12-02 | [integrate](docs/syntheses.md#joining-loose-notes-to-syntheses) |
| Curation queue and `memory-curator` | implemented, not measured | [curation](docs/curation-and-settling.md#curation) |
| Automatic curation (`auto_curation`, off) | implemented and measured (2026-11-28, seeded copies) | [auto curation](docs/curation-and-settling.md#automatic-curation) |
| Settling new memories (`mem settle`) | implemented and measured (2026-11-18, one run) | [settling](docs/curation-and-settling.md#settling-new-memories-engine-commands) |
| Automatic settling (`auto_settle`, off) | implemented and measured once; the write-path trigger and hooks in a real session are not | [auto settling](docs/curation-and-settling.md#automatic-settling) |
| Automatic capture (`auto_capture`, off) | implemented and measured (offline trial 2026-11-21); value in real use not measured | [capture](docs/capture-and-corroboration.md#automatic-capture) |
| Corroboration, quarantine, triage | implemented and measured once, on a copy | [corroboration](docs/capture-and-corroboration.md#corroboration-quarantine-and-triage) |
| Loaded rules, short forms, automatic fill | implemented and measured (gate 2026-11-22; followed in a 3-run trial); effect in real work not measured | [loaded rules](docs/loaded-rules.md) |
| Automatic rewording (`auto_reword`, off) | implemented and measured (gate 2026-11-23, one store) | [reword](docs/loaded-rules.md#loaded-rules) |
| Digest layout (`rules_layout: digest`, off) | implemented and measured (gate 2026-11-23); grouped against flat not measured | [digest](docs/loaded-rules.md#the-digest-per-topic) |
| Research (`mem-research`) | implemented and measured (2026-11-18 trial) | [research](docs/research.md) |
| Five subagents and the offload table | implemented and measured (ADR 0032 Measurement 2026-11-26) | [subagents](docs/hooks-and-subagents.md) |
| Compaction hooks (`PreCompact`, `PostCompact`) | implemented, not measured | [hooks](docs/hooks-and-subagents.md#compaction-hooks) |
| Native Windows (Claude Code and Codex, ADR 0059) | launchers implemented and tested in CI on Windows; detached background runs and a full real session not yet verified | [Windows](#windows) |
| Codex support | implemented; Codex runner for settle and corroborate experimental (settle trial 2026-11-27; corroborate one live run, unmeasured) | [codex](docs/codex.md) |

Sibling updates for integrate (links, evidence lines, contradiction pairs) were closed on 2026-12-02 without building: a check of 359 pairs of notes that share a synthesis part verified no contradiction.

## Requirements

The [`memory-cli`](https://pypi.org/project/memory-cli/) package, installed once per machine with [`uv`](https://docs.astral.sh/uv/): `uv tool install memory-cli` ([ADR 0043](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/adr/0043-the-memory-engine-ships-as-the-memory-cli-package.md); version 0.9.0 or later for this release (the first that runs on native Windows and handles every hook through `mem hook`); the floor is `hooks/cli-min-version`, and an older engine that speaks protocol 1 still runs but the session text carries one line with the upgrade command). The plugin bundles no engine: every `bin/` file is a small launcher that runs the installed console script of its own name (`mem`, `mem-auto`, `mem-capture`, `mem-corroborate`, `mem-integrate`, `mem-research`, `mem-settle`, `mem-synthesize`). Without a usable CLI the launchers print one status line and exit 127, the session still starts, its text carries that line, and memory commands and capture are off. No system `python3` is needed (ADR 0035).

## Install and update

### Claude Code

`/plugin install memory --marketplace Mili-ssm/Agent-Skills`

Required, once per machine: `uv tool install memory-cli`. The plugin's launchers (`bin/*`) run that installed `memory-cli` (looked up in `$MEM_CLI_BIN`, uv's tool bin folder, then `PATH`) after one `mem protocol` check; when none is found or compatible they print the reason and the fix, and exit 127. If you ran `mem install-command` before, remove its launchers first: `uvx --from memory-cli mem install-command --remove; uv tool install memory-cli`.

Update: `claude plugin marketplace update mili-ssm && claude plugin update memory@mili-ssm`, then `/reload-plugins` or a new session (root [README](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md#update), where automatic updates are described). After an update that changes the offload table, paste it again if you keep a pasted copy ([Subagents](docs/hooks-and-subagents.md)).

### Codex

Codex loads this same folder through `.codex-plugin/plugin.json`, with one store shared with Claude Code on the same machine (ADR 0036, 0038). What runs on Codex and what does not: [Codex specifics](docs/codex.md).

1. `codex plugin marketplace add Mili-ssm/Agent-Skills`, then `codex plugin add memory@mili-ssm`.
2. Trust the plugin's hooks after every install or update that changes `hooks/codex.json` (until then **none** of them runs, the session index included): the VS Code extension never asks and skips untrusted hooks without a warning, so run the CLI in a terminal (`codex`, or without a standalone install the extension's binary: `~/.vscode/extensions/openai.chatgpt-<version>-linux-x64/bin/linux-x86_64/codex --no-daemon`), type `/hooks`, open each `memory@mili-ssm` hook (`SessionStart`, `SubagentStart`, `SessionEnd`, `PreCompact`), press `t` on each; Codex records `trusted_hash` under `[hooks.state]` in `~/.codex/config.toml`, the config file the extension also reads. Check: the hook log (`~/.local/state/agent-memory/hooks/log.jsonl`) gains a `"host": "codex"` entry per session.
3. Codex's `workspace-write` sandbox blocks `mem`'s writes to the global store and its state folder. Add to `~/.codex/config.toml`, with absolute paths (plus your `store` folder if you set one):

   ```toml
   [sandbox_workspace_write]
   writable_roots = ["/home/<you>/.local/state/agent-memory", "/home/<you>/.local/share/agent-memory"]
   ```

   Before 0.24.0 the list also needed `~/.cache/uv`, because the bundled engine ran through `uv run`; the installed `memory-cli` runs on its own interpreter and never calls `uv`, so that entry can go.

4. Run `uv tool install memory-cli` once (above); until then memory commands are off and the session text says so.
5. Codex plugins cannot carry agents, so install the five `memory-*` roles by hand: `mkdir -p ~/.codex/agents && cp "$(ls -d ~/.codex/plugins/cache/mili-ssm/memory/*/ | sort -V | tail -1)"codex-agents/*.toml ~/.codex/agents/` (the newest installed version) (from a clone, `cp plugins/memory/codex-agents/*.toml ~/.codex/agents/`; generated by `scripts/port.py`). Repeat after a release that changes the agents.

Update on Codex: `codex plugin marketplace upgrade mili-ssm`, then re-trust the hooks when `hooks/codex.json` changed (step 2) and repeat step 5 after a release that changes the agents.

Run `mem diagnostics --host codex` (or `--host claude`) for a read-only report. The plugin path identifies the copy executing the command. The manifest lists the hooks shipped with that copy, and the last observation comes from the local hook log. Hook trust and role visibility in a running session require host evidence.

## Windows

Hooks and `bin/` launchers run natively on Windows (ADR 0059), but hooks need the memory-cli release that adds `mem hook` (the floor is in `hooks/cli-min-version`; not released yet, its version is set at release). Without a memory-cli that Windows can run, hooks do nothing.

| Item | What runs |
|---|---|
| Requirement | `uv tool install memory-cli` puts `mem.exe` in `%USERPROFILE%\.local\bin`. Order of lookup, as `cli_find` in `hooks/cli.sh`: `MEM_CLI_BIN`; then `UV_TOOL_BIN_DIR`, or `XDG_BIN_HOME` when that is unset; only when neither is set, `$HOME/.local/bin` and then `%USERPROFILE%\.local\bin` (`run.cmd` checks only the latter); then `PATH` |
| Claude Code under PowerShell | `hooks/hooks.json` starts `./run <event>` from the hooks folder; PowerShell resolves it to `run.cmd`, which runs `mem hook` only: no bash fallback, so it exits 0 when `mem` is missing or lacks `mem hook` |
| Claude Code under Git Bash | the bash `run` runs: `mem hook` when a `mem.exe` lists the event, else the bundled `<event>.sh`. Those scripts call `mem` as well, so they also need a memory-cli |
| Codex | `hooks/codex.json` gives each entry a `commandWindows`, run through `cmd.exe`: `hooks\run.cmd <event> --host codex` |
| Execution policy | `run.cmd` works under PowerShell's default Restricted policy: it is a `.cmd`, not a `.ps1` |
| `bin/` launchers | Work in Git Bash, which Claude's Bash tool uses on Windows; they find `mem.exe` and `mem-*.exe` |
| Folders | Defaults: [memory-cli README](https://github.com/Mili-ssm/memory-cli#default-folders) |

Status, by feature:

| Feature | State |
|---|---|
| `run.cmd` under PowerShell 5.1 and 7 and under Git Bash, Codex `commandWindows`, `bin/` launchers | implemented; tested in CI on Windows (workflow `memory-windows`) |
| Detached background runs (capture, auto, settle) | not yet verified on a real Windows desktop |
| A full real session (Claude Code or Codex) | not yet verified; ADR 0059 requires one before the CI workflow is deleted |

Limits:

- The bash fallback hooks use the XDG and `HOME` folders, while `mem.exe` uses `%LOCALAPPDATA%\agent-memory`: under Git Bash a fallback hook and `mem.exe` can see different folders.
- Codex with a PowerShell hook shell configured is not supported: the quoted `commandWindows` path is `cmd.exe` syntax.

How the launcher picks a path: [hooks-and-subagents](docs/hooks-and-subagents.md#hook-launcher).

## Configuration

Set options in Claude Code with `/plugin configure memory@mili-ssm`. On Codex each option is one file under `~/.config/agent-memory/`, named as the option, holding its value on the first line (e.g. `echo true > ~/.config/agent-memory/auto_capture`); the `store` and `runner` files are read by the engine itself. Other files there: `push` (stores that sync with a remote), `link-remotes` (remotes linked automatically, [linked projects](docs/store-and-records.md#linked-projects)) and `settings.yaml` (lifetimes, [end dates](docs/store-and-records.md#memory-end-dates)).

Plugin options take effect in the next session: a `SessionStart` hook exports them to shell commands and writes them under `$XDG_CONFIG_HOME/agent-memory/` (else `~/.config/agent-memory/`). Those files (`store`, `memories`) are yours to edit: the hook records what it wrote in `<name>.hook` and only updates or removes a file whose content matches that record, so a file you wrote or changed stays, and with no `store` option the hooks hand over the store that file names, else the default store.

| Option | Default | Effect | Detail |
|---|---|---|---|
| `store` | the default store (`mem init`) | Folder of notes; also `MEM_STORE` or `--root` | [folders](docs/store-and-records.md#folders-and-how-they-are-set) |
| `memories` | `memories/` in a writable store | Folder of global memories; also `MEM_MEMORIES` | [folders](docs/store-and-records.md#folders-and-how-they-are-set) |
| `runner` | `claude` | Runner for settle and corroborate (`claude` or `codex`, experimental); also `MEM_RUNNER` and `--runner` | [codex](docs/codex.md#background-passes-on-codex-models) |
| `auto_curation` | off (only `true` turns it on) | After a session, one bounded curation run | [curation](docs/curation-and-settling.md#automatic-curation) |
| `auto_curation_threshold` | 10 | New global memories plus notes since the last run that start one | same |
| `auto_curation_budget` | 2 USD | Most one automatic run may spend | same |
| `auto_settle` | off (only `true` turns it on) | Judge a new global memory against its look-alikes in the background | [settling](docs/curation-and-settling.md#automatic-settling) |
| `auto_settle_minutes` | 30 | Least time between settling runs | same |
| `auto_capture` | off (only `true` turns it on) | At compaction and session end, write lessons from the transcript as unconfirmed project memories | [capture](docs/capture-and-corroboration.md#automatic-capture) |
| `auto_capture_budget` | 0.25 USD per window | Most one capture window may spend; also the budget of each corroboration session | same |
| `auto_reword` | off (only `true` turns it on) | Reword a loaded lesson's short form when it got worse; needs `auto_capture` and `loaded_rules` on | [loaded rules](docs/loaded-rules.md) |
| `loaded_rules` | on | Load established lessons as rules at session start; `false` loads none | [loaded rules](docs/loaded-rules.md) |
| `rules_layout` | `flat` | `flat`, `grouped` or `digest`; any other value means `flat` | [loaded rules](docs/loaded-rules.md#what-loads-in-what-order-and-the-commands) |
| `offload_table` | on | Print the subagent table at session start, after `/clear` and after a compaction; skipped when `~/.claude/CLAUDE.md` holds it | [subagents](docs/hooks-and-subagents.md) |
| `research_depth` | `contrast` | Default depth of `mem-research`: `memory`, `contrast` or `deep` | [research](docs/research.md) |

## First commands

`mem --help` lists the commands; the `memory` skill holds the recall and writing recipes.

| Command | Use |
|---|---|
| `mem init` | Create the default store |
| `mem search "<q>"` | Matching memories (`[memory: …]`, 3 per scope, a line says how many more match) first, then notes (those under half the top score are hidden; `--all-notes`), then synthesis parts; `--project <name>` or `--all-projects` include other projects |
| `mem remember` / `mem new` | Write a memory / a note |
| `mem memories` | One line per memory, 50 by default unless `--kind` or `--names`; `--limit N` (`0` lists all), `--offset N`, `--full` |
| `mem rules` | The lessons that load at session start |
| `mem curate` | What needs a decision; `mem restore` undoes the last decision on a record |
| `mem move m:<h> --to parent\|<child path>` | Move a project memory to the parent or a child; `mem restore` undoes it |
| `mem check` / `mem review` | Check the notes / list notes due for re-reading or re-testing |
| `mem projects list` / `mem projects children` / `mem lifetimes` | Projects and their link state / the registered projects inside this one / the lifetimes in force |
| `mem history` / `mem history commit` | List / make a commit of the store |
| `mem install-command` | Put `mem` on `PATH` in every tool |
| `mem diagnostics --host codex` (or `claude`) | Read-only report on hooks and installed copy |

## Where state and logs live

| What | Where | Detail |
|---|---|---|
| Default store | `$XDG_DATA_HOME/agent-memory/store`, else `~/.local/share/agent-memory/store` | [folders](docs/store-and-records.md#folders-and-how-they-are-set) |
| Project memories | `.memory/` of the main worktree, kept out of git, or `store/projects/<slug>/` when linked ([linked projects](docs/store-and-records.md#linked-projects)) | same |
| State and logs (`<state folder>`, also called the data folder) | `$MEM_DATA`, else `$XDG_STATE_HOME/agent-memory` (default `~/.local/state/agent-memory`): `hooks/log.jsonl`, `auto/`, `settle/`, `integrate/`, `research/`, `capture/`, `corroborate/` | the page of each feature |
| Option files (Codex, and what the hook writes) | `${XDG_CONFIG_HOME:-~/.config}/agent-memory/` | [Configuration](#configuration) |

## Pages and history

| Page | Holds |
|---|---|
| [store-and-records](docs/store-and-records.md) | Records, scopes, stores, import, session start lines, history |
| [syntheses](docs/syntheses.md) | Syntheses, project syntheses, `mem-integrate` |
| [curation-and-settling](docs/curation-and-settling.md) | `mem curate`, automatic curation, `mem settle` |
| [capture-and-corroboration](docs/capture-and-corroboration.md) | Automatic capture, corroboration, quarantine, triage, capture trial |
| [loaded-rules](docs/loaded-rules.md) | Short forms, fill, rewording, digest, commands, limits |
| [research](docs/research.md) | `mem-research` |
| [hooks-and-subagents](docs/hooks-and-subagents.md) | Compaction hooks, the five subagents, the offload table |
| [codex](docs/codex.md) | What runs on Codex, the Codex runner |
| [tests-and-evals](docs/tests-and-evals.md) | Engine tests, routing trials |

Release notes: [CHANGELOG.md](CHANGELOG.md).
