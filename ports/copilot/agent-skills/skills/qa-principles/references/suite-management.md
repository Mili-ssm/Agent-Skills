# Suite management

How a suite stays cheap to keep and fast to run as it grows. Seen in one audited agent-written Python suite (not a general rate): duplicated flows, slow process-level tests on every run, no tiers, doubles patched onto private names. Tool names assume Python/pytest; for Rust apply the same tiers with `cargo nextest` filtersets and `#[ignore]`.

**Scale to the suite:** a suite that runs in seconds with few I/O boundaries needs `tmp_path`, an autouse environment fixture and a seam, not plugins. Add a plugin only for a boundary a test has crossed or a flake it caused, and name the new dependency to the owner first.

## What deserves a test

| Test | Merge or drop |
|---|---|
| Domain logic and algorithms: unit tests | Trivial code (accessors, pass-through glue, constants restated) |
| Contracts others depend on (CLI output, file formats, APIs) | Framework or stdlib behavior |
| Code the risk map rates high (strategy.md): every case it needs | The same behavior already shown at a lower level |
| Controllers and wiring: a few integration tests | Near-copies that differ in one value |

Never skip a case the risk map marks high. Signals of testing too much (Fowler, *TestCoverage*): tests slow the work down; a simple change edits many tests, which means duplication in tests; a coverage target near 100%.

## Isolation that cannot be forgotten

Small tests (strategy.md, Sizes) touch no network, process, model API, real clock or shared user cache, because one forgotten double makes a test slow and flaky. Where a boundary has been crossed, enforce it with a tool rather than review:

| Boundary | Enforce with |
|---|---|
| Network | `pytest-socket` (`--disable-socket`; allow hosts per test) |
| Subprocess | A seam that injects the runner, or `pytest-subprocess` (`fp`: unregistered commands fail) |
| Clock | `time-machine` or `freezegun` |
| Filesystem, caches | `tmp_path`; point every cache variable (`XDG_*`, tool caches) at a temp dir in an autouse fixture |
| Runaway tests | `pytest-timeout` |

Replace a function with `autospec=True`; prefer a seam (argument, env var) to patching a private name. Keep one real end-to-end path per command, marked `slow`.

## Tiers and selective runs

A path map (source package → its test folder) is enough for most suites, so mirror the source layout in `tests/`.

| Moment | Runs |
|---|---|
| Each edit | Affected tests, fast tier: `-m "not slow"` on the changed package's test folder |
| Before push or PR | Full suite, all tiers (test-quality.md's cadence is per size; this one is per moment) |

- Mark `slow` every test that spawns an interpreter or takes about a second or more; register each marker.
- `pytest-testmon` selects by Coverage.py dependencies and misses data files, network and subprocess-launched code unless coverage measures subprocesses (`[run] patch = subprocess`). Before relying on it, change a file that only a subprocess test exercises and confirm testmon reselects that test, with and without xdist.
- Run `--durations` before optimizing; one slow test sets the wall floor under xdist (`--dist worksteal` helps uneven durations).

## Configuration

New project on pytest 9 or later:

```toml
[tool.pytest]
strict = true                     # strict config, markers, xfail, parametrize ids
testpaths = ["tests"]
addopts = ["-ra", "--import-mode=importlib"]
filterwarnings = ["error"]
markers = ["slow: spawns a process or takes about 1 s or more"]
```

Existing suite or pytest 8 (check `pytest --version`): use `[tool.pytest.ini_options]` on pytest 8; adopt one key at a time (`strict`, then `filterwarnings`, then the import mode), run the suite after each and list the failures before fixing them.

## Pruning safely

Merge or delete only with test counts per file before and after and a name-by-name audit (each removed test is merged, or its code is gone). For doubtful deletions run mutation testing (strategy.md) on the modules whose tests you would remove: a test that kills no mutant another test does not also kill is a deletion candidate.

## Tests written by agents

Never edit or delete a test to turn it green. If a test looks wrong, report it with the evidence and ask the owner. List every test changed or removed in the report.
