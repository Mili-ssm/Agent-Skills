# Test reorganization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: done · 2026-11-29 (`feat/test-reorg`, merged to `dev` in #262 on 2026-11-29) · Date: 2026-11-28 · Parent: [test practices plan](2026-11-28-test-practices.md) tasks 4–5 · Pre-mortem 2026-11-28 applied

**Goal:** the repository's test suites follow ADR 0040, 0041 and 0042: hermetic, configured, tiered, selectable by changed path, laid out by source package, with no test-to-test imports, launchers tested in-process, and the audit's functional gaps closed.

**Architecture:** foundations and a pilot on the `settle` package (Tasks 1–7), a stop for the owner's go/no-go with measured figures, then rollout package by package (Tasks 8–23). Every move is a rename that keeps each test; tests are deleted only in Task 23, from a list the owner approves.

**Tech Stack:** Python 3.12+, pytest 9.2 with pytest-xdist, `uv run --with`, Ruff, basedpyright 1.40.2, POSIX sh (`scripts/hooks/pre-push`).

**Spec:** [ADR 0040](../../../adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md), [ADR 0041](../../../adr/0041-engine-tests-have-a-support-package-an-import-rule-and-in-process-launchers.md), [ADR 0042](../../../adr/0042-mem-stops-serving-moved-names-to-tests.md); evidence in the [study](../../../studies/2026-11-28-test-practices.md) and the [audit](../../../studies/2026-11-28-test-audit/) (`functional.md` cases T1–T10, `architecture.md` § 4 target layout and move order, `organization.md`).

## Global Constraints

- Engine suite: `uv run --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/engine/tests -q -n auto` (baseline 2026-11-28: 3,692 collected, 3,686 passed, 6 skipped, 73 s idle).
- Test identity check for any move: `uv run --with pytest --with pyyaml pytest plugins/memory/engine/tests --collect-only -q | grep '::' | sed 's#^.*/##' | sort` gives the same lines before and after (folder stripped), except renames the task lists.
- Every touched Python file passes Ruff and `basedpyright --warnings` with no finding (ADR 0031); the pre-push stage checks every file in the pushed commits, renames included. A file that has basedpyright findings today is touched only after they are fixed in the same task, or waits for Tasks 10–12 (most findings come from `mem.<name>` reads, ADR 0042). List them with `uvx --from basedpyright==1.40.2 --with pyyaml --with pytest basedpyright --warnings --outputjson plugins/memory/engine/tests`.
- Ruff's pre-commit fix reorders imports in some engine test files, so before any `git mv`, run `ruff check --fix` and `ruff format` from the repo root on the files to move and commit that alone; then the move commit holds the renames plus only the path keys that name the moved files (`ALLOWED`, `SLOW_UNTIL_CLEAN`), so every commit stays green. Never run `ruff check` on files outside the task (`ruff.toml` sets `fix = true`).
- No `__init__.py` in test folders (ADR 0034); test basenames stay unique across a suite.
- Never weaken an assertion to make a test pass. A test lowered from a process to an in-process call keeps its assertions on output, exit code and files. Each task report gives removed and added `assert` line counts (`git diff -U0 <range> -- '*test*' | grep -cE '^-\s*assert'`, same with `^\+`); the controller reads every removed assertion.
- No test is deleted before Task 23, except a test of code its own task deletes (Task 12: `test_mem_moved.py` with `_MOVED`). A merge by `parametrize` keeps every case as a parametrize id.
- While working, run only affected tests (from Task 6 on: `python3 scripts/affected_tests.py --run`); run the full engine suite once before each commit.
- `plugins/memory/CHANGELOG.md`: no line for test or launcher refactors (pure refactor rule in `CLAUDE.md`); Task 6 adds one for the developer docs it changes under `plugins/memory/docs/`.
- Tasks 8–23 were split into brief-sized tasks at the pilot gate (2026-11-28).

## Review Focus

