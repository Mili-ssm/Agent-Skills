# Functional audit of the test suites (2026-11-28, branch dev, read-only)

> Snapshot of commit `fcc3fb38` (2026-11-28): every `file:line` refers to that commit (`git show fcc3fb38:<path>`), not to the current tree. Scripts and coverage data named "scratch" were not kept.

Labels: **M** measured (command run), **O** observed (read in code), **I** inferred. Management topics (config, tiers, layout,
duplication, doubles, wording) are in `docs/studies/2026-11-28-test-practices.md` and ADR 0040 and are not repeated.
Repo `git status --short` is empty before and after; all mutation work ran on copies under a scratch copy.

## Summary

| # | Finding | Severity | Evidence |
|---|---|---|---|
| 1 | Release gate in `scripts/validate.py` (`latest_tag`, `check_tag_manifest`, `check_release_tag`, lines 782-828) has no test: 14 of 14 sampled mutants in it survive, including "never compare version with tag" and "never flag changes since tag" | high | M (mutation), O |
| 2 | `mem-settle status` and the failure branches of `_apply` / `_finish` in `entry/settle.py` are untested (73% line coverage, lines 275-321, 461-503 missing, with subprocess coverage enabled) | medium | M |
| 3 | `FileJournal.rollback` (the interrupted-write recovery) rejects corrupt journals, but no test proves it: 7 of 40 sampled mutants survive, all in validation (`file_journal.py:118,127,138-140`, ctor 35/37, publish 97) | medium | M |
| 4 | Capture opt-out registry: a registry with non-string items, or the wrapping `ExclusionRegistryError`, is never asserted (`capture/state.py:56,67` survive); only `"{bad"` is tested and only through the outcome | medium | M, O |
| 5 | Sandbox stdin allowance `body_file_allowed("-")` and the log creation mode `0o644` (`safe_io.py:76,116`) are unpinned | low | M |
| 6 | Capture sweep timing constants (`SWEEP_IDLE_SECONDS`, `SWEEP_MAX_AGE_DAYS`, `KEEP_RUN_DAYS`, `PRE_COMPACT_DELAY_SECONDS`) and the UTC-day rollover (`_utc_day`) survive mutation: the daily cap is tested within one day only | low-medium | M |
| 7 | `port.py` write mode and `main` (`1568-1594`) and the `--report` table (`1468-1538`) are uncovered; only `check` is tested | low-medium | M |
| 8 | Assertion quality is mostly good: no assertion-free test in 2,585 engine functions, over-mocking in 4 tests only | positive | M (AST scan) |
| 9 | Suite stable: 3,686 passed, 6 skipped, 0 failures, no flake seen in the one full run | info | M |

Figures: engine **line 94.3%** (1,120 of 19,707 statements missed), **branch-point coverage 91.4%** (509 partial of 5,938 branches; coverage.py `BrPart` counts partially covered branch points, not missing arcs), combined 93%. `scripts/`: **line 92.9%** (189 of 2,652 missed), branch 88.5% (73 partial of 634), combined 91%.
Mutation (hand-made AST runner, 5 modules): safe_io 31/35 (89%), memories/journal 16/20 (80%, all 4 survivors equivalent or cosmetic), file_journal 33/40 (83%), capture/state 19/30 (63%), validate.py release/version block 17/36 (47%).

## 1. Risk map

Impact: high = data loss/corruption, writes outside the store, release integrity. Likelihood from churn (git log since 2026-10-01: `mem.py` 184 touching commits, `entry/integrate.py` 19, `core/runner.py` 9) and complexity. Risk per qa-principles rule.

