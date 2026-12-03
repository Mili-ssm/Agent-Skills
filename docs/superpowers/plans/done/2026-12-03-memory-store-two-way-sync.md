# Memory Store Two-Way Sync Implementation Plan

Status: done (2026-12-03: engine released as memory-cli 0.6.0; plugin task 7b released in memory 0.28.0; open: the deferred findings below and the first week of real use, ADR 0050 § Revisit if) · Engine work in the `memory-cli` repository

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A store listed for push stays consistent when two machines write to it: each commit point and each session start fetches, merges and pushes, and a conflict it cannot merge is aborted and reported, never committed.

**Architecture:** `core/store_git.py` gains guards (no commit or push during a merge or rebase, no conflict markers committed) and a `sync` step (fetch, merge, push) that replaces `push_if_ahead` at commit points. Memory files merge through a git merge driver that understands the front matter (`memories/merge3.py`); every other file uses git's text merge. A conflict aborts the merge and leaves a marker the session start reports.

**Tech Stack:** Python 3.12+, git CLI, PyYAML, pytest (`slow` marker for tests that spawn the engine), Ruff, basedpyright.

**Spec:** this file, § Design (owner decisions of 2026-12-03); evidence: the two-clone experiment reported in that session (push `rejected` forever; conflict markers committed and pushed on top of a half-done merge). ADR 0048 `Revisit if` ("A second machine writes to the same store") is met; Task 8 records ADR 0050.

## Execution record (2026-12-03)

Engine branch `feat/store-two-way-sync` of `memory-cli` (23 local commits on `main` 0ffd333, head eec5cd5); outer branch `feat/memory-store-sync`. Nothing pushed. The rulings that changed the design are in the table below and in ADR 0050; the findings left open are in § Deferred findings; the per-task review ledger was local scratch and is deleted.

