# Memory parents, stage 1: search and show

Status: not started · Date: 2026-12-02 · Decision: [ADR 0047](../../adr/0047-memories-of-parent-folders-load-by-position.md) · Design: [memory workspaces](../specs/2026-12-02-memory-workspaces-design.md)

**Goal:** in a folder with memories above it, `mem search` and `mem show` also return the parents' memories, read-only. Engine work is in the memory-cli repository; each task is one branch there with its tests, and the last one is here. Task detail is written when the task starts.

**Out of scope:** session start (stage 1b, after the start-text limit is ruled on), `mem remember --parent`, children and `workspace.toml` beyond `parents = false`.

Before task 1: `pre-mortem` on this plan. After each task: the project's checks and a review; nothing may change for a project without parents.

### Task 1: Parent resolver

`memories/locations.py`: a function beside `project_root` that returns the parents, nearest first, in the order and with the limits of the design (§ Resolution, rules 3 to 6: `parents = false`, main worktree mapping, resolved-path deduplication, stop below the resolved home, links and other users' folders skipped, file cap and 100 ms budget with a line when a parent is skipped, fail closed on a broken `workspace.toml`).
Check: one test per row of the layout table (monorepo, nested repository, folder without git, linked worktree, submodule) plus opt-out, broken file, symlinked `.memory`, another user's folder (skip if not testable), home boundary.

### Task 2: Origin folder and trust

`memories/model.py`, `memories/parse.py`: `Memory` gains its origin folder; its scope stays `project`, because the symlink guards depend on it. A parent record that git tracks, or whose git check fails, is marked `from repository`, and the mark is printed in search and show.
Check: a tracked parent lesson, an untracked one and one in a repository with a broken git config; the mark appears in search and show output and no rule line loads for any of them.

### Task 3: Search and show

`mem search` prints own, parents, global, nearest parent first, at most three per scope; `mem show m:<handle>` falls back to parents, the project first. Output of a project without parents is byte-identical.
Check: golden outputs with and without parents; a handle held in several scopes opens the nearest; `--project` and `--scope` keep their meaning; search p95 within 20 ms of the baseline measured on a copy of a real store.

### Task 4: No writes, no echo

Writers, `mem rules`, curation and background passes keep the two scopes and refuse a parent handle naming its folder. `mem-capture` lists the parents' claims in `recorded.txt` as `(parent)` without a handle and drops an echo. The sighting key of a project is the key of its topmost loaded ancestor, so parent and child count as one project for `GLOBAL_MIN_PROJECTS`.
Check: `confirm`, `forget`, `merge`, `curate --done` on a parent handle change nothing; a capture run with an echo writes no record and counts no sighting; a general lesson seen in parent and child is not established; the two callers of `MEM_PROJECT` (capture, corroborate) use the same key.

### Task 5: Usage log, skill and docs

The usage log records, per returned memory, its scope and project key. The `memory` skill says search covers parent folders; `plugins/memory/docs/` gains a short page; CHANGELOG line. The memory plugin pins the new memory-cli version. Release memory-cli, then this plugin.
Check: host tests; `validate.py`; one trigger eval case of the `memory` skill if its description changes.

### Kill criteria

Those of ADR 0047 § Revisit if, read after two weeks; fewer than 20 searches in projects with parents means "no evidence".
