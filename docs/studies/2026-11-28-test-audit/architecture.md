# Architecture audit of the test code (2026-11-28)

> Snapshot of commit `fcc3fb38` (2026-11-28): every `file:line` refers to that commit (`git show fcc3fb38:<path>`), not to the current tree. Scripts and coverage data named "scratch" were not kept.

Scope: `plugins/memory/engine/tests` against `plugins/memory/engine/`; briefly `scripts/tests`, `plugins/tool-fold/tests`, `plugins/plan-progress/tests`. Read-only. Feeds task 4 of `docs/superpowers/plans/done/2026-11-28-test-practices.md`.
Management facts (config, tiers, 73 s wall, 237 `monkeypatch.setattr`, 31 near-duplicate pairs, uv cache) are cited from the study `docs/studies/2026-11-28-test-practices.md` § "This repository against the practice" and not re-measured.
Method: AST scans (scripts in this folder: `scan.py`, `agg.py`, `levels.py`, `levels2.py`, `mapping.py`), grep, `git log`, one `pytest --collect-only -q`. Labels: **E** = evidenced (file:line or command output), **I** = inferred.

## Summary

The engine's *production* architecture is well guarded (a strong import-graph test), and tests mostly couple through public names (2.4% private references). The *test* architecture is the weak part: the largest and hottest package (`commands/`) has no test folder and is reached through `mem`'s 155-name compatibility shim; 38 of 84 top-level test files are bound by test-to-test imports that block every move into `tests/<pkg>/`; and launchers without an `argv` seam push corroborate, settle and capture tests up to subprocess level (400 test functions launch the engine). Top recommendation: add a pytest `pythonpath` + `support/` package and a frozen test-tree import rule first, then move files in the order below; in parallel give `entry/*.main` an `argv` parameter so launch tests can drop to in-process.

## Context and quality attributes

- Purpose: keep the memory engine's suite cheap to change and runnable per package (ADR 0040), mirroring the feature-package layout (ADR 0034). One owner, agents write most code (CLAUDE.md).
- Constraints: engine is not installed; `conftest.py` inserts `engine/` on `sys.path` (`tests/conftest.py:9`); test folders have no `__init__.py` (ADR 0034, pytest prepend import mode); `mem.py` keeps `_MOVED` by decision (ADR 0028).
- Ranked quality attributes (**assumed**, ADR 0040 implies the order): 1 modifiability (moving or refactoring code and tests cheaply), 2 testability incl. selective, fast runs, 3 analysability (find the tests of a module), 4 reliability of the suite (no order or sys.path dependence).

## Map (test architecture, component level)

```mermaid
flowchart LR
  subgraph tests[engine/tests]
    CF[conftest.py<br/>env isolation, hub_root]:::hub
    PA[patching.py<br/>patch_all]
    CX[codex_fake.py]
    TOP[84 top-level test_*.py<br/>66% of collected tests]
    PKG[12 package folders<br/>34% of collected tests]
    ARCH[test_import_graph<br/>test_mem_patch_guard]
  end
  TOP -- "mem.main([...]) 562 calls" --> MEM[mem.py + _MOVED shim<br/>155 names]
  TOP -- "subprocess run.py --bin / bin/*" --> ENTRY[entry/*.main()<br/>no argv]
  PKG -- module attrs --> FEAT[feature packages]
  TOP -- "memories.records facade 842 refs" --> MEMS[memories]
  MEM --> CMD[commands/ 10.8k lines<br/>no tests/commands/]
  ARCH -. guards .-> FEAT
  ARCH -. "excludes tests/ (line 21)" .-> tests
  classDef hub fill:#eee
```

## 1 Coupling map (E: `scan.py` + `agg.py` over 149 test-tree files)

Package `__init__.py` files are docstrings only (ADR 0034), so no package exposes an API object; the public entries are the CLI (`mem.main`, `bin/*`) and the `memories.records` facade.

