# 0059 The memory engine and plugin run on native Windows

Status: accepted · Date: 2026-12-04 · Amends 0043

## Context

- ADR 0043 shipped `memory-cli` for Linux and macOS only, with native Windows "a later plan" whose trigger is the owner asking for it. A user reported `mem` failing on Windows; the owner asked for a native port on 2026-12-04.
- Observed 2026-12-04: `mem --help` fails on import (`memory_cli/core/jobs.py` imports `fcntl`). Behind it: `fcntl.flock`, `O_NOFOLLOW`/`O_NONBLOCK`, `start_new_session` and `os.killpg`, `umask`/`getuid`, `HOME`/`XDG_*` paths, `#!/bin/sh` test fakes, and 626 lines of bash in `plugins/memory/hooks/*.sh` and `bin/mem`. No module is the single home of locking or process spawning.
- Claude Code on Windows runs shell-form hooks with Git Bash when installed, else PowerShell; per-hook `shell` takes `bash` or `powershell`; `commandWindows` is not a plugin field (anthropics/claude-code #90122); Git Bash hooks have open path and concurrency bugs (#18527, #90122). Codex hooks take an optional `commandWindows`. Docker on a Linux host cannot run Windows containers; GitHub `windows-latest` runners are free for public repositories.
- Plan, evidence and open questions: [native Windows port plan](../superpowers/plans/2026-12-04-native-windows-port.md).

## Decision

| Point | Rule |
|---|---|
| Scope | `mem` and every `mem-*` entry point, the Claude Code plugin hooks and launchers, and the Codex hooks run on native Windows with the guarantees they have on Linux and macOS: serialized writes, no write through a symlink or junction (other reparse points, such as OneDrive placeholders, stay readable), detached background runs that a timeout can kill |
| OS seam | One package, `memory_cli/core/platform/`, holds every OS-specific call: file locks (`fcntl.flock` on POSIX, `LockFileEx` via ctypes on Windows, shared and exclusive), safe open, detached spawn, process-tree kill, default folders, permission bits. No new dependency. An import test fails when `fcntl`, `msvcrt`, `os.killpg` or `start_new_session` appears outside it |
| Hooks | Hook logic moves into the engine as `mem hook <event>` (the hooks are not simple: owner rule, 2026-12-04: PowerShell only if simple). Shell keeps only a launcher that finds `mem` and execs it: `run.sh` and `run.ps1`, held equal by a parity test |
| Default folders on Windows | Under `%LOCALAPPDATA%\agent-memory`; `MEM_*` and `XDG_*` variables still win when set |
| Tests | The engine suite runs on `windows-latest` in the `memory-cli` CI: required on every pull request for one Python, nightly for the other supported ones; POSIX-only tests carry a marker. Local Windows runs (a VM) are for debugging only. Acceptance: the owner or a tester on a real Windows machine installs from PyPI and runs Claude Code and Codex sessions (owner, 2026-12-04) |
| Plugin tests on Windows | A Windows-only workflow in Agent-Skills runs the `plugins/memory` launcher and hook tests: a temporary exception to N5 (no CI), allowed by the owner on 2026-12-04 until the port works; at acceptance the owner decides to keep or remove it |

## Alternatives

| Option | Rejected because |
|---|---|
| Require Git for Windows and keep the bash hooks | Fails without Git Bash, and keeps the Git Bash path and concurrency bugs on the hot path |
| A PowerShell copy of every hook | Two copies of 614 lines of branching logic to keep in step |
| `portalocker` or `filelock` | Adds a dependency for about 60 lines; `portalocker` calls Windows locks mandatory and `filelock` calls them advisory (portalocker.readthedocs.io platforms page, py-filelock.readthedocs.io concepts page) |
| WSL only | The owner asked for native support |

## Consequences

- `memory-cli` gains a minor version and the Windows classifier; the plugin raises `cli-min-version` when the launchers need `mem hook`.
- The hook scripts' behavior gets Python tests on three systems; the bash host suites shrink to launcher tests.
- Every engine change must keep `windows-latest` green: slower CI, one more matrix leg.

## Revisit if

- The hooks.json shape that works with and without Git Bash cannot be found (plan stage 0): then Git for Windows becomes a stated requirement of the plugin on Windows.
- Claude Code adds a per-platform command field for plugin hooks: replace the launcher selection with it.
- `windows-latest` failures not reproducible elsewhere exceed one per month for two months.