| Task | State | Departure from the text below |
|---|---|---|
| 1–4 | done, reviewed, fixed | `merge_texts` takes `scope` (always `"global"` from the driver); of the derived fields a merge only clears `valid_until` of a record the union establishes (applying all of `standing_changes` overwrote the other side's `released`); byte-equal sides return ours |
| 5 | done, two review rounds | Split in two; a merge that cannot finish is rolled back exactly (index first, then the files the merge wrote), where the text below says the commit is refused; the append rule of bodies holds for an empty base body (found by the experiment rerun) |
| 6 | done | Diverged line reworded ("the same file in ways mem cannot merge"); a third line names a stopped merge or rebase |
| 7 | done: engine part (`--point start|end`) and 7b | 7b: new script `plugins/memory/hooks/session-start-sync.sh` with its own `SessionStart` entry (`startup` only), tests in `plugins/memory/tests/hooks/test_session_start_sync.py`, pin `plugins/memory/tests/cli-version` at 0.6.0 (engine released as 0.6.0, 2026-12-03); host suite 295 passed against it; Codex wiring (`hooks/codex.json`) left unchanged: follow-up |
| 8 | done | ADR 0050, the engine README and changelog, the plugin docs (`plugins/memory/docs/store-and-records.md` § History and its notices table) and the plugin changelog (`[Unreleased]`) |
| added | done | `core/store_git.py` became the package `core/store_history/` (`git_run`, `merge_apply`, `commit`, `sync`), a pure refactor after it passed 1,100 lines; the budget of 25 s runs from the start of the commit point |

Checks at the engine head eec5cd5 (2026-12-03): `uv run pytest tests -q -n auto` 3624 passed; `ruff check`, `ruff format --check` and `basedpyright` clean. Task 7 is split in this record: 7a is its engine lines (`--point`), 7b its plugin lines. The Design table and the task texts below keep the plan as approved; where they differ from this record, the record and ADR 0050 hold.

Next, in order: owner's yes to push and open the pull requests (the engine is released as 0.6.0; the plugin commits wait on `feat/memory-store-sync`); release `memory` (version bump, changelog heading); the same start sync for Codex (`hooks/codex.json`, `MEM_HOST=codex`; the script already reads Codex options); list the owner's second machine and read the hook log after a week (ADR 0050 § Revisit if).

## Deferred findings (low, none blocks; take one when its file is next touched)

| Where (memory-cli) | Finding |
|---|---|
| `commands/admin.py` | `mem history bogus` lists the hidden `merge-file` among the choices |
| `core/store_history/merge_apply.py` | A marker whose new commit was pruned only resets the index |
| `commands/common.py` | `held back:` after `busy` may print the list of an older commit |
| `core/store_history/merge_apply.py` | A writer's delete of a file the merge also deletes comes back until the next sync; file modes are not compared |
| `commands/common.py` | A quiet hook run during a stopped merge writes no usage-log warning |
| `session/notices.py`, `core/store_history/commit.py` | The stopped-merge texts name only merge and rebase; cherry-pick and revert trigger them too |
| `notes/check.py` | The conflict-marker scan skips hidden folders, as the file-size rule does (ruled: a store tracks no notes there) |
| `tests/core/` | `hook_records` is duplicated in `test_store_git.py` and `test_store_sync.py` |
| `tests/capture/test_capture_auto.py` | A timing race made one release job fail (fixed in memory-cli PR 18) |
| plugin `hooks/codex.json` | The session start sync is not wired for Codex; the script already reads Codex options |
| plugin `hooks/cli.sh` | The launcher gates on the protocol, not on 0.6.0: with an older engine the start sync does nothing and says nothing |

## Design

| Decision | Value | Reason |
|---|---|---|
| Integration | A merge of the upstream computed off the working tree (`git merge-tree --write-tree -X no-renames`, `commit-tree`), then applied in one short step (`read-tree -m -u`, `update-ref`); never rebase, never `git merge` | One three-way merge per file; a conflict or a kill during the computation leaves the index and the working tree untouched (pre-mortem 2026-12-03: `git merge` cut by a timeout left `index.lock` and a half-merged tree); no rename pairing between similar memory files |
| Same memory changed on both machines | Merged by the driver (owner, 2026-12-03); free text changed differently on both sides is a conflict | Two `observe` on one memory are the normal case and must not need a hand merge |
| When | Every commit point, and a detached run at session start (owner, 2026-12-03) | A machine that only reads still gets the other machine's memories |
| Opt-in | The existing `push` config file: a listed store syncs both ways | One switch; a store that is not listed never touches the network |
| Unmergeable conflict | Nothing is applied; marker `.git/mem-diverged`, one session start line; local commits stay | Nothing is lost and nothing half-merged is committed |
| Git's text | Every git call runs with `LC_ALL=C`; outcomes are read from exit codes where git gives one | The owner's locale is `es_ES.UTF-8`: a match on English text fails there (pre-mortem) |
| Writer race | Accepted and stated in ADR 0050: a memory writer takes no commit lock, so a write that lands between `read-tree`'s check and its write can be lost | The window is one `read-tree` call; closing it means every writer takes the lock, a larger change with its own revisit line |
| Driver registration | `.git/config` and `.git/info/attributes`, rewritten by every sync | Both are local to a clone, so a clone without `mem` falls back to a text merge that aborts |
| Surface | No new owner command: `mem history commit` runs the whole cycle; `mem history merge-file` is internal | ADR 0048 rejected `mem history push` as added surface |

## Global Constraints

- Engine code lives in the nested repository `packages/memory-cli` (branch `feat/store-two-way-sync` from `main`); plugin and docs changes in the outer repository (branch `feat/memory-store-sync` from `dev`). No push and no pull request without the owner's yes.
- Never under `MEM_SANDBOX=1`, never for a store not listed in the `push` file: no fetch, no merge, no push.
- No network call may block the session start text (budget 0.5 s): the session start sync is detached.
- Git's text never leaves `store_git.py`: outcomes are fixed words (`pushed`, `rejected`, `timeout`, `auth`, `network`, `no-upstream`, `diverged`, `busy`, `other`).
- Never a force push, never a rebase, never `reset --hard`.
- Each git call keeps `TIMEOUT = 10`; the fetch, the merge computation and the push run in their own process group like `_run_push`. `FETCH_TIMEOUT = 8`, `MERGE_TIMEOUT = 15`, `PUSH_TIMEOUT = 15`. The detached commit has 30 s in total: a cut may land anywhere, so every step must be safe to kill.
- `memory_cli/mem.py` is at its line ceiling (`tests/architecture/test_mem_line_ceiling.py`, `CEILING = 1180`, "it only goes down"): new parser lines go to the command's module, never to `mem.py`, and the ceiling is not raised.
- Unit tests touch no network: remotes are local bare repositories (`tests/support/push.py`). Tests that spawn `mem` carry `@pytest.mark.slow`.
- Checks, from `packages/memory-cli`: `uv run pytest tests -q -n auto`, `uv run ruff check . && uv run ruff format --check .`, `uv run basedpyright`. From the outer repository: `python3 scripts/validate.py`, `claude plugin validate .`.
- Each engine change adds a line under `## [Unreleased]` in `packages/memory-cli/CHANGELOG.md`; the plugin change adds one in `plugins/memory/CHANGELOG.md`.

## Review Focus

1. A file changed in the working tree (held back, or written since the commit) that the merge also changes: the sync reports `busy`, the local text survives, and a `busy` that repeats reaches the session start. Test in Task 5.
2. A clone where `mem` moved (upgrade, another interpreter path): the driver line is stale; the sync rewrites it before merging. Test in Task 4.
3. The sync is killed between `read-tree` and `update-ref`: the next commit point finishes the merge before it commits anything, so no count is added twice. Test in Task 5.
4. A memory deleted on one machine and observed on the other: a modify/delete conflict the driver never sees; it ends as `diverged`, not as a crash. Test in Task 5.
5. A memory file that does not parse on one side (hand edit), or a record merged or superseded on one machine and observed on the other: a conflict, never a guess. Tests in Task 3.

---

### Task 1: Refuse to commit or push during a merge or rebase

**Files:**
- Modify: `memory_cli/core/store_git.py` (`_commit`, `push_if_ahead`)
- Test: `tests/core/test_store_git.py`

**Interfaces:**
- Produces: `store_git.integration_in_progress(store: Path) -> bool` (true when `.git/MERGE_HEAD`, `.git/CHERRY_PICK_HEAD`, `.git/REVERT_HEAD`, `.git/rebase-merge` or `.git/rebase-apply` exists, or `git ls-files -u` prints anything).

- [x] **Step 1: Failing tests** `test_commit_refuses_during_a_merge`, `test_commit_refuses_during_a_rebase`, `test_push_is_skipped_during_a_merge`: build a conflict between two branches of a store, leave the merge (then the rebase) stopped, call `commit_if_changed`; assert it returns None, `report` got `"a merge or rebase is in progress: finish or abort it, then run mem history commit"`, `git rev-parse HEAD` is unchanged and `MERGE_HEAD` still exists. `push_if_ahead` returns `"other"` and the remote head is unchanged.
- [x] **Step 2: Run** `uv run pytest tests/core/test_store_git.py -q -k "during_a"`; expected: 3 failures.
- [x] **Step 3: Implement** `integration_in_progress`; `_commit` raises `GitError` with that text after taking the lock and before `_stage`; `push_if_ahead` returns `"other"` before `_plan` when it is true. `_env()` sets `LC_ALL=C` for every git call (drop the duplicate from `_push_env`); add `test_git_text_is_english_under_another_locale` (with `LANG=es_ES.UTF-8` in the environment, `_env()["LC_ALL"] == "C"`).
- [x] **Step 4: Run** the same command (pass), then the three checks of Global Constraints.
- [x] **Step 5: Commit** `fix: refuse a history commit or push during a merge or rebase`.

### Task 2: Hold back conflict markers and unreadable memories; `mem check` reports them

**Files:**
- Modify: `memory_cli/notes/check.py` (`check`, `invalid_changed`), `memory_cli/commands/read.py` (`cmd_check`)
- Create: `memory_cli/core/conflict_markers.py`
- Test: `tests/notes/test_check_conflicts.py`, `tests/core/test_store_git.py`

**Interfaces:**
- Produces: `conflict_markers.has_markers(text: str) -> bool` (a line starting with `<<<<<<< ` and a later line starting with `>>>>>>> `); `check(root)` adds one problem per tracked text file with markers (`conflict markers left in the file`) and one per file under `memories/` whose front matter does not parse (`memory does not parse: <error>`).

- [x] **Step 1: Failing tests**: a memory file with markers in its front matter and a note with markers in its body each give one problem from `check`, `mem check` exits 1 naming the path, and `commit_if_changed(validate=invalid_changed(store))` leaves both files out of the commit and lists them in `held_back`. A fenced code block that shows `<<<<<<< HEAD` inside a note still counts (stated limit: reword the note).
- [x] **Step 2: Run** `uv run pytest tests/notes/test_check_conflicts.py -q`; expected: failures.
- [x] **Step 3: Implement**. Memory parsing reuses `memories.parse.load_memories` (`Memory.error`).
- [x] **Step 4: Run** (pass) and the three checks.
- [x] **Step 5: Commit** `fix: mem check and the history commit catch conflict markers and unreadable memories`.

### Task 3: Three-way merge of a memory file

**Files:**
- Create: `memory_cli/memories/merge3.py`
- Test: `tests/memories/test_merge3.py`

**Interfaces:**
- Consumes: `memories.parse._split`, `memories.write._render` (or the front matter dump it uses), `core.yaml_load.safe_load`.
- Consumes also: `memories.sightings.merged_log`, `memories.sightings.standing_changes` (read both before use: adapt the call, keep the rule).
- Produces: `merge3.merge_texts(base: str | None, ours: str, theirs: str, today: datetime.date) -> str | None`; None means a conflict. `base` is None when both sides added the file.

Rules, per front matter key and for the body (`b`, `o`, `t` = base, ours, theirs):

| Field | Rule |
|---|---|
| `observed` | `b + (o - b) + (t - b)`; without a base, `max(o, t)` |
| `sources`, `log`, `distinct_from` | three-way set merge keeping ours' order, then theirs' new entries; an entry one side removed and the other left alone is removed |
| `versions` | the same set merge, sorted by its leading date |
| `created` | the earlier date |
| `last_observed`, `reviewed`, `reworded`, `reword_failed`, `owner_confirmed`, `refuted`, `released` | the later date; present beats absent |
| `valid_until` | changed on one side: that side; changed on both: absent (cleared) wins, else the later date |
| `status` | one side left `active` (changed to `refuted`, `superseded` or `forgotten`): that status when the other side is byte-equal to the base, else conflict (the other side's evidence belongs on the record that replaced it); changed on both to different values: conflict |
| `log` | the union, passed through the rule of `sightings.merged_log` (one entry per session and outcome, the earlier day kept) |
| derived fields | after the merge, apply `sightings.standing_changes(None, merged, today)` so a record the union of sessions establishes loses its end date as a local sighting would; `today` is a parameter |
| every other key, known or unknown (`claim`, `context`, `kind`, `short`, `topic`, `superseded_by`, `weight`, ...) | changed on one side: that side; equal on both: that value; different on both: conflict |
| body | the same scalar rule, except when both bodies start with the base body: base, then ours' added text, then theirs' added text |
| any side unreadable | conflict |

- [x] **Step 1: Failing tests**, one per row, with these pinned cases: base `observed: 1`, both sides 2, result 3; sources `[a]`, ours `[a, b]`, theirs `[a, c]`, result `[a, b, c]`; `valid_until` cleared on ours and extended on theirs, result absent; claim reworded differently on both, None; both sides append a sighting note to the body, both notes kept in order; theirs with broken YAML, None; ours `status: superseded` and theirs with one more source, None; ours superseded and theirs equal to the base, ours; a transcript record with one session on each side that the union establishes has no `valid_until`; the same session and outcome logged on both sides appears once; `ours == theirs`, ours returned byte for byte; the result parses with `memories.parse` and keeps unknown keys.
- [x] **Step 2: Run** `uv run pytest tests/memories/test_merge3.py -q`; expected: import error.
- [x] **Step 3: Implement** as pure functions (no git, no file access).
- [x] **Step 4: Run** (pass) and the three checks.
- [x] **Step 5: Commit** `feat: three-way merge of a memory file`.

### Task 4: Merge driver command and its registration

**Files:**
- Modify: `memory_cli/commands/admin.py` (`cmd_history` and the `history` subparser lines, moved out of `mem.py` into a function there so `mem.py` shrinks), `memory_cli/core/store_git.py`
- Test: `tests/core/test_merge_driver.py`

**Interfaces:**
- Consumes: `merge3.merge_texts`.
- Produces: `mem history merge-file <base> <ours> <theirs>` (hidden from help: writes the result over `<ours>` and exits 0; on a conflict or any error it runs `git merge-file <ours> <base> <theirs>` so `<ours>` holds both versions between conflict markers, and exits 1; an empty `<base>` means no base); `store_git.ensure_merge_driver(store: Path) -> None`, which sets `merge.mem-memory.name` and `merge.mem-memory.driver` in `.git/config` to `<absolute interpreter> -I -m memory_cli.mem history merge-file %O %A %B` (shell-quoted; `-I` keeps the store folder, where git runs the driver, off the import path) and keeps the line `memories/*.md merge=mem-memory` in `.git/info/attributes`. Idempotent; a different existing value is replaced. `.merge_file_*` joins the store's ignore lines (`ensure_ignored`).

- [x] **Step 1: Failing tests** (`slow`): two branches of a store each `observe` the same memory; after `ensure_merge_driver`, `git merge-tree --write-tree -X no-renames A B` exits 0 and the file in the tree it prints has `observed: 3`; with the claim changed differently it exits 1; a hand `git merge` of that case leaves both claims between markers in the file. A `yaml.py` planted in the store root is not imported by the driver. `ensure_merge_driver` twice leaves one attributes line; a stale driver path is replaced. This test is the spike of the design: if `merge-tree` does not run the driver from `.git/info/attributes`, stop and report (kill criterion).
- [x] **Step 2: Run** `uv run pytest tests/core/test_merge_driver.py -q`; expected: failures.
- [x] **Step 3: Implement**.
- [x] **Step 4: Run** (pass) and the three checks.
- [x] **Step 5: Commit** `feat: git merge driver for memory files`.

### Task 5: Sync at commit points: fetch, merge, push

**Files:**
- Modify: `memory_cli/core/store_git.py` (new `sync`, `_run_fetch`; `_failure_word`), `memory_cli/commands/common.py` (`_push_after` calls `sync`)
- Test: `tests/core/test_store_sync.py`, `tests/support/push.py` (add `clone(remote: Path, to: Path) -> Path`)

**Interfaces:**
- Consumes: `integration_in_progress`, `ensure_merge_driver`, `_lock`, `_push_locked`'s lock file (one sync at a time).
- Produces: `store_git.sync(store: Path, env: Mapping[str, str] | None = None) -> str | None`, the same contract as `push_if_ahead` plus the words `diverged` and `busy`; `store_git.diverged(store: Path) -> bool` (marker `.git/mem-diverged`, file stat only). `push_if_ahead` stays as the push step `sync` calls.

- Produces also: `store_git.finish_interrupted_merge(store: Path) -> None`, called by `_commit` (under the commit lock, before `_stage`) and by `sync`.

Order inside `sync`, under the push lock: not listed or no upstream: as today. `integration_in_progress`: return `other`. `ensure_merge_driver`. `_run_fetch` (`git fetch --no-tags --recurse-submodules=no <remote> <ref>`, the envelope of `_run_push`, `FETCH_TIMEOUT`); a failed fetch returns its word and pushes nothing. When `HEAD..@{u}` is not empty:

1. Compute, with no lock and nothing touched: when `@{u}..HEAD` is empty the new commit is `@{u}` (fast-forward); else `git merge-tree --write-tree -X no-renames HEAD @{u}` in its own process group under `MERGE_TIMEOUT`. Exit 1 (conflicts): touch `.git/mem-diverged`, return `diverged`. A timeout: `timeout`. Histories with no common commit: `other`. Exit 0: `git commit-tree <tree> -p HEAD -p @{u} -m "sync: merge <remote>/<branch>"`.
2. Apply, under the commit lock: `finish_interrupted_merge`; if HEAD moved since step 1, return `busy` (the next point retries); write `.git/mem-merging` holding `<old head> <new commit>`; `git read-tree -m -u <old head> <new commit>`; a non-zero exit means local changes would be overwritten: remove the marker, touch the pending marker, return `busy`; `git update-ref HEAD <new commit> <old head>`; remove `.git/mem-merging`; clear `.git/mem-diverged`.

`finish_interrupted_merge`: with a `.git/mem-merging` marker whose old head is still HEAD, run the `read-tree` and `update-ref` of step 2 again and remove the marker (when `read-tree` refuses, `_commit` raises `GitError("a store merge was interrupted: run mem history commit again")` and commits nothing); a marker whose old head is not HEAD is removed. Then the push step. `_failure_word` matches `rejected` only on `[rejected]`, `non-fast-forward`, `fetch first`; `[remote rejected]` is `other`. `mem history commit` prints after `busy` the held-back paths (`held_back`), when there are any.

- [x] **Step 1: Failing tests** with clones A and B of one bare remote: (a) different memories on each: B's `sync` returns `pushed`, the remote and both clones hold both files after A syncs; (b) the same memory observed on both: `pushed`, `observed: 3`; (c) the claim changed differently: `diverged`, B's HEAD, index and working tree unchanged, marker present, B's commit kept; a later remote fix clears the marker on the next good sync; (d) a file deleted on A and observed on B: `diverged`; (e) B's working tree has an uncommitted change to a file the merge touches, run with `LANG=es_ES.UTF-8`: `busy`, the change is intact, the pending marker exists; (f) a `.git/mem-merging` marker left after `read-tree` and before `update-ref` (simulate by running step 2 up to `read-tree`): the next `commit_if_changed` finishes the merge first, HEAD is the merge commit and a later sync leaves `observed: 3`, not 4; (f2) the owner's own stopped `git merge`: `other`, untouched; (g) not listed, or `MEM_SANDBOX=1`: None and no fetch (the remote-tracking ref is unchanged); (h) fetch timeout (an `ssh://` remote with `core.sshCommand` set to a script that sleeps): `timeout`, nothing applied; (i) stderr `! [remote rejected] main -> main (pre-receive hook declined)` gives `other`; (j) two memory files with near-identical front matter, one deleted and one added on A, the deleted one observed on B: `diverged`, never a merge into the new file; (k) B only behind: fast-forward, no merge commit.
- [x] **Step 2: Run** `uv run pytest tests/core/test_store_sync.py -q`; expected: failures.
- [x] **Step 3: Implement**.
- [x] **Step 4: Run** (pass), then the whole suite and the three checks.
- [x] **Step 5: Commit** `feat: a listed store fetches and merges before it pushes`.

### Task 6: Session start line for a diverged store

**Files:**
- Modify: `memory_cli/session/notices.py` (`_unpushed_line`)
- Test: `tests/session/test_session_index_due.py`

**Interfaces:**
- Consumes: `store_git.diverged`.

- [x] **Step 1: Failing test**: with the marker, `store_due_lines` holds exactly `History: this store and its remote changed the same text: merge by hand in the store folder (git merge), then run mem history commit.` and not the pending line; without it and with an aged pending marker, the line now reads `History: the store is not in step with its remote since the last attempt: run mem history commit, it prints the cause.` (it also covers a repeated `busy`).
- [x] **Step 2: Run** `uv run pytest tests/session/test_session_index_due.py -q`; expected: 1 failure.
- [x] **Step 3: Implement** (file stat only: no git at session start).
- [x] **Step 4: Run** (pass) and the three checks.
- [x] **Step 5: Commit** `feat: session start reports a diverged store`.

### Task 7: Detached sync at session start (plugin)

**Files:**
- Modify (engine): `memory_cli/commands/admin.py` (`_history_commit` and the parser function of Task 4: option `--point start|end`, default `end`; the commit message reads `session start ...` and the hook log record names `session-start` for `start`; while `auto_state.run_lock_held` the start run exits at once, as the end run does: the automatic pass commits and syncs itself)
- Modify (outer repository): `plugins/memory/hooks/hooks.json` or the session start script that already runs, following the detached pattern of `plugins/memory/hooks/session-end.sh` (`timeout 30 ... history commit --hook --detached --point start`, in the background, output discarded)
- Test: `tests/core/test_store_sync.py` (engine), `plugins/memory/tests` (the hook suite that covers `session-end.sh`)

- [x] **Step 1: Failing tests**: `mem history commit --hook --detached --point start` on clone B after A pushed leaves B with A's memory and exits 0; the session start hook returns before a remote that sleeps 5 s answers (the hook's added time under 0.5 s) and prints nothing extra; a `history commit --hook` started while the start run holds the commit lock ends with exit 0 and its changes are committed by the next point (nothing lost).
- [x] **Step 2: Run** both suites; expected: failures.
- [x] **Step 3: Implement**. The engine version the plugin requires rises with the release, not in this task.
- [x] **Step 4: Run** the engine suite, the plugin host suite (command in the outer `CLAUDE.md`, row "Memory plugin"), `python3 scripts/validate.py`, `claude plugin validate .`.
- [x] **Step 5: Commit** in each repository: `feat: sync the store at session start`.

### Task 8: ADR 0050, docs and changelogs (written by the coordinator)

**Files (outer repository unless noted):**
- Create: `docs/adr/0050-a-listed-store-syncs-both-ways.md` (`Amends 0048`; update the Status line of 0048)
- Modify: `plugins/memory/docs/store-and-records.md` § History and the notices table, `packages/memory-cli/README.md` § "Push the history to a remote", both `CHANGELOG.md` files, `docs/backlog.md` (the multi-machine row; move its dates), the stage table of `docs/superpowers/plans/2026-11-17-memory-plugin.md`

- [x] **Step 1:** Write the ADR: Context (the experiment), Decision (§ Design), Alternatives (rebase; abort always; commit points only; union merge), Consequences (a network call per session; merge commits in the history; the writer race; content from the remote now enters sessions, so whoever can push to the remote can add a memory), Revisit if (a `diverged` line more than once a month; a sync cut by the 30 s limit; a lost update traced to the writer race). Kill criteria: an `observed` above the record's distinct sessions or duplicated body text in a merged record (empty the `push` list); `diverged` without a real conflict or an `index.lock` older than 60 s more than once a week (back to push only); hook log `started` without `done` on over 5% of sync runs (re-plan the time budget).
- [x] **Step 2:** Update the docs; state the limits: text changed on both machines needs a hand merge; notes use git's text merge. The changelog entries say that a store already listed for push starts to fetch and merge with this version, and how to stop it (remove its line).
- [x] **Step 3:** Run `python3 scripts/validate.py` and `claude plugin validate .`.
- [x] **Step 4:** Commit `docs(memory): ADR 0050, a listed store syncs both ways`.

## Closing check

- [x] Rerun the two-clone experiment of 2026-12-03 with the new build (2026-12-03, at 03744ac): scenarios 1, 5a, 5b, a real conflict, markers in a memory and one-machine concurrency matched; the same memory observed on both machines gave `observed: 3` only with a base body, which the final fix (3f00d91) covers with an end-to-end test.