| Path of a test→engine reference | Count | Share |
|---|---|---|
| CLI entry `mem.main([...])` in-process | 562 | 15.6% |
| `memories.records` facade (72 distinct names, 1 private) | 842 | 23.4% |
| Other public names of internal modules (`notes.check.check`, `commands.split_transaction.apply_split`, `mem.check` …) | 2,108 | 58.6% |
| Private (`_name`) names, 42 distinct | 85 | 2.4% |
| **Total attribute/from-import references** | **3,597** | |
| Plus test functions that launch the engine as a process (`run.py --bin`, `bin/*`) | 400 functions | 15% of 2,585 |

Monkeypatch targets (231 parsed; the study counts 237 by grep): 100 stdlib bindings seen from engine modules (`subprocess.run`/`sp.run`, `socket.getaddrinfo`, `sys.stdin`/`argv`, `shutil.which`), 72 public engine collaborators (`core.safe_io.replace_file` ×18, `corroborate.run.run_session`, `Applier.mem`), 24 tuning constants (`LOCK_WAIT`, `MAX_*`), 22 private functions, 13 on modules loaded by path.

Per package (refs = references excluding sub-module imports; names = distinct `(module, name)` pairs tests pin):

| Package | Test files importing | Refs | Private | % private | Modules touched | Names pinned | Patches (private) |
|---|---|---|---|---|---|---|---|
| memories | 38 | 988 | 1 | 0.1 | 3 | 89 | 6 (0) |
| mem (root) | 78 | 853 | 21 | 2.5 | 1 | 51 | 0 |
| core | 31 | 287 | 3 | 1.0 | 9 | 61 | 22 (1) |
| syntheses | 17 | 231 | 0 | 0 | 5 | 37 | 0 |
| capture | 8 | 219 | 1 | 0.5 | 3 | 38 | 4 (1) |
| corroborate | 15 | 217 | 5 | 2.3 | 7 | 56 | 17 (3) |
| **commands** | 18 (+54 via `mem.main`) | 188 | **45** | **23.9** | 13 | 57 | **21 (11)** |
| digest | 2 | 119 | 0 | 0 | 1 | 17 | 1 |
| research | 8 | 114 | 6 | 5.3 | 2 | 44 | 4 (1) |
| entry | 12 | 85 | 1 | 1.2 | 6 | 24 | 5 (1) |
| notes | 12 | 77 | 1 | 1.3 | 6 | 19 | 6 (1) |
| settle / session / synthesize / integrate | 8 / 4 / 14 / 10 | 56 / 56 / 54 / 53 | ≤1 | ≤1.8 | 2–5 | 8–28 | 0–10 |

Top private names: `commands.curate._decisions` ×14, `commands.sources._download` ×7, `commands.curate._write_marks` ×4, `mem._INDEX_LIMIT` ×4, `mem._MOVED` ×4, `corroborate.run._ask` ×3, `research.checks._public` ×3, `core.store_git._lock` ×3.

`mem` as a de-facto test facade (E): tests read 51 distinct `mem.<name>` attributes besides `main` (`mem.check` ×83, `new_note` ×20, `apply_index` ×19, `session_index` ×17 …). `mem.py:54-110` keeps `_MOVED`, 155 names (86 private) resolved by `mem.__getattr__` (`mem.py:233`). ADR 0028 records it as "a name → defining module map for names tests read as `mem.X`" and its growth 101 → 155. Measured use: 41 names read by tests, 1 by engine code (`mem.data_dir`, in a docstring of `digest/lessons.py:4`), 0 by evals; **114 used nowhere, 40 only by tests**. `test_mem_moved.py` then tests the shim itself.

**Hardest to refactor because tests pin internals:** (1) `commands` + the `mem` namespace: 24% private references, 11 private patches, and every name move must also update `_MOVED`; `commands.curate` and `commands.sources` worst. (2) `corroborate`: 56 names over 7 modules, `Applier.mem` and `run._ask` patched (`tests/corroborate/test_corroborate_cli.py:193`, `test_corroborate_fill.py:1144`). (3) `core`: 61 names over 9 modules, 22 patches, but a stable base layer (I: lower churn risk). `memories` is the counter-example: 988 references through one facade with 1 private: the facade works as a stable test entry.

