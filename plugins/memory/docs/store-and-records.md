# Records, stores, import and history

Where memories and notes live, how a folder is chosen, how to bring in an older folder of notes, and the store's git history. Back to the [overview](../README.md).

## Two kinds of record, two scopes

| | Note | Memory |
|---|---|---|
| What | A general statement with its source | Something seen or decided once, in a context: experience, not fact |
| Where | The store | The project's `.memory/` folder by default; a global folder with `--global` |
| Written with | `mem new` (a paper or other source is a `literature` note with its `--url`; `mem fetch-sources` keeps a local copy outside git and `mem passages` reads it) | `mem remember`, `mem observe` (kinds: decision, constraint, pitfall, lesson, finding, document, state) |

`mem search` prints matching memories first, labelled `[memory: kind, observed N, created DATE, until DATE, …]` (`until` only when an end date is ahead), then notes; it shows 3 memories per scope and says how many more match, and hides notes scoring under half the top one (`--all-notes`). `mem memories` lists one line per memory, 50 by default unless `--kind` or `--names` is given (`--limit N`, `--limit 0` lists all, `--offset N`, `--full`). Commands that rewrite a memory take a store-wide lock and wait up to 2 s; a busy lock exits 6 with nothing written, and a retry is safe. Notes and memories with CRLF line endings or a BOM are read and edited like any other.

## Folders and how they are set

