# 0052 A project's memories may live in the store, linked by git remote

Status: accepted · Date: 2026-12-03 · Amends 0023, 0047

## Context

Owner rulings (2026-12-03): a project's memories can live in the store and are read only on request or from inside that project; one store, linking opt-in per project; a link is made by an explicit command or by the owner's own remote patterns, never unasked; the purposes are one project synced across machines and dev containers. Plan: [project memories in the store](../superpowers/plans/done/2026-12-03-memory-project-in-store.md).

Before: a project's identity was its path (`<project>/.memory/`, [0023](0023-a-memory-plugin-makes-a-note-store-reachable-from-every-repository.md), [0047](0047-memories-of-parent-folders-load-by-position.md)). The same repository at another path, on another machine or in a container saw nothing, and the registry held paths only.

Pre-mortem results that shaped the design:

| Finding | Shaped |
|---|---|
| A fork of a work repository under the owner's account matches a namespace pattern | Every remote must match; the owner's file is the consent; foreground first write only; stderr line; `mem projects unlink` |
| A silent fallback to `.memory/` splits a project's memories in two | One resolver; the registry records each link; a flagged path whose store cannot be read refuses, never writes `.memory/` |
| Unlink deleting the folder strands what another machine wrote after its last sync | Unlink copies back and marks a tombstone; `--drop` only on a marked link |
| A link from a second machine meets the same file names | Differing memories keep both (`-2`), other files keep the store's version, leftovers listed |
| The store's checks lose coverage of `projects/` | `mem check` applies memory rules there; merge attributes and driver path cover `projects/*/*.md` |

## Decision

1. A linked project's memories live in `store/projects/<slug>/`, the same layout as `.memory/`.
2. Identity is the repository's normalized git remotes (host and path, no scheme, user, credential or `.git`), stored in that folder's `mem-project.yaml` (`link:`). `MEM_PROJECT_ID` names a slug only when the repository has no remote or one of its remotes belongs to that link.
3. A link comes from `mem projects link` or from the owner's `link-remotes` patterns, never from anything inside the repository: a `link:` key in `<project>/.memory/mem-project.yaml` is ignored.
4. One resolver gives every caller the folder; it fails closed (refuses, no `.memory/` write) when a recorded link cannot be read. Under `MEM_SANDBOX=1` no link resolves.
5. Detail: README section "Keep a project's memories in the store" in memory-cli; plugin summary in `plugins/memory/docs/store-and-records.md`.

## Alternatives

| Option | Why not |
|---|---|
| Identity by folder name | Two projects share names; breaks on rename and in containers |
| A file in the repository declaring the link | A hostile or shared repository could pull another project's memories into a session; adds files to repositories the owner does not control |
| Link every repository with a remote automatically | Work projects would enter the personal store (ruling: opt-in) |
| A second store for work projects | Duplicates sync and tooling; not linking already keeps a project out |
| Delete the store folder on unlink | Strands another machine's later writes |
| A symlink from `.memory/` to the store | Breaks in containers and on Windows, git sees it, the path stays the identity |

## Consequences

- One resolver behind every caller; nothing changes for the model inside a linked project.
- Accepted risks: a repository whose only remote is under the owner's namespace but holds work data is linked automatically (stderr line and unlink are the answer); a fresh machine writes locally until the store is cloned; an older engine on another machine merges `projects/` files as text and may stop at `diverged` (no data lost), so every machine upgrades before a project is linked.
- Comments in `mem-project.yaml` are lost when it is rewritten on link or unlink.
- Requires memory-cli 0.7.0 (memory 0.29.0).
- Changes in [0047](0047-memories-of-parent-folders-load-by-position.md): a parent or `workspace.toml` is read from the project's memory folder, `.memory/` or the store's linked folder.
- The subagent start text still names `.memory/` until the plugin release changes it, so a model reading it may look in the wrong folder for a linked project.

## Revisit if

- A store commit under `projects/` exists for a repository whose remote matches no owner pattern: remove `link-remotes`, stop.
- A `.memory/` holding files is found beside a linked folder on any machine: stop, fix the fallback.
- `diverged` is caused by a path under `projects/`: pause linking.
- The resolver adds more than 50 ms p95 to `mem search` or session start: re-plan with an index file.
- The capture log says "no memory folder" for a linked project: stop the rollout.