## 2 Test-to-test dependencies (E: import scan; 78 helper imports)

```
conftest (as a module) <- 11 files (usage_log_path, FIXTURE)          patching <- 5 files     codex_fake <- 2 (cross-folder)
test_find_new.write_note <- fetch_sources, related_mentions, requirements, resolve, search_stats, show, size_topic..., usage_log
test_search_stats.add <- paging, resolve, search_links         test_show <- usage_log         test_check <- core, index_links
test_curation <- curate_apply, settle                          test_session_index <- codex_host
test_rules_session <- case_log, digest, reword, rules          test_case_log <- reword
capture chain (depth 5): capture_exclusion -> capture_sweep_codex -> capture_sweep -> capture_auto -> mem_capture
                         plugin_shell -> capture_auto, mem_capture, store_git
corroborate/* -> corroborate_world (6);  corroborate_codex -> test_corroborate_digest, test_corroborate_fill, codex_fake
integrate/* -> integrate_world (5) -> integrate_store (4)
settle_codex -> test_settle_run, codex_fake;  syntheses/split_auto, split_command -> test_split_plan
synthesize/backfill -> test_synth_pipeline_refs;  synthesize_references -> test_backfill, test_synth_pipeline_refs
```

- Cycles: none (Tarjan SCC). Max chain depth 5 (`test_capture_exclusion.py`). 19 `test_*` modules double as helper modules.
- Move blockers among the 84 top-level files: **31 free** (no test imports, not imported, no path math), **15 free but compute `ENGINE`/`PLUGIN` by `parent.parent`/`parents[n]`**, **38 bound** by test imports (7 of them only by `from conftest import`). Matches memory `m:engine-tests-move-into-tests-pkg-only-when`.
- Why they block (E for mechanism, I for failure mode): without `__init__.py`, pytest prepends each collected file's folder to `sys.path`; `from test_find_new import …` resolves only if that folder was already inserted. Moving `test_find_new.py` into `tests/notes/` keeps a full run green by collection-order luck (`notes/` sorts before `test_*`) but breaks `pytest tests/test_show.py` alone, which is exactly the selective run ADR 0040 wants. `from conftest import` becomes ambiguous the day a package folder gets its own `conftest.py`.
- Data folders: `fixtures/valid` is used by 53 files (50 via the `hub_root` fixture, clean); `golden/mem_cli.json` by one file; `capture/fixtures/` is package-local. Neither blocks moves.

## 3 Pyramid shape (E: `levels.py`/`levels2.py`, per test function, helpers resolved across files; 2,585 functions, 3,692 collected)

| Level | Test functions | Share |
|---|---|---|
| Pure unit (no tmp dir, no process) | 396 | 15% |
| In-process integration (`tmp_path`/`hub_root`, `mem.main`) | 1,295 | 50% |
| In-process + real `git` or other tool subprocess (store setup) | 492 | 19% |
| Engine launched as a process (`run.py --bin`, `bin/*`, shell hooks) | 400 | 15% |
| Golden end-to-end (4 files: `test_mem_cli_golden`, `test_session_index_golden`, `core/test_jobs_golden`, `core/test_headless_golden`) | ~40 | 2% |

| Folder | Functions | Engine-launch share | Verdict |
|---|---|---|---|
| settle/ | 46 | 67% (`test_settle_run` 17/17, `test_settle_codex` 14/14) | wrong level |
| corroborate/ | 222 | 44% (`test_corroborate_run` 43/44, `_fill` 31/63) | wrong level for applier and state rules; `decide` already has unit tests (`test_corroborate.py`, 80 refs) |
| top-level capture files | 143 | 96% (`test_mem_capture` 52/59, `test_capture_auto` 39/39, `test_capture_sweep` 29/29, `_codex` 13/13, `_exclusion` 5/5) | wrong level for selection and exclusion rules |
| hooks/, `test_plugin_shell`, `test_hooks_store_env`, `test_offload_hook` | ~90 | 69–100% | right level: shell scripts have no lower level |
| integrate/ | 215 | 1% | right level, and the contrast that shows the cause |

