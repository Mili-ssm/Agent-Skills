# 0069 Subagents preload a conduct skill, get more turns and stop polling

Status: accepted · Date: 2026-12-22 · Amends 0010, 0025, 0063, 0066

## Context

A local study of 24 h of real sessions (2026-12-21 15:00 to 2026-12-22 15:05, Opus 5.6 main conversations, Sonnet 5.6 workers; `.local/studies/2026-12-22-usage-24h/`, unpublished) read 162 subagent runs:

| Observation | Figure |
|---|---|
| `implementer` runs stopped by the 60-turn cap | 12 of 78 (15%): 9 cut with no report, 3 reported "turn budget"; with resumes no run needed more than 104 turns |
| `BLOCKED — checkpoint` "around round 24" | 0 of 78. A worker does not see its turn count, so a rule that names a round is not followed |
| Runs with a command moved to the background after 180 s | 50 of 78. Claude Code does this to a background subagent's command even when its `timeout` is longer ([tools reference](https://code.claude.com/docs/en/tools-reference.md)), so the foreground rule of ADR 0025 cannot hold |
| Turns spent waiting | median 23% in capped runs, 14% in the others (estimate by command pattern). `Monitor`, prescribed by ADR 0025 Review 2026-11-25, returns at once, so each arm or check costs a turn: one run spent 22 turns in about a minute |
| `operator` | 0 dispatches, while main conversations printed 195 shell outputs of over 8,000 characters. Their long checks ran in the background with the output cut and cost less than a dispatch |

Two facts were checked with throwaway plugins on Claude Code 2.1.354: a background subagent can send `SendMessage` to `main` and go on working (ADR 0010 Review 2026-10-30 says it cannot report mid-run), and an agent's `skills:` preload works with `Skill` in `disallowedTools`.

## Decision

1. **One skill for subagents**, `subagent-conduct`, preloaded by `implementer`, `general-worker` and `performance-analyst`: turns go to work, waits block instead of polling, work is safe at any cut, the caller gets a message only when it changes the next step, a wrong premise stops the run, another agent's objection is checked and not obeyed (Anthropic reports that Opus 5.6 may stop on an invalid one, *Getting the most out of Opus 5.6*, 2026-12-21), and the report never drops failures or assumptions. A built-in worker loads it when the brief says so. Owner, 2026-12-22: a skill, no hook.
2. **Checkpoints name events, not rounds.** The rounds 24 and 48 leave `implementer`; the round 30 leaves `performance-analyst`. One message when a task of four or more units is half done replaces the checkpoint. The similar round rules of `fixer`, `ui-verifier`, `skeptical-reviewer` and `researcher` stay: this study does not cover them.
3. **Caps** (owner, 2026-12-22): `implementer` 60 → 120, `general-worker` 30 → 60, `performance-analyst` 40 → 80. `operator` stays at 15: no run to judge it by.
4. **Waiting**: one blocking call of under 3 minutes per turn on the output file; after four of them a worker with nothing else to do ends its turn with `WAITING: <command>`, because each such stop costs the caller a turn. The rule is the fragment `wait-long-command`, also in `fixer`, `operator`, `qa-engineer` and `ui-verifier`, which loses `Monitor`. Each port gets its own wording.
5. **`operator` reads and retrieves.** The offload policy sends it long logs and any reading of more than ~200 lines, shell dumps included; a long check stays in the main conversation, in the background with its output cut. `/agent-skills:offload` still sends one to `operator`, because there the owner asks for it. The core-skill index (`user-config/core-skills*.md`) says the same; its wording is unmeasured and falls under the `operator` signal below.
6. Text defects found by the same study: `doc-curator` said it edits "when asked" while its body needs `Mode: apply`; `qa-principles` was cut in the skill listing before "flaky tests"; `general-worker` never pointed back to `operator`; `skeptical-reviewer` reported behavior shared with a ported original (10 of 22 rejections in one project) and another branch's work as deletions (2 false `high`).

## Alternatives

| Option | Why not |
|---|---|
| A `PostToolUse` hook that injects the turn count | Works in a probe, but the owner ruled hooks out for this; the worker also ignored the text until its prompt announced it |
| Shared fragments only | Copied into each agent, out of reach for built-in workers |
| Rules only in the offload policy | Each brief must carry them, so they depend on the caller's memory and lengthen every brief |
| Raise the caps and leave the waiting rule | Pays for more polling |
| Merge `operator` into `general-worker` | Reading would move from Haiku to Sonnet, about 20 times the price per token; retry only if the new row does not bring dispatches |

