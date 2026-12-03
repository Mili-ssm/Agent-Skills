# 0050 A store listed for push syncs both ways: fetch, record-level merge, push

Status: accepted · Date: 2026-12-03 · Amends 0048

## Context

- ADR 0048 pushes a listed store and never fetches; its `Revisit if` names "a second machine writes to the same store". The owner asked on 2026-12-03 for safe simultaneous use from several machines, and plans to keep project memories in the store and to use it from dev containers ([plans](../superpowers/plans/done/2026-12-03-memory-project-in-store.md)).
- Experiment, 2026-12-03, two clones of one bare remote, memory-cli 0.5.0: the second machine's push was `rejected` on every commit point, with a session line whose advice could not fix it; two `observe` on one memory conflicted and a hand merge kept 2 of 3 observations; a commit point that ran on top of a stopped merge or rebase committed the conflict markers and pushed them; `mem check` did not see markers and search skipped the file.
- Pre-mortem, 2026-12-03: the owner's locale is `es_ES`, so matching git's text fails; a `git merge` cut by the 10 s limit leaves `index.lock` and a half-merged tree; git pairs similar memory files as renames.
- Assumption: one owner uses the store; whoever can push to its remote is trusted as the owner is.

## Decision

1. A store listed in the `push` file (ADR 0048) syncs both ways at every commit point (memory-cli after 0.5.0) and, detached, at session start once the plugin's hook starts that run (owner, 2026-12-03; task 7b of the plan, after the engine release): fetch, merge the upstream, push. No new opt-in and no new command; never under `MEM_SANDBOX=1`.
2. The merge is computed away from the working tree (`git merge-tree --write-tree -X no-renames`, `commit-tree`) and applied in one locked step (`read-tree -m -u`, `update-ref`). Never a rebase, a force push or `git merge`. Every git call runs with `LC_ALL=C`; outcomes are read from exit codes, and only the cause of a failed fetch or push is named from git's English text.
3. Memory files merge through a driver that reads the front matter (owner, 2026-12-03): counters add both increments, lists unite, dates take the rule of their field, notes that both sides appended to the body are both kept, and any other text changed differently on both sides, a status left on one side with any change on the other, or an unreadable side is a conflict. Other files use git's text merge. The driver is registered per clone (`.git/config`, `.git/info/attributes`) by every sync.
4. A conflict applies nothing: the store keeps its commits, a marker makes the session start say so, and the owner merges by hand. A merge interrupted while it is applied is finished before the next commit, or rolled back exactly when it cannot finish.
5. Guards, for every store with a history: no commit or push while a merge or rebase is stopped in it; files with conflict markers and memory files that do not parse are held back and reported by `mem check`; the session start names a stopped merge or rebase.
6. A commit point and its sync share a 25 s budget inside the 30 s of the detached commit; a step with under 2 s left is skipped and reported as `timeout`. Only the step that applies a merge is never cut: the marker recovers a kill there.

## Alternatives

| Option | Rejected because |
|---|---|
| Rebase local commits on the upstream | Replays every local commit, each able to conflict; an abort in the middle is harder to make safe |
| `git merge` in the working tree | Holds `index.lock` and rewrites files while it runs: a timeout or kill leaves a half-merged tree (pre-mortem) |
| Abort on any change to the same memory | Two `observe` on one memory are the normal case: the owner would merge by hand often |
| Sync at commit points only | A machine that only reads would see the other machine's memories one session late |
| `merge=union` attributes | Duplicates front matter lines such as `observed:` |
| A second opt-in for fetch | One switch per store is the contract of ADR 0048; the changelog tells a listed store that it now fetches |

## Consequences

- A listed store makes a network call per session start and per commit point; its history gains merge commits.
- Content from the remote now enters sessions: a memory pushed to the remote loads on every machine.
- Accepted risk: a memory writer takes no commit lock, so a write that lands inside the step that applies a merge (the one `read-tree` call) or inside the rollback of one (between its check of a file and its write) can be lost or undone. Closing it means every writer takes the lock.
- Notes changed on both machines in the same lines, and memory text reworded on both, need a hand merge.
- The plugin's session start hook needs memory-cli with `--point`, so it follows the engine release.
- Detail for users: the engine's README, "Sync the history with a remote"; the plugin's [store and records](../../plugins/memory/docs/store-and-records.md#history) page still describes push only until task 7b updates it; plan and review record: [two-way sync plan](../superpowers/plans/done/2026-12-03-memory-store-two-way-sync.md).

## Revisit if

- The diverged line shows more than once a month. Without a real conflict, more than once a week: back to push only (kill criterion).
- A merged record shows an `observed` above its distinct sessions or duplicated body text: empty the `push` list first (kill criterion).
- Hook log `started` without `done` on over 5% of sync runs: re-plan the time budget. An `index.lock` older than 60 s after a sync, more than once a week: back to push only (kill criterion).
- A lost update is traced to the writer race.
- A second person writes to the same remote (the trust assumption ends).

## Review 2026-12-03

The plugin's session start sync (task 7b) shipped in memory 0.28.0, and the plugin page describes the two-way sync. Limit found on 2026-12-03: two machines that write byte-identical changes to one memory are not merged by the driver, because git does not call it for identical changes.