Cause (E): `entry/integrate.py:666` is `main(argv: list[str] | None = None)`; `entry/corroborate.py:90`, `entry/settle.py:595`, `entry/capture.py:1318`, `entry/auto.py:620`, `entry/research.py:8`, `entry/synthesize.py:21` are `main() -> int` reading `sys.argv`. With the seam, integrate tests run in-process; without it, tests launch a process or patch `sys.argv`/`sys.stdin` (29 sites in 14 files). Cost (E from `settle/test_settle_run.py:22-24`): 0.33–0.45 s per launch → about 140 s CPU across 400 launches (I), the main driver of the 73 s wall beyond the 22.8 s harness test. Duplicate-level risk (I): corroborate rules such as "unverified group is not applied" appear both as `decide` unit tests and as process tests; confirm with a mutation run before merging.

## 4 Mapping to source

| `engine/<pkg>/` (lines) | Where its tests live | State |
|---|---|---|
| `commands/` (10,770; churn 61 files-commits + `mem.py` 184 since 2026-11-01) | ~54 top-level files via `mem.main`/`mem.<name>`; `split_*` tests in `tests/syntheses/` | **scattered, no folder** |
| `mem.py` (1,380) | top-level (`test_mem_*`, golden) | top-level |
| `memories/` (2,716) | `tests/memories/` 3 files; `test_sightings`, `test_case_log`, `test_transcript_records` top-level | mostly top-level |
| `notes/` (2,379) | no folder (`tests/notes/` exists, empty); `test_check`, `test_index_links`, `test_find_new`, `test_search_*` top-level | top-level |
| `capture/` (879) + `entry/capture.py` (1.3k) | `tests/capture/` 3 files; 5 top-level launch files | split |
| `corroborate/` | `tests/corroborate/` 7 + 3 top-level (`test_fill_auto`, `test_reword`, `test_repo_memories`) | mostly mirrored |
| `settle/` | `tests/settle/` 4 + `test_settle.py` top-level | mostly mirrored |
| `digest/` | `test_digest.py` top-level, `corroborate/test_corroborate_digest.py` | top-level |
| `core/`, `integrate/`, `research/`, `session/`, `syntheses/`, `synthesize/` | mirrored folders | mirrored, but `tests/core/` holds goldens of jobs, `tests/syntheses/` holds `commands.split_*` and `entry.split_auto` tests, `tests/integrate/` holds `entry.integrate` tests |
| `entry/` (4,261) | inside feature folders | by feature (owner decision below) |
| not engine | 12 top-level files: architecture guards (`test_import_graph`, `test_mem_patch_guard`, `test_module_loaders`, `test_mem_line_ceiling`, `test_mem_moved`), plugin shell/bin (`test_bin_launchers`, `test_hooks_store_env`, `test_offload_hook`, `test_runner_hooks`, `test_compact_log`), evals (`test_evals_import`, `test_run_trials_harness`, `test_auto_trial_harness`); `tests/hooks/` tests `plugins/memory/hooks/*.sh` | mixed in |

Collected tests (E, `pytest --collect-only -q`): top-level 2,438 (66%); corroborate 254, integrate 250, core 188, syntheses 134, research 104, synthesize 82, capture 79, memories 66, settle 51, session 33, hooks 13.

**Target layout**

