# Tests and routing trials

Host tests, the routing trials and how trials keep out of a real store. The memory engine and its own tests live in the [memory-cli repository](https://github.com/Mili-ssm/memory-cli), not here. Back to the [overview](../README.md).

## Tests

The CLI version the host tests and the evals run against is pinned once, in `plugins/memory/tests/cli-version` (`scripts/affected_tests.py`, `scripts/hooks/pre-push` and `scripts/tests/test_affected_tests.py` read that file; `tests/evals/test_cli_pin.py` fails when it differs from the installed version or when another file names a version). Commands here use `--with "$MEM_CLI"`; export it first:

```sh
export MEM_CLI=memory-cli==$(cat plugins/memory/tests/cli-version)
```

### Host tests

The plugin's own layer (`bin/` launchers, `hooks/`, `plugin.json` options, agents and skills files, Codex wiring) is tested in `plugins/memory/tests/`, against the published CLI ([ADR 0043](../../../docs/adr/0043-the-memory-engine-ships-as-the-memory-cli-package.md)); the plugin bundles no engine. Run it from the repository root:

```sh
uv run -q --with "$MEM_CLI" --with pytest --with pyyaml --with pytest-xdist pytest plugins/memory/tests -q -n auto -p no:cacheprovider
```

Type-check the plugin tests with the CLI installed in the same environment:

```sh
uv run -q --with "$MEM_CLI" --with pytest --with pyyaml --with basedpyright basedpyright plugins/memory/tests
```

- **Which CLI**: the autouse fixture in `tests/conftest.py` sets `MEM_CLI_BIN` to the `mem` of the test interpreter's environment, so launchers and hooks run the version the command installs; `MEM_LAUNCHER_ACTIVE` stays unset.
- **Layout**: `tests/{launchers,hooks,codex}/` by what each tests, `tests/support/` for helpers, the sample store is `evals/fixtures/valid/`, shared with the evals.
- `scripts/affected_tests.py` maps `plugins/memory/{bin,hooks,agents,skills,codex-agents,tests}/` to this suite (`--only host`); the pre-push hook runs it in full.

- **Eval tests**: `tests/evals/` holds the eval harness tests (imports of every eval script, the `--self-check` of the auto trial, grading of the integrate, settle and check-probe trials). The scripts import `memory_cli` from the installed package and read their fixtures from `evals/fixtures/`.

### Running and adding tests

While editing, run only what the change affects (it maps changed files to suites; add `--slow` for slow tests, `--only host|scripts|studies|mods` to narrow):

```sh
python3 scripts/affected_tests.py --run
```

Add `-m "not slow"` to the host command for the fast tier (counts and timings: [ADR 0040 Review 2026-11-29](../../../docs/adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md)). The other suites: `uv run --with pytest pytest scripts/tests -q`, `... docs/studies/scripts/tests -q`, and `claude plugin test plugins/tool-fold` or `plugins/plan-progress`. The pre-push hook runs all of them, the host suite in full (no `-m "not slow"`). Each pytest session gets its own uv cache, removed at its end.

- **Markers** ([ADR 0040](../../../docs/adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md)): `slow` marks a test that spawns a launcher or hook shell, or takes 1 s or more; unmarked tests are the fast tier.
- **Helpers**: shared helpers, paths and fakes go in `tests/support/`; a helper used by one folder lives beside it.
- **Import rule**: a test never imports another test file or `conftest` (`from test_*`, `import test_*`, `from conftest`); shared code goes in `support/`.
- **Engine work**: changes to the engine (`memory_cli`) and its tests go to the memory-cli repository; this suite only checks that the plugin layer runs the published package.

**Hook parity check** (`mem hook` against the golden cases): the golden suite runs the bash hooks by default. `MEM_HOOK_IMPL=mem` runs each registered command through `hooks/run` against the memory-cli found in `MEM_HOOK_CLI_BIN` (a bin folder whose `mem` lists all eight events in `mem protocol`), and fails a run that fell back to the bash hook. Cases marked `bash_only` (31: they stub `bin/mem` calls that the engine runs in process; memory-cli's own tests cover those paths, and they retire with the bash fallback) are skipped. Run it before a memory-cli release that changes hooks and before a plugin release:

```sh
uv venv "$VENV" && uv pip install -p "$VENV/bin/python" <path to a memory-cli checkout: packages/memory-cli, or the memory-cli repository at main> pytest pyyaml pytest-xdist
MEM_HOOK_IMPL=mem MEM_HOOK_CLI_BIN="$VENV/bin" "$VENV/bin/python" -m pytest plugins/memory/tests/hooks/golden -q -n auto -p no:cacheprovider
```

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
