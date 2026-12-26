<!-- Copied on 2026-12-18 from /home/mili/.cache/memcli-port-rules.md, the path the implementer briefs name. Edit this file and copy it back when a rule changes. -->

# memory-cli Rust port: working rules

Status: in progress · In force until the port closes

Repository: memory-cli (Python CLI `memory_cli/`, Rust port under `rust/`). The Rust `mem` binary answers a command natively or hands the whole argv to the sibling Python `mem-py` (a "deferral" or "hand-over"). Parity is proven by the Python end-to-end tests in `tests/parity/` run with `MEM_IMPL=rust`. Current plan: `docs/superpowers/plans/2026-12-05-memory-cli-rust-port.md` in /home/mili/.cache/agent-skills-plans.

## Behavior (parity)

- stdout, stderr and exit code exactly as Python. Records written by the engine are compared in the canonical tagged form (types and key order kept; Python writes a changed date as a quoted string and an untouched one as a date); JSON files byte-equal (`.curation-log` with `t` masked).
- A Rust write follows Python's sequence of writes one by one, never merged.
- Every native/defer decision is made BEFORE the first side effect (lock, folder, file). A deferral creates nothing: the parity snapshot compares files AND folders. Check the order (decisions, then lock, then writes). Stdin (owner decision 2026-12-08): a command may read stdin and then decide; a deferral after reading stdin runs `mem-py` as a child with those bytes on its stdin (the shared read-then-forward fallback, once it exists), never exec. Until that fallback exists, defer before reading stdin.
- Defer anything you cannot match exactly (rare options, every Python refusal you do not port, odd argv forms such as `=` values, abbreviations, help). A deferral is correct; a divergence is a bug.
- Same write lock and usage-log line as Python when Python takes/writes them (reuse the shared helpers in `mem-core` `memories` core: `defer`, `done`, the lock, the registry refresh, the usage line). Reuse the existing secret/term scans (`screen`).
- Tests pin the clock with `MEM_TEST_CLOCK` in both implementations.

## Code layout (enforced by `rust/mem-core/tests/layout.rs` and CI)

- `mem-core` module DAG: `py < yaml < frontmatter < files < config < {platform, usage} < memories < notes < session`; a lower module never imports a higher one. OS crates (`rustix`, `windows_sys`) only under `src/platform/`.
- Module style `foo.rs` + `foo/` (no `mod.rs`). Binary commands grouped as the Python package (`mem/src/{read,memory,edit,hooks}`); no command imports `parity` or another group. Every tracked `.rs` file must be compiled (`python3 scripts/check_rust_orphans.py`).
- A pure `plan` per command (examples: `rust/mem-core/src/notes/new/plan.rs`, `rust/mem/src/hooks/hook.rs`), then the effects: read → decide → write. Clock, TZ, env, PATH reach code as parameters, not hidden reads. One abstraction level per function; reuse existing helpers before writing new ones (grep `mem-core` first).
- New native command: one row in `COMMANDS` in `rust/mem/src/main.rs` (a slice: no length or doc list to update) and one row in `ARGV` of `tests/parity/test_preflight_cli.py`.
- Rust unit tests beside the module for the ported logic.

## Parity tests

- New file `tests/parity/test_<command>_cli.py`; give helper files and fixtures names unique to your task (another task runs in parallel and also edits `tests/parity`).
- Native cases run a lone copy of the binary with no `mem-py` beside it, so an unexpected deferral fails (see how `tests/parity/test_new_cli.py` uses `lone`); compare against Python (`LAUNCHER`). Deferral cases prove nothing was written (snapshot of files and folders).
- Write the failing test before the code where practical.

## Checks (all must pass before you report done)

Run from the repository root; this machine has `/tmp` in RAM, so always set `TMPDIR` to the folder named in your brief. Parallelism (measured 2026-12-07, 20 threads): pytest `-n 10` when you run alone, `-n 6` when another agent runs tests in parallel (your brief says which); cargo `-j 4` in parallel.

```
cd rust && cargo fmt --check && cargo clippy -j 4 --all-targets -- -D warnings && cargo clippy -j 4 --all-targets --target x86_64-pc-windows-gnu -- -D warnings && cargo test -j 4 && cd ..
python3 scripts/check_rust_orphans.py
uv run ruff check tests/ scripts/ && uv run ruff format --check tests/ scripts/     # ALL of tests/ and scripts/, not only your files
uv run basedpyright <your new test files>
TMPDIR=<your tmp> MEM_IMPL=rust uv run pytest tests/parity tests/architecture -q -rf -n 10 -p no:cacheprovider   # -n 6 in parallel
```

Baseline on `rust/port` at start: 3325 passed, 10 skipped (parity + architecture).

## Working rules