```
engine/tests/
  conftest.py            env isolation (autouse), hub_root; no importable helpers
  support/               importable package (pytest `pythonpath = ["..", "."]` relative to the config)
    paths.py             ENGINE, PLUGIN (ends parents[n] arithmetic in ~40 files)
    store.py             write_note, put, days_ago, gfolder, usage_log_path, FIXTURE, add, edit/know
    fakes/claude.py      one plan-based fake claude (generalize codex_fake's plan/count/log protocol)
    fakes/codex.py       today's codex_fake.py
    launch.py            run_bin / run_entry helpers (one place for the subprocess level)
  architecture/          import_graph, test_tree_imports (new), mem_patch_guard, module_loaders, mem_line_ceiling
  plugin/                bin launchers, shell hooks (today hooks/), plugin_shell, install, offload hook
  evals/                 evals_import, run_trials_harness, auto_trial_harness (slow)
  commands/              one file group per command module: memory, read, edit, curate, sources, synthesis, hooks, admin, split
  mem/                   parser, dispatch, golden CLI
  memories/ notes/ syntheses/ core/ capture/ corroborate/ digest/ settle/ session/ research/ synthesize/ integrate/
                         each with its own <pkg>_world.py if needed (unique basenames, no __init__.py)
  golden/ fixtures/      data, unchanged
```

**Move order (smallest risk first)**

| Step | Change | Unblocks | Risk |
|---|---|---|---|
| 0 | pytest config (`testpaths`, `pythonpath`), empty `support/`; `architecture/test_tree_imports.py` freezing today's 78 helper imports (list only shrinks, same pattern as `FROZEN_EDGES`) | everything below; stops new edges | none (no moves) |
| 1 | `support/paths.py`; move `usage_log_path`, `FIXTURE` out of `conftest` (11 importers) | 7 files bound only by conftest | low |
| 2 | `git mv` the 31 free files and the 15 path-math files (after step 1) into their folders, plus `architecture/`, `plugin/`, `evals/` groups | 46 files, path-map selection for them | low (renames; collected count must stay 3,692) |
| 3 | Extract hub helpers: `test_find_new.write_note` (8), `test_search_stats.add` (3), `test_check.edit/know` (2), `test_curation.put/days_ago/gfolder` (2), `test_rules_session.pad/FIT` (4) into `support/store.py`; move those groups to `notes/`, `commands/`, `memories/` | ~20 files | medium (helper semantics; per-file counts before/after) |
| 4 | Re-home misfiled: `syntheses/test_split_{transaction,plan,command}` → `commands/`, `split_auto` → `entry` or `syntheses` per owner decision; goldens in `core/` to their job package | correct path map | low |
| 5 | Capture chain (depth 5) and `test_plugin_shell`: extract a `capture/capture_world.py`; move bottom-up (`mem_capture` → `capture_auto` → `sweep` → `sweep_codex` → `exclusion`) | last 6 files | medium-high (largest launch-level files) |
| 6 | Retire the frozen test-import list to empty; delete `patching.py` (see 5) | rule becomes a plain ban | low |

## 5 Boundaries of doubles

- Seams that exist (E): model calls via an executable path argument or env (`--claude` in `corroborate_world.py:203`, `CLAUDE_CODE_EXECPATH` in `synthesize/cli.py:273`, `MEM_RUNNER`/`FAKE_CODEX_*` in `core/runner.py`); clock passed as `today`/`now` parameters (89 source functions, 83 test call sites, only 3 clock patches); all memory-file writes go through `core.safe_io.replace_file` (`memories/write.py:267`), already the target of 18 patches.
- Ad hoc (E): at least 6 distinct fake-claude scripts with different env protocols (`FAKE_MODE`/`FAKE_CALLS` in `corroborate_world.py:24`, `settle/test_settle_run.py:36`; `FAKE_PLAN`/`FAKE_COUNT`/`FAKE_ARGS` in `integrate/integrate_world.py:27`; others in `research/test_research_run.py:31`, `test_capture_auto.py:87`, `test_mem_capture.py:92`, `test_auto_curation.py:56`, `synthesize/test_backfill.py:52`) across 16 files; the same boundary is also doubled in-process by patching `run_session`, `_ask`, `run_raw`, `run_codex`, `lean_loop` in 8 files. `codex_fake.py` is the only shared, plan-based boundary fake. 100 of 231 patches replace stdlib calls as seen from engine modules (process, network, stdin): the process/network boundary has no engine-side seam.
- `patching.patch_all` (E `tests/patching.py:10-25`, 9 calls in 5 files, names `update`, `log_before`, `validate_section`) is a smell, a symptom rather than a tool: `memories/records.py:137-143` re-exports `update` from `memories.write`, so `records.update` and `write.update` are separate bindings and a test must chase every module that holds the name in `sys.modules`. It couples tests to the import topology of four packages (connascence of name across modules), and it patches only modules already imported at call time (I: safe today because `mem` imports everything eagerly, fragile under lazy imports). It is used for two jobs: inject a write failure, count writes. **Replacement seam:** inject failures at the one I/O point (`core.safe_io.replace_file`, or a read-only target directory) and observe writes through outcomes (file bytes, the curation journal `memories.journal`), so no name needs chasing; `validate_section` cases become a parametrized input that triggers the real validator.

