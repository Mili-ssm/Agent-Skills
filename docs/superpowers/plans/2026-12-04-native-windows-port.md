# Native Windows port of the memory engine and plugin

Status: not started (draft, 2026-12-04; pre-mortem amendments A1–A11 applied) · Owner request of 2026-12-04 · Decision: [ADR 0059](../../adr/0059-memory-runs-on-native-windows.md) · Repositories: `memory-cli` (engine, `packages/memory-cli/`, its own git) and Agent-Skills (`plugins/memory/`)

**Re-review before executing:** stages 1–3 are outlines. Before stage 1, run stage 0 and rewrite the later tasks from what it shows; split any task an `implementer` cannot finish in one brief.

**Goal:** a Windows user without WSL installs `memory-cli` with `uv tool install`, enables the plugin in Claude Code or Codex, and gets the same behavior as on Linux and macOS.

**Done when:** the engine suite is green on `ubuntu-latest` and `macos-latest` for every supported Python and on `windows-latest` for the required Python, with the nightly Windows legs green; the plugin launcher and hook tests pass on Windows; one real Claude Code session on Windows runs every hook event (owner or the reporting user, see open questions); Linux and macOS behavior is unchanged (existing suites green; tests change only where they take a lock or spawn through raw OS calls, which move to `core/platform/`, with the same assertions).

## Pre-mortem amendments (2026-12-04)

| ID | Amendment | Lands in |
|---|---|---|
| A1 | Detached children break away from the host's job (`CREATE_BREAKAWAY_FROM_JOB`, fallback when denied); spike first | 0a, 0b, 4 |
| A2 | Measure Windows start time; lazy imports in `mem hook`; launcher reads the cached CLI verdict | 0a, 7, 8 |
| A3 | Hook stdin read on a thread with a deadline | 7 |
| A4 | Launcher falls back to the bash hooks for an older CLI; bash hooks removed one release later | 8 |
| A5 | Engine `git` calls force `core.autocrlf=false`, `core.eol=lf` | 5 |
| A6 | Refuse only symlink and junction reparse tags | 3 |
| A7 | Drive-safe `relpath` helper | 5 |
| A8 | Explicit unlock; credential cleanup retried and logged | 2, 4 |
| A9 | Split tasks 1, 7, 8 at re-review | 1, 7, 8 |
| A10 | Windows CI: one required Python, others nightly, measured timeout | 6 |
| A11 | Lazy `fcntl` import and a clear "use WSL" error as a hotfix | 0c |

## Evidence (2026-12-04)

| Fact | Source |
|---|---|
| `mem --help`, `mem search`, `mem remember` fail on import of `fcntl` in `memory_cli/core/jobs.py` | reproduced by blocking `fcntl` in Python |
| POSIX call sites: `fcntl` (core/jobs.py, core/write_lock.py, commands/split_transaction.py); `O_NOFOLLOW`/`O_NONBLOCK` (core/safe_io.py, core/jobs.py, corroborate/state.py, split_transaction.py); `start_new_session` (capture/auto.py, settle/state.py, core/runner.py, core/store_history/sync.py); `os.killpg` (core/runner.py, core/store_history/sync.py); signals (store_history/sync.py); `umask`/`chmod` (core/safe_io.py, memories/move.py, core/jobs.py, split_transaction.py); `getuid` (memories/parents.py); `symlink_to` (core/runner.py); `HOME`/`XDG_*` (core/config.py, commands/admin.py, commands/common.py); `#!/bin/sh` stubs (synthesize/cli.py, research/pipeline.py); `write_text` without `encoding` (research/pipeline.py, entry/integrate_self_check.py, corroborate/cli.py) | Explore map; grep `fcntl\|O_NOFOLLOW\|killpg\|start_new_session` in `memory_cli/` |
| 34–46 of 182 test files use POSIX features (34 by a grep of six patterns, 46 by a broader read) | Explore map; review grep |
| Hooks and launchers: 626 lines of bash (614 in `hooks/*.sh`, 12 in `bin/mem`), `cli.sh` 179 lines with 21 branches; `find-claude.sh` reads `/proc/$PPID/exe` | `wc -l plugins/memory/hooks/*.sh` |
| Claude Code on Windows: shell-form hooks run with Git Bash, else PowerShell; `"shell": "bash" \| "powershell"` per hook; exec form needs a real `.exe`; `${CLAUDE_PLUGIN_ROOT}` documented with forward slashes, issues report backslashes | code.claude.com/docs/en/hooks, /plugins-reference; anthropics/claude-code #18527, #90122 |
| `commandWindows` is not a plugin hook field in Claude Code; Codex hooks accept it | #90122; learn.chatgpt.com/docs/hooks |
| Windows locks: `msvcrt.locking` has no shared mode; `LockFileEx` has shared and exclusive with fail-immediately | docs.python.org msvcrt; Microsoft Learn LockFileEx |
| Docker on Linux cannot run Windows containers; `windows-latest` is free on public repositories and ships Git Bash | Docker docs; GitHub runner-images Windows 2025 README |

