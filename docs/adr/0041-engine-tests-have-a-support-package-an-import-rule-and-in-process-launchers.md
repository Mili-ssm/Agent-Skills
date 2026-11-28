# 0041 Engine tests have a support package, an import rule and in-process launchers

Status: accepted · Date: 2026-11-28 · Amends 0040

## Context

- [Test audit 2026-11-28](../studies/2026-11-28-test-audit/architecture.md): 38 of 84 top-level engine test files are bound by imports of helpers that live in test files, `conftest` or helper modules (78 such imports by the audit's scan, chain depth 5). Without `__init__.py` (ADR 0034), pytest resolves `from test_find_new import …` only after that file's folder is on `sys.path`, so a moved helper file breaks single-file runs: the selective runs ADR 0040 wants. `test_import_graph.py` checks the engine and skips `tests/`.
- Six of seven launchers in `engine/entry/` define `main() -> int` and read `sys.argv`; only `entry/integrate.py` takes `argv`. About 400 test functions therefore launch the engine as a process (0.33–0.45 s each): 67% of settle tests, 96% of the capture files, against 1% of integrate tests.
- Owner rulings 2026-11-28: launcher tests live in their feature folder; a small production change (`main(argv)`) is acceptable for test speed; tests reorganize before refactor A4 resumes.

## Decision

| Area | Rule |
|---|---|
| Shared helpers | `engine/tests/support/` (no `__init__.py`, on the pytest `pythonpath` and pyright `extraPaths`): paths, store helpers, fakes, launch helpers. `conftest.py` holds fixtures only and is never imported |
| Import rule | `tests/architecture/test_tree_imports.py` bans `from test_*`, `import test_*` and `from conftest` in the test tree; it starts from a frozen allowlist that may only shrink, and ends empty |
| Layout | One test folder per engine package; `entry/<x>.py` is tested in `tests/<x>/` (as `tests/integrate/` already does); non-engine guards in `tests/architecture/`, shell and `bin/` in `tests/plugin/`, eval harnesses in `tests/evals/`. Helpers shared only within one package's tests may stay beside them as a package-local support module, `tests/<pkg>/<pkg>_world.py` (unique basename, not a `test_*` file); helpers used across packages go in `support/` |
| Launchers | Every `entry/*.main` takes `argv: list[str] \| None = None`; tests call it in-process with the boundary fakes; each launcher keeps one real process test marked `slow`, plus the tests of detached runs |

## Alternatives

| Option | Rejected because |
|---|---|
| Fixtures only for shared helpers | plain helper functions become fixture indirection; same import ban either way |
| `__init__.py` in test folders (package mode) | contradicts ADR 0034 and changes import mode across 149 files at once |
| `tests/entry/` mirror | a feature change would run two folders; owner chose by feature |
| Mark launch tests `slow`, no `argv` | the fast tier would skip the settle, corroborate and capture rules |

## Consequences

- Moves become renames; a per-package `conftest.py` becomes safe; a path map can select tests by source package.
- `entry/` launchers gain one parameter; the `bin/` entry points call `main()` unchanged.
- `patching.patch_all` and the `parents[n]` path arithmetic in about 40 files go once their callers use `support/`.

## Revisit if

The engine becomes an installed package (ADR 0034 trigger), pytest changes its default import mode, or a launcher's in-process run diverges from its process run (an end-to-end test fails while the in-process ones pass).
