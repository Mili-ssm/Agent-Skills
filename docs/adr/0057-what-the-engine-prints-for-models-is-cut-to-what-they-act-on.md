# 0057 What the engine prints for models is cut to what they act on

Status: accepted · Date: 2026-12-04

Shipped unmeasured: no paired trial was run (CLAUDE.md § Rules allows a prompt change to ship labeled unmeasured, with kill criteria below).

## Context

- A review of `memory` 0.29.0 and `memory-cli` 0.7.0 found output that models read but could not act on: unrelated notes under relevant ones, a whole store from `mem memories` (about 50k tokens on 480 memories), repeated markers in the session text.
- Owner rulings 2026-12-04: the counts in the session text stay (they invite the model to explore); better use of the same tokens beats fewer tokens.
- Source: [memory review fixes](../superpowers/plans/done/2026-12-04-memory-review-fixes.md) tasks 3 to 5.

## Decision

| Output | Change | Evidence |
|---|---|---|
| `mem search` | Hides notes under half the top score and says so on stderr; `--all-notes` lists them | `search-eval` recall@10 0.74 unchanged; 12-query before/after table, no relevant note lost |
| `mem search` memories | 3 per scope as before, plus a "more" line naming the command that shows the rest | Silent hiding removed |
| `mem memories` | Pages at 50 unless `--kind` (`--limit 0` prints all); `--full` restores bodies | 189.6 KB to 19.6 KB on the real store |
| `mem curate` | A repeated reason is printed once with its handles; claims cut | 18.7 KB to 10.1 KB |
| Session start text | Drops the default "vouched" marker, dates the others, one "More lessons" line, announces only unacknowledged merges and supersedes, keeps the counts | 5,502 to 4,984 characters, 23 to 25 lessons under the unchanged `RULES_LIMIT` |

## Alternatives

| Option | Rejected because |
|---|---|
| Ship nothing until a paired trial runs | Costs eval time and money and delays fixes; 0054 took the same route |
| Cut only the size, drop the counts | Owner ruling: counts invite exploration |
| Keep the old output behind a default | `--all-notes` and `--full` already give it on request |

## Consequences

- Anything parsing the output must expect the new format; the engine's own passes were pinned by characterization tests (plan amendment A3).
- The plugin's agents and skills that read bodies move to `--full` after the engine release (plan task 13).

## Revisit if

Each is a kill criterion: revert the output it names.

| Signal | Source | Threshold |
|---|---|---|
| Share of searches followed by `mem show` (the M3 measure of 0023) falls after the release | memory log, entries since the release against those before | a fall |
| Agents page with `--all-notes` or `--offset` in more than a small share of searches (the cut hides what they needed) | transcripts | more than a small share |
| Subagent memory-use analysis (backlog Next 6, about 2026-12-10) shows fewer used hits than the 0054 baseline | transcripts | any fall |
| The owner reports a missed lesson that the old text showed | owner | one report |