- Work only in your worktree. Commit after each green step (message `Rust port Task <id>: ...`). Do not push, do not open a PR.
- Write your report to the report path in your brief: done, native vs deferred (and why), not done, checks with their result lines, open risks. Write it BEFORE your turn budget runs out; a partial report beats none. Keep your final reply short and point to the report.

## Measuring the native share

The logging shim in /home/mili/.cache/memcli-weight (`mem-shim` + `bin/mem-py`) execs the MAIN worktree's `mem-py`. From another worktree, copy the folder and point the copy's `bin/mem-py` at your worktree's `.venv/bin/mem-py`, and copy your fresh `rust/target/fast/mem` into its `bin/`; otherwise Python code from two branches mixes and many tests fail. Counts only: judge pass/fail on an unshimmed run. The stand-in `bin/mem-py` must be a Python script whose shebang names the real venv's python (since 2026-12-08): a bash stand-in breaks the binary's installation lookup (interpreter read from the shebang) and every install-dependent native path (`init`, children) then defers. `argv.tsv` logs `cwd<TAB>argv`; the cwd names the test. Many deferrals come from tests written to defer (`test_what_the_binary_leaves_to_python...`, refusals): group by test before calling a share a gap.

## Test temp folder (2026-12-08)
/tmp is a 16 GB tmpfs; one parity run leaves ~11 GB and pytest keeps three runs, so two agents fill it ("Disk quota exceeded" errors that look like test failures). Always pass `--basetemp=/home/mili/.cache/pytest-tmp-<task>` (pytest empties it at each start). TMPDIR must be a DIFFERENT folder (e.g. `/home/mili/.cache/pytest-tmp-<task>b`): pytest empties `--basetemp` at start, which deletes the `MEM_IMPL=rust` helper binary if it lives under TMPDIR.