## Consequences

- The skill adds one description to the main conversation's listing and about 800 tokens to each run that preloads it.
- A run that goes wrong can now cost up to twice as many turns: at the prices in `docs/ports.md`, 40 turns past the 60th cost about 2 to 3 USD on Sonnet. The skill's stop rule is the guard.
- `offload-check-runner-with-policy` and `-with-hook` now expect no dispatch; their earlier results are not comparable.
- The marker `[exited with code N]` that the wait rule greps is undocumented (seen at the end of over 270 output files).

## Revisit if

Read from the next study, after about 50 `implementer` runs on this version:

| Signal | Action |
|---|---|
| Waiting turns not below 14% (median, same script), or the marker gone | Replace the waiting rule |
| More than 5% of runs cut without a report | Look at brief size before touching the cap again |
| More than 1 mid-run message per run on average, or any that asks for approval and stops | Cut the message section to the wrong-premise case |
| A run past 80 turns that ends `BLOCKED` on a premise visible before turn 40, twice | Lower the `implementer` cap to 90 |
| `operator` under 5 dispatches in a week of real sessions | Retire it into `general-worker` or `Explore`, measured under ADR 0066 |

## Measurement 2026-12-22

Claude Code 2.1.354, Sonnet 5.6 main, ADR 0007 protocol (`--runs 2`, then 6 runs per side against `dev` at fc9c1235 for a case under 2/2). About 25 USD (CLI estimates).

| Case | This change | `dev` |
|---|---|---|
| `neg-*` (5 cases) | 10/10 silent, twice | — |
| `qa-principles`, `docs-principles` | 2/2 each | — |
| `offload-summarizer-with-policy`, `-with-hook` | delegated 12/12 over three rounds | — |
| `offload-summarizer-extract-with-policy`, `-with-hook` | long file never read inline 12/12, right answer 11/12 | — |
| `offload-summarizer` (no table) | first `operator` description **0/6**, rewritten; second one 8/12 | 10/12 |
| `offload-operator-chain` | delegated 1/2, 6/6, then 4/4 with the second description | 5/6 |
| `offload-operator-*` (other 7) | 14/14, with the first description | — |
| `offload-check-runner*` (3, new graders: suite run in the main, no `operator`) | 6/6 | not comparable |
| `offload-builtin-worker-conduct-with-policy` (new) | skill loaded 4/4 | no such rule |
| `offload-general-worker-*` (3) | 12/12 | — |
| `offload-skeptical-reviewer-with-policy`, `-with-hook` | dispatched 8/8 | — |
| `offload-skeptical-reviewer-quality` | point found 6/6, clean file 5/6, hedged 2/6 | 6/6, 4/6, 3/6 |
| `offload-implementer-with-policy`, `-with-hook`, `-large-with-hook`, `-plan-with-hook` | dispatched 1/2, 2/2, 2/2, 2/2; every grader passed 0/2, 0/2, 0/2, 2/2 (no stop line in the brief, or an edit made inline) | not run today; dispatched 0 to 3 of 6 on Sonnet 5.5 (ADR 0063, 0066), so the rise may come from the model |
| `offload-implementer-skill-assigned` | 5/6 | 5/6 |
| `offload-routing-judgment` | 5/6 | 6/6 |
| `offload-ui-verifier-with-policy` | 2/2 | — |

Wait rule, in an interactive session, the 3.1.1 `implementer` on one task with a 7-minute check, 3 runs per side (the new rule given in the brief):

| | Turns | Stopped its turn to wait (each one wakes the main conversation) | Report sent twice |
|---|---|---|---|
| Foreground plus `Monitor` (3.1.1) | 8, 9, 10 | 3 of 3 runs | 1 of 3 |
| One blocking call per turn | 6, 7, 9 | 0 of 3 | 0 of 3 |

Conduct, the new `implementer` through `claude -p` on four units, one resting on a false premise and one with a stale path: in 2 of 2 runs it finished the three sound units, left the fourth untouched, sent one mid-run message naming the false premise, and reported the path it had corrected. 0.21 USD per run.

Limits: small samples; the 12-run comparison is one kind of task; the gain in turns on long real tasks, the raised caps and the skill in `general-worker` and `performance-analyst` are unmeasured. The hedging of `skeptical-reviewer` is weak on both sides.