1. **Tests act on the real repository**: inside a linked worktree git exports `GIT_DIR` to hooks, so a test that runs raw `git` from `pre-push` writes to the branch being pushed. Task 1 closes it before any other task.
2. **A moved file passes in the full run but fails alone**, because a helper resolved only by collection order. Each move task runs every moved file alone: `for f in <moved>; do pytest -q "$f" || echo FAIL "$f"; done`.
3. **In-process `main(argv)` leaks state between tests**: `os.environ` (`entry/settle._run` pops `SESSION_VARS`; `self_check` writes env), `runners.pin_flag` globals, module caches, cwd. Each launcher task asserts `os.environ` is unchanged after each in-process `main` call and runs its folder once with `uv run --with pytest-randomly` (seed in the report).
4. **Exit codes differ in-process**: `argparse` errors raise `SystemExit(2)`; a lowered test asserts the same code the process returned (`pytest.raises(SystemExit)` with `.code`).
5. **The path map selects nothing for a changed file**: unmapped paths fall back to a whole suite (Task 6 tests it).

---

### Task 1: Hermetic git and session environment for tests

**Files:**
- Modify: `scripts/hooks/pre-push` (after `cd`: unset every `GIT_*` variable; `export TMPDIR="${XDG_CACHE_HOME:-$HOME/.cache}/agent-skills-tmp"` and `mkdir -p` it: /tmp has a quota on this machine)
- Modify: `scripts/tests/conftest.py` and `plugins/memory/engine/tests/conftest.py` (`isolated_env`): delete every `GIT_*` variable for every test; the engine one also deletes every name in `entry.settle.SESSION_VARS`
- Test: `scripts/tests/test_hook.py` or a new `scripts/tests/test_test_isolation.py`; `plugins/memory/engine/tests/test_isolation.py`

**Interfaces:**
- Produces: tests never see `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` or session variables, whatever the caller's environment.

- [x] **Step 1: Failing tests**: `test_git_env_is_dropped` (with `GIT_DIR` set to a sentinel repo before the session, a test that runs `git init`, `commit`, `tag` in `tmp_path` leaves the sentinel repo's refs, tags and reflog unchanged); `test_session_vars_are_dropped` (engine). Run them with `GIT_DIR=<sentinel>/.git` exported; Expected: FAIL.
- [x] **Step 2: Implement** the conftest and pre-push changes; Expected: PASS; both suites green.
- [x] **Step 3: Commit** `test: tests never inherit git or session environment`.

### Task 2: Release gate tests (audit T1–T4)

**Files:**
- Test: `scripts/tests/test_validate.py` (764 lines; add a section, reuse the `mini_repo` fixture in `scripts/tests/conftest.py`)

**Interfaces:**
- Consumes: `validate.latest_tag(name: str, stdout: str) -> tuple[str, str] | None`, `validate.check_tag_manifest(manifest, tag, tag_version, errors) -> None`, `validate.check_release_tag(name, version, errors) -> None`, module global `validate.ROOT` (every test points it at a temp repo).

- [x] **Step 1: Write the tests** from `functional.md` § 5 rows T1–T4 exactly (inputs and expected values given there): `test_latest_tag_picks_highest_semver_of_its_plugin` (parametrize T1), `test_release_tag_decision_table` (parametrize T2 a–e), `test_tag_manifest_mismatch_is_reported` (T3, three cases), `test_release_tag_outside_git_reports_error` (T4).
- [x] **Step 2: Prove they can fail**: replace the body of `check_release_tag`, then of `latest_tag`, with `return None`; run `uv run --with pytest pytest scripts/tests/test_validate.py -q -k "release or tag"`; Expected: the matching tests FAIL. Undo each temporary edit; Expected: `git diff scripts/validate.py` prints nothing.
- [x] **Step 3:** `uv run --with pytest pytest scripts/tests -q` all pass; commit `test(scripts): release gate (latest_tag, check_tag_manifest, check_release_tag)`.

### Task 3: Suite configurations and the test import rule

**Files:**
- Create: `plugins/memory/engine/tests/pytest.ini`, `scripts/tests/pytest.ini`, `docs/studies/scripts/tests/pytest.ini`
- Create: `plugins/memory/engine/tests/architecture/test_tree_imports.py`
- Modify: `plugins/memory/engine/tests/conftest.py` (drop `sys.path.insert`), `pyrightconfig.json` (`extraPaths` += `plugins/memory/engine/tests`), `plugins/memory/engine/tests/synthesize/test_parse_spend.py` (explicit parametrize ids)

**Interfaces:**
- Produces: marker `slow`; `test_tree_imports.ALLOWED: frozenset[tuple[str, str]]` (importer file relative to `tests/`, imported module), which only shrinks.

- [x] **Step 1: Configs.** Each `pytest.ini`: `[pytest]`, `strict = true` (pytest 9.2: strict config, markers, xfail and parametrize ids), `testpaths = .`, `addopts = -ra`, `markers = slow: spawns an interpreter or takes 1 s or more`; the engine one adds `pythonpath = . ..`. `strict` stops collection at `test_nonnegative_finite_spend_is_known` (`1.25` and `"1.25"` share an id): give its cases explicit ids and list that rename in the commit body. Expected: each suite's pass count equals the baseline; `pytest` run inside each suite folder collects only that suite.
- [x] **Step 2: Import rule, red first.** `test_tree_imports.py`: an AST scan of `tests/**/*.py` collecting imports of `test_*` modules and of `conftest`; assert the found set equals `ALLOWED` (a new edge fails; a removed edge fails with "remove it from ALLOWED"). Start with `ALLOWED = frozenset()`; Expected: FAIL listing today's edges (the audit's broader scan counted 78 helper imports; this rule counts only `test_*` and `conftest`, so expect fewer). Paste them in; Expected: PASS.
- [x] **Step 3:** all three suites green; identity check equal up to the listed rename; commit `test: pytest configs and test import rule`.