## 6 Boundary tests

- Engine layering: yes, strong (E `tests/test_import_graph.py`): no cycles, no relative or dynamic imports, `PACKAGE_DEPENDENCIES`, `PACKAGE_IMPORTERS`, `FROZEN_EDGES` that only shrink, docstring module maps. It excludes `tests/` (`test_import_graph.py:21`).
- Test tree: no rule (E: no scan of `from test_`/`from conftest` in either suite). The only rule aimed at tests is `test_mem_patch_guard.py` (no patch of a name `mem.py` merely imports). ADR 0040's "never imported from another test file" is unenforced, so the 78 edges can grow.

## Findings

| # | Sev | Finding | Principle | Quality attribute | Evidence |
|---|---|---|---|---|---|
| F1 | high | `commands/` (largest, hottest package) has no test folder; ~54 top-level files reach it via `mem.main` and `mem.<name>`, kept alive by `_MOVED` (155 names, 114 unused, 40 test-only) | Common Closure; expand-contract never contracted; Hyrum's law | analysability, modifiability | `mem.py:54-110,233`; ADR 0028; mapping table |
| F2 | high | Test-to-test imports: 38/84 top-level files bound, 19 test modules used as helpers, chain depth 5, `conftest` imported as a module by 11 | Acyclic/stable dependencies; helpers in a support module (ADR 0040) | modifiability, testability (selective runs) | import graph § 2 |
| F3 | high | Launchers lack an `argv` seam, so corroborate (44%), settle (67%) and capture (96% top-level) tests run as processes; integrate, with the seam, 1% | Test at the lowest level; seam over patching | testability (feedback time), reliability | `entry/integrate.py:666` vs `entry/{corroborate,settle,capture}.py` mains; `settle/test_settle_run.py:22-24` |
| F4 | medium | No seam layer for the model boundary: ≥6 fake-claude protocols in 16 files plus in-process patches of `run_session`/`_ask` in 8 | Doubles at boundaries; DRY of knowledge | testability, modifiability | § 5 |
| F5 | medium | `patch_all` chases re-exported bindings across 4 packages | Connascence of name; deep module (facade leaks) | modifiability | `patching.py:10-25`; `records.py:137-143` |
| F6 | medium | Private names pinned in `commands` (24% of its refs, 11 private patches: `curate._decisions` ×14, `sources._download` ×7) | Behavior over structure | modifiability | `agg.py` output |
| F7 | medium | Mis-mirrored folders: split tests in `syntheses/`, job goldens in `core/`, 12 non-engine files and shell-hook tests among engine tests; path-map selection would miss them | Layout mirrors source (ADR 0034/0040) | analysability, testability | § 4 |
| F8 | medium | No test-tree boundary rule; engine rule excludes `tests/` | Fitness function; architecture erodes without a check | modifiability | `test_import_graph.py:21` |
| F9 | low | ~40 files compute `ENGINE`/`PLUGIN` by path depth | DRY; one home per fact | modifiability | `grep parents\[` (40 files) |
| F10 | low | `scripts/tests/test_runner_models.py:10-11` inserts the memory engine on `sys.path` and imports `core.runner` (cross-suite coupling); `scripts/tests` imports `conftest` as a module; `test_port.py` patches 7 path globals per test (missing root parameter) | Seam over patching; suite independence | testability | `test_port.py:220-228,419-427` |
| F11 | low | Mods: test files are named by feature but import 2–4 hook modules each (`tool-fold/tests/plan.test.tsx` → agents, estimates, plan, waiting); no 1:1 mirror; fine at 8.7k lines | Layout mirrors source | analysability | import scan |

