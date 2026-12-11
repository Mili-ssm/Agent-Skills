# Native Windows port of the memory engine and plugin

Status: in progress (stages 1–3 built and released 2026-12-05: memory-cli 0.9.0, memory 0.31.0; open: the real Windows session by the owner or a friend, then delete the temporary Windows workflow; pre-mortem amendments A1–A11 applied) · Owner request of 2026-12-04 · Decision: [ADR 0059](../../adr/0059-memory-runs-on-native-windows.md) · Repositories: `memory-cli` (engine, `packages/memory-cli/`, its own git) and Agent-Skills (`plugins/memory/`)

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

- [x] `memory-cli` `ci.yml` gets a `windows-latest` leg (one Python, `continue-on-error: true`) that runs `mem --help` and the suite; its log is the work list for stage 1. Check: the leg runs and its failure list is saved in this plan.

### Task 0a: Windows timing and process survival

- [x] (runner part done, results below; the tester-machine recheck stays with 0b) On `windows-latest`, measure cold and warm start of `mem protocol` and of a stub `mem hook` (p50, p95 over 20 runs). Check whether a grandchild spawned with `CREATE_BREAKAWAY_FROM_JOB` (fallback without it when breakaway is denied) survives its parent's job closing (A1, A2). Check: numbers recorded here. Kill: cold start over 1.2 s after deferring heavy imports, or no detached child survives → re-plan SessionEnd (synchronous commit on Windows or commit at the next session start).

### Task 0c: clear error instead of `ImportError` (hotfix, A11)

- [x] Every entry stops at `import memory_cli` on native Windows with "native Windows is not supported yet (a port is in progress); run it under WSL", exit 1 (not 2: Claude Code hooks treat 2 as blocking); `MEM_UNSUPPORTED_OS_OK` lets the CI probe through. Changed from the first draft (lazy `fcntl`, `mem --help` working): one gate is simpler than auditing which commands avoid locks, and the port replaces it. Check: `tests/packaging/test_unsupported_os.py`; patch release. Done 2026-12-04 on `memory-cli` branch `feat/windows-stage-0` (uncommitted).

### Task 0b: hooks.json shape that works on every host (spike)

- [x] (shell part done 2026-12-04 on `windows-latest`; Claude Code itself is checked in the real Windows session) Find one `hooks.json` entry form that runs a launcher on Linux, macOS, Windows with Git Bash and Windows without it, without errors on any of them. Candidates in order: (1) shell form `"${CLAUDE_PLUGIN_ROOT}/hooks/run" <event>` where `run` works under bash; check what PowerShell does with it when Git Bash is absent; (2) two entries, `shell: bash` and `shell: powershell`, each exiting 0 at once on the wrong OS: check the cost of a missing `pwsh` on Linux; (3) exec form with `uv` or `mem.exe`. Also check that a process the launcher detaches outlives the Claude Code exit (A1). Needs a real Claude Code on Windows (see open questions). Check: a table of form × host with observed result. Kill: no form works without Git Bash → ADR 0059 § Revisit if: Git for Windows becomes a stated requirement on Windows.

### Stage 0 results (2026-12-04, `windows-latest` = Windows Server 2025, image windows-2025-vs2026, Python 3.12.10; memory-cli#23)

| Probe | Result |
|---|---|
| Suite | Stops at `tests/conftest.py` → `memory_cli/core/jobs.py:8` `import fcntl`: no per-test work list until the lock code imports on Windows |
| `mem --help` | Same `ModuleNotFoundError: fcntl` (with `MEM_UNSUPPORTED_OS_OK=1`) |
| Start time, 20 runs | `python -c pass` cold 29 ms, p50 24, p95 26; `import memory_cli` p50 23; `python -m memory_cli protocol` p50 78 ms (fails at import). Runner only: a desktop with Defender may be slower, so A2 is rechecked on the tester's machine |
| Detached grandchild after its job closes (job with KILL_ON_JOB_CLOSE) | dies without breakaway permission (cases a, c); survives with `CREATE_BREAKAWAY_FROM_JOB` and `BREAKAWAY_OK` (b) or `SILENT_BREAKAWAY_OK` (d). The probe itself already runs inside a job on the runner |

Consequence: survival on Windows depends on how Claude Code and Codex configure their job, which only task 0b on a real machine shows. Stage 1 runs by subsystem, each with its POSIX and Windows implementation, locks first, because the lock import blocks every other Windows signal.

