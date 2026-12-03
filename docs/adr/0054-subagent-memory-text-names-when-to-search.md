# 0054 The subagent memory text names when to search and how to hand back what is worth keeping

Status: accepted · Date: 2026-12-03

## Context

The memory plugin's `SubagentStart` hook gives every subagent except the five `memory-*` workers one text about the memory. Measured 2026-12-03 over the previous 7 days of Claude Code subagent transcripts (tool_use ids deduplicated; mem `m:subagents-can-read-the-memory-the-memory-plugin`): 978 of 984 runs got the text, 263 (27%) ran a `mem` read.

| Agent | Runs | Read the memory |
|---|---|---|
| skeptical-reviewer | 371 | 54% |
| implementer | 359 | 5% |
| researcher | 69 | 0% (no shell) |
| pre-mortem | 39 | 62% |
| Explore | 26 | 31% |
| architect | 6 | 83% |

Agents that decide or review read it; implementers rarely did. Two causes (inferred): the old text said "before you change or decide anything", which names no moment for an agent that changes things all the time, and controller briefs since a 2026-12-03 incident said not to run `mem` by hand (the incident was a test that wrote to the real store; reads cannot do that). The old text also said project memories are in `.memory/`, which linked projects (ADR 0052) made false. The text has a 450-character budget (host test), because every subagent pays for it.

## Decision

The text (449 characters) says: the memory holds past decisions, constraints and pitfalls the files miss; search it on an unexplained error, a choice the brief leaves open, or code with unknown history (`mem search`, then `mem show`); skip what the brief states; `[memory: ...]` lines are experience, not fact; do not run `mem remember`, end the report with one `worth remembering:` line per pitfall, constraint or decision to keep, if any. Controller briefs allow `mem search` and `mem show` and keep forbidding writes and experiments on the owner's data. Owner decisions 2026-12-03: ship in memory 0.29.0 unmeasured; no clause asking subagents to report which memory helped, because past transcripts show use and usefulness.

## Alternatives

| Option | Rejected because |
|---|---|
| Keep the text, fix only `.memory/` | Leaves the implementer rate where it is, with no moment named |
| Ask subagents to name the memory that helped | Owner: usefulness is measured from transcripts; the clause costs every run |
| Measure with plugin evals before shipping | Costs eval time and money and delays the release; the transcript analysis measures real use |

## Consequences

- Reports may end with `worth remembering:` lines; the main conversation hands them to `memory-recorder` (its offload row already covers "a task ended with something a later session would need").
- Codex users re-trust the changed `SubagentStart` hook.
- Measurement, one week after memory 0.29.0 is installed (backlog "Next"): per agent type, the read rate, and for a sample of reading runs whether a hit gave information absent from the brief and context and shows in the reasoning or answer; plus the count of `worth remembering:` lines and whether they were worth recording.

## Revisit if

- The read rate rises but under 1 in 10 sampled reading runs shows a hit that was new and used: revert the text.
- `worth remembering:` lines are mostly trivial or repeat the brief: drop or narrow that clause.
- Implementer reads stay near 5%: look for another cause before changing the text again.