## Blast radius

| Dimension | Affected | Action |
|---|---|---|
| Engine modules | the call sites above | route through `core/platform/` |
| Public contracts | new `mem hook <event>` subcommand and protocol revision; Windows default folders; error messages unchanged on POSIX | additive (minor) |
| Data | store format unchanged; line endings must stay LF on Windows (git `core.autocrlf` in the store, text writes with `newline="\n"`) | task 5 |
| Plugin | `hooks/hooks.json`, `hooks/codex.json`, `hooks/*.sh`, `bin/*`, `cli-min-version`, host suites `tests/hooks`, `tests/launchers` | stage 2 |
| CI | `memory-cli` `ci.yml` and `release.yml` matrices | tasks 0, 6 |
| Docs | ADR 0043 (amended), `memory-cli` README requirements row, plugin README, both CHANGELOGs | stage 3 |

Compatibility: minor for `memory-cli` (additive) and for the plugin (raises `cli-min-version`). Point of no return: none; every stage reverts alone.

## Stage 0: evidence on real Windows

### Task 0: Windows smoke leg in the engine CI

- [ ] `memory-cli` `ci.yml` gets a `windows-latest` leg (one Python, `continue-on-error: true`) that runs `mem --help` and the suite; its log is the work list for stage 1. Check: the leg runs and its failure list is saved in this plan.

### Task 0a: Windows timing and process survival

- [ ] On `windows-latest`, measure cold and warm start of `mem protocol` and of a stub `mem hook` (p50, p95 over 20 runs). Check whether a grandchild spawned with `CREATE_BREAKAWAY_FROM_JOB` (fallback without it when breakaway is denied) survives its parent's job closing (A1, A2). Check: numbers recorded here. Kill: cold start over 1.2 s after deferring heavy imports, or no detached child survives → re-plan SessionEnd (synchronous commit on Windows or commit at the next session start).

### Task 0c: clear error instead of `ImportError` (hotfix, A11)

- [x] Every entry stops at `import memory_cli` on native Windows with "native Windows is not supported yet (a port is in progress); run it under WSL", exit 1 (not 2: Claude Code hooks treat 2 as blocking); `MEM_UNSUPPORTED_OS_OK` lets the CI probe through. Changed from the first draft (lazy `fcntl`, `mem --help` working): one gate is simpler than auditing which commands avoid locks, and the port replaces it. Check: `tests/packaging/test_unsupported_os.py`; patch release. Done 2026-12-04 on `memory-cli` branch `feat/windows-stage-0` (uncommitted).

### Task 0b: hooks.json shape that works on every host (spike)

- [ ] Find one `hooks.json` entry form that runs a launcher on Linux, macOS, Windows with Git Bash and Windows without it, without errors on any of them. Candidates in order: (1) shell form `"${CLAUDE_PLUGIN_ROOT}/hooks/run" <event>` where `run` works under bash; check what PowerShell does with it when Git Bash is absent; (2) two entries, `shell: bash` and `shell: powershell`, each exiting 0 at once on the wrong OS: check the cost of a missing `pwsh` on Linux; (3) exec form with `uv` or `mem.exe`. Also check that a process the launcher detaches outlives the Claude Code exit (A1). Needs a real Claude Code on Windows (see open questions). Check: a table of form × host with observed result. Kill: no form works without Git Bash → ADR 0059 § Revisit if: Git for Windows becomes a stated requirement on Windows.