### Task 4: Engine `support/` package

**Files:**
- Create: `plugins/memory/engine/tests/support/paths.py`, `plugins/memory/engine/tests/support/store.py`
- Modify: `conftest.py` (keeps fixtures `hub_root` and `isolated_env` only), the 11 files that `from conftest import`, the files that compute the engine or plugin root from `__file__` (`grep -lE 'parents\[|parent\.parent' plugins/memory/engine/tests -r`, 33 on 2026-11-28), except those with basedpyright findings (Global Constraints)

**Interfaces:**
- Produces: `support.paths.ENGINE: Path`, `support.paths.PLUGIN: Path`, `support.paths.FIXTURE: Path`; `support.store.usage_log_path() -> Path`.

- [x] **Step 1:** create `support/` and move `FIXTURE`, `usage_log_path` there; repoint the `conftest` importers; shrink `ALLOWED`. Run the touched files alone and the full suite; commit.
- [x] **Step 2:** replace path arithmetic with `support.paths` in the eligible files; list the skipped ones (with findings) in the report for Task 10; full suite; commit `test: engine support package`.

### Task 5: `slow` marks and the fast tier

**Files:** modify (marks only) the engine test modules that launch `run.py --bin`, `bin/*` or shell hooks, and tests measured ≥1.0 s; `test_auto_trial_harness.py` included.

- [x] **Step 1:** `pytest … --durations=0 -q -n auto` once; mark `slow` every test ≥1.0 s and, at module level (`pytestmark = pytest.mark.slow`), every module whose tests mostly launch the engine. Files with basedpyright findings get the mark only if the mark line adds no finding; otherwise list them for Task 10.
- [x] **Step 2:** Expected: `pytest -m "not slow" -n auto` passes and `--durations=5` shows no test ≥1.0 s. Report fast-tier and full wall times (idle machine, load average stated). Commit `test: slow marker on process-level and long tests`.

