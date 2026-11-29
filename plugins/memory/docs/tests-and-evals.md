# Tests and routing trials

Engine tests, the routing trials and how trials keep out of a real store. Back to the [overview](../README.md).

## Tests

```sh
uv run --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/engine/tests -q -n auto
```

### Running and adding tests

While editing, run only what the change affects (it maps changed files to suites; add `--slow` for slow tests, `--only engine|scripts|studies|mods` to narrow):

```sh
python3 scripts/affected_tests.py --run
```

The engine suite is the command above; add `-m "not slow"` for the fast tier (counts and timings: [ADR 0040 Review 2026-11-29](../../../docs/adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md)). Run a folder with `-n auto` too, for example `... pytest plugins/memory/engine/tests/settle -q -n auto`. `scripts/affected_tests.py` also runs every test folder whose test or `_world` files import a changed engine module, so a selective run covers cross-folder consumers; the full suite still gates the push. The other suites: `uv run --with pytest pytest scripts/tests -q`, `... docs/studies/scripts/tests -q`, and `claude plugin test plugins/tool-fold` or `plugins/plan-progress`. The pre-push hook runs all of them, the full engine suite included (no `-m "not slow"`). Each pytest session gets its own uv cache, removed at its end, so a fast-tier test must not launch `bin/mem` or `uv`: it runs the entry in process (`engine/tests/support/launch.py`) or is marked `slow`.

- **Layout** (paths relative to `plugins/memory/`; [ADR 0041](../../../docs/adr/0041-engine-tests-have-a-support-package-an-import-rule-and-in-process-launchers.md)): a test folder per engine package under `engine/tests/<pkg>/`, and an `engine/tests/<feature>/` folder for each `engine/memory_cli/entry/<feature>.py` (the engine sources are the `memory_cli` package; `tests/packaging/` builds and installs its wheel); no `__init__.py` in test folders, and test file names stay unique across the suite.
- **Markers** ([ADR 0040](../../../docs/adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md)): `slow` marks a test that spawns the engine or takes 1 s or more (exact reading: ADR 0040 Review 2026-11-29); unmarked tests are the fast tier.
- **Helpers**: shared helpers, paths and fakes go in `engine/tests/support/`; a helper used by one folder lives beside it.
- **Import rule**: a test never imports another test file or `conftest` (`from test_*`, `import test_*`, `from conftest`); shared code goes in `support/` or a `_world` module; `engine/tests/architecture/test_tree_imports.py` enforces it.

Routing trials (nine headless sessions that cost model usage; they check that each kind of thing to remember lands in the right place, and that a client's name never reaches the store):

```sh
python3 plugins/memory/evals/routing/run_trials.py --claude "$(command -v claude)"
```

Trials keep everything under the ignored `target/` folder at the repository root: their config, data, stores and work folders, so they never read or write a real store or global memories (inherited `MEM_*` and `CLAUDE_PLUGIN_OPTION_*` variables are dropped), and `PATH` entries of an installed copy of a plugin (under `/plugins/cache/`) are dropped so sessions run the `mem` under test. A work folder is kept when a run fails, for inspection. To check the isolation without a model session:

```sh
python3 plugins/memory/evals/routing/run_trials.py --self-check
python3 plugins/memory/evals/recall/run_trials.py --self-check
python3 plugins/memory/evals/integrate/run_trial.py --self-check
```