## Stage 1: engine (repository `memory-cli`)

### Task 1: `core/platform/` with the POSIX implementation, callers routed

Split at re-review into 1a locks, 1b spawn and kill, 1c safe IO, 1d paths and modes (A9); kill: a sub-task diff over about 600 lines or one that edits a test assertion splits again.

- [ ] Pure refactor: `core/platform/` (`__init__` picks `posix` or `windows`) exposes lock (exclusive, shared, non-blocking, release on close), safe open (no symlink, no FIFO hang), detached spawn kwargs, kill tree, default folders, file modes, owner check. Every call site above goes through it. An import-boundary test fails on `fcntl`, `msvcrt`, `os.killpg`, `start_new_session` outside it. Check: full suite green on Linux and macOS; lock contract assertions unchanged.

### Task 2: Windows locks

- [ ] `LockFileEx`/`UnlockFileEx` via ctypes, `LOCKFILE_FAIL_IMMEDIATELY` polled to the same deadline as POSIX; one-byte region at offset 0; explicit `UnlockFileEx` before close (Microsoft documents a delayed release otherwise, A8); released on process death. Verify that a second handle in the same process conflicts, as `flock` does on a second `open` (`core/jobs.py` `lock_held` probes) and that a shared lock works on a read-only handle (`commands/split_transaction.py`). Check: the lock contract and contention tests (rewritten to take the lock through `platform`, not raw `fcntl`) pass on all three systems.

### Task 3: Windows safe IO

- [ ] Refuse only symlinks and junctions (`st_reparse_tag` `IO_REPARSE_TAG_SYMLINK` or `MOUNT_POINT`), never other reparse points: OneDrive placeholders are reparse points and must stay readable (A6); no FIFO case on Windows; every `os.replace` (in `safe_io` and the five other sites) goes through one helper that retries a bounded number of times on `PermissionError` (sharing violation). Check: `test_safe_io` and symlink-refusal tests pass on Windows, creating links where the runner allows and skipping with a stated reason where it does not.

### Task 4: Windows processes

- [ ] Detached spawn with `CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW` (or `DETACHED_PROCESS`) plus `CREATE_BREAKAWAY_FROM_JOB` as task 0a found; kill tree through a job object; `store_history/sync.py` signal handling limited to signals Windows has. `core/runner.py` copies `auth.json` instead of a symlink when symlinks are not permitted, and its cleanup retries after the child tree is killed and logs a failure instead of suppressing it, so no credential copy stays on disk (A8). Check: runner, headless, auto and settle tests pass on Windows; a timed-out child and its children are gone.

### Task 5: paths, encodings, executables

- [ ] Default folders under `%LOCALAPPDATA%\agent-memory` when `MEM_*`/`XDG_*` are unset; `.exe` lookup for `mem`, `claude`, `codex`, `uv`; merge-driver command line quoted for Windows; every text read and write states `encoding="utf-8"` (Ruff `PLW1514` enforced) and writes LF; every engine `git` call passes `-c core.autocrlf=false -c core.eol=lf`, so a global `autocrlf=true` (the Git for Windows default) cannot change hashes in the sync merge (A5); `os.path.relpath` goes through a drive-safe helper that keeps the absolute path when drives differ (`memories/move.py`, `notes/search.py`, A7). Check: config and store tests on Windows, including one with global `autocrlf=true` and one with the store and project on different drives; Ruff clean.

### Task 6: portable tests and required Windows CI

- [ ] `#!/bin/sh` fakes become Python fakes; POSIX-only tests carry a `posix` marker with a reason; the Windows leg becomes required on one Python, with the others nightly, and its `timeout-minutes` set from measured times (A10); `release.yml` rehearsal gains Windows; classifier `Operating System :: Microsoft :: Windows`. Check: CI green on three systems; the count of `posix`-marked tests recorded here.

