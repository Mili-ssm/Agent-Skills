# Tests and routing trials

Engine tests, host tests, the routing trials and how trials keep out of a real store. Back to the [overview](../README.md).

## Tests

The CLI version the host tests and the evals run against is pinned here, once: `MEM_CLI=memory-cli==0.2.0` (the commands below write `--with "$MEM_CLI"`; export it first, and keep it equal to `MEMORY_CLI` in `scripts/affected_tests.py`; `tests/evals/test_cli_pin.py` fails when it differs from the installed version). Eval scripts and their docstrings say `--with memory-cli` and take the version from this command.

```sh
export MEM_CLI=memory-cli==0.2.0
```

```sh
uv run --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/engine/tests -q -n auto
```

### Host tests

The plugin's own layer (`bin/` launchers, `hooks/`, `plugin.json` options, agents and skills files, Codex wiring) is tested in `plugins/memory/tests/`, against the published CLI and never the bundled engine ([ADR 0043](../../../docs/adr/0043-the-memory-engine-ships-as-the-memory-cli-package.md)). Run it from the repository root:

```sh
uv run -q --with "$MEM_CLI" --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/tests -q -n auto -p no:cacheprovider
```

- **Which CLI**: the autouse fixture in `tests/conftest.py` sets `MEM_CLI_BIN` to the `mem` of the test interpreter's environment, so launchers and hooks run the version the command installs; `MEM_LAUNCHER_ACTIVE` stays unset.
- **Layout**: `tests/{launchers,hooks,codex}/` by what each tests, `tests/support/` for helpers, `tests/fixtures/` for the sample store. Tests marked `bundled_fallback` assert the bundled-engine fallback that the engine's removal flips to "exit 127 plus status".
- `scripts/affected_tests.py` maps `plugins/memory/{bin,hooks,agents,skills,codex-agents,tests}/` to this suite (`--only host`); the pre-push hook runs it in full.

- **Eval tests**: `tests/evals/` holds the eval harness tests (imports of every eval script, the `--self-check` of the auto trial, grading of the integrate, settle and check-probe trials). The scripts import `memory_cli` from the installed package and read their fixtures from `evals/fixtures/`.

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
uv run --with "$MEM_CLI" python plugins/memory/evals/routing/run_trials.py --claude "$(command -v claude)"
```

Trials keep everything under the ignored `target/` folder at the repository root: their config, data, stores and work folders, so they never read or write a real store or global memories (inherited `MEM_*` and `CLAUDE_PLUGIN_OPTION_*` variables are dropped), and `PATH` entries of an installed copy of a plugin (under `/plugins/cache/`) are dropped so sessions run the `mem` under test. A work folder is kept when a run fails, for inspection. To check the isolation without a model session:

```sh
uv run --with "$MEM_CLI" python plugins/memory/evals/routing/run_trials.py --self-check
uv run --with "$MEM_CLI" python plugins/memory/evals/recall/run_trials.py --self-check
uv run --with "$MEM_CLI" python plugins/memory/evals/integrate/run_trial.py --self-check
```