| # | Behavior | Impact | Likelihood | Risk | Tests that cover it | Gap |
|---|---|---|---|---|---|---|
| R1 | Release gate: tag/manifest/version agree, changed plugin forces bump (`validate.py:782-828`) | high (a wrong release reaches every user: ADR 0027) | medium (validated by hand each release) | high | none for `latest_tag`, `check_tag_manifest`, `check_release_tag`; `test_validate.py::test_version_key_orders_versions`, `test_version_without_changelog_entry`, `test_version_not_semver`, `test_changelog_missing`, `test_marketplace_entry_carries_version` cover the rest of `check_versions` | all three release functions |
| R2 | Atomic write, no symlink follow (`core/safe_io.py`) | high (clone with planted symlink overwrites files) | low | medium | `core/test_safe_io.py` (352 lines), `synthesize/test_synth_session.py` for sandbox | 31/35 killed; mode of new log, stdin under sandbox |
| R3 | Write-ahead rollback journal for split/import/synthesis integrate (`core/file_journal.py`) | high (corruption of notes on interrupted write) | medium | high | `core/test_file_journal.py` (5 tests), `syntheses/test_split_transaction.py::test_partial_rollback_is_retryable`, `::test_io_failure_rolls_back_and_reports_failed_rollback`, `test_import_recovery.py` | corrupt-journal rejection, ctor validation (7 survivors) |
| R4 | Curation undo log (`memories/journal.py`: `log_before`, `last_log_entry`, `restore`) | high | low | medium | `test_curate_apply.py`, `test_memory_edit.py`, `test_case_log.py`, `integrate/test_undo.py` | none material (4 survivors, all equivalent: `ensure_ascii`, loop bound) |
| R5 | `mem curate apply` / settle apply on real records (`commands/curate.py` 96%, `settle/verdicts.py` 95%, `entry/settle.py` 73%) | high | medium | high | `test_curate_apply.py`, `test_curation.py`, `settle/test_settle_run.py`, `test_settle.py` | settle `status`, apply failure, `_finish` (lines 275-321, 461-503) |
| R6 | Capture hooks: session-end/pre-compact start capture, offsets, retries, caps (`entry/capture.py` 96%, `capture/state.py`) | high (silent loss of lessons or privacy leak) | high (most-changed hook area) | high | `test_capture_auto.py`, `test_capture_sweep.py`, `test_capture_exclusion.py`, `tests/capture/*`, `test_plugin_shell.py` | exclusion registry malformed items, UTC rollover, sweep age/idle boundaries |
| R7 | Hooks that write to the store (`commands/hooks.py` 87%, `entry/auto.py` 75%) | high | medium | high | `test_plugin_shell.py`, `hooks/test_codex_hooks.py`, `test_hooks_store_env.py`, `test_auto_curation.py` | `entry/auto.py` 84 lines missed (see §2); `commands/hooks.py` 47 missed |
| R8 | Store git commit/rollback of the store (`core/store_git.py` 97%) | high | low | medium | `test_store_git.py` | none measured |
| R9 | Memory write path and records (`memories/write.py` 98%, `records.py` 100%, `commands/memory.py` 92%, `edit.py` 92%) | high | medium | high | `memories/test_records.py`, `test_memory_edit.py`, `test_remember.py`, golden `test_mem_cli_golden.py` | `commands/memory.py` 125 partial/missed points, largest absolute gap (not sampled) |
| R10 | Synthesis edit/split/integrate (`syntheses/edit.py` 87%, `synthesize/topics.py` 81%, `synthesize/pipeline.py` 88%) | high | medium | high | `tests/syntheses/*`, `tests/synthesize/*`, `integrate/*` | topics.py 39 lines, edit.py 28 partial branches (not sampled) |
| R11 | `port.py` generation (writes `ports/**`) | medium (generated copies drift; `--check` catches) | medium | medium | `test_port.py` (23 tests: transforms, `check`, memory roles) | write mode and `main` untested; the CI-less `--check` is the net |
| R12 | `validate.py` rule checks (frontmatter, agents, README catalog) | medium | medium | medium | `test_validate.py` (86 tests, mini_repo) | `main` (962-996) untested; `check_memory_offload` (597-610) untested |
| R13 | Corroborate/research pipelines that call models (`corroborate/cli.py` 71%, `research/pipeline.py` 93%) | medium | medium | medium | `corroborate/*`, `research/*` | `corroborate/cli.py` 52 lines missed |
| R14 | UI mods rendering (tool-fold, plan-progress) | low (cosmetic) | medium | low | `plugins/tool-fold/tests/*.test.tsx` 156 tests, `plan-progress/tests/plan.test.tsx` 9 | assertions via `agents-debug` text and pure helpers, not real terminal; not measured |

