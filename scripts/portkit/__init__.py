"""The port generator behind scripts/port.py, one module per target (ADR 0015, 0029).

Dependency rule: core <- one module per target <- targets <- generate, verify <- scripts/port.py.
Shared code (core, generate, verify) names no target; `targets.TARGETS` is the only registry.

| Module | Holds |
|---|---|
| core | repo paths, constants, the `Target` record, source records, text transforms |
| copilot, codex, antigravity | one `Target` each: constants, builders, checks |
| targets | `TARGETS`, in report and verification order |
| generate | source loading, generation, prune |
| verify | `--check`: the independent verifier |

scripts/tests/test_portkit_boundaries.py enforces the rule.
"""
