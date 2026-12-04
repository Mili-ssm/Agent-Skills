# 0055 A command module may become a folder of command families

Status: accepted · Date: 2026-12-04 · Amends 0028

## Context

- ADR 0028 put the `mem` handlers in one module per cluster and set its own triggers: a module over 2,600 lines. `commands/memory.py` reached 2,642 lines and 15 handlers.
- It took 28 of the 98 commits since the engine's extraction into the `memory-cli` repository (git log, 2026-12-04), so most engine work edited one file.
- Review plan: [memory review fixes](../superpowers/plans/done/2026-12-04-memory-review-fixes.md) task 10, after task 8 had given the visibility rule one home.

## Decision

| Point | Rule |
|---|---|
| Shape | `commands/<area>/` is a folder with one module per family of handlers and one shared-helpers module; `commands/memory/` is the first |
| Change | A move only: no handler, message or behavior changes |
| Parser | `mem.py` keeps the parser and the dispatch (0028) |
| Visibility | The rule for which memories are visible lives in `memories/visible.py`; handlers keep their messages and refusals |

Evidence (`memory-cli`, branch `feat/review-2026-12-04`, commit 683ac67): nine modules, the largest 525 lines; the 155 top-level definitions are AST-identical to the old file (checked by script).

## Alternatives

| Option | Rejected because |
|---|---|
| Keep one file | The trigger of 0028 fired; one file took 28% of the commits |
| Handlers into feature packages | Rejected by 0028: base layers would import feature packages |

## Consequences

- `grep cmd_X` still finds one module holding the handler; the folder name carries the area.
- Other command modules may follow the same shape when they reach the revisit limit.
- The 0028 trigger "a module over 2,600 lines" is replaced by the one below for folders.

## Revisit if

- A family module passes 1,500 lines.
- Two families keep changing together: merge them.