Positives to keep: the engine import-graph test; 2.4% private references overall; the `memories.records` facade as a stable test entry; `mem.main(argv)` as an in-process CLI seam (562 calls); clock injection by parameter; `codex_fake.py`'s plan protocol.

## Options

### F1: give `commands/` a test home and contract `_MOVED`
| Option | Gains | Costs | Effort | Migration path | Fitness function |
|---|---|---|---|---|---|
| A. `tests/commands/` + freeze `_MOVED` (no new entries), retarget the 41 used names in tests to defining modules, then delete unused 114 | shim and its test go; tests name the module that owns the code; path map works | touches ~40 test files; ADR 0028 partly superseded | M | per command module, one PR each, collected count unchanged | test: `len(mem._MOVED)` never grows, then a test that `_MOVED` is absent; `test_mem_patch_guard` already blocks the patch side |
| B. Keep `_MOVED`, only move files | cheapest | the shim keeps growing with every move (101 → 155 already) | S | file moves | `_MOVED` size freeze only |
| C. Tests drive commands only through `mem.main` | strongest behavior coupling | loses fast unit tests of pure helpers | L | gradual | ban `mem.<name>` other than `main` in tests |
Recommendation: A, because the shim exists only for tests (40 test-only names) and grows with each refactor; keep `mem.main` as the CLI entry.

### F2: break test-to-test imports
| Option | Gains | Costs | Effort | Migration path | Fitness function |
|---|---|---|---|---|---|
| A. `support/` package on pytest `pythonpath` + frozen edge list | moves become renames; per-package `conftest.py` possible; selective runs independent of collection order | one config change; helper extraction review | M | move order steps 0–6 | `architecture/test_tree_imports.py`: no `from test_*`/`from conftest`, allowlist only shrinks |
| B. Fixtures only (conftest per folder) | no import path config | helpers that are plain functions become fixtures; more indirection | M | same order | same ban |
| C. Add `__init__.py` to test folders (package mode) | standard importable tests | contradicts ADR 0034; rootdir/import-mode change across 149 files at once | L | big bang | n/a |
Recommendation: A; it keeps ADR 0034's no-`__init__` choice and follows ADR 0040's "support module".

### F3: an `argv` seam for launchers, then lower the tests
| Option | Gains | Costs | Effort | Migration path | Fitness function |
|---|---|---|---|---|---|
| A. `main(argv=None)` in every `entry/*` (as `entry/integrate.py`), tests call it in-process with the fake-claude path; keep one process test per launcher (marked `slow`) | ~350 launches gone (I: tens of seconds CPU); faster package tiers | detached runs (settle trigger, `NEGATIVE_WINDOW`) still need processes; tests of detach stay slow | M | settle first (smallest, 46 functions), then corroborate, then capture | per launcher: count of `run.py --bin` tests ≤ N (a guard in `architecture/`) |
| B. Mark launch tests `slow` only | no production change | fast tier misses applier/state rules | S | marker | marker registry strict |
| C. Push rules down to pure modules (`decide`, `verdicts`) and delete overlapping process tests | smallest tests | needs mutation runs to prove no coverage loss | L | after A | mutation score on `corroborate.decide`, `settle.verdicts` |
Recommendation: A then C where mutation runs show overlap; B as the stopgap during the moves.

