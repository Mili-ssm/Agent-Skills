# Test organization audit, 2026-11-28 (read-only; repo unchanged)

> Snapshot of commit `fcc3fb38` (2026-11-28): every `file:line` refers to that commit (`git show fcc3fb38:<path>`), not to the current tree. Scripts and coverage data named "scratch" were not kept.

## Summary
Study table is still true: 8 of 9 rows confirmed, 1 partly (the "20 files launch bin/uv" figure was not re-derived). Biggest organizational gap: no pytest config, no markers, no path-to-test map, and a documented run command only for the full engine suite. A targeted run of one package costs 46 s serial vs 7 s with `-n auto`, and the docs do not say so. Naming is good; layout is half-reorganized.

## 1. Freshness of the study table (commit 80513006; only ADR 0040 changed since)
| Row | Verdict | Evidence |
|---|---|---|
| Configuration: none | still true | No `pytest.ini`, `pyproject.toml`, `tox.ini` or `setup.cfg` anywhere (find, excluding worktrees); only 3 `conftest.py`. Zero `pytest.mark.slow`; marks in use are `parametrize`, `skipif`, `usefixtures` |
| Bare `pytest` clashes on basename | still true | `test_offload_hook.py` exists in `scripts/tests` and engine tests (uniq -d); no `__init__.py` |
| Engine size | still true | `--collect-only`: 3,692 tests (study 3,686), 2,585 test functions, 84 top-level test files, 0 `autospec` |
| Layout: top-level 58% of lines | still true | top-level 26,578 lines vs 18,297 in package folders = 59% |
| Cross-imports between test files | still true | 30 files import `test_*`; `from test_find_new import write_note` x8 (study x8) |
| Doubles | still true | 237 `monkeypatch.setattr` (exact); `_decisions` 26 hits and `_download` 7 (grep, broader than the study's 14 and 7; not re-scoped) |
| Isolation: real uv cache | still true | `conftest.py` `UV_CACHE` reads the real cache and `isolated_env` sets it back |
| Harness test sets the floor | still true (not re-timed) | `test_auto_trial_harness.py` runs `run_trial.py --self-check` in a subprocess, timeout 600 |
| Other suites 275+41 in ~2.5 s | still true | `scripts/tests` 275 in 1.56 s wall 2.0 s; studies 41 in 0.06 s |
| Gate | still true | `scripts/hooks/pre-push` runs `validate.py`, `scripts/tests` only, `claude plugin validate`; no engine, studies or mod suites |
| Not re-measured | n/a | 96 tests >= 1 s, 73 s wall, near-duplicate pairs, `world` x10 (`def world|def run(|def _store` = 51 definitions in total) |

## 2. Thinly covered suites
| Suite | Files / tests / lines | Naming and grouping | Setup | Config and run | Hook or docs |
|---|---|---|---|---|---|
| `scripts/tests` | 7 files, 275 tests, 1,963 lines (test_validate 764, test_port 446) | One file per script under test (`test_validate` ... `test_port`); names state behavior | `conftest.py` (129 lines) builds a `mini_repo`; shared, good | No config; 2 s | `pre-push` runs it; CLAUDE.md and README § Develop document the command |
| `docs/studies/scripts/tests` | 3 files, 41 tests, 394 lines | Named by script (`test_usage_*`); fine | `conftest.py` 6 lines (path only) | No config; 0.4 s | In no hook, no CLAUDE.md or README line |
| `plugins/tool-fold/tests` | 5 `.test.tsx`, 156 tests, 3,737 lines | By feature (`agents`, `fold`, `plan`, `reestimate`, `waiting`); test names state behavior; `plan` 1,334 and `waiting` 1,197 lines | Each file redefines its `ROW`, mount helpers inline; no shared support file | `claude plugin test plugins/tool-fold` (runs every `*.test.ts(x)`, no file filter in `--help`) | Not in `pre-push`; README only points to README § Develop |
| `plugins/plan-progress/tests` | 1 file, 9 tests, 203 lines | `plan.test.tsx` (same basename as tool-fold's; harmless, separate runs) | Inline `PLAN`, `BAND` | Same command | README line 28 documents it; not in `pre-push` |

Counts for the tsx suites come from `^\s*(it|test)(`: 22+9+61+11+53 = 156 and 9, which matches the study's 156 + 9.

## 3. Naming and findability
Sampled 40 engine names (random, fixed seed) plus 12 scripts, 8 studies, 12 tsx. Almost all state behavior and outcome ("secret_is_refused_with_exit_4_and_nothing_written"). Weak ones:
| File:test | Smell | Fix |
|---|---|---|
| `engine/tests/test_core.py` | Name says "core" but the engine has `core/` package and `tests/core/`; this file imports `mem` and `test_check` | Rename after what it covers or move it |
| `test_check_claim` (sampled) | States the unit, not the behavior | Rename to the rule it checks |
| `test_no_flags_prints_body`, `test_xdg_config_home_honoured` | Mild: no subject command named | Optional |
| tsx `formatRemaining and remainingOf`, `parsePlan task list: flat list, ...` | Function names as subject; several behaviors in one test | Split or state the behavior |
| tsx `M1: an overdue check answered sí ...` | Ticket-code prefix | Drop the code |

File names versus engine packages (engine now has `capture commands core corroborate digest entry integrate memories notes research session settle split syntheses synthesize`):
| Finding | Evidence | Severity |
|---|---|---|
| Test folder `tests/hooks/` has no engine package (`engine/hooks` does not exist; code is `commands/hooks.py`, `core/` and `../hooks/*.sh`) | `test_codex_hooks.py`, `test_codex_options.py` | low |
| Tests for `commands/`, `notes/`, `entry/`, `digest/` have no folder; 15 files import `commands`, 11 `notes`, 25 `memories` at top level | `tests/` has no `commands`, `notes` (`tests/notes/` exists but holds no test files), `entry`, `digest` | medium |
| Package tests still at top level next to their folder: `test_settle.py` (`settle/` exists), `test_digest.py` (`digest`), `test_capture_auto.py`, `test_capture_sweep*.py`, `test_mem_capture.py`, `test_capture_exclusion.py` (`capture/` exists), `test_synthesis_*.py` (`syntheses/` exists), `test_curation.py`, `test_fill_auto.py` (`corroborate/`) | ls plus imports | medium |
| `syntheses/` holds 6 `test_split_*` files; code lives in `commands/split*.py`, `notes/split_candidates.py`, `entry/split_auto.py` | listing | low |
| `integrate/` has generic names (`test_run`, `test_plan`, `test_state`, `test_rows`, `test_undo`) | listing | low, findable only by folder |
| Pairs that differ only by a letter or suffix: `test_synthesis_refs` / `test_synthesis_references` / `synthesize/test_synthesize_references` / `test_synth_pipeline_refs`; `test_session_index` / `test_session_index_due` / `test_session_index_golden` | listing | medium: a reader cannot tell which holds a behavior |
| `corroborate/test_corroborate.py` beside `test_corroborate_*`: the plain name holds no stated scope (890 lines) | listing | low |

## 4. Size and cohesion
Largest files: `corroborate/test_corroborate_fill.py` 1,368; `test_curation.py` 1,758; `test_case_log.py` 1,265; `test_mem_capture.py` 1,166; `test_digest.py` 978; `test_plugin_shell.py` 947; tool-fold `plan.test.tsx` 1,334 and `waiting.test.tsx` 1,197. All are under the owner's 2,600 ceiling, so none must split by size. Mixed reasons to change:
| File | Mix | Severity | Fix |
|---|---|---|---|
| `test_curation.py` (1,758) | imports `commands`, `corroborate`, `memories`; is itself imported by `test_settle.py` (`from test_curation import put`) | medium | Move helpers to `support`, then split curation (commands) from corroborate parts |
| `test_mem_capture.py` (1,166) | imported by `test_capture_auto.py`; capture CLI plus helpers | low | Same |
| tool-fold `plan.test.tsx` (1,334, 61 tests) | parser plus rendering plus verdict (`parsePlan`, `parseVerdict`) | low | Split parser from rendering when it grows |
| Tiny files (22 top-level files < 100 lines): `test_auto_split_default` 9, `test_mem_line_ceiling` 13, `test_auto_trial_harness` 20, `test_evals_import` 23 | each tests one thing for a distinct reason (ceiling guard, harness smoke) | low | Keep; the harness one needs `slow`, not merging |
Helpers: `def world|run(|_store` 51 definitions, redefined per file; no `support/` module (only `patching.py`, `codex_fake.py` at top level); 8 cross-test imports of `write_note` alone.

## 5. Run ergonomics
| Question | Today |
|---|---|
| Command for "tests affected by my change" | None. A developer picks a folder by hand. There is no path map, no marker, no `-m "not slow"`, no testmon |
| Measured: `pytest plugins/memory/engine/tests/settle` (51 tests) | 46.5 s serial (slowest 2.5 s, 2.5 s, 1.9 s; the rest is `uv run` startup, also paid by every launch) vs 7.2 s with `-n auto` (xdist + pyyaml). ADR 0040's "under 10 s" criterion passes only with xdist, not documented for a subset |
| A top-level package's tests (`test_settle.py` is not in `settle/`) | A folder run misses them: `pytest settle` skips `test_settle.py` (638 lines), so "my edit's tests" is wrong for about 40% of engine tests (`ls` of top-level vs folders) |
| Scripts / studies | `pytest scripts/tests` 2.0 s; studies 0.4 s; fine |
| Mods | `claude plugin test <dir>` runs every file, 25 s (study); no filter |
| Where documented | Engine full run: `plugins/memory/docs/tests-and-evals.md` and CLAUDE.md memory row; `scripts/tests`: CLAUDE.md and README § Develop; mods: README § Develop. Not documented anywhere: studies suite, subsets, fast tier |
| `pre-push` | `scripts/hooks/pre-push` (validate, `scripts/tests`, `claude plugin validate`) only; engine, studies and mod suites ungated (ADR 0040: the full suite gates the push) |

## 6. Docs of the tests
No tests README or `tests/` section anywhere (find: only fixture READMEs). `plugins/memory/docs/tests-and-evals.md` has one command and the trial isolation, nothing on layout, markers, subsets or "how to add a test". ADR 0040 conventions (strict config, `slow`, mirror layout, `support`) are stated in the ADR and study only and are not yet applied (plan tasks 4 and 5 open); no document tells a test author what to do today.

## Findings, by severity
| # | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| F1 | high | No pytest config, no markers, no `testpaths`: no selection possible, strict not enforced, root `pytest` aborts on a basename clash | no config files; 0 `mark.slow`; `test_offload_hook.py` x2 | Add one `pytest.ini` per suite (`strict = true`, `testpaths`, `-ra`, `markers = slow`); `slow` on `test_auto_trial_harness` and the 96 tests >= 1 s from `--durations` |
| F2 | high | No "affected tests" command and the full gate skips engine, studies and mods | `scripts/hooks/pre-push`; CLAUDE.md § Commands | A small path map script (`engine/<pkg>/` to `tests/<pkg>/` plus named top-level files) and engine plus studies in `pre-push` with `-n auto -m "not slow"` first |
| F3 | high | A subset run is slow and easy to get wrong: serial 46 s vs 7 s with `-n auto`; package folder run misses top-level tests of that package | measured on `settle`; `test_settle.py` top-level | Document `-n auto` for subsets in the tests doc; finish moving package tests into their folders |
| F4 | medium | Layout half-reorganized: 59% of lines at top level; packages `commands`, `notes`, `entry`, `digest` without a folder; cross-imports block moves | counts above | Move cross-imported helpers (`write_note`, `put`, `add`, `here`, `mod`, `rollout`) to `tests/support/`, then move files (plan task 4) |
| F5 | medium | No tests README/section: layout, markers, subsets, adding a test | find | Add `plugins/memory/docs/tests-and-evals.md` section "Tests" plus a root pointer in CLAUDE.md § Commands; one short doc per ADR 0040 table |
| F6 | medium | Near-twin file names hide which file holds what | `test_synthesis_refs`, `_references`, `test_synth_pipeline_refs`, `test_session_index*` | Merge or rename by behavior when moving |
| F7 | medium | tsx suites: no shared support, no gate, no subset run | `claude plugin test` runs every file; not in `pre-push` | Add `plugins/*` tsx suites to `pre-push` (skip if `claude` missing, as today); extract `ROW`/mount helpers only if they repeat |
| F8 | low | `docs/studies/scripts/tests` documented nowhere and ungated | 0.4 s | One line in CLAUDE.md § Commands and `pre-push` |
| F9 | low | `tests/hooks/`, `syntheses/test_split_*`, `test_core.py` mismatch engine package names | listing | Rename with the move |
| F10 | low | tsx names: function-as-subject, `M1:` prefix | sample | Rename opportunistically |
| F11 | low | `plan.test.tsx` basename duplicated across two mods and `test_offload_hook.py` across two suites | find | Config `testpaths` per suite (already F1); no rename needed for tsx |

Product code versus test: all findings are test organization or documentation; no product defect found.