### Task 6: Affected-tests runner, pre-push gate, test docs

**Files:**
- Create: `scripts/affected_tests.py`; Test: `scripts/tests/test_affected_tests.py`
- Modify: `scripts/hooks/pre-push`, `plugins/memory/docs/tests-and-evals.md`, `plugins/memory/CHANGELOG.md`, `CLAUDE.md` § Commands (one row)

**Interfaces:**
- Produces: `affected_tests.commands(paths: list[str], *, slow: bool = False) -> list[list[str]]` (deduplicated argv lists, stable order); CLI `python3 scripts/affected_tests.py [--base REF] [--slow] [--run] [--only engine|scripts|studies|mods] [PATH ...]`: no paths means `git diff --name-only <base>...HEAD` plus the working tree (default base `origin/dev`); prints one command per line; `--run` runs them and exits non-zero on the first failure.

Rules (first match wins):

| Changed path | Command |
|---|---|
| `plugins/memory/engine/<pkg>/…` with `tests/<pkg>/` present | engine pytest on `tests/<pkg>` |
| `plugins/memory/engine/entry/<x>.py` with `tests/<x>/` present | engine pytest on `tests/<x>` (ADR 0041: by feature) |
| `plugins/memory/engine/tests/<pkg>/…` | engine pytest on that folder |
| any other `plugins/memory/…` (engine root files, `tests/support/`, `conftest.py`, `pytest.ini`, `bin/`, `hooks/`, `skills/`, `evals/`) | whole engine suite |
| `scripts/…`, `shared/…`, `plugins/agent-skills/…`, `user-config/…` | scripts suite |
| `docs/studies/scripts/…` | studies suite |
| `plugins/tool-fold/…`, `plugins/plan-progress/…` | `claude plugin test plugins/<mod>` |

Engine commands add `-n auto` and, unless `--slow`, `-m "not slow"`.

- [x] **Step 1: Failing tests** `test_commands_maps_each_rule` (parametrize one path per table row with its expected argv), `test_unmapped_paths_fall_back_to_whole_suite`, `test_dedupes_and_keeps_order`, `test_slow_flag_drops_marker_filter`; Expected: FAIL (module missing).
- [x] **Step 2: Implement**; Expected: PASS.
- [x] **Step 3: pre-push** runs, after the existing checks: the studies suite; the engine fast tier (`-m "not slow" -n auto`; Task 22 switches the gate to the full suite after the uv cache fix, because the known flakes sit in slow capture tests); `python3 scripts/affected_tests.py --only mods --run`. Keep the skip-if-tool-missing pattern.
- [x] **Step 4: Docs.** `tests-and-evals.md` gains "Running and adding tests": layout (ADR 0041), markers, the affected-tests command, `-n auto` for folder runs, where helpers go, the import rule. `CLAUDE.md` § Commands: one row "While editing: `python3 scripts/affected_tests.py --run`". CHANGELOG `## [Unreleased]`: one developer line. Commit `test: affected-tests runner and pre-push gate`.

### Task 7 (pilot): settle

**Files:**
- Modify: `plugins/memory/engine/entry/settle.py` (`main`; a seam for its `mem` calls if Step 0 needs it)
- Create: `plugins/memory/engine/tests/settle/settle_world.py` (helpers now imported from `test_settle_run`: `on`, `remember`, `seed`, `settle_run`, `status`, `world`)
- Move: `tests/test_settle.py` → `tests/settle/test_settle.py`; its `from test_curation import days_ago, gfolder, put` → `support.store` (and `test_curation.py` imports them from there)
- Modify: `tests/settle/test_settle_run.py`, `tests/settle/test_settle_codex.py`

**Interfaces:**
- Produces: `entry.settle.main(argv: list[str] | None = None) -> int` (`None` reads `sys.argv[1:]`, as `entry/integrate.main`); `support.store.days_ago`, `gfolder`, `put` (signatures unchanged).

