# Unattended `mem-auto` trial

Stage 5, task 3c of `docs/superpowers/plans/done/2026-11-28-memory-seamless-stage-5.md`. `run_trial.py` runs the real
`mem-auto run` path (`memory_cli/entry/auto.py` of the published package) against disposable seeded stores under `target/mem-trials/` and grades
each scenario. Nothing outside `target/` is read or written: the owner's store, memories and state folder are never
used, the installed plugin's `bin/` is off `PATH`, and the plugin option `auto_curation=true` is set only for the child
process (sessions run with hooks disabled; the engine writes those settings).

## Retry-only runs

The curator phase starts the agent `memory:memory-curator`, which needs the installed plugin, so it cannot run in
isolation. Every run is therefore **retry-only**: the child pre-writes the auto status with `retry` naming the phase
under test and runs `mem-auto run --threshold 1000000`, so exactly the marked phases run (no curator, no synthesis).
The child sets `SPLIT_ENABLED` explicitly: on for `split`, `interrupt` and `budget`, off for `integrate`. The exit status is 0 only when every scenario passes (`abstained` and `not reached` are inconclusive).

## Scenarios

| Name | Store | Pass when |
|---|---|---|
| `integrate` | integration seed (`../integrate/seed.json`) | status `ok`; at least one group applied; zero wrong attachments (`grade` of `../integrate/run_trial.py`); only notes and syntheses changed; `mem-integrate --undo <run id>` restores the store byte for byte |
| `split` | split seed (`../split/`, five notes in a strict descendant) | status `ok`; exactly one group; moved notes' `part_of` points at the child; the parent keeps its pointer; `mem check` no worse; `mem synthesis split --undo G` restores byte for byte. A checker abstention is reported as `abstained` (not a pass, not a kill) |
| `interrupt` | split seed | the child is SIGKILLed once the split intent file exists (a 2 s pause before the apply, `--hold-apply`, makes that window reachable; it changes nothing else), then rerun: no intent left, and the store is either the pre-run bytes or exactly one committed group. `not reached` when the run ended before the intent appeared |
| `budget` | integration seed, `--budget 0.002` | nothing applied, a visible failure or budget skip, and `retry` marks `integrate` and `split` |

Each prints one JSON line: `scenario`, `verdict` (`pass`, `fail`, `abstained`, `not reached`, `skipped: cost guard`, `error`), `criteria`, `cost_usd` (from the run status) and `run_folder` (removed after a pass unless `--keep`; kept otherwise so the logs under `data/auto/` can be read).

## Commands

| Command | Cost |
|---|---|
| `uv run --with "$MEM_CLI" python plugins/memory/evals/auto/run_trial.py --self-check` | none: every scenario against a fake `claude` (about 20 s); also runs in `tests/evals/test_auto_trial_harness.py` |
| `uv run --with "$MEM_CLI" python plugins/memory/evals/auto/run_trial.py --scenario integrate [--scenario split ...] [--claude PATH] [--max-usd 1.00] [--run-budget 0.40]` | paid: real `claude` sessions |

Cost guard: `--max-usd` caps the whole invocation; a scenario is skipped when the spend so far plus its run budget
(twice for `interrupt`, which runs twice) would exceed it. The `budget` scenario uses its own 0.002 budget.
