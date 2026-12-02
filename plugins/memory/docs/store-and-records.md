# Records, stores, import and history

Where memories and notes live, how a folder is chosen, how to bring in an older folder of notes, and the store's git history. Back to the [overview](../README.md).

## Two kinds of record, two scopes

| | Note | Memory |
|---|---|---|
| What | A general statement with its source | Something seen or decided once, in a context: experience, not fact |
| Where | The store | The project's `.memory/` folder by default; a global folder with `--global` |
| Written with | `mem new` (a paper or other source is a `literature` note with its `--url`; `mem fetch-sources` keeps a local copy outside git and `mem passages` reads it) | `mem remember`, `mem observe` (kinds: decision, constraint, pitfall, lesson, finding, document, state) |

`mem search` prints matching memories first, labelled `[memory: …]`, then notes.

## Folders and how they are set

| Folder | Set by | Notes |
|---|---|---|
| Store (notes) | Nothing to set: the default store is created on first use (`mem init`). Or the plugin option `store`, `MEM_STORE`, `--root`. Every entry point resolves it as `--root` > `MEM_STORE` > config file `store` (first line) > the default store, which counts only with its `mem-store.yaml` | A store is read-only unless it holds a `mem-store.yaml` marker; the default one has it. An existing folder of notes without the marker is never made writable by this tool. To sync, make the store a git repository and push it to a remote of your choice |
| Global memories | Plugin option `memories`, or `MEM_MEMORIES`; else `memories/` in a writable store | May not be inside a read-only store. Nothing specific to a project belongs here. `mem terms add <term>` lists a hard term (a write that contains it is refused); `mem terms add <term> --soft` lists a soft one (the agent must ask the owner); `mem terms list` and `remove` manage them |
| Parent folders | Every folder above the project, below the home folder, that has a `.memory/` (memory-cli 0.3.0 or later) | `mem search` and `mem show` read them, nearest first; nothing writes to them. A record git tracks there is marked `from repository`. `parents = false` in the project's `.memory/workspace.toml` opts out ([ADR 0047](../../../docs/adr/0047-memories-of-parent-folders-load-by-position.md)). Not loaded at session start |
| Other projects | A local registry, filled as memories are written (`mem projects list`) | Never read by default. `mem search "<q>" --project <name>` or `--all-projects` includes them, each under its own header; the registry holds names and paths, stays on this machine and is not synced |
| Project memories | The main worktree's `.memory/` | Kept out of git through `.git/info/exclude`, added once when the folder is created; remove that line to commit the folder. Memories a repository commits still load, but the owner confirmation in their file does not count and they are marked "from repository" |

## Bringing in existing notes

`mem import <folder> [--dry-run] [--overwrite] [--with-sources] [--research-data]` copies the `literature/` and `knowledge/` files, the Markdown files and figures of `research/` (its data and code only with `--research-data`) and the topics of an older folder of notes into the store, reading the source only. Files that differ stay as they are and are listed, unless `--overwrite`; imported text is not checked for secrets or terms, only reported.

After an interrupted import, run `mem import-recover` in the same store before retrying. It restores the prior files and history, then rebuilds the index. If a touched file has changed since interruption, recovery reports it and keeps the journal. Run import and recovery with exclusive access to the store. The journal covers process interruption.

## Session start lines about the store

Besides the rules ([Loaded rules](loaded-rules.md)) and the curation lines ([Curation](curation-and-settling.md)), the session start text adds up to two lines about the store, each only when its count is above zero (singular: `1 changed note`, `1 note is past its review date`).

| Line | Means | Do |
|---|---|---|
| `History: N changed notes held back from the last commit: run mem check.` | The last history commit left out notes that fail `mem check` | Run `mem check` and fix what it reports; the next commit takes the note |
| `Re-read due: N notes are past their review date: mem review.` | Notes due for re-testing (llm knowledge) plus notes due for re-reading (web literature), as `mem review` lists them; refreshed once a day | Run `mem review`, then re-read or re-test the notes that touch the task |

## History

A store can keep a git history of its own: `mem history init` makes it a local repository (its `.gitignore` keeps out the `.curation-log` files, `.sources/` downloads, `research/*/data/` and files over 5 MB). `mem` commits at three points only, never per command and never through an agent:

| Point | When | Held back |
|---|---|---|
| Curation | `mem curate --done` ends a pass | A changed note that fails `mem check` |
| Session end | A `SessionEnd` hook starts a detached wrapper that runs `mem history commit` (bounded to 30 seconds) after the hook returns, then the automatic runs | Same |
| By hand | `mem history commit [-m TEXT]` | Same |

A held-back note is not committed: the other notes are, and it stays in the working tree. `.git/mem-held-back` lists the notes that fail `mem check` (written after the check, in one step), and `mem history commit` prints `held back: <path>` on stderr for them when the commit did not fail; the next commit takes a note once `mem check` passes. A note edited while the check ran is left for the next commit without being listed. The session start lines are in the table above. `mem history` lists the commits. After `curate --done` commits, curation-log entries older than 30 days are trimmed inside the store (never in a project's `.memory/`, never in a store without git). `mem restore` stays the undo for recent changes; for older ones, git holds the state at each commit point, and states between two commit points older than 30 days are not kept. A remote for backup comes later.