## Windows-safe fixtures (2026-12-08)
- Text fixtures: `newline="\n"` (native loaders defer on CR; Windows `write_text` writes CRLF).
- A path inside JSON or YAML text: `json.dumps(str(path))`, never an f-string (Windows backslashes make invalid JSON, and Python then refuses where Rust defers).
- Asserting on printed paths: compare against Python's output, or normalize separators; Windows prints `\`.
- POSIX-path Rust unit tests (`/h/ws`): gate the module `#[cfg(all(test, unix))]`; such paths are not absolute on Windows.
- A path read from git output (`rev-parse --show-toplevel`, `worktree list`) goes through `locations/git.rs` `git_path`: on Windows git prints `/`, Python's `Path` prints `\`.
- Rust unit tests run on Linux, macOS and Windows CI: an "absolute path outside the root" must come from another `tempfile::tempdir()` (`/elsewhere/x` is not absolute on Windows); a test that creates a non-UTF-8 file name must return early when the create fails (macOS APFS refuses it with `EILSEQ`); never assert a literal errno (ENAMETOOLONG is 36 on Linux, 63 on macOS; Windows open errors are `[Errno 13] Permission denied`, `[Errno 2] No such file or directory` via `files::io_error`), and build expected path texts with the code's own `repr` helper (`py::repr::repr_str`), which doubles Windows backslashes as Python does (2026-12-09).
- Windows venvs hold an `.exe` console-script launcher (a trampoline into Python) for every entry: never treat "a file named like the entry beside the interpreter" as a native binary; `resources.NATIVE_ENTRIES` lists the entries that have one (kept equal to `hatch_build.BINARIES` minus `mem` by tests/core/test_sibling_binary.py). Windows cannot exec, so a hand-over leaves a waiting parent: killing that parent does not kill the child; anything that kills a driver must kill the tree (2026-12-09, R0).
- A hand-over that applies only on Windows (`cfg!(windows)` or `cfg!(not(unix))`, e.g. file times, case-folded path order, backslash path forms): every parity case that compares it natively must be skipped on `win32` or moved into a hand-over check there (pop it from its table *before* the `@pytest.mark.parametrize` that lists the table, then check it with the file's `defers` helper). CI runs Windows; local runs do not (#296, #298, #299 each failed Windows CI on this, 2026-12-14).
- A test that deletes a `.git` folder (or anything git wrote) must pass `onexc=` a handler that clears the read-only flag and retries: git leaves its objects read-only and Windows refuses `shutil.rmtree` with `[WinError 5]` (#304, 2026-12-14).
- Python 3.12 from uv may run a venv's `.pth` files twice: a test hook installed through a `.pth` must guard itself (one effect per process).
- Windows error texts: Python's `open` reports `[Errno N]` (C runtime; `files::io_error` maps it), but `os.mkdir`/`os.makedirs`/`os.replace`/`subprocess` call Win32 directly and report `[WinError N] <text without the final dot>`: wrap those errors with `files::Win32Error::wrap` on Windows (2026-12-09, 12j2 `.split-history`).
- A change to `.github/workflows/*.yml`: run `uvx --from actionlint-py actionlint .github/workflows/ci.yml` before pushing. `yaml.safe_load` does not catch context errors (e.g. `runner` in job-level `env`), and GitHub then fails the run with 0 jobs (PR #227).
- Branch hygiene (owner, 2026-12-11): GitHub deletes the head branch on merge (`delete_branch_on_merge=true` on memory-cli). After a merge, also remove its worktree (`git worktree remove`) and local branch, and delete the pytest `--basetemp` folder of every run when it ends (68 leftovers held tens of GB).

## Python versions (2026-12-14)
Local runs use the venv's Python (3.15 on this machine); CI's parity legs run Python 3.12. argparse output differs between them (the layout of `usage: mem ...` with its long subcommand list, error wording): never hard-code text argparse prints (usage lines, `parser.error` output); hand such a line to Python (byte-exact) unless the text is proven equal on 3.12 and 3.15 (`uv run --python 3.12 --no-project ...`). PR #273 failed CI on this after a green local run.
- Windows errno wording: opening a folder fails with EACCES ("Permission denied", not "Is a directory") and a path through a file with ENOENT ("No such file or directory", not "Not a directory"). A test that asserts the system's words on the lone binary alone must pick them per platform, or compare with Python instead (#308).
- A command that becomes native (new entry in `COMMANDS`) changes `mem <cmd> --help` in Rust mode: patch only its `help <cmd>` key in `tests/golden/mem_cli.json` (clap text) and move the old argparse text to `tests/golden/mem_cli_argparse.json`; run `tests/mem/test_mem_cli_golden.py` (marked slow, not in the parity suite) in both modes. Do not regenerate the whole file with UPDATE_GOLDEN: local Python wraps usage lines differently (#309).
- `tests/memories/test_records_facade.py` scans every test file for `records.<name>` and requires `<name>` in the `records` module: never name a local variable or parameter `records` in a test (use `files`, `entries`) (#314).

## New native command checklist
- Add it to one class of tests/parity/test_sandbox_cli.py (REFUSING if it calls `cli::sandbox_gate`, UNCHANGED if the sandbox does not touch it, SCOPED or ENGINE otherwise), to the ARGV of tests/parity/test_preflight_cli.py, and, if it hands over on Windows, to WINDOWS_HANDS_OVER there. Run test_sandbox_cli.py before reporting.
- A platform-only test module: declare it `#[cfg(test)] mod tests;` and gate inside the file with inner `#![cfg(unix)]`; a `#[cfg(all(test, unix))]` declaration leaves the file uncompiled on Windows and fails `check_rust_orphans.py` there.

## Post-parity list
- An improvement or cleanup that a review, a measurement or CI finds and the PR leaves out on purpose goes to issue #326 as a checklist line; it becomes a sub-issue of #326 when it gets its own PR, needs an owner decision or goes to an implementer (owner 2026-12-15). Sub-issues so far: #327 (12y), #328 (Windows path_text), #329 (native errors after a failed write), #330 (coverage reasons), #331 (phases 12z/13/13b/14).

## Store data is OS-neutral (owner requirement 2026-12-15, issue #332)
- A store is a git repo used from Linux, macOS and Windows machines: every value a native write puts into a store file is OS-neutral (POSIX paths, LF, UTF-8, portable file names, no symlinks, no timezone dependence). OS-specific behavior only for machine-local files (data folder, project registry). A PR that adds a stored value says so in its body; reviewers check it.

## Cargo target per worktree (2026-12-16)
Two worktrees that share one `CARGO_TARGET_DIR` mix their builds: cargo hashes packages by workspace-relative path, so a timing or test can silently run the other worktree's code. Keep each worktree's own `rust/target` (do not set a shared `CARGO_TARGET_DIR`); if one was shared, `cargo clean -p mem-core` before measuring.

## Python patch releases differ (2026-12-16)
CI runs Python 3.12.10 (Windows) and 3.12.16 (Linux); locally 3.12.12 and 3.15. `html.parser` and `str(IPv6Address)` (IPv4-mapped forms) change between patch releases. A test that pins Python output must run only on the exact patch release that wrote the fixture, or compare semantically (parse addresses, normalize text); the Rust side pins the fixture everywhere.

## Temp folder outside /tmp (2026-12-16)

`/tmp` is a tmpfs with a 12.4 GB per-user quota, often near full; a full quota shows as `[Errno 122] Disk quota exceeded` and the parity tests then *skip* or *error* ("the Rust binary is not available"), which can look like a pass. Run every pytest with `TMPDIR=/home/mili/.cache/pytest-tmp-<name>` and `--basetemp=/home/mili/.cache/pytest-tmp-<name>/b`, delete that folder afterwards, and treat a run with mass skips as failed.

## Processes and temp folders (2026-12-17)

Two implementers may run at once. Never `kill`/`pkill` a process you did not start: check its command line names *your* worktree first (a 12y agent killed the A1 parity run on 2026-12-17). Never start a second pytest on a `--basetemp` that a running pytest uses: wait for it, or use a new folder. Run the full parity suite in the foreground (timeout 1800000 ms) so it ends with your report.

## Whole suite for CLI-wide changes (2026-12-17)

The CI `parity` jobs run the WHOLE suite under `MEM_IMPL=rust` (tests/commands, tests/mem goldens, …), not only tests/parity. A change that touches every command (argv parsing, usage, launcher, shared readers) must pass `MEM_IMPL=rust pytest tests -n 6 --ignore=tests/packaging` locally, and the lint job's basedpyright over all of tests/ and scripts/ (see .github/workflows/ci.yml), before it is pushed.

## Functional parity, not byte-exact (owner, 2026-12-17)
- Goal: same behaviour, not same bytes. A refusal, error or explanation may use Rust's own wording when exit code, stream (stdout/stderr, empty or not), effects on disk and the information carried (offending value, path or name; what to do) match Python.
- Keep byte comparison for machine-read output (stdout data, JSON, rows) and for files written.
- Tests assert the meaning (exit code, stream, no writes, named values present), not the bytes.
- Clean up while porting: drop code that only reproduced Python's exact wording, dead hand-over branches, and needless complexity where behaviour stays the same.
- Cross-OS rule (owner, 2026-12-17): a note or store file must read the same on Linux, macOS and Windows. Rare inputs (group C) get a sane native answer: text that decides readability is ported properly; corrupt or odd input gets a clear refusal with no write, not Python's quirk.

## gh always names the repository
- Every `gh pr`/`gh run`/`gh issue` call passes `-R Mili-ssm/memory-cli`. PR numbers overlap with the Agent-Skills repo, and a call from the wrong folder acts on the other repository (2026-12-17: an Agent-Skills PR was closed by mistake, then reopened).

## Local load limit (owner, 2026-12-18; overrides every higher worker count above or in a brief)
The owner's machine froze and other work runs on it. Until the owner lifts this: pytest `-n 2` at most, `CARGO_BUILD_JOBS=2`, everything heavy through `lim` (the queue all sessions of this machine share, owner 2026-12-26), and one heavy job (build, clippy, pytest) at a time. Run only the targeted test files locally; the whole suite and the rust-only measurement run in CI on the pull request.
Run every heavy command (cargo build, clippy, test, pytest) through the shared lock, so two agents never load the machine together: `flock /home/mili/.cache/memcli-heavy.lock /home/mili/.cache/aow-wt/work/lim env CARGO_BUILD_JOBS=2 <command>`. Waiting on it is normal: use a long timeout and never delete the lock file.
CI also runs `cargo shear` (no unused dependency) and `cargo deny`: when code moves or goes, check that each dependency of the crate's Cargo.toml is still named in its sources.

## Lint exactly as CI does (2026-12-22)
The lint job runs over the whole repository, golden generators under rust/ included. Before a pull request: `uv run --group dev ruff check --no-fix . && uv run --group dev ruff format --check .`, and `uv run --group dev basedpyright --warnings` (the last one through the lock).

## Waves and pull requests (owner, 2026-12-13 to 2026-12-26; collected from the plan's history)
- **Order.** The coding of a wave ends before a full CI run. Branches are tested with the quick lane (`/home/mili/.cache/memcli-quick.sh`, usage in its header; common brief rules in `/home/mili/.cache/memcli-wave-common.md`), joined, reviewed, and opened as one pull request.
- **Before the pull request**, run all of `tests/parity` on Linux in the quick lane (20 minutes). In wave 1 the touched files alone missed 24 cases.
- **One review, one fix round, one push, one squash merge.** The main conversation merges a green pull request without asking. It checks `state == MERGED` before it removes a worktree.
- **After a squash merge**, a branch that contains the merged head takes the new base with `git merge -s ours origin/rust/port`, only once `git rev-parse <head>^{tree}` and `origin/rust/port^{tree}` are equal.
- **At each merge** remove its worktree, local branch, builds and test folders, after checking that nothing is uncommitted or unpushed.
- **Briefs**: one outcome each, about 45 turns; they forbid `pkill` and `mem init`, and probes set `HOME` and `MEM_STORE` to a scratch folder. Two implementers at most.
- **Tests**: a case that asserts an old hand-over is converted, or deleted when another one covers the behavior; no other assertion is weakened. No skip of a whole module on Windows: skip single cases, with the reason. Help and parse errors use clap's text with Python's exit codes.
