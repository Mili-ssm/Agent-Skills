# 0058 Worker reports over their cap are returned once by a hook

Status: accepted · Date: 2026-12-04 · Amends 0039

## Context

- ADR 0039 capped worker reports in words through the `report-budget` fragment. Its after-read (Measurement 2026-12-04) found the cap not held: landed reports of `pre-mortem` and `Explore` unchanged, `implementer` 10% larger, the best agents 20–23% under baseline against a target of 25%.
- The token-reduction plan's stage 7 named the escalation: a hook that returns an over-long report once, so the worker's model pays for shortening it, not the main. The owner approved building and measuring it on 2026-12-04.
- Plan, facts and spike: [report cap hook plan](../superpowers/plans/2026-12-04-report-cap-hook.md).

## Decision

`agent-skills` ships `hooks/report-cap.py`, registered for `PreToolUse` on `SubagentHandback` (path A, auto mode) and `SubagentStop` (path B, other modes). For an `agent-skills:` agent whose file states `cap="N words`, a report over 1.3 × N words (tokens holding a word character) is sent back once per `agent_id` (markers are deleted after a day, so an agent resumed later can be returned once more) with the instruction to deliver within N words, keep paths, numbers and quotes, and end with `Left out:`. Exempt: `summarizer` (verbatim extracts), agents without a cap, a worker within two turns of its `maxTurns`. Every error fails open. Option `report_cap`, default on; silent inside `claude plugin eval` unless `EVAL_REPORT_CAP_HOOK=on`. One log line per decision in `report-cap/log.jsonl` of the plugin's data folder, without report text. Claude Code only.

## Alternatives

- Stronger wording in the fragment: the 2026-11-27 wording change is what the after-read found not held.
- Truncating the report in the hook: it would cut findings silently; the worker knows what matters.
- Returning more than once, or with no turn guard: risks a loop or a report lost at the turn limit (pre-mortem 2026-12-04).

## Consequences

- An over-cap worker writes its report twice; the main conversation re-reads the shorter one.
- A `SendMessage` follow-up keeps the `agent_id`: it is returned only when no earlier report of that agent was.
- Relies on undocumented behavior: the subagent transcript path `<transcript>/subagents/agent-<agent_id>.jsonl` and the turn count by distinct assistant `message.id`; when either fails the hook delivers unchanged. An agent without `maxTurns` (`pre-mortem`) gets no turn guard; whether Claude Code applies a hidden default limit, so that a return could land on a last turn, is not verified.

## Measurement 2026-12-04

Spike (throwaway plugin, `claude -p`, Sonnet main, Haiku worker): a deny on `SubagentHandback` made the worker deliver again (119 → 39, 131 → 29, 120 → 24 words; foreground, background and a parallel pair) and a `SubagentStop` block did the same (125 → 45); the main saw no "not delivered" notice. Live smoke of `report-cap.py` with `--plugin-dir`: `skeptical-reviewer` (three runs, 215–277 words, cap 270) and `researcher` (354 and 387 words, cap 300, one brief asking for 900 words) all stayed under 1.3 × cap and were logged `under`; with the `researcher` cap lowered to 100 in a throwaway copy, the first report (406 words) was `returned` and the second arrived at 73 words with a `Left out:` line, no notice to the main. In auto mode `SubagentStop` fired before `SubagentHandback` with the same text; the shared marker keeps it to one return. Not measured: the effect on landed sizes in normal use, which the after-read below judges.

## Revisit if

Counted in the hook's words, on the covered agents, from the hook log and `docs/studies/scripts/usage_*.py`:

- a `returned` line with no later landed report for that agent: set `report_cap` to default false and investigate;
- more than 30% of one agent's reports returned in the first week: exempt that agent;
- a truncated deliverable or a missing mandatory section reported once: exempt that agent or mode;
- at the after-read seven days after the release, second deliveries average more than 1.0 × cap: revert;
- follow-ups above 15% of dispatches, or worker USD per run up more than 25% for a covered agent.

## Review 2026-12-13

In 1.16.0 the retry reserves `Left out` for optional detail or an explicit role exception. If required evidence cannot fit, the worker must mark the report incomplete and identify the gap. The [paired review](../superpowers/plans/2026-12-04-report-cap-hook.md#partial-follow-up-2026-12-13) found that shortening could hide verification limits. The word caps, retry count and exemptions stay unchanged.
