# Pre-release hardening of the Windows port

Status: in progress (owner request 2026-12-05) · Release blocked until every task below is done or ruled out · Port plan: [2026-12-04-native-windows-port.md](2026-12-04-native-windows-port.md) · Decision: [ADR 0059](../../adr/0059-memory-runs-on-native-windows.md), tests [ADR 0040](../../adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md)

Before releasing memory-cli and the memory plugin with native Windows support, the owner asked (2026-12-05) to: optimize the tests; run only what an edit affects; review quality and architecture so the work is clean, correct, optimized and resilient in the right measure. The review targets what the port changed or added (new debt, or old debt spread by something now unnecessary, duplicated or worth generalizing), not older debt elsewhere.

## Owner decisions (2026-12-05)

| Topic | Decision |
|---|---|
| memory-cli CI on pull requests | Only the tests a change affects |
| Full suite | Before a tag or release (main pushes run the affected tests too: coordinator's reading, confirm) |
| Review scope | memory-cli and `plugins/memory`; the change since memory-cli 0.8.0 (`4eb7d9d`) and since Agent-Skills `main` for the plugin |
| Test runs during work | Affected tests while iterating, the full suite once before a push, push after the review round |
| Autonomy | The owner is away for hours: push, merge and release are allowed; questions go to § Open questions and work continues on what does not depend on them |


## Tasks

- [ ] H1 Finish the port's open tasks: run.cmd (port task 8, PR #325, first Windows run), Windows flake fixes (branch `fix/windows-flakes`), Codex `commandWindows` (task 9), `bin/` under Git Bash (task 10) including the folder check: under Git Bash the bash fallback hooks read `XDG_*`/`$HOME/.config` while `mem.exe` reads `%LOCALAPPDATA%` (docs audit, unverified). Check: Windows workflow and engine CI green.
- [ ] H2 Affected-test selection in memory-cli: a path map for the edit loop (ADR 0040's rule, ported from `scripts/affected_tests.py`) and PR CI that runs only affected tests, with cross-cutting changes (core/, conftest, CI files, pyproject) running everything; the full suite in the release workflow before a tag. Design from the QA review. Check: a docs-only and a one-module PR run a subset; a core change runs all.
- [ ] H3 Test speed: move subprocess-heavy engine tests to in-process launchers (ADR 0041), keep a few end-to-end checks; target from the QA review. Check: CI durations before/after per leg.
- [ ] H4 Change-focused review: architecture, QA, security and docs findings triaged; medium and high fixed or ruled with a reason here. Check: each finding has an outcome line.
- [ ] H5 Docs and release notes (port task 11), from the docs audit: plugin README Windows section and limits, engine README examples and default folders, plan/ADR/backlog state, CHANGELOGs trimmed to user impact.
- [ ] H6 Release: memory-cli minor and memory plugin minor (decide `cli-min-version`), full suite on all legs, then the real Windows session (owner or a friend).

## Open questions for the owner

Each holds a default the work proceeds with until answered.

| # | Question | Default meanwhile |
|---|---|---|
| Q1 | Do main pushes run the full memory-cli suite or only the affected tests? | Affected tests; the full suite runs before a tag |
| Q2 | Keep the nightly Windows legs (Python 3.14, 3.15)? | Kept |
| Q3 | The PyPI release waits on the `pypi` environment approval (only the owner can give it) | Tag pushed; publish waits for the approval |

## Findings ledger

| Source | Finding | Outcome |
|---|---|---|
