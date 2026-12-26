# memory-cli CI: affected tests on Windows and macOS (plan, open draft)

Status: waiting · Tests are selected per change in ci.yml; whether Tasks 3 and 5 are complete was not checked; its parity jobs go with Task 12z of the port plan · Accepted with pre-mortem amendments (2026-12-10) · Open draft · Date: 2026-12-10 · Owner request 2026-12-10: stop running the whole suite on every OS for every PR.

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


## Pre-mortem (2026-12-10) and amendments

Verified by the coordinator:
- 18 of the last 20 port commits add `.rs` files, and 9 of 20 touch `rust/mem/src/main.rs`.
- The Unix handoff `exec`s (`rust/mem/src/fallback.rs`), so the code run before it writes no profraw.
- 21 files hold `cfg!(windows|target_os)` branches.
- `schedule` runs `main`'s `ci.yml`.

Amendments, part of the tasks below:
- **A1 (owner, 2026-12-10).** A new `.rs` file selects the tests that reach its parent module (the file with its `mod`), plus every test file the PR adds or changes. It never selects everything just for being new.
- **A2 (owner, 2026-12-10).** Task 1 splits into 1a and 1b:
  - 1a is a PR into `main`. A nightly job runs `gh workflow run ci.yml --ref rust/port` (`actions: write`) and handles the D2 issue.
  - 1b is a PR into `rust/port` that adds the `push` trigger.
  - Check: a scheduled run whose `head_branch` is `rust/port`.
- **A3.** A file whose map entry is empty (code only children or a pre-`exec` path run) selects everything, never nothing.
- **A4.** The OS-code detector flags `cfg(`, `cfg!(` and `cfg_attr(` with windows, unix or target_os. Unit tests prove it flags `mem-core/src/config.rs` and `mem/src/stdin.rs`.
- **A5.** The map records its commit. Test files that are absent from the map, or newer than it, join the Windows and macOS selection.
- **A6.** Collection setup:
  - `LLVM_PROFILE_FILE=<abs>/<testfile>/%4m.profraw`;
  - a separate `CARGO_TARGET_DIR` and `MEM_RUST_BIN` for the instrumented build;
  - the build fails below 80 % profraw yield over parity files;
  - the `exec`, kill and `env_clear` holes are documented, and A3 covers them.
- **A7.** `select` gets `actions: read` for the map artifact. A failed fetch selects everything and never fails `select`.
- **A8.** The D2 job:
  - job-level `issues: write`, `if: failure()` on non-PR events, and its own concurrency group;
  - the issue is found by label;
  - test names come from junit;
  - a test that passes on one rerun is tagged flaky.
- **A9.** Task 4 merges only after the in-flight port branches merge, or after each of them gets one full 3-OS run.
- **Task 0 (spike, before Task 3).** Replay the last 20 port commits under A1 and A3–A5, and report the share that selects everything. Above 50 %, re-plan Task 3 with the owner before building collection.

Kill criteria, in addition to Task 5's:
- profraw for fewer than 80 % of parity files, or a nightly run over 90 min, stops the D1 rollout;
- a miss in a file with an empty map entry, or one the detector did not flag, restores the full Windows and macOS run;
- more than 3 flake-only issue comments a week: quarantine the flaky tests before counting misses.

## Tasks

### Task 1: full runs after merge and nightly on the port branch
Outcome:
- `ci.yml` runs on `push` to `rust/port` as well as `main`.
- A scheduled run checks out `rust/port` while it exists. GitHub schedules only the default branch, so this is a dispatch from the nightly job or a matrix over branches.
- A failed full run opens an issue listing the failing tests, or comments on the open one (owner, D2 2026-12-10).

Check: push a docs-only commit to a test branch named like the trigger, and show a full 3-OS run.

### Task 2: macOS drops `tests/packaging` (owner, 2026-12-10: do it now, ahead of the rest)

**Done 2026-12-10: memory-cli PR #148, merged 10:16.** It applies to all macOS Pythons, because the timeouts hit 3.12, 3.14 and 3.15. The first run had no `uv build` timeouts. The macOS `test` legs still took 1622–1635 s and macOS parity 1472 s: the gain is the removed flake, not wall time. Wall time is Task 3/4's target.
Outcome: the macOS `test` legs ignore `tests/packaging` on py3.12, as the Windows 3.12 leg does; the `wheel` job keeps covering packaging on macOS.

Check: one PR run without the 300 s `uv build` setup errors, and a macOS `test` wall time compared with #145's.

### Task 3: Rust changes select by command, not by "all parity"
Outcome: `scripts/affected.py` maps a changed `rust/` file to the pytest files that exercise it, instead of to all of `RUST_PYTEST`. Approach: coverage map (owner, D1 2026-12-10).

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

## Decisions (owner, 2026-12-10)

- **D1: coverage map.** A nightly Linux run with `cargo llvm-cov` (`LLVM_PROFILE_FILE` per test file, set in conftest) records which Rust source files each pytest file executes; `affected.py` reads the map (artifact or committed file: settle in the Task 3 brief). Files holding `#[cfg(windows)]`/`cfg(target_os)` code are invisible on Linux and select everything on that OS; a file missing from the map (new) selects everything; a stale map (older than N days) selects everything. Rejected for now: the static `use`-graph map (over-selects on `mem-core` changes).
- **D2: automatic issue** on a failed post-merge or nightly full run, one open issue updated rather than one per failure.

## Not in scope

- Changing which Python versions run.
- The `wheel` job.
- The release workflow, which keeps running everything.