| Folder | Set by | Notes |
|---|---|---|
| Store (notes) | Nothing to set: the default store is created on first use (`mem init`). Or the plugin option `store`, `MEM_STORE`, `--root`. Every entry point resolves it as `--root` > `MEM_STORE` > config file `store` (first line) > the default store, which counts only with its `mem-store.yaml` | A store is read-only unless it holds a `mem-store.yaml` marker; the default one has it. An existing folder of notes without the marker is never made writable by this tool. For a backup on a remote, see [History](#history) |
| Global memories | Plugin option `memories`, or `MEM_MEMORIES`; else `memories/` in a writable store | May not be inside a read-only store. Nothing specific to a project belongs here. `mem terms add <term>` lists a hard term (a write that contains it is refused); `mem terms add <term> --soft` lists a soft one (the agent must ask the owner); `mem terms list` and `remove` manage them |
| Parent folders | Every folder above the project, below the home folder, that has a `.memory/` (memory-cli 0.3.0 or later) | `mem search` and `mem show` read them, nearest first; nothing writes to them. A record git tracks there is marked `from repository`. `parents = false` in the project's `.memory/workspace.toml` opts out ([ADR 0047](../../../docs/adr/0047-memories-of-parent-folders-load-by-position.md)). Not loaded at session start |
| Other projects | A local registry, filled as memories are written (`mem projects list`) | Never read by default. `mem search "<q>" --project <name>` or `--all-projects` includes them, each under its own header; the registry holds names, paths and link flags, stays on this machine and is not synced. `--project` accepts a registry name, a linked project's slug or an alias ([linked projects](#linked-projects)) |
| Project memories | The main worktree's `.memory/`, or `store/projects/<slug>/` when the project is linked | Kept out of git through `.git/info/exclude`, added once when the folder is created; remove that line to commit the folder (`.memory/` only). Memories a repository commits still load, but the owner confirmation in their file does not count and they are marked "from repository" |

## Linked projects

A project can keep its memories in the store under `projects/<slug>/` instead of `.memory/`, so one project follows the owner across paths, machines and dev containers. The project is identified by its normalized git remotes, never by anything inside the repository ([ADR 0052](../../../docs/adr/0052-a-projects-memories-may-live-in-the-store-linked-by-git-remote.md)). Requires memory-cli 0.7.0 or later (memory 0.29.0) on every machine that syncs the store. On a fresh machine or container that has not yet cloned the store, memories are written locally in `.memory/` and appear as leftovers once the store arrives. Detail: memory-cli README, "Keep a project's memories in the store".

| Topic | Rule |
|---|---|
| Commands | `mem projects link [--name <slug>] [--alias <words>]... [--add-remote <url>]...` moves `.memory/` into the store; `mem projects unlink` copies it back and marks the link, deleting nothing (`--drop <slug>` removes a marked folder); `mem projects list` shows slug, remotes, clashes and leftovers |
| Automatic link | The owner's `link-remotes` file (user config folder, beside `push`): one glob per line over the normalized remote, `!` excludes. Location: `~/.config/agent-memory/link-remotes` (`$XDG_CONFIG_HOME/agent-memory/link-remotes`); `#` comments and blank lines are skipped, case is ignored. Only a foreground first write links, only when every remote matches; one stderr line names the slug. A project that matches no line is never linked |
| Read | Inside a linked project every command uses the linked folder, no flag. From elsewhere: `--project <name, slug or alias>`. Global search and the note link scan skip `projects/`; `mem check` still applies the memory rules there |
| Stays local | `.memory/` of an unlinked project (work projects); the registry; curation marks and logs. Under `MEM_SANDBOX=1` nothing is linked or resolved |
| Failure | A path the registry flags as linked whose store cannot be read refuses; it never writes `.memory/` |

> ⚠️ A repository whose every remote matches a pattern is linked even when it holds work data, for example a fork of a work repository under the owner's own account with no upstream remote (accepted risk, ADR 0052). Exclude it with a `!` line; undo a link with `mem projects unlink`.

## Memory end dates

A memory's end date comes from lifetimes you can set, is renewed by evidence and is never deleted by a rule (memory-cli 0.7.0 or later, [ADR 0051](../../../docs/adr/0051-memory-end-dates-follow-lifetimes-and-evidence.md)). Detail and examples: [memory-cli README, Lifetimes and end dates](https://github.com/Mili-ssm/memory-cli#lifetimes-and-end-dates).

| What | How |
|---|---|
| Settings | A `lifetimes:` mapping (days per kind, `unconfirmed`, `lapsed`, `forget_after`; a number or `none`). Files, the more specific winning per key: the project's `.memory/mem-project.yaml` (that project's memories only), `~/.config/agent-memory/settings.yaml` (this machine), the store's `mem-store.yaml` (synced), then the built-in values. `mem lifetimes` prints what is in force and where each value comes from. A bad entry is skipped and listed there, never blocking a write |
| A setting | Decides the date written when a date is set; changing it never recomputes a stored date |
| By hand | `mem remember`, `mem observe` and `mem confirm` take `--until <date>` or `--for <N>d\|none\|default`. A date set this way carries `valid_until_set: manual` and no automatic rule or merge overwrites it; `--for default` takes the settings' date and drops the mark |
| Renewal | `mem observe`, a new sighting and `mem confirm` move the date to the later of the current one and today plus the kind's lifetime, unless the mark is set |
| Stages | Computed when read, never stored: live (no date, or not past), cold (past by at most `forget_after` days), forgotten (past by more). `mem search` lists live matches first, then cold ones marked `cold, ended <date>`, and counts hidden forgotten ones in one line (`--all-memories` shows them); session start loads live memories only. Leaving a stage is a renewal or a hand-set date |
| Deleting | Never automatic. `mem forget` stays an explicit act and `mem restore` undoes it |

Dates set by hand before 0.7.0 carry no mark, so a renewal may extend them. Upgrade every machine that syncs the store: an older engine writes dates without the mark.

## Bringing in existing notes

`mem import <folder> [--dry-run] [--overwrite] [--with-sources] [--research-data]` copies the `literature/` and `knowledge/` files, the Markdown files and figures of `research/` (its data and code only with `--research-data`) and the topics of an older folder of notes into the store, reading the source only. Files that differ stay as they are and are listed, unless `--overwrite`; imported text is not checked for secrets or terms, only reported.

After an interrupted import, run `mem import-recover` in the same store before retrying. It restores the prior files and history, then rebuilds the index. If a touched file has changed since interruption, recovery reports it and keeps the journal. Run import and recovery with exclusive access to the store. The journal covers process interruption.

## Session start lines about the store

Besides the rules ([Loaded rules](loaded-rules.md)) and the curation lines ([Curation](curation-and-settling.md)), the session start text adds lines about the store, each only when its condition holds (singular: `1 changed file`, `1 note is past its review date`).