- [x] **Step 0: Measure first.** Lower one `run` test to an in-process `main(["run", …])` call and time it. In-process `cmd_run` still launches `bin/mem` through uv for due, pending and apply. If the test still takes ≥1 s, add a seam: settle's `mem` calls take a callable that defaults to the subprocess, and tests pass an in-process dispatcher calling `mem.main(argv)` with captured output. Report the before and after time of that one test before going on.
- [x] **Step 1: Baseline.** Settle folder plus `test_settle.py`: run time serial and `-n auto`; identity lines; `entry/settle.py` line coverage from those tests only (`--with pytest-cov --cov=entry.settle`; audit: 73%).
- [x] **Step 2: Failing tests T5 and T6** (`functional.md` § 5) in `tests/settle/test_settle.py`, through `settle.main([...])` in-process: `test_status_reports_no_run_yet`, `test_status_reports_done_run`, `test_status_marks_stale_running_as_failed`, `test_ack_clears_failure_line`, `test_apply_failure_is_reported`, `test_partial_apply_is_reported`. T6 drives `main(["run", …])` with the `mem` dispatcher replaced by an `autospec` double returning exit 2 or a `failed\tx` line; never call `_apply` directly. Expected: FAIL (`main` takes no arguments).
- [x] **Step 3:** add the `argv` parameter (`parser.parse_args(argv)`); Expected: T5/T6 PASS.
- [x] **Step 4: Lower the process tests** in `test_settle_run.py` and `test_settle_codex.py` to in-process `main(argv)` (fake-claude stays a boundary process); keep one process test per command path and the detached-run tests, marked `slow`. Assertions unchanged.
- [x] **Step 5: Moves (own commits: Ruff first, then renames).** `git mv` `test_settle.py`; create `settle_world.py`; shrink `ALLOWED`. Identity check equal; each moved file alone passes; one randomized run.
- [x] **Step 6: Measure and commit.** Report: settle time serial / `-n auto` before → after; settle fast-tier time; `entry/settle.py` coverage before → after (target ≥ 90%); assert counts; full suite green.

## Pilot gate

Reached 2026-11-28 (commits 31ba9236..ff70b2a1); figures in the ledger and `task-7b-report.md`; owner's go given 2026-11-28.

Pilot figures (settle, 2026-11-28): folder 27.6 → 16.2 s serial, 5.3 → ~4 s with `-n auto`; settle fast tier 115 tests in 1.6 s, 12 of 127 tests still `slow`; `entry/settle.py` coverage 51 → 91% (fast tier) / 99%. Engine: fast tier 2,922 tests in 8.7–22.8 s (load 7–13), full suite 3,733 tests in 69–91 s.

Lessons for Tasks 8–23:
- `main(argv)` alone saves little while the launcher calls `bin/mem` through uv; the lowered tests need `support/launch.inprocess_mem` installed over `synthesize.pipeline.mem`, plus a `slow` test comparing it with the real call.
- Run-folder names (second + pid) collide in-process; the settle `world` fixture pins `settle.time.strftime` for that format.
- A rename changes `ALLOWED` keys, so the move commit carries those keys (Global Constraints amended).
- `slow` covers every interpreter launch, `/bin/sh` fakes included (ADR 0040); 836 of 3,700 tests were marked, so most of the remaining speed-up comes from lowering corroborate and capture.

The controller stops and reports to the owner: Task 5 fast-tier and full times, Task 7 figures, and anything that surprised the pilot. Kill criteria: settle fast tier ≥ 10 s, or lowered `run` tests still ≥ 1 s each → re-plan the launcher approach before Tasks 15–22. Rollout starts only on the owner's go, after the controller splits Tasks 8–17 into brief-sized tasks.

Rollout split at the pilot gate (owner go 2026-11-28). Each task below is one brief; "lower" means the Task 7 recipe: `main(argv)`, in-process `support/launch.inprocess_mem` where the launcher calls `bin/mem`, one real process test per command path and the detached-run tests kept `slow`, env-unchanged assertions, one randomized run. Every move follows Global Constraints (Ruff commit if needed, move commit with renames plus moved path keys, files alone pass, identity equal up to listed renames).

