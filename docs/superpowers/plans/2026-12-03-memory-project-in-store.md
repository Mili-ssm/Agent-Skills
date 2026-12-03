# Project memories kept in the store

Status: not started (draft, 2026-12-03) · Owner idea of 2026-12-03 · Depends on the [two-way sync plan](done/2026-12-03-memory-store-two-way-sync.md) · Engine work in the `memory-cli` repository

**Re-review before executing (owner, 2026-12-03):** this plan is an outline. Before its first task, read it against the code and ADR 0047 again, settle the open questions with the owner, expand each stage into `### Task N` steps with `writing-plans`, and run `pre-mortem`.

**Goal:** the owner can link a project so its memories live inside the store instead of in `<project>/.memory/`. A linked project is found from any path, machine or container, syncs with the store, and is read only from inside that project or on explicit request.

## How project memories work today (read 2026-12-03, memory-cli 0.5.0)

| Fact | Where |
|---|---|
| Project memories live in `<main worktree>/.memory/`, excluded from git through `.git/info/exclude` | `memories/model.py` `PROJECT_DIR`, `memories/locations.py` `project_root`, `ensure_excluded` |
| A project is identified by its absolute path only (`MEM_PROJECT` overrides it); no id file, no git remote, no name lookup | `memories/locations.py` `project_root`, `project_key` |
| A registry `projects.json` in the machine's state folder maps a name (folder basename, `-2` on a clash) to a path; it is not synced "because paths are local and project names may be business names" | `memories/locations.py` `_registry_name`; design D24 in `docs/superpowers/specs/2026-11-17-memory-plugin-design.md` |
| Another project is read only on request: `mem search --project <name>`, `mem show --project <name>` | `commands/common.py` `_named_folder` |
| The same repository at another path, on another machine or at `/workspaces/<name>` in a container is another project and sees nothing | follows from the path identity |
| Project syntheses live in `<project>/.memory/syntheses/` | `syntheses/project.py` |
| Parents load by folder position, children by `.memory/workspace.toml` (ADR 0047); `mem trust` is designed, not built | `docs/superpowers/specs/2026-12-02-memory-workspaces-design.md` |
| The store has no per-project folder; the workspaces design rejected "one store at the root with a `paths` field" | same design, Alternatives |

## Proposed design (proposed, not ruled)

| # | Proposal | Reason |
|---|---|---|
| P1 | A linked project's memories live in `store/projects/<slug>/` (`memories/`, `syntheses/`), with `store/projects/<slug>/project.toml` holding its identifiers | One place that the store's history already syncs |
| P2 | Identity, in this order: `MEM_PROJECT_ID` (containers and scripts); the normalized `origin` URL of the repository matched against the `remotes` list of a `project.toml` (ssh and https forms equal, `.git` and case dropped); never the folder name alone | The remote is the only identifier that survives a path change; a folder name such as `api` collides |
| P3 | The link is the owner's act and lives on the owner's side: `mem projects link [--name <slug>] [--alias "<words>"]` moves `.memory/` into the store and writes `project.toml`; `mem projects unlink` moves it back. No file inside the repository can declare a link | A hostile repository that could name its own project would pull another project's memories into the session |
| P4 | Names: the slug is proposed from the remote (`owner-repo`), the folder name is only a suggestion; `aliases` hold natural-language names for `--project "<words>"` | The owner asked for folder name, natural language and git remote; this keeps all three without making the weak ones automatic |
| P5 | Reading is unchanged in kind: a linked project's memories load at session start and in search only when the command runs inside that project, or with `--project`; the store's global search, `mem check` of notes and the note index skip `projects/` | Owner requirement: read only on explicit or implicit request |
| P6 | Linking is per project and opt-in; an unlinked project keeps `.memory/` as today. A project that commits `.memory/` to its own repository (team sharing) cannot be linked at the same time | The store is pushed to the owner's personal remote: a work project's memories must not go there by default (owner rule: no business data in the hub) |
| P7 | Worktrees keep resolving to the main worktree's remote; a repository with no remote links only by `MEM_PROJECT_ID` or an explicit slug recorded per path in the machine's registry | No remote, no automatic identity |

## Flaws found in the idea, and where each is answered

| Flaw | Answer |
|---|---|
| Folder name as an automatic identifier mixes two projects with the same name | P2, P4 |
| A file in the repository that declares the link is an injection path | P3 |
| The store goes to a personal remote: business data leaves the company | P6; open question 1 |
| Forks, mirrors, a renamed remote, monorepos with several projects | `remotes` is a list; open question 3 |
| Inside a container the `push` list compares the store's absolute path, which differs | [dev containers plan](2026-12-03-memory-dev-containers.md) |
| Parents and children (ADR 0047) resolve by folder position | Open question 2 |
| Deleting the project folder no longer deletes its memories | `mem projects list` marks linked projects with no local path; `mem projects unlink --drop` |
| Two machines write the same project memory | The sync plan's merge driver must cover `projects/*/memories/*.md` (its Task 4 attributes line) |
| A store that is read-only or under `MEM_SANDBOX=1` | A linked project then refuses to write, with the reason; it never falls back to `.memory/` silently |

## Stages (outcomes; each becomes tasks at re-review)

- [ ] 1. Identity: remote normalization and `project.toml` lookup, behind the existing `project_dir` boundary. Check: the same repository cloned at two paths resolves to one linked folder; an unlinked one resolves to `.memory/` as today.
- [ ] 2. `mem projects link`, `unlink`, and `list` showing the link. Check: a round trip leaves the files byte-equal; `link` refuses when `.memory/` is tracked by the repository.
- [ ] 3. Reads and writes go through the link: session start, `remember`, `search`, syntheses, `--project <slug or alias>`. Check: the store's global search returns no project memory; inside the project it returns them.
- [ ] 4. Sync: the merge driver and the ignore lines cover `projects/`. Check: two clones observing one project memory end with the summed count.
- [ ] 5. Docs, an ADR (amends design D6, D24 and the path identity of ADR 0023), changelogs, the memory skill's lines on `--project`.

## Open questions for the owner

1. Work projects: is one store enough with per-project opt-in, or should a link be able to name a second store (a work vault with its own remote)?
2. A linked parent or child (ADR 0047): does a parent found by position load when it is linked, and does `workspace.toml` move into the store with the memories?
3. A monorepo with several projects under one remote: one linked project per repository, or a sub-path in `project.toml`?
4. Should `link` also offer to copy, not move, so `.memory/` stays as a local fallback? (Proposed: no, two copies drift.)

## To explore before or while executing

1. Whether `mem trust` (designed in the workspaces spec, entries = path plus `origin` URL) and `project.toml` should share one identity mechanism, since both match a repository by its remote.
2. Privacy of names: the slug and aliases enter the store's history; a hash as folder name with the names only in `project.toml` hides nothing once the file syncs. Decide whether that matters for a private remote.
3. How Claude Code's own auto memory (`autoMemoryDirectory`, noted in ADR 0023 as unruled) relates: the same link could point it at the store.
4. Migration of the registry `projects.json`: which entries become links, and whether the registry survives as the per-machine path cache.