## 2. Measured coverage

Commands (all from the repo root, results in scratch `cov`, scratch `cov2`):

| Suite | Command | Summary line |
|---|---|---|
| Engine | `COVERAGE_PROCESS_START=scratch cov/.coveragerc uv run --with pytest --with pyyaml --with pytest-xdist --with pytest-cov pytest plugins/memory/engine/tests -q -n 4 --cov=plugins/memory/engine --cov-branch` | `3686 passed, 6 skipped in 227.52s`; TOTAL 19707 stmts, 1120 miss, 5938 branches, 509 partial, 93% |
| Scripts | `cd scripts && uv run --with pytest --with pytest-cov pytest tests -q --cov=. --cov-branch` | `275 passed in 1.39s`; TOTAL 2652 stmts, 189 miss, 634 branches, 73 partial, 91% |
| Mods | `claude plugin test plugins/tool-fold` / `plan-progress` | `156 pass 0 fail` in 18.9 s / `9 pass 0 fail` in 0.18 s (no coverage tool) |
| Studies | not run (22 tests in `docs/studies/scripts/tests`, outside the question) | n/a |

Subprocess handling (M): many engine tests launch `sys.executable run.py --bin mem-*` or `bin/*`. A probe with a `sitecustomize.py` (`import coverage; coverage.process_startup()`) on `PYTHONPATH` and `COVERAGE_PROCESS_START` produced data files from the launched `run.py` (probe: 2 data files from one `mem-settle --help`), so python subprocesses can be measured. I reran the settle tests that way (`98 passed`): `entry/settle.py` stayed at **73%** with the same 83 missed lines, so those lines are truly uncovered, not under-counted. Code run only through `bin/mem*` shell launchers (`uv run --script`) is not measured by either run (I).
Limit: the engine figure above comes from pytest-cov with its own subprocess support; I did not isolate how much it counted (I). Per-file data was lost when I combined the data files, so the table is parsed from the run's terminal report.

Least covered, weighted by risk (missed lines + partial branch points, `st` statements):

| Module | st | Line % | Missed + partial | Risk weight | Why it matters |
|---|---|---|---|---|---|
| `entry/settle.py` | 342 | 73% | 83 + 17 | high (writes verdicts, R5) | status/ack CLI, apply failure, self-check, `_finish` |
| `entry/auto.py` | 359 | 75% | 84 + 13 | high (background curation writes, R7) | not read in detail (I: same shape as settle: status/ack, failure paths) |
| `commands/memory.py` | 1190 | 92% | 90 + 35 | high (core memory commands, R9) | largest absolute gap |
| `commands/hooks.py` | 376 | 87% | 47 + 4 | high (hooks, R7) | hook commands |
| `syntheses/edit.py` | 335 | 87% | 30 + 28 | high (R10) | many partial branches |
| `corroborate/cli.py` | 156 | 71% | 52 + 5 | medium (R13) | CLI wrappers |
| `synthesize/topics.py` | 255 | 81% | 39 + 13 | medium (R10) | |
| `core/file_journal.py` | 111 | 86% | 11 + 11 | high (R3) | rollback validation |
| `scripts/validate.py` | 570 | 82% | 99 + 25 | high for 784-828 (R1) | release gate, `main` |
| `scripts/port.py` | 782 | 89% | 72 + 43 | medium (R11) | `main`, report |