### Task 8: Move the free files

- [x] Done: commits 9ecb74a..74f2c84, reviewed.

Outcome: every top-level test file that is not an importer or imported module in `ALLOWED` and has no Ruff or basedpyright finding moves to its `architecture.md` § 4 folder: `architecture/` (`test_import_graph`, `test_mem_patch_guard`, `test_module_loaders`, `test_mem_line_ceiling`, `test_mem_moved`), `plugin/` (`test_bin_launchers`, `test_hooks_store_env`, `test_offload_hook`, `test_runner_hooks`, `test_compact_log`, `test_install_command`, and the contents of `tests/hooks/`), `evals/` (`test_evals_import`, `test_run_trials_harness`, `test_auto_trial_harness`), and package folders by what each file imports (new `commands/`, `mem/`, `notes/`, `digest/` as needed). Near-twins get behavior names on the move (`test_synthesis_refs`, `test_synthesis_references`, `test_synth_pipeline_refs`, the three `test_session_index*`) when they are free; each rename listed in the commit body. `affected_tests.py` rules keep working (folder rules are checked on disk); `hooks/` moving to `plugin/` needs no rule change. Check: identity equal up to listed renames; each moved file alone passes; full suite green; report the files left at top level and why (bound, findings).

### Task 9: Freeze `_MOVED` and drop unused names (ADR 0042)

- [x] Done: commits 74f2c84..c33b8d3, reviewed.

Outcome: a test in `tests/architecture/` fails if `len(mem._MOVED)` exceeds the count after this task; the names no file uses (grep each over the whole repo: `plugins/`, `scripts/`, `evals/`, docs prose excluded only if it is not code) are deleted from `_MOVED`. Check: full suite green; basedpyright clean on `mem.py`; the removed names listed in the report.

### Task 10: Retarget `mem.<name>` reads, groups `memory` and `curate`

- [x] Done: commits c33b8d3..5205d16, reviewed.

Outcome: no test reads a `_MOVED` name defined in `commands/memory.py` or `commands/curate.py` through `mem.`; they import the defining module or call `mem.main`. Touched files are made fully clean (Ruff and basedpyright), so their `SLOW_UNTIL_CLEAN` entries move into the files, their `conftest` re-export uses move to `support.store`, and they move to `tests/commands/` or their package folder. `_MOVED` shrinks by the retargeted names; the freeze ceiling is lowered. Check per group commit: identity equal; files alone pass; findings zero for the group's files.

### Task 11: Retarget `mem.<name>` reads of `notes.*` names

- [x] Done: commits 4ab1cb5..ae7e33e, reviewed.