| Line | Means | Do |
|---|---|---|
| `History: the last automatic commit failed (<reason>): run mem history commit to see more.` | A hook's history commit failed; shown until a commit succeeds | Run `mem history commit`: it retries and prints the cause |
| `History: N changed files held back from the last commit: run mem check.` | The last history commit left out files that fail `mem check` | Run `mem check` and fix what it reports; the next commit takes the file |
| `History: this store and its remote changed the same file in ways mem cannot merge: merge by hand in the store folder (git merge), then run mem history commit.` | A listed store (below): the two histories changed the same memory in ways the field merge cannot join; nothing was applied and your commits stay | Merge by hand in the store folder (`git merge`), then run `mem history commit` |
| `History: the store is not in step with its remote since the last attempt: run mem history commit, it prints the cause.` | A listed store: the last sync failed for another reason than a conflict (network, auth, a busy store) | Run `mem history commit`: it retries and prints the cause in one word |
| `History: a merge or rebase is stopped in the store: finish or abort it there (git status), then run mem history commit.` | Any store with a history: a merge or rebase was left stopped; commits and pushes wait | Finish or abort it in the store folder (`git status`), then run `mem history commit` |
| `N files are left behind in this project's .memory/; mem projects link brings them in.` | A linked project whose local `.memory/` still holds files (for example written before the store was cloned) | Run `mem projects link` there |
| `mem: <slug> was unlinked on another machine; run "mem projects unlink" in this project to copy its memories back to .memory/.` | Another machine unlinked the project; printed once on the first resolution here, which then uses `.memory/` | Run `mem projects unlink` in the project |
| `Re-read due: N notes are past their review date: mem review.` | Notes due for re-testing (llm knowledge) plus notes due for re-reading (web literature), as `mem review` lists them; refreshed once a day | Run `mem review`, then re-read or re-test the notes that touch the task |

## History

A store can keep a git history of its own: `mem history init` makes it a local repository (its `.gitignore` keeps out the `.curation-log` files, `.sources/` downloads, `research/*/data/` and files over 5 MB). `mem` commits at four points only, never per command and never through an agent:

| Point | When | Held back |
|---|---|---|
| Curation | `mem curate --done` ends a pass | A changed note that fails `mem check` |
| Session start | A `SessionStart` hook (`startup` source only: not `clear`, `compact` or resume) starts `mem history commit --hook --detached --point start` detached and adds no wait; nothing runs without a configured store or with `MEM_SANDBOX=1` | Same |
| Session end | A `SessionEnd` hook starts a detached wrapper that runs `mem history commit` (bounded to 30 seconds) after the hook returns, then the automatic runs | Same |
| By hand | `mem history commit [-m TEXT]` | Same |

A held-back file is not committed: the others are, and it stays in the working tree. `.git/mem-held-back` lists the files that fail `mem check` (written after the check, in one step), and `mem history commit` prints `held back: <path>` on stderr for them when the commit did not fail; the next commit takes a file once `mem check` passes. A note edited while the check ran is left for the next commit without being listed. The session start lines are in the table above. `mem history` lists the commits. After `curate --done` commits, curation-log entries older than 30 days are trimmed inside the store (never in a project's `.memory/`, never in a store without git). `mem restore` stays the undo for recent changes; for older ones, git holds the state at each commit point, and states between two commit points older than 30 days are not kept.

The history stays local unless you list the store ([ADR 0048](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/adr/0048-memory-cli-pushes-a-store-history-only-when-listed.md), the opt-in; memory-cli 0.4.0 or later): set the branch's upstream once by hand, then put the store's absolute path on a line of `~/.config/agent-memory/push` (under `$XDG_CONFIG_HOME` when set). A listed store syncs both ways ([ADR 0050](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/adr/0050-a-listed-store-syncs-both-ways.md), memory-cli 0.6.0 or later): at each commit point and at session start it fetches the upstream, merges what is new, and pushes, also when there was nothing to commit. Two machines that changed the same memory are merged by field; a conflict the field merge cannot join stops the sync and shows the first history line above. To stop syncing, remove the store's line from the file. `mem history commit` prints `mem: history: pushed` when a push works.

Limits: a sync can add up to 25 seconds to a commit point when the network is slow, a memory written at the exact moment a merge is applied can be lost, and whoever can push to the remote can add a memory to your sessions. The full list and how each failure shows: [memory-cli README](https://github.com/Mili-ssm/memory-cli#sync-the-history-with-a-remote).