Well covered high-risk modules: `memories/journal.py` 100%, `memories/write.py` 98%, `core/safe_io.py` 98%, `core/store_git.py` 97%, `capture/state.py` 95%, `entry/capture.py` 96%, `commands/curate.py` 96%.
Note: `validate.py` 82% is concentrated in exactly the release gate (R1): 784-792, 797-803, 810-828.

## 3. Mutation sample

Tool: hand-made AST runner scratch `mutate.py` (mutmut not used: the engine imports by `sys.path` and a copy was simpler). Operators: comparison flip, `and`/`or` swap, drop `not`, constant +/-1 or bool flip, return -> None, raise -> pass, continue -> pass, `+`/`-` swap. Random sample per module, run on a copy of `plugins/memory` (or `git archive HEAD` for `scripts`) with only that module's tests, `-x`. Total wall time about 25 min (the mutants of different modules ran in parallel).

| Module (tests used) | Killed/total | Surviving mutants and what each reveals |
|---|---|---|
| `core/safe_io.py` (test_safe_io, test_jobs, test_synth_session, test_headless_golden) | 31/35 = 89% (14/35 with the module's own tests only: the sandbox tests live in `synthesize/test_synth_session.py`, an organization smell) | `:28` `os.umask(0)` equivalent; `:76` mode `0o644` of a created append log not asserted; `:116` `return True` for stdin `-` under sandbox: a sandboxed run reading the body from stdin is not pinned (a regression would block `mem-synthesize` sessions) |
| `memories/journal.py` (memory_edit, case_log, curate_apply, curation, note_edit, memories/, integrate undo) | 16/20 = 80% | `:34,:92` `ensure_ascii=True` gives an equal log after round trip: equivalent; `:75` two `1`-constants: loop start `len-2` and stop `-2` are equivalent because the log text ends in `\n` and index -1 is `''`. No missing assertion |
| `core/file_journal.py` (file_journal, split_transaction, import_recovery) | 33/40 = 83% (95 sites) | `:35` bad journal directory name not refused by a test; `:37` bad version; `:97` non-bytes original; `:118` journal JSON not a dict; `:127` entry without `path`; `:138`/`:140` `after` with wrong length. All are the "corrupt or hostile journal" paths: rollback of a damaged journal could proceed on garbage |
| `capture/state.py` (tests/capture, capture_auto, capture_sweep, capture_exclusion, compact_log) | 19/30 = 63% (63 sites) | `:22,24,25,26` timing constants unpinned (idle 6 h, max age 7 d, keep days 14, pre-compact delay 300 s): a sweep could start on a session still open or on year-old transcripts; `:56` non-string items in `excluded.json` accepted; `:67` wrapping `ExclusionRegistryError` not asserted; `:135` `_utc_day` -> None: no day-rollover test; `:92` two survivors equivalent (`>= 0` with 0); `:182` `>`/`>=` boundary of prune age (low) |
| `scripts/validate.py` lines 776-915 (all of `scripts/tests`) | 17/36 = 47% | 19 survivors; the 14 in `latest_tag` (787-792), `check_tag_manifest` (799-802) and `check_release_tag` (811-827) show no test calls them; also `:845` state-table file existence, `:863/:868` catalog `continue`, `:909` bad catalog JSON |

## 4. Assertion quality

Sample: AST scan of all 2,585 engine test functions plus 175 in `scripts/tests`: 0 functions without any `assert`/`raises`/assert-helper (engine, scripts); heuristic "only exit code / only exists / only is-not-None" flagged 64 engine functions; I read **16** of them and the remaining 48 are same-shaped compound assertions (`returncode == 0 and not stdout` etc.). Over-mocking scan (>=3 `monkeypatch.setattr` or `patch_all` per test): 4 tests. Findings (O):

| File::test | Smell | Would pass with a broken implementation? | Fix |
|---|---|---|---|
| `tests/test_capture_exclusion.py:40` (corrupt `excluded.json` = `"{bad"`) | asserts the outcome only (no capture), not the error type or message | passes if `exclusions()` leaked `TypeError` instead of `ExclusionRegistryError` (mutant `capture/state.py:67` survived) | assert the refusal line / exception type; add the non-string-items case |
| `tests/core/test_file_journal.py` (5 tests) | only happy path plus diverged files | passes with all journal-schema validation removed (7 survivors) | parametrized corrupt-journal cases |
| `tests/test_plugin_shell.py:45` `test_mem_searches_the_configured_store`, `:58` `test_mem_store_path_with_spaces`, `:464` | `returncode == 0 and "attention" in stdout.lower()` | passes if search returns any hit containing the word, not the configured store's hit | assert the exact handle/path of the expected record |
| `tests/settle/test_settle_run.py:224` `test_dry_run_starts_and_changes_nothing`, `tests/corroborate/test_corroborate_run.py:349` `test_lock_held_skips` | "did nothing" via `not exists()` and call counter 0 | passes if the feature is simply broken and never starts (negative tests without a positive twin in the same test) | have a positive twin; they exist in sibling tests (I), so low |
| `tests/test_capture_auto.py:387,392,568,582` (`test_bad_input_is_quiet`, ...) | `returncode == 0 and not stdout and not cdir.exists()` | passes if the hook exits early for every input; the bad-input branch is not distinguished from the success branch | low; paired with positive capture tests in the same file |
| `tests/test_evals_import.py:15`, `tests/test_import_graph.py:53,61` | import-only smoke | passes with any code that imports | acceptable as smoke, note only |
| `tests/syntheses/test_split_auto.py:416` `test_failed_recover_is_a_visible_failure` | patches `split_auto.sp.mem` with a `spy` returning canned CompletedProcess; asserts `fake.argvs == [] and result.failures and intent.exists()` | the real recover command never runs; correct as a unit of `split_auto` but nothing proves `mem` recover fails the same way | one real-store test of the recover failure (medium-low) |
| `tests/research/test_research_checks.py:861` `test_apply_runs_without_a_shell` | patches `subprocess.run` and asserts the args list; good for injection (the `evil` payload) | no | none (good test) |
Positive: golden tests (`test_mem_cli_golden.py`, `test_session_index_golden.py`) pin exact output; boundary fakes (`fake-claude`, `codex_fake.py`) run real code; hooks tests run real shell scripts with stubbed git (`test_session_end_hook_exits_0_when_git_hangs`).
Mods (O): `tool-fold` 156 tests (about 1,100 `expect` lines) reach the code through `$.command.run({command:'agents-debug'})` text and pure helpers (`foldLabel`, `groupCounts`); 4+7 `toBeTruthy/toBeDefined`-style assertions only. Rendering in a real terminal is unverified (I). 1,850-line `hooks/agents.tsx` has 22 tests in `agents.test.tsx` plus parts of `waiting.test.tsx`.

## 5. Missing tests (ready to implement, top 10 by risk)

| ID | Area | Technique | Input / precondition | Expected | Size |
|---|---|---|---|---|---|
| T1 | `validate.latest_tag` | BVA / ordering | stdout `"memory-v1.2.0 memory-v1.10.0 memory-v1.10.0-rc1 agent-skills-v9.0.0 junk"`, name `memory` | `("memory-v1.10.0","1.10.0")`; name `agent-skills` -> only its tag; empty -> `None`; no match -> `None` | small |
| T2 | `validate.check_release_tag` | decision table | temp git repo with tag `p-v1.0.0` and `plugins/p/.claude-plugin/plugin.json` at 1.0.0 (reuse `mini_repo` + `git tag`); (a) no change, same version; (b) edit a file under `plugins/p`, same version; (c) manifest 0.9.0; (d) manifest 1.1.0 with changes; (e) no tags | (a) no error; (b) error containing "bump it"; (c) "below the latest tag"; (d) no error; (e) no error | small |
| T3 | `validate.check_tag_manifest` | error guessing | tag whose committed `plugin.json` says 2.0.0 while the tag is `p-v1.0.0`; tag with unparsable JSON; tag with no manifest | one error each, message names tag and `None`/found version | small |
| T4 | `validate.check_release_tag` | failure mode | `ROOT` pointed to a folder that is not a git repo (monkeypatch `validate.ROOT`) | one error "cannot list git tags", no exception | small |
| T5 | `entry/settle.cmd_status` and `cmd_ack` | state transition | no status file; status `done` with cost, pairs and summary; status `running` started more than `STALE_RUNNING_SECONDS` ago; then `ack` | prints "no settling run yet"; "last run ... state done ... applied:"; "failed (a run that did not finish)" and "unacknowledged failure: yes"; after `ack` the stale `running` becomes `failed` and the failure line is gone | small |
| T6 | `entry/settle._apply` | error guessing | stub `sp.mem` returning exit 2 for `settle apply`; second case stdout with a line `failed\tx` | `job.out.failures` has the `mem settle apply` problem; second case: "a settling was only partly done: see the log" and summary counts exclude nothing | small |
| T7 | `core/file_journal.FileJournal.rollback` | equivalence classes, parametrized | journal files: JSON list; `{"version":2,"entries":[{}]}` (no path); entry with `after` of 63 hex chars; entry with `original` not base64; wrong version; plus ctor with relative root, `".."` root, directory `"a/b"`, version 3 | each raises `ValueError` or `TypeError` with the "invalid ... journal/entry/digest" text and no file in the root changes (compare tree before/after) | small |
| T8 | `capture/state.exclusions` | error guessing | `excluded.json` = `{"transcripts":[1]}`, `[]`, `{"transcripts":"x"}`, unreadable (chmod 000 or a directory) | `ExclusionRegistryError` for each (fail closed) and `entry/capture` main does not start a capture session | small |
| T9 | `capture/state.sweeps_today` / `note_sweep` and sweep eligibility | BVA with injected clock | `now` at 23:59:59 UTC and 00:00:00 next day; cap `SWEEP_MAX_PER_DAY` reached; transcript idle `SWEEP_IDLE_SECONDS-1` vs `+1`; age `SWEEP_MAX_AGE_DAYS` vs `+1` day | count resets at midnight; recent file not swept; older than max age not swept; the exact boundary behavior documented by the test | small |
| T10 | `core/safe_io.body_file_allowed` and `append_text` | boundary | `MEM_SANDBOX=1`, source `-`; a file in cwd; a file outside roots; `append_text` on a new file | `True`; `True`; `False`; created mode equals `0o644 & ~umask`, symlink target refused | small |
(Beyond ten, not listed: `port.py` write mode end-to-end into a temp tree, `validate.main` exit code, `check_memory_offload`, `corroborate/cli.py` wrappers, `entry/auto.py` status/ack, `commands/memory.py` and `syntheses/edit.py` partial branches: 6 more cases.)

## Other notes
- Engine suite ran once under `-n 4` with coverage (227 s) while the machine was busy: no failure, so the known flakes (`test_capture_auto`, `test_capture_sweep`, `test_compact_log`) did not occur; they passed 173/173 in a separate run of those files (8.4 s with `-n 4`, 30 s without).
- Test placement smell found by mutation: `safe_io.sandbox_refusal` is tested in `tests/synthesize/test_synth_session.py`, not in `tests/core/test_safe_io.py`; a selective run of the module's tests misses 21 of 35 kills.
- Mutation operators produce equivalent mutants (counted as survived above); I judged each survivor by reading it.
- Worth remembering (for the owner, I did not run `mem remember`): the release gate has no test and mutation shows it, one afternoon of tests (T1-T4) closes it.