### Task 0b result (2026-12-04, spike `scripts/spikes/windows_hook_shell.py` on branch `spike/windows-hook-shell`, run 47397561325)

Each candidate command ran under Git Bash, PowerShell 7 and Windows PowerShell 5.1, with the plugin root substituted as Claude Code does (a folder name with a space; forward and backslash forms):

| Candidate | Git Bash | pwsh 7 | PowerShell 5.1 |
|---|---|---|---|
| `"ROOT"/hooks/run session-start` (today's form) | runs | parse error | parse error |
| `"ROOT/hooks/run.cmd" session-start` | runs the `.cmd` | parse error | parse error |
| `& "ROOT/hooks/run.ps1" session-start` | syntax error | runs | runs |
| `bash "ROOT/hooks/run" session-start` | runs | runs (needs `bash` on PATH; may be WSL's) | runs |
| **`cd "ROOT/hooks"; ./run session-start`** with `run` (bash) and `run.ps1` side by side | **runs `run`** | **runs `run.ps1`** | **runs `run.ps1`** |

Decision: hooks.json uses `cd "${CLAUDE_PLUGIN_ROOT}/hooks"; ./run <event>`; the bash launcher is the extensionless `run`, the PowerShell one `run.ps1` (PowerShell prefers `.ps1` to the extensionless file; with `run.sh` instead of `run`, Git Bash finds nothing). The command changes the working folder, so `mem hook` takes the project folder from the hook input's `cwd` field (both Claude Code and Codex send it) and `run` returns to `$OLDPWD` first. Still to confirm in the real Windows session: Claude Code runs the hook through these shells as documented.

Superseded 2026-12-05 (task 8): the PowerShell launcher is `run.cmd`, because under the default Restricted execution policy PowerShell 5.1 refuses `run.ps1`; the table above is the stage 0 measurement.

## Stage 1: engine (repository `memory-cli`)

**Order (re-review 2026-12-04):** task 1 (seam + locks, absorbing task 2), then 3, 4, 5, 6. Each lands as its own pull request; the Windows probe's failure list after each one is the next task's input.

### Task 1: `core/platform/` seam and file locks on both systems (absorbs task 2)

Later tasks add safe IO (3), processes (4) and paths (5) to the same package; this task creates it with locks only, so its diff stays reviewable (A9; kill: over about 600 lines, or an edited test assertion other than a moved import, splits it again).

- [x] **Seam.** New package `memory_cli/core/platform/`: `__init__.py` re-exports from `locks.py`; `locks.py` holds one API for every lock in the engine: open-or-create a lock file (mode 0600 on POSIX), take it exclusive or shared without blocking (raise `BlockingIOError` when held, as `fcntl.flock(... LOCK_NB)` does now), release, and a probe "is it held by anyone". POSIX branch: `fcntl.flock` exactly as today. Windows branch: `LockFileEx`/`UnlockFileEx` via ctypes on a one-byte region at offset 0, `LOCKFILE_FAIL_IMMEDIATELY`, explicit unlock before close (A8). Imports of `fcntl` and the ctypes setup happen inside the branch for the running system only, so importing the package on Windows never touches `fcntl`.
- [x] **Callers.** `core/write_lock.py`, `core/jobs.py` (`take_run_lock`, `lock_held`) and `commands/split_transaction.py` (`split_status` shared lock) use the seam; no behavior change on POSIX: same files, modes, waits and error types.
- [x] **Boundary.** An architecture test fails when `fcntl` or `msvcrt` is imported anywhere in `memory_cli/` outside `core/platform/`; it extends to `os.killpg` and `start_new_session` in task 4.
- [x] **Tests.** Tests that take a lock with raw `fcntl` (`tests/core/test_lock_contract.py`, `test_lock_contention.py`, `test_write_lock.py`, `test_store_git.py`, `test_store_push.py`) take it through the seam with the same assertions. New lock contract cases on both systems: a second handle in the same process conflicts (the `lock_held` probe relies on it); a shared lock on a read-only handle coexists with another shared lock and blocks an exclusive one; a lock is free after its holder process dies.
- [x] **Gate.** The import gate in `memory_cli/__init__.py` (task 0c) stays: the engine is not usable on Windows until tasks 3–5 land.
- Check: full suite, Ruff and basedpyright green on Linux and macOS in CI; on the Windows probe, `tests/conftest.py` imports and the lock tests pass; the probe's new failure list is recorded here as the input of task 3.

Result (2026-12-04, memory-cli#24, commits ebda665 and ebce014): Linux and macOS green; Windows probe 2420 passed, 1452 failed, 581 errors in 283 s; the platform lock tests pass on Windows except the holder-dies case, whose child stops at the import gate. Windows failure causes (count of failing tests): `os.O_NONBLOCK` 878, `os.O_NOFOLLOW` 282 (task 3); child processes of tests stop at the import gate because their environment drops `MEM_UNSUPPORTED_OS_OK` 54 (task 3, tests); `multiprocessing` `fork` context, `time.tzset`, `#!/bin/sh` fakes ("not a valid Win32 application") about 34 (task 6); `getuid`/`geteuid` 9 and `signal.SIGHUP` 4 (tasks 4, 5); CRLF refused 4 (task 5); the rest are assertions behind those errors.

### Task 3: Windows safe IO

- [x] Refuse only symlinks and junctions (`st_reparse_tag` `IO_REPARSE_TAG_SYMLINK` or `MOUNT_POINT`), never other reparse points: OneDrive placeholders are reparse points and must stay readable (A6); no FIFO case on Windows; every `os.replace` (in `safe_io` and the five other sites) goes through one helper that retries a bounded number of times on `PermissionError` (sharing violation). Check: `test_safe_io` and symlink-refusal tests pass on Windows, creating links where the runner allows and skipping with a stated reason where it does not.

Result (2026-12-04, memory-cli#25, commits 03e8408 and ed514ab): seam `core/platform/files.py` (`open_nofollow`, `open_read`, `is_link`, `replace`); the boundary test also catches `os.replace` and one-argument `.replace(` calls. Windows probe before the fix round: 3741 passed, 681 failed, 37 errors; symlink refusal and replace retry pass on Windows. Remaining causes: `os.getuid`/`geteuid` 130 and `os.fchmod` (absent on Windows before Python 3.13) 35 → task 5; `signal.SIGHUP` 49 → task 4; `time.tzset`, `fork`, `#!/bin/sh` fakes about 34 → task 6; CRLF 4 → task 5. A held temp descriptor in `memories/move.py` (`fchmod` before `fdopen`) caused WinError 32 and is fixed.

### Task 4: Windows processes

- [x] Detached spawn with `CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW` (or `DETACHED_PROCESS`) plus `CREATE_BREAKAWAY_FROM_JOB` as task 0a found; kill tree through a job object; `store_history/sync.py` signal handling limited to signals Windows has. `core/runner.py` copies `auth.json` instead of a symlink when symlinks are not permitted, and its cleanup retries after the child tree is killed and logs a failure instead of suppressing it, so no credential copy stays on disk (A8). Check: runner, headless, auto and settle tests pass on Windows; a timed-out child and its children are gone.

Result (2026-12-04, memory-cli#26, commits 16906ce and c3d3c69): seam `core/platform/processes.py` (`detached_kwargs`, `popen_detached` retrying without breakaway on access denied, `kill_tree`, `catchable_signals`). Decision (coordinator): `kill_tree` uses `taskkill /T /F`, not a job object: simpler, and a timed-out child is alive when killed so the tree walk reaches its descendants; limit: a grandchild whose parent already exited is missed. Windows limit recorded: an external `TerminateProcess` skips handlers and `finally`. Codex `auth.json` is copied only on Windows when symlinks are refused, and the copy is removed unless it holds a refreshed token. Windows probe: 3775 passed, 660 failed, 34 errors; the Windows-only detach and kill-tree tests pass. Remaining: `getuid`/`geteuid` 130, `fchmod` 44 (task 5a); sync `'diverged'` instead of `'timeout'`/`'pushed'` 21, likely line endings (task 5b); `tzset`, `fork`, `sh` fakes (task 6).

### Task 5: paths, encodings, executables

**Found 2026-12-04 (task 6a CI):** a Windows `.cmd` cuts an argument at its first newline and re-reads `& | < > ^ %`. Claude Code installed through npm is `claude.cmd`, and the engine passes multi-line prompts as `-p` arguments, so headless runs would get a truncated prompt there. Task 5c: pass prompts on standard input (or a file) when the resolved executable is a `.cmd`/`.bat`, or for every host if the CLI accepts it; test with a `.cmd` fake on the Windows leg. Codex: check the same.

- [x] Default folders under `%LOCALAPPDATA%\agent-memory` when `MEM_*`/`XDG_*` are unset; `.exe` lookup for `mem`, `claude`, `codex`, `uv`; merge-driver command line quoted for Windows; every text read and write states `encoding="utf-8"` (Ruff `PLW1514` enforced) and writes LF; every engine `git` call passes `-c core.autocrlf=false -c core.eol=lf`, so a global `autocrlf=true` (the Git for Windows default) cannot change hashes in the sync merge (A5); `os.path.relpath` goes through a drive-safe helper that keeps the absolute path when drives differ (`memories/move.py`, `notes/search.py`, A7). Check: config and store tests on Windows, including one with global `autocrlf=true` and one with the store and project on different drives; Ruff clean.

Task 5a done (2026-12-04, memory-cli#27, commits bb6fe45, 1752b0c, e7aba18): seam `core/platform/modes.py` (`chmod_fd`, `umask`, `owned_by_me`; Windows: no-op, 0o022, True, privacy from the per-user profile ACL; `find_parents` never walks above the home folder). Windows probe: 4011 passed, 576 failed, 26 errors. Remaining causes: `#!/bin/sh` fakes started as programs ("not a valid Win32 application", and most `assert N == N` exit-code failures behind them, led by tests/capture/test_mem_capture.py, tests/corroborate/*, tests/auto, tests/integrate) → task 6; `time.tzset` 22 and `fork` 4 → task 6; sync `'diverged'` 21 and CRLF 4 → task 5b; `tests/packaging/test_wheel.py` 16 → task 6. Still open in task 5: 5b line endings, encodings, cross-drive relpath; 5c default folders, `.exe` lookup, merge-driver quoting, the `HOME` wording in `modes.owned_by_me`.

### Task 6: portable tests and required Windows CI

- [x] `#!/bin/sh` fakes become Python fakes; POSIX-only tests carry a `posix` marker with a reason; the Windows leg becomes required on one Python, with the others nightly, and its `timeout-minutes` set from measured times (A10); `release.yml` rehearsal gains Windows; classifier `Operating System :: Microsoft :: Windows`. Check: CI green on three systems; the count of `posix`-marked tests recorded here.

Task 6a done (2026-12-04, memory-cli#28): test fakes are Python behind `tests/support/executables.py` (POSIX: `/bin/sh` launcher that execs `sys.executable` on `<name>.py`; Windows: a real `.exe` built by `distlib.scripts.ScriptMaker`, a dev dependency for Windows only, because a `.cmd` launcher cuts arguments at newlines). Windows probe: 4376 passed, 212 failed, 26 errors. Remaining: sync `'diverged'` about 25, CRLF refusals, `'charmap'` decode 6, cross-drive `relpath` 1 → task 5b; POSIX-style paths in tests (`/h/x`, `/p`), `.exe` lookups, the `.cmd` prompt risk → task 5c; engine-written `sh` stubs (synthesize, integrate self-check, research pipeline) → task 6b; `time.tzset` 22, `fork` 4, `os.mkfifo` 3, `tests/packaging/test_wheel.py` 16 → task 6c; then the required Windows leg → task 6d.

Task 5b done (2026-12-04, memory-cli#29): every engine text read and write states `encoding="utf-8"` and writes `newline="\n"`, child-process text is decoded as UTF-8, both enforced by an AST test; engine git calls that write or hash content pass `-c core.autocrlf=false -c core.eol=lf`; `.gitattributes` keeps the repository's fixtures LF on Windows checkouts; cross-drive `relpath` helper. Cause of the sync `'diverged'` results: test fixtures written with CRLF made the merge driver refuse a side. Windows probe: 4494 passed, 121 failed, 26 errors. Remaining: test-side POSIX assumptions (`time.tzset` 22, `fork` 4, `os.mkfifo` 3, mode-bit asserts, POSIX path literals such as `/h/x`, `/tmp`, journal path params) and `tests/packaging/test_wheel.py` 16 → task 6c; engine `sh` stubs and `.exe` lookups (tests/core/test_jobs_golden.py 20, test_runner, test_headless, integrate self-check) → tasks 6b and 5c.

Task 6c done (2026-12-04, memory-cli#30, commits bc95310, 0ccd7f5): test-side POSIX assumptions made portable (timezone via `clock.set_zone`, `spawn` instead of `fork`, mode asserts behind a `posix_permissions` marker, home folder and path literals, import gate kept in child environments); FIFO and permission-denial tests skip on Windows with reasons. Windows probe: 4618 passed, 54 failed, 84 skipped, no collection errors. The 54 are engine-side (classification in the 6c report, to be re-derived from the next probe): executable lookup without `.exe` (core/headless.py `has_mem`, core/runner.py `find_codex`, core/resources.py `mem` beside `sys.executable`, research `mem_on_path`), engine-written `sh` stubs and the self-checks (synthesize, integrate, research), the self-check dropping `MEM_UNSUPPORTED_OS_OK`, Windows path forms in Claude `Read(//...)` permissions (integrate/test_run.py), push timeout text, `\\?\` prefixes from `readlink`. Next: tasks 5c and 6b together as one engine task, then 6d.

Tasks 5c and 6b done (2026-12-04, memory-cli#31): `core/platform/executables.py` finds `.exe`/`.cmd`; engine self-check stubs run as Python without new dependencies; `.cmd`/`.bat` launch targets get the prompt on stdin and are refused, with a message naming the character, when another argument holds a cmd.exe metacharacter (`& | < > ^ % "` or a newline): the native `claude.exe` has no such limit; session output read as bytes and decoded as UTF-8; Claude permission paths in the `//c/...` form on Windows only; default folders under `%LOCALAPPDATA%\agent-memory\{config,state,data}` when `MEM_*`/`XDG_*` are unset; child Python processes get `PYTHONUTF8=1` on Windows. **Windows probe after the last fix: 4696 passed, 85 skipped, 0 failed** (about 11 minutes). Task 6d (required Windows leg, gate removed) in progress.

**Stage 1 done (2026-12-04).** Task 6d (memory-cli#32): the import gate and `MEM_UNSUPPORTED_OS_OK` are gone; `test (windows-latest, py3.12)` is a required CI leg (Python 3.14 and 3.15 on Windows run nightly); Windows is in the wheel job and in the release rehearsal (a PowerShell step that installs from the wheel with `uv tool install`, uses, reinstalls and uninstalls `mem`, and checks uv refuses a foreign `mem.exe`); Windows classifier, README and CHANGELOG. CI and Release green on all three systems. Pull requests memory-cli#23–#32 were squash-merged in order into `main` (2026-12-04, `be49aed`; its tree equals the tested tip `d5e07a9`); `test (windows-latest, py3.12)` and `wheel (windows-latest)` are required checks of `main` (owner's permission, 2026-12-04). Engine usable on native Windows; the plugin hooks are stage 2.

## Stage 2: hooks (task 7 in `memory-cli`, tasks 8–10 in Agent-Skills `plugins/memory/`)

### Task 7: `mem hook <event>` in the engine

Re-reviewed 2026-12-04 from the [hooks characterization](done/2026-12-04-native-windows-port-hooks-spec.md) (written by a read-only agent: verify each line ref before relying on it) and the task 0b result. Every hook, `subagent-start` included, reaches `mem hook` through `run`/`run.ps1` (task 8), because without Git Bash no `.sh` runs on Windows. Subtasks, each at most about 400 changed lines and shippable alone; engine ones land in `memory-cli`, plugin ones in Agent-Skills:

- [x] 7.1 Characterization (plugin tests only): golden tests for every hook (stdin, stdout, exit code, `CLAUDE_ENV_FILE` lines, detached commands started) under a stub `mem`, pinned to today's bash behavior, written so the same cases later run against `mem hook`.
  Result (2026-12-04, branch `feat/windows-hooks-golden`): runner seam `plugins/memory/tests/support/hook_runner.py` (`MEM_HOOK_IMPL`, default `bash`; a second implementation is one entry in `IMPLEMENTATIONS`), data cases in `plugins/memory/tests/hooks/golden/` (start order kept where a script sets one, hang and open-stdin time limits, JSON compared parsed), a test that every registered (host, event, matcher) has a case and every `hooks/*.sh` is registered, a helper or listed unregistered; plugin suite 425 passed. `hook_key` already parses the task 8 form `cd "${CLAUDE_PLUGIN_ROOT}/hooks"; ./run <event>`: task 8 passes the hook name (`session-index`, not `SessionStart`) as `<event>`, so case keys stay valid. Corrections to the characterization: its script line numbers are wrong (taken from a concatenated listing; session-index has 73 lines); Codex `offload-policy` and `session-index` share one group with no matcher.
- [x] 7.2 Dispatcher (engine): `mem hook <event> [--host claude|codex]`; dispatch before heavy imports (A2); project folder from the input's `cwd` field (task 0b); stdin read on a thread with a deadline (A3); protocol revision 2 that still lists 1.
  Result (2026-12-04, memory-cli#33): `memory_cli/launcher.py` routes `hook` before the heavy imports (the hook path loads 8 modules, tested); package `memory_cli/hooks/` (input, registry, dispatch); stdin on a daemon thread with a 2 s deadline, `utf-8-sig`; `--host V` or `--host=V`, else `MEM_HOST`. Decision (coordinator): the dispatcher always exits 0 (a non-zero code, `SystemExit` or exception gives one `memory:` stderr line, and the handler's buffered stdout is dropped), like the bash hooks' `|| true`. Decision (coordinator): protocol revision 2 means `mem hook` exists, and `mem protocol` lists the handled events in `hook_events`; the task 8 launcher runs `mem hook` only for a listed event and keeps the bash hook otherwise, so a release between subtasks breaks no hook. CI green on all three systems.
- [x] 7.3 Shared helpers (engine): `store-env` and `codex-options` precedence (option > config file > marked default) and the `.hook` record rules.
  Result (2026-12-04, memory-cli#34): `memory_cli/hooks/{store_env,codex_options,hook_record}.py`, pure functions over an explicit environment; tests mirror the plugin tests by name. `sync_option_file(env, name, value, variable)` returns the `(variable, value)` that `handle` exports (the 7.9 handler writes it to `CLAUDE_ENV_FILE`). Accepted differences from bash: no config folder without `HOME` (bash used `/.config`); a non-UTF-8 config file reads as no value; a symlink is replaced, not written through; an unreadable, oversized or directory config path counts as hand-written and is kept.
- [x] 7.4 `offload-policy` and `subagent-start` (text only).
  Result (2026-12-04, memory-cli#35): both handlers byte-identical to the bash (`cmp`), listed in `hook_events`. `HookInput.plugin_root`: `MEM_PLUGIN_ROOT` (set by the task 8 launcher), else `CLAUDE_PLUGIN_ROOT`, else `PLUGIN_ROOT`; Codex without a root is silent. Registry `RAW_INPUT` lets a handler take non-JSON stdin (both do, as the bash did); `subagent-start` decides on the first `"agent_type"` match in the raw text, like the bash. The dispatcher writes UTF-8 bytes to `sys.stdout.buffer` (no cp1252, no CRLF on Windows). Follow-up (done in 7.5): Windows CI flake, fixture git calls in `tests/core/test_store_sync.py` exceeding the 10 s git timeout.
- [x] 7.5 `post-compact` (forwards to `compact-log`).
  Result (2026-12-04, memory-cli#36): the handoff check runs in process (`memory_cli/session/compact_log.py`, hook log appender in `memory_cli/core/hook_log.py`; `mem compact-log` unchanged), byte-identical to the bash on 3 inputs. The 4 s bound counts from dispatcher start (`HookInput.started`), stdin wait included; on time-out nothing is printed (a late worker may still append its log line). The store env is not passed: `compact-log` never reads it. Architecture: `hooks` is a top layer like `commands`. Windows test pitfall: close a pipe's write end before its read end, or a pending `os.read` in another thread hangs `os.close` (the job hit its 30 min limit). The git-timeout flake (follow-up of 7.4) is fixed for the sync fixtures (60 s on Windows); a sync exceeding its own 25 s budget on a loaded runner stays possible (seen once): if it recurs, run `tests/core/test_store_sync.py` serially on Windows.
- [x] 7.6 `session-index`: in-process `session_index`, the 2 s stdin and 4 s inner bounds, the capture sweep start, `cli-status` and the fallback text.
  Result (2026-12-05, memory-cli#37, with 7.11): `mem hook session-index [status]` (positional args reach the handler as `HookInput.args`), byte-identical to the bash on 4 inputs. Options are set in `os.environ` (the hook's own process; the engine reads it everywhere and the sweep inherits it). The index runs in process on a thread bounded to 4 s from the handler start; `hooks` imports `commands` lazily for it (the bash hook's `mem session-index` loaded the same modules). Rules texts moved to `memory_cli/session/index_rules.py`. The sweep starts as `python -m memory_cli --bin mem-capture sweep` (`resources.mem_command`), its input fed on a thread; task 8's `mem` golden runner must observe it there, not as a `mem-capture` on PATH. A failure before the index never drops the session text.
- [x] 7.7 `session-start-sync`: detached `history commit --hook --detached --point start` through `core/platform/processes`.
  Result (2026-12-05, memory-cli#38): started directly, without the bash `timeout 30`: the sync bounds itself (`SYNC_BUDGET` 25 s, `git_run._DEADLINE`), each git call has its own timeout; the local commit phase before the sync has no total bound, so a detached commit may outlive 30 s (nothing waits on it). Shared detached start: `memory_cli/hooks/detached.py` (any start failure is ignored, so no hook loses its text).
- [x] 7.8 `pre-compact`: handoff text (equal to the engine's `handoff.INSTRUCTION`, tested) and the detached capture.
  Result (2026-12-05, memory-cli#38): prints `handoff.INSTRUCTION` (byte-identical to the heredoc, `cmp`) on Claude, nothing on Codex; the capture starts detached with the hook's input. Windows CI: the sync tests get a 120 s budget and 60 s git calls on Windows (the fake-clock budget tests keep 25 s); a sync had exceeded 25 s twice on a loaded runner.
- [x] 7.9 `session-env`: `CLAUDE_ENV_FILE` exports with today's quoting (Claude Code sources the file in its Bash tool, Git Bash on Windows), `mem init` bounded to 3 s, `mem settle log` to min(2, 4 − elapsed) s.
  Result (2026-12-05, memory-cli#39): `memory_cli/hooks/session_env.py` and `env_file.py` (`bash_quote` equals bash 4+ `printf %q` on 30 values; a non-ASCII value is written as `$'\ooo'`, which bash reads back unchanged; macOS bash 3.2 leaves `~` bare, same value). `mem init` (3 s) and `mem settle log` (min(2, 4 − whole seconds elapsed)) run as subprocesses killed on time-out via `kill_tree`. The env file and config folder equal the bash hook's on 4 scenarios. Registry `NO_INPUT`: the dispatcher reads no stdin for events whose bash never read it (offload-policy, session-env, session-start-sync). Windows test pitfalls: the `bash` on a Windows runner's PATH is WSL's (the bash comparisons run on POSIX only); expected env lines must quote Windows paths as `%q` does. Known Windows flake left: `test_the_budget_counts_from_the_start_of_the_commit_point` gives real git a 13 s step on a loaded runner (seen once).
- [x] 7.10 `session-end`: detach first (the shared 1.5 s budget), then commit, `mem-auto`, `mem-settle` and capture with the same option gating; on Windows only if task 0b's real session shows a detached child outlives Claude Code, else the fallback in task 0a's kill criterion.
  Result (2026-12-05, memory-cli#40): the hook starts the capture (auto_capture) and one detached tail, `mem hook session-end --tail` (no stdin read: `registry.skips_stdin`), and returns. The tail runs `mem history commit --hook --detached` bounded to 30 s (killed via `kill_tree`), then `mem-auto run` and `mem-settle run --minutes 0` concurrently, awaited, as the bash wrapper. Same code path on Windows (`popen_detached` with breakaway); real-process tests with a Python fake git (an `.exe` on Windows) pass on the Windows runner. Still unverified: a detached child outliving Claude Code on a real Windows desktop (real-session check; fallback per task 0a's kill criterion). Known flakes on loaded runners: `test_store_sync.py` push timeouts on Windows; `test_headless.py::test_run_raw_timeout_keeps_partial_output` (0.2 s timeout, fix pending in the test-durations PR).
- [x] 7.11 `find-claude`: `CLAUDE_CODE_EXECPATH`, then the executables helper; `/proc/$PPID/exe` on Linux only.
  Result (2026-12-05, memory-cli#37): `memory_cli/hooks/find_claude.py`, done with 7.6 (the sweep needs it). Limit: when task 8's launcher does not exec `mem`, the parent process is the launcher, so Linux falls back to the PATH search.
- [x] 7.12 `signal.sh` is registered nowhere: delete it (owner's call if it was meant to return).
  Result (2026-12-05, owner's decision): deleted with its plugin tests, not ported: the word-match signal measured no gain (6 of 8 with it, 7 of 8 without, 9 of 9 with the reworded subagent text; stage 6 plan). `mem signal` stays in memory-cli; a signal matched on meaning is a backlog item.

### Task 8: thin launchers

Split at re-review into `run`, `run.cmd` and the parity test (A9). Design change 2026-12-05: `run.cmd`, not `run.ps1` (spike runs 47462224050 and its rerun, branch `spike/windows-run-cmd`, execution policy Restricted for both editions: PowerShell 5.1 and pwsh 7 run `run.cmd` from `./run` and stdin reaches it intact, Git Bash runs `run`, while a `run.ps1` is refused with "running scripts is disabled"; Restricted is the Windows PowerShell 5.1 desktop default; cmd.exe has no execution policy). `run.cmd` has no `exec`: it always exits 0 (an older CLI without `mem hook` would exit non-zero, and exit 2 blocks in Claude Code), and has no bash fallback (no Git Bash assumed).

- [x] `hooks/run` (bash, no extension: task 0b) and `hooks/run.cmd` only find `mem` (`MEM_CLI_BIN`, uv tool bin dir, PATH, with `.exe` on Windows), read the cached CLI verdict (never `mem protocol` on the warm path, A2), and exec `mem hook <event>`; when the installed CLI lacks the hook protocol revision, `run` falls back to the bundled bash hooks, which are deleted only one plugin release after `mem hook` ships, so a user on an older `memory-cli` keeps working hooks on Linux and macOS (A4); a parity test asserts both use the same candidate order and messages. `hooks.json` and `codex.json` use `cd "${CLAUDE_PLUGIN_ROOT}/hooks"; ./run <event>` (task 0b), switched entry by entry as each 7.x lands; `run` keeps today's `cli.sh` discovery and cache, `run.cmd` mirrors it (MEM_CLI_BIN, uv tool bin dir, PATH, all `mem.exe`; no cached verdict, so no `mem protocol` ever). Check: launcher tests on Linux and macOS, and on Windows in the temporary Agent-Skills workflow (Q2).

### Task 9: Codex hooks on Windows

- [x] `hooks/codex.json` entries gain `commandWindows` calling `run.cmd` (the `MEM_HOST=codex` prefix becomes `--host codex`). Check: a Codex session on Windows, or the spike's equivalent.
  - Result 2026-12-05: Codex has `commandWindows` (alias `command_windows`; `codex-rs/protocol/src/hooks.rs`, picked in `codex-rs/hooks/src/engine/discovery.rs`) and runs a command through `%COMSPEC% /C` (cmd.exe; `engine/command_runner.rs`), so the entries use `"${PLUGIN_ROOT}\hooks\run.cmd" <event> --host codex`. Unit test plus a `memory-windows` CI case that runs it through `cmd.exe /C` against a stub `mem.exe`; unverified on a real Codex session (a user-configured PowerShell shell would not parse this form).

### Task 10: `bin/` launchers under Git Bash

- [x] `bin/mem` and `bin/mem-*` (Bash tool PATH, which is Git Bash on Windows) handle `C:/` paths and `.exe` candidates. Check: launcher tests under Git Bash on `windows-latest`. Result 2026-12-05: `hooks/cli.sh` tries NAME then NAME.exe per folder and maps `C:\x`/`C:/x` to `/c/x`; POSIX tests plus `test_windows_bin_launchers.py` (see PR). Found: bash side resolves config, state and store under HOME/XDG, `mem.exe` under `%LOCALAPPDATA%\agent-memory\{config,state,data}` (`memory_cli/core/config.py:31-77`): not fixed here, see the PR.

## Stage 3: docs and release

### Task 11: docs, changelogs, versions

- [x] `memory-cli` README requirements row and CHANGELOG; plugin README and CHANGELOG `[Unreleased]`; `cli-min-version`; ADR 0059 `## Review` with the stage 0 table. Check: `python3 scripts/validate.py`, `claude plugin validate .`.

## Open questions for the owner

| # | Question | Why it matters |
|---|---|---|
| Q1 | Answered 2026-12-04: the owner or a friend on another Windows machine installs from PyPI and runs the sessions; CI covers the rest. Was: who runs a real Claude Code (and Codex) session on Windows for stage 0b and the final check: the user who reported the bug, a VM of the owner's, or a CI job with an API key? | The hooks.json form and the hook behavior cannot be proven without it |
| Q2 | Answered 2026-12-04 (owner left it to Claude): a temporary Windows-only workflow in Agent-Skills for `plugins/memory/tests/launchers` and the remaining hook tests, N5 exception allowed by the owner until the port works (ADR 0059); hook logic tests live in the engine CI after task 7. Was: plugin launcher and hook tests on Windows need a runner: a Windows-only workflow in Agent-Skills would amend N5 (no CI); the alternative is running them from the `memory-cli` CI by checking out the plugin | N5 is the owner's decision (2026-11-24) |
| Q3 | Kill rule (pre-mortem): with no answer to Q1 when stage 1 ends, stop before stage 2 | Stage 2 cannot be accepted without a real session |