Outcome: as Task 10 for the `_MOVED` names defined in `notes.note`, `notes.search`, `notes.check` and `notes.index` (25 names after Task 10; the plan's first grouping by `commands.*` modules did not match the code, ruling 2026-11-28). Readers include `test_find_new`, `test_core`, `test_index_links`, `test_check`, `test_related_mentions`, `test_store`, `test_consolidation`; each touched file made fully clean (its `SLOW_UNTIL_CLEAN` entries into the file, `conftest` re-export uses to `support.store`, its `ALLOWED` edges and ceiling adjusted) and moved by what it tests. `FROZEN_MOVED` and `CEILING` shrink.

### Task 12: Retarget the last names and delete the shim

- [x] Done: commits ae7e33e..d401dce, reviewed.

Outcome: as Task 10 for the names defined in `commands.common`, `commands.hooks`, `commands.read`, `commands.edit` and `memories.matching`; then `_MOVED`, `_MOVED_MODULES`, `mem.__getattr__` and `tests/architecture/test_mem_moved.py` are deleted, the `conftest` re-export of `usage_log_path` is gone, and every file in `SLOW_UNTIL_CLEAN` is either clean with its own marks or listed with the reason it stays.

### Task 13: Shared hub helpers into `support/store.py`

- [x] Done: commits e0d7cc8..36c3972, reviewed.

Outcome: `write_note` (from `test_find_new`), `add` (`test_search_stats`), `edit`/`know` (`test_check`), `pad`/`FIT` (`test_rules_session`), and the helpers imported from `test_show`, `test_session_index`, `test_case_log`, `test_store_git` live in `support/store.py` (or a package-local `<pkg>_world.py` when only one package uses them), unchanged; importers repointed; groups moved to `notes/`, `memories/`, `commands/`, `digest/`. Check: `ALLOWED` and its ceiling shrink by every removed edge; identity equal; files alone pass.

### Task 14: Split `test_curation.py`

- [x] Done: commits 530ea85..f94020d, reviewed.

Outcome: `test_curation.py` (about 1,750 lines; mixes `commands`, `corroborate`, `memories`) split by the package each test exercises, its shared helpers in `support/store.py` or a `<pkg>_world.py`; per-file test counts before and after sum to the same total. Check: identity equal up to the listed file moves; files alone pass.

### Task 15: Corroborate launcher in-process

- [x] Done: commits a77e35b..ea2e02e, reviewed.

Outcome: `entry/corroborate.main(argv)`; `tests/corroborate/test_corroborate_run.py`, `test_corroborate_fill.py`, `test_corroborate_codex.py` lowered (Step 0 measurement first). Where a lowered test duplicates a `decide` unit test (`tests/corroborate/test_corroborate.py`), the pair goes to the Task 23 list; nothing deleted. Check: corroborate folder time serial and `-n auto` before → after; fast-tier count; `entry/corroborate.py` coverage before → after.

### Task 16: Corroborate moves

- [x] Done: commits d81c9f6..bf5204b, reviewed.

Outcome: top-level `test_fill_auto`, `test_reword`, `test_repo_memories` and the corroborate helpers they import (`test_corroborate_digest`, `test_corroborate_fill` edges) live in `tests/corroborate/` with a `corroborate_world.py` for shared helpers; `ALLOWED` shrinks. Check: identity; files alone pass.

### Task 17: Capture gaps T8 and T9

- [x] Done: commits 159a45d..b2cf9f9, reviewed.

Outcome: T8 and T9 (`functional.md` § 5) pass; the clock reaches `capture/state.py` through a parameter or env seam, never `sleep`. Check: red before green; the audit's mutation approach rerun on `capture/state.py` (audit: 19/30 killed), number reported.

### Task 18: Capture launcher in-process

- [x] Done: commits ad01f17..6224a3b, reviewed.

Outcome: `entry/capture.main(argv)`; the capture process tests (top-level `test_mem_capture`, `test_capture_auto`, `test_capture_sweep`, `test_capture_sweep_codex`, `test_capture_exclusion`) lowered where they test rules rather than the process. Check: as Task 15.

### Task 19: Capture chain moves

- [x] Done: commits 762e568..9b00ca3, reviewed.

Outcome: `tests/capture/capture_world.py` holds the chain's shared helpers; the five capture files move bottom-up (one commit each) into `tests/capture/`; `test_plugin_shell` into `tests/plugin/`; `ALLOWED` shrinks by the chain's edges. Check: identity; files alone pass.

### Task 20: Core seams, misfiled tests and `patching.py`

- [x] Done: commits da7d80e..5178c73, reviewed.

Outcome: T7 (`core/file_journal`) and T10 (`core/safe_io`) pass; the `safe_io` sandbox tests move from `tests/synthesize/test_synth_session.py` to `tests/core/test_safe_io.py`; `tests/syntheses/test_split_*` re-homed by what each imports (tests of `commands.split_*` → `tests/commands/`; `test_split_auto.py`, testing `entry/split_auto.py`, goes with them, and `affected_tests.py` gains `entry/split_auto.py` → that folder); job goldens in `tests/core/` move to their job package; `patch_all` callers inject faults at `core.safe_io.replace_file` (or a read-only folder) and assert through files and the journal; `patching.py` deleted with its last caller. Check: `tests/core/test_safe_io.py` alone kills the audit's 31/35 mutants (was 14/35 alone).

### Task 21: One shared claude fake

- [x] Done: commits 6ead6e5..98d4974, reviewed.

Outcome: `support/fakes/claude.py` (plan-based, on `codex_fake.py`'s plan/count/log protocol) and `support/fakes/codex.py` (today's `tests/codex_fake.py`) replace the inline fake-claude scripts and the in-process `run_session`/`_ask` patches where the code path already takes `--claude`; one file group per commit; assertions unchanged.

### Task 22: Remaining launchers, hermetic uv cache, full push gate

- [x] Done: commits de06465..bf573d3, reviewed.

Outcome: `entry/auto.py`, `entry/research.py`, `entry/synthesize.py` take `argv` and are lowered. `UV_CACHE_DIR` points at a per-session temp dir (ADR 0040): measure the full suite with the real cache against a cold per-session cache first; if the cold cache costs more than 20 s or needs network in the fast tier, stop and report the numbers, because any other choice changes ADR 0040's Isolation row and needs the owner. Then pre-push gates on the full engine suite. Check: two full runs from two worktrees at once both pass (`m:intermittent-failures-in-test-capture-auto-test-capture`); `ALLOWED` empty.

### Task 23: Prune with proof (owner-gated)

- [x] Candidate list: the 31 AST near-duplicate pairs (study), the Task 15 duplicate-level pairs, `scripts/tests` validator cases that differ in one field; for each, merge by `parametrize` or delete, with its reason.
- [x] **Stop for the owner:** present the list with per-file counts before and after, name by name; delete only what the owner approves. A doubtful deletion in a high-risk module is decided by a mutation run (`m:when-an-agent-deletes-legacy-code-under-a`).
- [x] Final report: collected counts, fast-tier and full wall time, per-suite times, engine line and branch coverage against the audit's 94.3% / 91.4%; update the study's table and the parent plan.

Outcome 2026-11-29: the owner approved every candidate by name (engine E1–E11, scripts S1–S10); 33 engine and 46 scripts test functions became parametrize ids under their old names; 0 deletions (the only candidate pair is the sole killer of a mutant); collected counts unchanged (engine 3,488, scripts 328). Coverage and timings: [study § After the reorganization](../../../studies/2026-11-28-test-practices.md).

## Decisions

- Owner, 2026-11-28: contract `_MOVED` (ADR 0042); `main(argv)` seam accepted; launcher tests by feature folder; tests before refactor A4 (ADR 0041). Controller: shared helpers as an importable `support/` package (ADR 0040's "support module").
- Task 10 precedes moving the files with basedpyright findings: 226 of their 249 findings come from `mem.<name>` typed as `object`, and a moved file must be clean (ADR 0031).
- Pre-mortem 2026-11-28 (amendments applied): hermetic git first (Task 1); `strict` id collision; Task 2 of the first draft split into Tasks 3–5; settle Step 0 measurement; env-unchanged assertions; fast-tier push gate until the uv cache fix; path-map rows for `bin/`, `hooks/`, `skills/`, `evals/`, `shared/`, `plugins/agent-skills/`; Ruff commit before moves; assert-count check (the plan loop keeps its configured reviewer; the controller reads every removed assertion).
- Kill criteria: a test run creates a tag, commit or reflog entry in the real repository → stop, audit the repository; an identity check loses an unlisted test → revert that commit; a `slow` end-to-end test fails while its in-process twins pass → stop the rollout (ADR 0041 Revisit if); more than two flaky push failures a week, or any `--no-verify` push → move the Task 22 cache fix earlier; a brief hits its turn budget twice → split it.
