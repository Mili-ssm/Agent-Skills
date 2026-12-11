# 0061 Prompt-file helpers live in promptkit, so generators do not import the checker

Status: accepted · Date: 2026-12-11

## Context

- The generators (`scripts/port.py`, `scripts/portkit/`, ADR 0015, 0029) imported shared helpers from the checker `scripts/validate.py`: 7 import sites.
- `validate.py` in turn runs `port.py --check` by subprocess (`check_ports`), so generator and checker depended on each other: a conceptual cycle that the dependency rule in `portkit/__init__.py` did not cover.

| Importer | Took from `validate` |
|---|---|
| `scripts/port.py` | `is_true` |
| `portkit/core.py`, `codex.py`, `antigravity.py`, `verify.py` | `as_list` |
| `portkit/copilot.py` | `as_list`, `is_true` |
| `portkit/generate.py` | `FrontmatterError`, `as_list`, `check_agent_rules`, `is_true`, `parse_frontmatter` |

## Decision

- New `scripts/promptkit/frontmatter.py` (beside `fragments.py` and `models.py`) holds the frontmatter mini-parser (`parse_frontmatter`, `FrontmatterError`, `Frontmatter`, `unquote` and its helpers), `as_list`, `is_true`, `check_agent_rules` and the constants it needs (`AGENT_MODELS`, `AGENT_EFFORTS`, `FULL_MODEL_ID`, `LIST_KEYS`, `BLOCK_SCALAR`). It depends only on `promptkit.models`.
- `validate.py` imports what it uses from there; `validate.parse_frontmatter` and `validate.FrontmatterError` stay reachable for tests. The generators import from `promptkit.frontmatter` only.
- `scripts/tests/test_portkit_boundaries.py` fails when a module under `portkit/` or `promptkit/`, or `port.py`, imports `validate`.
- Behavior is unchanged; module globals load at import as before.

## Alternatives

| Option | Why not |
|---|---|
| Keep as is | The cycle stays; a checker edit can break generation |
| Split `validate.py` into a `validate/` package by concern (skills, agents, evals, readme, versions) | Larger than the defect; deferred until `validate.py` next needs a new concern |

## Consequences

- Dependencies point one way: `validate.py` and the generators both depend on `promptkit`; the checker reaches the generators only through the `port.py --check` subprocess.
- `docs/ports.md` now cites `AGENT_EFFORTS` in `scripts/promptkit/frontmatter.py`.

## Revisit if

- A third consumer of the agent rules appears outside `scripts/` (then `promptkit` needs a published boundary).