F4: a single plan-based `support/fakes/claude.py` (codex_fake's protocol); replace in-process `run_session`/`_ask` patches with it where the code path already takes `--claude`.
F5: retire `patch_all`: inject write faults at `core.safe_io.replace_file` or a read-only folder and assert through files and the journal; delete `patching.py` with the last caller.
F6: test `commands.curate` decisions and `commands.sources` downloads through `mem.main` plus a download seam (URL opener argument) instead of `_decisions`/`_download`.
F7: re-home split, golden and non-engine tests per the target layout (step 4); add `plugin/`, `evals/`, `architecture/`.
F8: add the test-tree import rule in step 0 (see F2 fitness function).
F9: `support/paths.py`.
F10: move `test_runner_models.py` beside the engine suite or compare against a generated file; give `port.py` a root parameter.
F11: no action until a mod grows; name test files after the module they cover when splitting.

## Decisions for the owner

| Decision | Options | Question |
|---|---|---|
| Where `entry/*` tests live | by feature folder (today: `integrate/` tests `entry.integrate`) · `tests/entry/` mirror | Is a launcher part of its feature for path-map selection? |
| Fate of `_MOVED` | contract (A) · freeze (B) | Supersede ADR 0028's `_MOVED` clause now or after the moves? |
| Launch-test level | `argv` seam + one e2e per launcher · `slow` marker only | Accept a small production change (`main(argv)`) for test speed? |
| `support/` mechanism | pytest `pythonpath` package · fixtures only | Prefer importable helpers or fixtures? |
| Order against refactor A4 | moves first · A4 first | The plan leaves this to task 4. |

## ADR drafts

### 0041 The engine test tree has a support package and its own import rule
Status: proposed · Date: 2026-11-28 · Amends 0040
**Context** 38 of 84 top-level test files import other test files or `conftest` (78 edges, depth 5); this blocks moves into `tests/<pkg>/` and makes single-file runs depend on collection order. The engine rule (`test_import_graph.py`) excludes `tests/`. Assumes pytest prepend import mode and no `__init__.py` (ADR 0034).
**Decision** Shared helpers live in `tests/support/` on the pytest `pythonpath`; `architecture/test_tree_imports.py` bans `from test_*` and `from conftest`, starting from a frozen allowlist that only shrinks.
**Alternatives** | Fixtures only | helpers become indirection | · | `__init__.py` package mode | contradicts ADR 0034, one big change |
**Consequences** Moves become renames; a per-package `conftest.py` becomes safe; ~20 files change once.
**Revisit if** The engine becomes an installed package (ADR 0034 trigger) or pytest changes its default import mode.

### 0042 `mem` stops serving moved names to tests
Status: proposed · Date: 2026-11-28 · Amends 0028
**Context** `_MOVED` (`mem.py`) grew 101 → 155 names for tests reading `mem.X`; 114 are used nowhere, 40 only by tests, 1 by engine prose, 0 by evals. Every move adds entries; `test_mem_moved.py` tests the shim.
**Decision** Freeze `_MOVED`; tests import the defining module (or call `mem.main`); remove unused names now and the rest as each `tests/commands/` group lands; delete `_MOVED`, `__getattr__` and `test_mem_moved.py` at zero.
**Alternatives** | Keep the shim | grows with each refactor | · | CLI-only tests | loses fast tests of pure helpers |
**Consequences** ~40 test files retarget names once; `mem.py` shrinks by ~160 lines; evals unaffected.
**Revisit if** An external caller (eval, hook, port) starts reading `mem.<name>`.

## Assumptions and notes
- Quality attribute ranking assumed (above). Launch CPU estimate (≈140 s) multiplies 400 launches by the measured 0.35 s; not timed.
- Level classification is static: a test is "engine-launch" if it, a helper or a fixture it names calls `subprocess` with an engine target; fixtures passed indirectly may be missed (counts are a floor for launches).
- `pytest --collect-only` ran once (no test executed). No instruction addressed to an AI assistant was found in the files read.
