# memory-cli CI: affected tests on Windows and macOS (plan, open draft)

Status: proposed · Open draft · Date: 2026-12-10 · Owner request 2026-12-10: stop running the whole suite on every OS for every PR.

Draft rule (owner): re-review this plan right before Task 1 starts; tasks name outcomes and checks, not steps. Each task is one pull request into the target branch (`rust/port` while the port runs, then `main`).

## Goal and done criteria

On a pull request, Windows and macOS run only the tests the change can affect, plus a fixed set of tests that are sensitive to the OS. Linux still runs everything. Every OS runs everything after a merge, every night and before a tag, so a bug the selection misses shows up within one day and never in a release.

Done when:
1. A port-sized PR (for example #145 or #146) finishes CI in ≤ 15 min wall time, against 30–50 min on 2026-12-10, with no job skipped. Required checks still report success or failure, as `select` does today.
2. A replay of the 2026-12-10 OS-only failures (#142 macOS non-UTF-8, #144 Windows help, #145 Windows paths and macOS `/var`) selects the failing test file on the OS where it failed.
3. A push to `rust/port` (later `main`), the nightly run, a manual run and the release workflow run the full suite on all 3 OSes.

## Evidence (2026-12-10)

- **Where the OS-only bugs were.** All four OS-only failures of the night were in command code or command tests, not in the platform layer (`mem-core/platform`). Each was caught by the command's own parity file or by the help golden. So limiting other-OS runs to "platform changes" would have missed all four; selecting by affected tests would have caught them.
- **What runs today.** `ci.yml` `parity` runs `pytest tests` with `MEM_IMPL=rust` on all 3 OSes for any non-docs change; Windows takes 20–45 min. The `test` matrix already uses `scripts/affected.py`, but any `rust/` change selects all of `tests/parity`, `tests/commands` and `tests/mem` (`RUST_PYTEST`), and almost every port PR touches `rust/mem-core`.
- **What does not run.** `push` triggers only on `main`, and the nightly schedule runs on the default branch. Nothing runs the full suite after a merge into `rust/port`; today every PR running everything hides that gap.
- **The macOS timeout.** The macOS `test` legs still run `tests/packaging` on py3.12, whose `uv build` timed out at 300 s three times on 2026-12-10 (#140, #142, #145). Windows dropped it in #78; the `wheel` job covers packaging on every OS.

## Tasks

### Task 1: full runs after merge and nightly on the port branch
Outcome:
- `ci.yml` runs on `push` to `rust/port` as well as `main`.
- A scheduled run checks out `rust/port` while it exists. GitHub schedules only the default branch, so this is a dispatch from the nightly job or a matrix over branches.
- A failed full run on `rust/port` is visible, by issue or notification; the owner chooses which.

Check: push a docs-only commit to a test branch named like the trigger, and show a full 3-OS run.

### Task 2: macOS py3.12 drops `tests/packaging`
Outcome: the macOS `test` legs ignore `tests/packaging` on py3.12, as the Windows 3.12 leg does; the `wheel` job keeps covering packaging on macOS.

Check: one PR run without the 300 s `uv build` setup errors, and a macOS `test` wall time compared with #145's.

### Task 3: Rust changes select by command, not by "all parity"
Outcome: `scripts/affected.py` maps a changed `rust/` file to the pytest files that exercise it, instead of to all of `RUST_PYTEST`. Approach to be decided, see § Open decisions D1.

Fail safe, as today:
- A file the map does not know, workspace files (`Cargo.toml`, `Cargo.lock`, lints) or `mem-core/src/platform/**` select everything.
- The full Rust `cargo test` stays (memory: always run the full Rust suite).

Check: the done-criterion-2 replay as unit tests of `affected.py`; a run on the last 10 merged port PRs printing what each would have selected, compared with their changed files.

### Task 4: per-OS selection in `ci.yml`
Outcome: `select` emits two selections: `full` (Linux) and `affected` (Windows and macOS, the Task 3 selection plus the OS-sensitive set).

The OS-sensitive set is a fixed list in `affected.py`, reviewed once. Proposed contents:
- `tests/parity/test_write_lock_cross.py`;
- the platform and executables tests;
- `tests/mem/test_mem_cli_golden.py` (help text);
- `tests/parity/test_fallback_relay*`;
- the hook start tests.

The `parity` and `test` jobs on Windows and macOS run `affected`; on Linux they run `full`. Every job still reports a result.

Check: done criterion 1 on two real port PRs, and done criterion 2.

### Task 5: measure and record
Outcome: a short table in the port plan with PR wall times before and after, plus the misses found by post-merge and nightly runs during the first two weeks.

Kill criterion: two or more misses that reach a merged `rust/port` in two weeks bring back the full run on PRs for the OS concerned.

## Open decisions (owner)

- **D1, how Task 3 maps Rust files to tests:**
  - (a) **Coverage map**, the state of the art in test impact analysis. A nightly Linux run with `cargo llvm-cov`, plus `LLVM_PROFILE_FILE` set per test file in conftest, records which Rust source files each parity file executes. `affected.py` reads the map. `#[cfg(windows)]`/`cfg(target_os)` code is invisible on Linux, so files that hold such code select everything on that OS.
    - For: precise, and it stays right as code moves.
    - Against: nightly cost (about 1.5× a parity run), a map artifact to fetch or commit, and more moving parts.
  - (b) **Static map.** Each `COMMANDS` row in `rust/mem/src/main.rs` names its handler module; a module-level `use` graph of the two crates (parsed like the Python import graph) gives which handlers reach a changed file; a handler maps to `tests/parity/test_<command>*_cli.py` by name.
    - For: no CI cost, no artifact.
    - Against: a `use` graph over-approximates (a widely used `mem-core` module selects many commands), and the name convention needs a check that every handler has its parity file.
  - Recommendation: **(b) first**, because it is cheap and fails safe. Move to (a) only if (b) selects most of the parity suite on typical PRs (measured in Task 5).
- **D2, Task 1:** how a failed nightly or post-merge run on `rust/port` should reach the owner: a GitHub issue, the existing notification, or nothing beyond the red badge.

## Not in scope

- Changing which Python versions run.
- The `wheel` job.
- The release workflow, which keeps running everything.
