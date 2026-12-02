# Memory parents, stage 1: search and show

Status: in progress · Date: 2026-12-02 · Decision: [ADR 0047](../../adr/0047-memories-of-parent-folders-load-by-position.md) · Design: [memory workspaces](../specs/2026-12-02-memory-workspaces-design.md) · Amended 2026-12-02 after a pre-mortem of this plan (its claims were checked against the engine)

**Goal:** in a folder with memories above it, `mem search` and `mem show` also return the parents' memories, read-only. Engine work is one branch per task in the memory-cli repository, each with its tests; task 7 is here. Nothing may change for a project without parents.

**Out of scope:** session start (stage 1b, after the start-text limit is ruled on), `mem remember --parent`, children and `workspace.toml` beyond `parents = false`.

**Order, because an echo must be impossible before parents are shown:** 1 → 2 → 3 → 4 → 5 → 6 → 7. Parents are loaded by nothing until task 5, and nothing is released before all are merged.

**Values set here:** at most 2,000 `*.md` files per parent, counted before parsing (about 0.07 ms a file); 250 ms for all parents in stage 1, checked between files, and a parent that does not fit is dropped whole with one line. Stage 1b keeps 100 ms. The gate is search p95 ≤ baseline + 60 ms on a fixture parent of 513 files, 60 interleaved runs (the earlier 20 ms could not hold: loading 513 files takes about 37 ms and matching 18 ms).

**Background passes (read 2026-12-02):** only capture and corroborate touch project memories (`entry/capture.py`, `corroborate/`); settle, integrate, auto-curation, split and synthesize call no project resolver, so a parent resolver beside `project_root` changes none of them without editing a call site.

### Task 1: Parent resolver

*Done 2026-12-02, memory-cli PR 9 (not merged or released).*

`memories/locations.py`: parents of a project, nearest first, per the design (§ Resolution rules 3 to 6), plus: no project means no parents; an ancestor's own `parents = false` stops the walk there; no parents when `MEM_SANDBOX=1` (a background session may not read more than its brief); the git calls of the resolver have a timeout. It loads nothing yet.
Check: one test per layout row (monorepo, nested repository, folder without git, linked worktree, submodule), opt-out in the project and in an ancestor, broken file (fails closed), symlinked `.memory`, home boundary (tests set `HOME`, because a temporary folder is outside home), sandbox.

### Task 2: One project for parent and child (counting)

*Done 2026-12-02, memory-cli PR 9 (not merged or released).*

Keep the sighting entry as it is: older engines must still read it. Add a separate source entry `project <child> under <ancestor>`, one per ancestor, appended by the engine in `write_memory` and `add_sighting` before `standing_changes`. `projects()` counts distinct keys minus those recorded as ancestor of another key present ({P,A} is 1, {A,B} is 2, {P,A,B} is 2). Edges come from position and `parents = false` only, never from the cap or the budget.
Check: `sighting()` ignores the entry; a merge keeps it; standings of existing records do not change (14 of 487 global records hold two or more keys, none nested today); a later edge can demote an established record, tested; `fill_key`, `reword_key` and `stable_key` unchanged; both code sites (`entry/capture.py` sighting, `corroborate/decide.py` `_first_entries`) tested.

### Task 3: Capture drops echoes

*Done 2026-12-02, memory-cli PR 9 (not merged or released).*

`recorded.txt` lists the parents' claims as `(parent)` without a handle, in both places the brief names; a captured claim whose terms are contained in a parent's claim at `STRONG` is dropped, or that holds that share of a parent claim of 10 terms or more (a plain two-way overlap dropped new findings that mention a short claim); at most 100 `(parent)` lines are listed, the drop checks all. Capture ignores the parents' time budget. No paid run in the tests.
Check: a verbatim and a paraphrased echo write no record and count no sighting; one real paraphrase run is proposed to the owner with its cost before it runs.

### Task 4: Writers refuse parents

*Done 2026-12-02, memory-cli PR 9 (not merged or released).*

`confirm`, `observe`, `refute`, `forget`, `triage`, `supersede`, `merge`, `distinct`, `restore`, `promote`, `memory edit`, `rules --read` and `curate apply` refuse a handle found only in a parent, naming its folder. When a parent shadows a global handle, a write needs `--global`.
Check: each command on a parent handle leaves the parent folder byte-identical.

### Task 5: Search and show

*Done 2026-12-02, memory-cli PR 9 (not merged or released).*

Parents load as scope `project` (the link guards depend on it), in their own list, labelled with the folder name (two equal names are told apart), nearest first, three per scope as today; `show` memoizes loading. A handle in several scopes opens the nearest. The `from repository` mark prints in every detail level, `--detail paths` included; a parent without `.git` above it counts as untracked, one where git fails counts as tracked. Results already asked through `--project` or `--all-projects` are not repeated. There is no `--scope project` option to keep.
Check: golden outputs with and without parents (byte-identical without); the gate above; a tracked parent record shows its mark; the sandbox test of task 1 covers both commands.

### Task 6: Usage log

*Done 2026-12-02, memory-cli PR 9 (not merged or released).*

Each search logs a `parents` count, zero included, and the scope of each memory returned, so the two-week count can be read; `show` logs parent handles.
Check: a test per case, zero included.

### Task 7: Skill, docs, release

In this repository: the `memory` skill says search covers parent folders; a short page in `plugins/memory/docs/`; changelog; `cli-version` raised to 0.3.0. The minimum in `hooks/cli.sh` stays at 0.2.0: its gate is the protocol revision, which 0.3.0 does not change, so a CLI without parents still works; the skill line names 0.3.0 instead. Release memory-cli, then this plugin, then update the installed CLI and plugins.
Check: host tests; `validate.py`; one trigger eval case of the `memory` skill if its description changes.

## Kill criteria

Those of ADR 0047 § Revisit if. The safety ones (a write, an echo, an unmarked tracked record, any byte or mtime change in a parent folder during tests) stop and revert at once. The count (fewer than 20 searches in projects with parents in two weeks means "no evidence") starts when a project with parents is first used: today no registered project is nested, so the expected beneficiary is a session in `packages/memory-cli/`.