## Stage 2: hooks (task 7 in `memory-cli`, tasks 8–10 in Agent-Skills `plugins/memory/`)

### Task 7: `mem hook <event>` in the engine

- [ ] Port the logic of `session-env`, `session-index`, `offload-policy`, `session-start-sync`, `subagent-start`, `pre-compact`, `post-compact`, `session-end` (and helpers `store-env`, `signal`, `find-claude`, `codex-options`) to `mem hook <event> [--host claude|codex]`, same stdin JSON, stdout and exit codes, same timeouts; SessionEnd keeps the shared 1.5 s budget by detaching at once, as `session-end.sh` does now; stdin is read on a thread with a deadline (Windows pipes do not support `select`), tested with stdin left open (A3); the `hook` entry imports nothing heavy before it knows the event (A2); bump the protocol revision. Characterization first: the current host suites' expectations become engine tests. Split into one task per hook at re-review. Check: engine tests for each event on three systems.

### Task 8: thin launchers

Split at re-review into `run.sh`, `run.ps1` and the parity test (A9). `run.ps1` has no `exec`: its PID loop guard and exit-code passthrough are designed, not translated.

- [ ] `hooks/run.sh` and `hooks/run.ps1` only find `mem` (`MEM_CLI_BIN`, uv tool bin dir, PATH, with `.exe` on Windows), read the cached CLI verdict (never `mem protocol` on the warm path, A2), and exec `mem hook <event>`; when the installed CLI lacks the hook protocol revision, `run.sh` falls back to the bundled bash hooks, which are deleted only one plugin release after `mem hook` ships, so a user on an older `memory-cli` keeps working hooks on Linux and macOS (A4); a parity test asserts both use the same candidate order and messages. `hooks.json` uses the form stage 0 chose. Check: launcher tests on Linux and macOS, and on Windows in the temporary Agent-Skills workflow (Q2).

### Task 9: Codex hooks on Windows

- [ ] `hooks/codex.json` entries gain `commandWindows` calling `run.ps1` (the `MEM_HOST=codex` prefix becomes `--host codex`). Check: a Codex session on Windows, or the spike's equivalent.

### Task 10: `bin/` launchers under Git Bash

- [ ] `bin/mem` and `bin/mem-*` (Bash tool PATH, which is Git Bash on Windows) handle `C:/` paths and `.exe` candidates. Check: launcher tests under Git Bash on `windows-latest`.

## Stage 3: docs and release

### Task 11: docs, changelogs, versions

- [ ] `memory-cli` README requirements row and CHANGELOG; plugin README and CHANGELOG `[Unreleased]`; `cli-min-version`; ADR 0059 `## Review` with the stage 0 table. Check: `python3 scripts/validate.py`, `claude plugin validate .`.

## Open questions for the owner

| # | Question | Why it matters |
|---|---|---|
| Q1 | Answered 2026-12-04: the owner or a friend on another Windows machine installs from PyPI and runs the sessions; CI covers the rest. Was: who runs a real Claude Code (and Codex) session on Windows for stage 0b and the final check: the user who reported the bug, a VM of the owner's, or a CI job with an API key? | The hooks.json form and the hook behavior cannot be proven without it |
| Q2 | Answered 2026-12-04 (owner left it to Claude): a temporary Windows-only workflow in Agent-Skills for `plugins/memory/tests/launchers` and the remaining hook tests, N5 exception allowed by the owner until the port works (ADR 0059); hook logic tests live in the engine CI after task 7. Was: plugin launcher and hook tests on Windows need a runner: a Windows-only workflow in Agent-Skills would amend N5 (no CI); the alternative is running them from the `memory-cli` CI by checking out the plugin | N5 is the owner's decision (2026-11-24) |
| Q3 | Kill rule (pre-mortem): with no answer to Q1 when stage 1 ends, stop before stage 2 | Stage 2 cannot be accepted without a real session |
