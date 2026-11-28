# 0042 mem stops serving moved names to tests

Status: accepted · Date: 2026-11-28 · Amends 0028

## Context

- ADR 0028 kept `_MOVED` in `mem.py`: a name → defining module map served by `mem.__getattr__`, so tests could keep reading `mem.X` after the command split. It grew from 101 to 155 names (86 private); 114 are used nowhere, 40 only by tests, 1 only by engine prose, 0 by evals ([test audit 2026-11-28](../studies/2026-11-28-test-audit/architecture.md)).
- Pyright types every `mem.X` read as `object`: 226 of the 249 basedpyright findings in the engine tests are "Object of type object is not callable" (2026-11-28, `uvx --from basedpyright==1.40.2 --with pyyaml --with pytest basedpyright --warnings --outputjson plugins/memory/engine/tests`, grouped by message). A test file touched by a move must pass basedpyright with no finding (ADR 0031), so the shim blocks moving those 29 files.
- Owner ruling 2026-11-28: contract the shim, not only freeze it.

## Decision

Freeze `_MOVED` (a test fails if it grows), delete the unused names, retarget tests to the defining module (or `mem.main` for CLI behavior), and delete `_MOVED`, `mem.__getattr__` and `test_mem_moved.py` when no name is left. `mem.py` keeps the parser and the dispatch.

## Alternatives

| Option | Rejected because |
|---|---|
| Freeze only | tests stay coupled to private names through the shim, and pyright findings keep blocking moves |
| Tests drive commands only through `mem.main` | loses the fast tests of pure helpers |

## Consequences

About 40 test files retarget their imports once; `mem.py` shrinks by about 160 lines; evals, hooks and ports are unaffected.

## Revisit if

An external caller (eval, hook, port) needs to read a `mem.<name>` other than `main`.
