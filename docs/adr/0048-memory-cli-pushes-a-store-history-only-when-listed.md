# 0048 `memory-cli` pushes a store's history, only for a store its user listed

Status: accepted · Date: 2026-12-02 · Amended by 0050

## Context

- The store's history is local by design: `mem` commits at three points ([plan](../superpowers/plans/done/2026-11-17-memory-store-git.md)), and a remote was left for later (stage 7 of the [memory plan](../superpowers/plans/2026-11-17-memory-plugin.md), `docs/backlog.md`).
- On 2026-12-02 the owner's store had 57 commits that were not on its private remote; the last push was by hand on 2026-11-23. Nothing showed the gap, because commits kept landing.
- The engine disables git hooks in its own commits (`core.hooksPath=`), so a `post-commit` hook in the store cannot push.
- Trials and tests copy stores with their `.git`, remote included: a switch that travels with the folder would let a copy push to the real remote.
- The session-end hook gives the detached commit 30 seconds in total.

## Decision

Owner decision of 2026-12-02: the push belongs in `memory-cli`, as an option. The form below is the agent's proposal, accepted the same day with the release (memory-cli 0.4.0).

- **Opt-in, per store path.** The file `push` in the configuration folder (`~/.config/agent-memory/push`, beside `store` and `runner`) holds one store path per line. A line counts only if, stripped, it is absolute and its text equals the store's resolved path: blank, relative and `~` lines never match, and the line itself is never resolved, so a symlink pointed elsewhere later does not match. No file, no push. Never under `MEM_SANDBOX=1`: the commit still happens.
- **Where.** In the function the three commit points share (`_commit_points`), so also for the background passes that commit through `mem history commit` (`mem-auto`, `mem-integrate`, `mem-synthesize`). It pushes only when the current branch is ahead of its upstream, also when there was nothing to commit, so a push that failed offline is retried.
- **How.** `push --no-follow-tags --recurse-submodules=no <remote> HEAD:<upstream branch>`: never forced, never a fetch or merge; an upstream in the same repository (remote `.`) is refused. It runs after the commit lock is released, under a push lock of its own that skips when busy. It never prompts: `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS` empty, `SSH_ASKPASS_REQUIRE=never`, no standard input, its own session; `GIT_SSH_COMMAND` is never set, so the user's `core.sshCommand` holds. It takes 15 seconds at most; on the timeout, SIGTERM, SIGINT or SIGHUP the whole process group is killed.
- **Signal.** A marker in `.git/` is written before the attempt and removed when the branch is not ahead any more; a listed store with no upstream or a detached HEAD keeps it. The session start text prints one fixed line while the marker is over 60 seconds old and the store is still listed (file reads only, no git). `mem history commit` prints `mem: history: pushed` on stderr after a push.
- **Failure.** The commit stands and no exit code changes. Stderr (silent in the hook) and the usage log get one fixed word (`rejected`, `timeout`, `auth`, `network`, `no-upstream`, `other`), never git's text, so no URL, credential or remote text reaches a log or the session.

## Alternatives

| Option | Rejected because |
|---|---|
| A push in the plugin's session-end hook | Owner chose the engine; it would miss commits made by hand or by a curation pass until a session ends |
| A systemd timer | One machine only, and not shipped |
| `git config mem.push true` in the store | A copy of the store keeps the setting and the remote, and would push from a trial |
| A `mem history push` command | `mem history commit` already retries; a second command adds surface (and `mem.py` is at its line ceiling) |
| Allow git hooks in the store's commits | The engine disables them so a user's hook cannot hang a commit |

## Consequences

- With the option on, notes and memories leave the machine at each commit point: `PRIVACY.md` says so.
- `mem history commit` and `mem curate --done` can take up to 15 seconds longer without a network.
- A remote that moved ahead (a second machine) rejects the push, and the session start line stays until the user reconciles it: two-way sync is not part of this.
- `pre-push` hooks (secret scans, LFS) do not run, because the engine disables hooks; a `GIT_SSH_COMMAND` set in the environment is dropped with the other `GIT_*` variables, so use `core.sshCommand`.
- A SIGKILL of `mem` can leave the push running; a mistyped path in `push` gives no signal (the check is `mem history commit`, which prints `pushed`).
- Project memories (`.memory/`) are outside the store and stay without a remote.

## Revisit if

- A second machine writes to the same store (needs fetch and merge), or the session start line shows for more than 7 days in the owner's use.
- A commit point is cut by the 30-second limit (a `started` without `done` in the hook log) on a day the option is on.
