# memory-cli audit fixes (0.7.0..0.9.0)

Status: in progress · Date: 2026-12-05 · Phase 0, Task 1 of the [Rust port plan](2026-12-05-memory-cli-rust-port.md)

Audit of `79628bb..4333e58` (architecture, tests, security, docs/CI reviews, findings verified against code): the project improved overall (5,242 tests in 32 s vs 4,186 in 45 s; basedpyright 15 → 0 warnings; `search` 751 → 350 ms) but the range added the findings below. Repository: memory-cli, one branch and pull request to `main` per task; no release in this plan (owner releases).

Owner decisions (2026-12-05): measure the parent-store load before choosing `PARENT_BUDGET_SECONDS` (back to 0.25 s with test-only slack if it fits); legacy `--hook` modes stay until the plugin's `cli-min-version` passes 0.9.

Checks for every task: `uv run pytest tests -q -n auto -p no:cacheprovider`, `uv run ruff check`, `uv run ruff format --check`, `uv run basedpyright` — all clean; the task's own new tests fail before its fix where the fix changes behavior.

Waves: Tasks 1, 2 and 5 touch disjoint paths and run in parallel; Task 3 follows Task 1, Task 4 follows Tasks 2 and 3; Task 6 last.

### Task 1: Child processes and their environment
- [ ] `core/mem_child.session_env` returns `executables.harden_env(env)`; `capture/window.run_session` likewise (Windows: an npm `claude.cmd` shim otherwise runs a `node.cmd` planted in the session's work folder).
- [ ] One busy-retrying runner `mem_child.run(args, env, *, cwd=None, stdin=None, timeout=None, note=None)` with timeout and `OSError` handling; `capture/apply.py` and `corroborate/run.py` delegate to it; `write_lock.run_retrying` is called only from `core/mem_child.py` (test).
- [ ] `core/headless.run_raw` kills the whole process tree on timeout (as `runner.run_codex` does), so a `.cmd`-launched session cannot hang the job past its timeout.
- [ ] `core/platform/locks.open_lock` and `runner._copy_private` open without following links (`files.open_nofollow`).
Paths: `core/mem_child.py`, `core/headless.py`, `core/runner.py`, `core/platform/locks.py`, `capture/`, `corroborate/run.py`, their tests.

### Task 2: Package structure and hook modules
- [ ] No package cycle: `HOOK_EVENTS` tuple in `core/protocol.py`, a test that it equals the registry's events, `commands/diagnostics.py` reads it; `commands` no longer imports `hooks`; the import-graph test forbids any two packages importing each other.
- [ ] `launcher.py` imports `hooks.dispatch` only for `mem hook` (non-hook commands stop loading the hook modules).
- [ ] Dead branch removed: `RAW_INPUT` in `hooks/registry.py` and its "stdin is not JSON" path in `hooks/dispatch.py`.
- [ ] One `cwd_of(payload)` shared by `commands/hooks.py` and `hooks/input.py`; option names (`RUNNER`, `AUTO_SETTLE`, `RULES_LAYOUT`, layouts set) defined once in `hooks/options.py`; one deadline helper with one time base for `post_compact` and `session_index`.
- [ ] `session_start` logs only the exception type in `hooks/log.jsonl` (the file promises no text and no path).
- [ ] Stale docstrings fixed: `hooks/__init__.py` (input goes through a temporary file, not a thread), `commands/__init__.py`.
Paths: `hooks/`, `launcher.py`, `core/protocol.py`, `commands/diagnostics.py`, `commands/hooks.py`, `session/`, `tests/architecture/`, `tests/hooks/` (only tests these changes require).

### Task 3: Platform decisions inside the seam
- [ ] `modes.has_mode(path, mode)` (True on Windows) replaces the three `assert WINDOWS or mode == …` in `entry/settle.py`, `entry/auto.py`, `corroborate/cli.py`.
- [ ] `processes.parent_executable()` replaces the `/proc` read in `hooks/find_claude.py`.
- [ ] `executables.on_windows()` removed (one `WINDOWS` flag); `refuse_unsafe_script` moves from `core/headless.py` into `core/platform/executables.py`.
- [ ] Test: importers of `core.platform.system` outside `core/platform/` match an allowlist that may only shrink (`config`, `resources`, `runner`, `commands.common`).
- [ ] ADR 0059 gets a `## Review 2026-12-05` stating which policy branches may stay in callers (Agent-Skills repository).
Paths: `core/platform/`, `core/headless.py`, `entry/`, `corroborate/cli.py`, `hooks/find_claude.py`, `tests/architecture/`, `tests/core/`.

### Task 4: Tests and the parent budget
- [ ] Parent budget: measure loading a realistic parent (about 2,000 records) on Linux; record the number in the commit; choose per the owner decision; one test asserts the product value, one `slow` test loads a realistic parent within it.
- [ ] `tests/hooks/test_find_claude.py`: `CLAUDE_CODE_EXECPATH`, PATH absolute-only resolution, relative entries ignored, Windows `.cmd` branch.
- [ ] Wall-clock asserts in `tests/hooks/test_post_compact.py` and `tests/hooks/test_dispatch.py` replaced by condition checks (`support.wait_until`, events) or CI-scaled bounds; `test_the_limit_is_4_seconds` folded into a behavior test.
- [ ] `tests/core/test_platform_locks.py` hand loop → `support.wait_until`.
- [ ] Repeated `popen_detached` setups in `tests/hooks/test_session_end.py` and the "detached start refused" tests of `test_pre_compact.py` / `test_session_start_sync.py` share one fixture or parametrize.
Paths: `memory_cli/memories/parents.py`, `tests/`.

### Task 5: CI and docs
- [ ] `.github/workflows/release.yml`: `publish-testpypi` also requires `github.ref == 'refs/heads/main'`; header comment matches the `paths:` filter.
- [ ] `scripts/affected.py`: a change reached only through `mem.py` still selects the tests that call `mem` (follow dispatcher edges or always add one `mem`-calling test per engine package); a test of the rule.
- [ ] README full-run list includes `scripts/affected.py`.
Paths: `.github/`, `scripts/`, `README.md`.

### Task 6: Changelog and closing review
- [ ] `## [Unreleased]` lines for the user-visible fixes of Tasks 1–5; the 0.9.0 bullet about hook internals cut to user impact; Security above Fixed order kept consistent.
- [ ] Narrow closing reviews: interfaces between tasks, docs against code.
