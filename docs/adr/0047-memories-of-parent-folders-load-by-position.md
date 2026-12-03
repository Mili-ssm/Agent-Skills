# 0047 Memories of parent folders load by position, children by declaration

Status: accepted · Date: 2026-12-02 · Amends 0023 · Amended by 0052

## Context

The memory engine finds one project (the git root) and one global scope (D1, D10, D24 of the [memory design](../superpowers/specs/2026-11-17-memory-plugin-design.md)). A session in a repository nested in another sees nothing of the outer folder, and the packages of a monorepo share one list. The owner asked on 2026-12-02 for parent and child folders to be loaded, for monorepos, thinking of uv. The [design](../superpowers/specs/2026-12-02-memory-workspaces-design.md) holds the evidence and details, and was amended the same day after a pre-mortem.

## Decision

The owner decided (2026-12-02):

1. Parents load by position, without setup; a project opts out with `parents = false` in `.memory/workspace.toml`. Children load only where the parent declares them: they are counted at session start, appear when searching from the parent, and siblings are searched only with `--workspace`.
2. A parent is read-only from a child: writing, curation and background passes keep the project and global scopes; the one exception is `mem remember --parent`.
3. A project and the ancestors it loads, and a root and its declared members, count as one project when a general lesson needs two; capture drops an echo of a parent claim (design detail).
4. A parent lesson that git tracks never loads as a rule; search shows it marked `from repository`. A failed git check counts as tracked (design detail).
5. Stage 1 is search and show only, with the opt-out, the counting rule and the capture echo drop of point 3. Loading parents at session start waits for the ruling on the start-text limit (task 8 of the effect measurement); writing and children come after.

D1 (two scopes), D10 and D24 (another project's memories only on an explicit request) are amended by these points; the rest stands.

## Alternatives

| Option | Rejected because |
|---|---|
| Everything declared, parents too (the design's first version) | The cheap and useful direction would need setup in every project |
| Children by position too | An umbrella folder can hold unrelated clients' repositories, and a scan of descendants costs time at each start |
| One store at the root with a `paths` field | Does not reach nested repositories |
| Leave it out | A nested repository sees nothing of the outer project |

## Consequences

- Engine work in the memory-cli repository; this repository changes the skill, the hook text and the user docs.
- Memories in an umbrella folder reach every project below it until that project opts out.
- A parent resolver separate from the two-scope lists that writers, `mem rules` and curation unpack.
- The usage log records the scope and project key of each memory returned.

## Revisit if

- A write, curation mark or capture changes a parent folder, an echo becomes a child record or a global lesson whose projects are ancestor and child, or a tracked parent record shows unmarked: stop and revert.
- After two weeks of stage 1, fewer than 20 searches in projects with parents: no evidence, stage 2 does not start.
- The start-text limit is ruled on: decide stage 1b.

## Review 2026-12-02: stage 1 built

Tasks 1 to 6 of the [stage 1 plan](../superpowers/plans/done/2026-12-02-memory-parents-stage-1.md) are in memory-cli 0.3.0 (PR 9). Differences from the Consequences above: the usage log records the scope of each memory returned (`project`, `parent`, `global`) and a `parents` count, without a project key, so the log names no folder. Measured on a fixture parent of 513 files, 60 interleaved runs: search p95 140 ms without it and 166 ms with it (gate: baseline + 60 ms, which the pre-mortem set in the plan before the measurement, replacing the design's 20 ms, which loading 513 files could not meet). The benchmark was a throwaway script run by the implementer; it is not kept in a repository. Tried on this repository: a session in `packages/memory-cli/` finds these memories, writing to one is refused and the folder is unchanged.

## Review 2026-12-02: trusted repositories

The owner decided that point 4 gets an exception: tracked lessons of a parent folder listed in the user's own `trusted` file (main-worktree path plus `origin` URL; trust lapses when the URL changes) may load as rules, labelled `(from trusted repository)`. Only a terminal can add an entry, and a repository cannot trust itself. Pinning a commit was not taken, so whoever can push to a trusted repository can add a lesson that loads. Not built: it comes with stage 1b; details in the [design](../superpowers/specs/2026-12-02-memory-workspaces-design.md#trusting-a-repository-owner-decision-2026-12-02).

## Review 2026-12-03

Parents and `workspace.toml` now resolve through the project's memory folder, linked or local ([ADR 0052](0052-a-projects-memories-may-live-in-the-store-linked-by-git-remote.md)). Children declared in `workspace.toml`, `mem trust` and `--workspace` remain unbuilt.
