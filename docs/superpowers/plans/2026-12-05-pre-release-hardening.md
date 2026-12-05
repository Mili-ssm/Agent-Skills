# Pre-release hardening of the Windows port

Status: in progress (owner request 2026-12-05) · Release blocked until every task below is done or ruled out · Port plan: [2026-12-04-native-windows-port.md](2026-12-04-native-windows-port.md) · Decision: [ADR 0059](../../adr/0059-memory-runs-on-native-windows.md), tests [ADR 0040](../../adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md)

Before releasing memory-cli and the memory plugin with native Windows support, the owner asked (2026-12-05) to: optimize the tests; run only what an edit affects; review quality and architecture so the work is clean, correct, optimized and resilient in the right measure. The review targets what the port changed or added (new debt, or old debt spread by something now unnecessary, duplicated or worth generalizing), not older debt elsewhere.

## Owner decisions (2026-12-05)

| Topic | Decision |
|---|---|
| memory-cli CI on pull requests | Only the tests a change affects |
| Full suite | Before a tag or release; main pushes also run it (#43, stricter than Q1's default) |
| Review scope | memory-cli and `plugins/memory`; the change since memory-cli 0.8.0 (`4eb7d9d`) and since Agent-Skills `main` for the plugin |
| Test runs during work | Affected tests while iterating, the full suite once before a push, push after the review round |
| Autonomy | The owner is away for hours: push, merge and release are allowed; questions go to § Open questions and work continues on what does not depend on them |


## Tasks

- [x] H1 Finish the port's open tasks: run.cmd (port task 8, PR #325, first Windows run), Windows flake fixes (branch `fix/windows-flakes`), Codex `commandWindows` (task 9), `bin/` under Git Bash (task 10) including the folder check: under Git Bash the bash fallback hooks read `XDG_*`/`$HOME/.config` while `mem.exe` reads `%LOCALAPPDATA%` (docs audit, unverified). Check: Windows workflow and engine CI green. Done 2026-12-05: Agent-Skills #325 (run.cmd), #327 (cli_check, golden `mem` runner, Codex `&&`), #328 (Codex `commandWindows`, run.cmd leaves the project folder and searches PATH only), #329 (`bin/` under Git Bash); memory-cli #44 (flakes, causes probable, not reproduced). Folder check: real mismatch, harmless (see ledger).
- [x] H2 Affected-test selection in memory-cli: a path map for the edit loop (ADR 0040's rule, ported from `scripts/affected_tests.py`) and PR CI that runs only affected tests, with cross-cutting changes (core/, conftest, CI files, pyproject) running everything; the full suite in the release workflow before a tag. Design from the QA review. Check: a docs-only and a one-module PR run a subset; a core change runs all. Done: memory-cli #43 (`scripts/affected.py`, `select tests` job, full suite on main pushes, nightly and release, Windows leg added to the release workflow).
- [x] H3 Test speed: move subprocess-heavy engine tests to in-process launchers (ADR 0041), keep a few end-to-end checks; target from the QA review. Check: CI durations before/after per leg. Done: memory-cli #49 (engine `mem` calls and corroborate runs in process: full suite summed 557 s → 412 s, wall 46 s → 37 s locally; integrate 166 s → 53 s) and #48 (`support.wait_until` for 11 poll loops, behavior asserts instead of elapsed time).
- [x] H4 Change-focused review: architecture, QA, security and docs findings triaged; medium and high fixed or ruled with a reason here. Check: each finding has an outcome line.
- [x] H5 Docs and release notes (port task 11), from the docs audit: plugin README Windows section and limits, engine README examples and default folders, plan/ADR/backlog state, CHANGELOGs trimmed to user impact. Done: Agent-Skills #331, memory-cli #47 (docs-against-code review round applied).
- [ ] H6 Release: memory-cli minor and memory plugin minor (decide `cli-min-version`), full suite on all legs, then the real Windows session (owner or a friend). State 2026-12-05: memory-cli 0.9.0 tagged; release workflow green on all legs (full suite on Linux, macOS, Windows; install rehearsed on all three); `publish-pypi` waits for the owner's approval (Q3). Plugin 0.31.0 prepared on local branch `release/memory-0.31.0` (cli-version and cli-min-version 0.9.0, Windows workflow pinned to `memory-cli==0.9.0`): it is pushed once 0.9.0 is on PyPI, because its tests install that version; then dev → main release PR and the `memory-v0.31.0` tag.

## Open questions for the owner

Each holds a default the work proceeds with until answered.

| # | Question | Default meanwhile |
|---|---|---|
| Q1 | Do main pushes run the full memory-cli suite or only the affected tests? | Full suite (as built in #43); switch to affected if main CI minutes matter |
| Q2 | Keep the nightly Windows legs (Python 3.14, 3.15)? | **Decided (owner, 2026-12-05): kept** |
| Q3 | The PyPI release waits on the `pypi` environment approval (only the owner can give it) | Tag re-pushed on memory-cli #51 (Q8 folded into 0.9.0, which never reached PyPI); publish waits for the approval |
| Q4 | Hook commands chain `cd "<root>/hooks"; ./run`: when `cd` fails, `;` runs a `run` from the project folder (security review, medium). `&&` and `\|\|` close it but Windows PowerShell 5.1 parses neither, and Claude Code runs hooks in PowerShell when Git Bash is absent (Git for Windows is optional: code.claude.com/docs/en/hooks, `shell` field) | **Decided (owner, 2026-12-05):** Claude's commands keep `;` in 0.31.0 (the bash fallback still needs `run`); when the fallback goes (Q5), every hook command becomes a bare `mem hook <event>` on PATH (no `cd`, any shell; mem on PATH is an accepted requirement) |
| Q5 | Delete the bash fallback hooks one plugin release after `cli-min-version` reaches the first memory-cli with all 8 hook events (plan A4), or in that same release? | **Decided (owner, 2026-12-05): one release after 0.31.0** |
| Q6 | Who refreshes the `cli-status` line on the `mem hook` path? | **Decided (owner, 2026-12-05): the launcher** (`run` calls `cli_check`) |
| Q7 | Keep the lazy `hooks` → `commands` edge for the session text, narrowed to one public function? | **Decided (owner, 2026-12-05): keep, narrowed** |
| Q8 | Parent stores load within one budget for all parents and a parent over it is dropped whole (CI flake, memory-cli #44). Session start only counts files (ADR 0047), so only `mem search`/`mem show` were affected | **Decided (owner, 2026-12-05): raise to 1 s before publishing** (memory-cli #51, in 0.9.0); the stderr line already reaches the agent |

## Findings ledger

| Source | Finding | Outcome |
|---|---|---|
| Security | Windows looks up bare program names (`git`, `taskkill`) and `shutil.which` results in the current folder first, which is the project in a hook: a repo can plant `git.exe`/`claude.bat` (high) | Fixed: memory-cli #42 (one resolver over absolute PATH entries, `taskkill` from System32, AST guard); security review round: `.cmd`/`.bat` only for claude/codex (BatBadBut), guard widened, UNC forms; `(`/`)` kept out of the cmd.exe refusal set (claude permission rules contain them); no run-time seam (about 30 launch sites, no common seam) |
| Security | Hook commands fall back to `./run` in the project when `cd` fails (medium) | Q4; Codex commands use `&&` |
| Security | Windows `open_nofollow` truncates before its link check (low); UNC/device paths from hook input; `codex.cmd` without the metacharacter check (hardening) | Fixed in #42; `open_nofollow` via `CreateFile` + `FILE_FLAG_OPEN_REPARSE_POINT` and a trusted `cwd=` for git calls left as follow-ups (low, same-user race only) |
| Architecture | Hook input fed to detached children from a daemon thread is cut at the pipe buffer when the hook exits first (65,536 of 200,000 bytes, 30/30 runs) (major) | Fixed: memory-cli #45 (`TemporaryFile` as stdin; regression test 65,536 → 200,000 bytes; Windows delete-on-close verified in CI) |
| Architecture | `run` skips `cli-status` refresh and the `cli-min-version` warning that `cli_launch` does (major) | Fixed: Agent-Skills #327 |
| Architecture, QA | No parity run of the golden cases against `mem hook`; hook behavior tested three times (major) | Fixed: Agent-Skills #327 (`MEM_HOOK_IMPL=mem`: 70 pass, 31 `bash_only` skips, fallback detected as failure; command in `plugins/memory/docs/tests-and-evals.md`) |
| Architecture | `_WINDOWS` defined 6 times, `sys.platform` checks outside the seam; option setup and capture start copied across handlers; `hooks` uses private `commands` helpers through a hand-built `Namespace` (minor) | Fixed: memory-cli #46 (`core/platform/system.WINDOWS`, guards, `hooks/options.py`, `commands.hooks.session_start` with real parameters) |
| QA | Subprocess-heavy engine tests (integrate, split_auto, corroborate): ~100 s of 517 s summed could run in process (ADR 0041) | Done: memory-cli #49 |
| QA | Wall-clock asserts and fixed sleeps in new hook tests; five copies of a poll loop | Fixed: memory-cli #48 |
| QA | Affected-test design: static import graph from `tests/architecture`, full run on cross-cutting files, a guard that every test file is mapped, CI `select` job feeding unchanged job names | Done: memory-cli #43 |
| QA | Windows install/upgrade/uninstall untested in CI (release rehearsal step skipped on Windows in the wheel job) | Check the release rehearsal covers it (it runs on Windows); else add |
| Docs | Plugin README has no Windows section or limits; engine README examples stale (`hook_events`, wheel OS list, default folders); plan/ADR/backlog state; CHANGELOG bullets too long; Git Bash fallback may use a different config folder than `mem.exe` (unverified) | Docs done (#331, #47); folder check done: the bash fallback uses XDG/HOME and `mem.exe` `%LOCALAPPDATA%`, but the fallback needs a memory-cli without `mem hook`, which cannot run on Windows (it imports `fcntl`): no fix; retires with Q5 |
