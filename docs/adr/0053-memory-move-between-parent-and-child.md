# 0053 A memory moves between a parent and a child project with one command, described in its own frontmatter

Status: accepted · Date: 2026-12-03

## Context

Parents and children (memory-cli 0.7.0): a child project reads its parent's memories and a root can read its children's, but every write across that boundary is refused ("belongs to the parent …: change it from there"). On 2026-12-03 a recorder run from `packages/memory-cli` could not supersede a state memory held by the parent Agent-Skills and split the state into a pointer and a child copy. The owner asked for a way to promote a child memory to its parent and to specialize a parent memory into a child (2026-12-03), and asked whether a stored "review required" flag should mark such memories; the criterion for both was left to the agent.

Constraints: deleting a memory is the owner's or a curation decision (owner rule); `.curation-log` is per machine, git-ignored and trimmed after 30 days (`core/store_history/commit.py`); a linked project's memories sync through the store's git, a local `.memory/` does not (ADR 0052); writes must not reach outside a registered parent/child memory folder (0.7.0 hardening). A pre-mortem (2026-12-03) showed that a copy written with the normal write path loses unknown keys and the handle, that an undo driven by the log fails on a second machine, and that after an upward move the child's dead source still wins handle resolution.

## Decision

- `mem move m:<handle> --to parent|<child path>` moves one live project memory to the nearest parent with a memory folder or to a registered child, from either side. The only write allowed across the parent/child boundary, with its undo.
- The copy keeps every frontmatter key and value of the source (unknown keys included) and its body byte for byte, plus `moved_from: <rel>/m:<handle>` and `moved_on`, under the same handle, published complete (temporary file, then a no-overwrite link; exclusive create where hard links are missing). A taken name refuses.
- The source stays: `status: superseded`, `superseded_by`, `moved_to`, `moved_on`. Writes that resolve to it refuse and name the live place.
- `mem restore` undoes the last hop from either side, from frontmatter only: source active again; copy `forgotten`, pointing back; nothing deleted. A copy moved on or reworded refuses; a move or an undo is never replayed from the log.
- A move from a linked folder into a local `.memory/` refuses (the copy would not reach other machines).
- Review is derived, never stored: `mem curate` lists a copy not confirmed since `moved_on` ("moved from <rel>, not reviewed since <date>"); a confirm, a reworded supersede or an undo clears it.
- Specializing into several children: move to one, `mem remember` in the others.

## Alternatives

| Option | Rejected because |
|---|---|
| Keep it manual (`remember` there, `supersede` here) | Loses observed count, dates and sources, and cannot cross the refusal from the child side |
| Multi-target `--to` and `--keep` with a `refines` link | Copies of a half-done multi-target move cannot be traced; `refines` is inert while curation loads no parents or children. Deferred |
| A stored "review required" flag | Someone must clear it, and review queues already pile up (2026-12-03 survey: 174 quarantined, 79 unread) |
| Undo driven by `.curation-log` | Per machine and trimmed: fails on a second machine; from the copy side it restored the same bytes |

## Consequences

- New frontmatter keys `moved_to`, `moved_from`, `moved_on`; older engines keep them as unknown keys and merge them as scalars.
- A chain of moves is undone one hop at a time, newest first.
- The plugin's `memory` and `memory-curation` skills describe the command, the undo and the review item; the parent/child refusal names `mem move`.

## Revisit if

- The owner asks for one memory in several children at once, or for a working "refines" link: build it after curation loads parents and children.
- A move round trip loses a key or leaves two live copies (pre-mortem kill criterion).
- A global memory turns out to hold for one project only: a global-to-project move is not covered (`mem promote` goes the other way).
