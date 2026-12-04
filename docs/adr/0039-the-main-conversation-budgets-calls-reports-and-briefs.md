# 0039 The main conversation budgets calls, reports and briefs

Status: accepted · Date: 2026-11-27 · Amends 0013, 0017 · Amended by 0058

## Context

- 7 days to 2026-11-27, 52 main sessions: the main session made 73% of spend; 60% of its 6,824 calls ran one shell command, at a median context of 248k tokens re-read per call. Figures, scripts and sources: [the plan](../superpowers/plans/2026-11-27-main-context-token-reduction.md) § Why and § Stage 0 figures.
- A dispatch keeps about six times more out of the main than it adds (median 2,984 tokens added), so delegation pays; the cost that remains sits in reports (caps stated in lines did not bound them: 546 words under 40 lines), in briefs that restate files, and in `skeptical-reviewer`, the most frequent dispatch (6.0 per 100 main calls), whose triggers overlapped.
- A Codex user reported fast quota use. The owner's rollouts showed why: Codex 0.171 `spawn_agent` defaults to `fork_turns: "all"`, and a forked worker's first request held a median 118k input tokens against 25.6k fresh (plan § Codex findings).
- Owner rulings 2026-11-27: fewer main calls, a report budget, briefs by reference; a reviewer rethink; D1 yes for plan-loop fix rounds, D2 a measured workflow pilot, D3 text only. The context ceiling stays.

## Decision

1. Worker reports are capped in words by one fragment (`shared/fragments/report-budget.md`): result first, specifics verbatim, `Left out:` for the rest; a brief may lower a cap, never raise it. Caps per agent: plan stage 1 table. The eight specialists and `consistency-auditor` keep their caps.
2. A brief has four parts and names files a worker can open instead of restating them; every worker carries its own stop rule and report format (`shared/fragments/worker-brief.md`, `stop-rule.md`).
3. `skeptical-reviewer` reviews each change once, with no size threshold; round 2 runs only when a fix touches a file or behavior no finding named; low findings are one hedged line each; the plan-loop fix worker verifies findings first and lists the refuted ones (D1).
4. The offload policy counts calls before tokens: batch independent commands and tool calls; delegate from about eight calls of inline work (twelve for code); rows with their own threshold keep it; no filler messages while waiting (D3).
5. The Codex port tells Codex to spawn every worker with `fork_turns: "none"` and to wait with `wait_agent`.
6. A workflow, `plugins/agent-skills/workflows/plan-task.js`, is piloted for one plan task (D2): `implementer`, `skeptical-reviewer` on its commits and one verified fix round, returning only the final result. The owner starts it; the plan loop of `routing.md` changes only after the pilot comparison (plan stage 8) and an ADR, because ADR 0019 chose the loop.

## Alternatives

| Option | Rejected because |
|---|---|
| Lower the context ceiling or the fixed load | Owner ruling 2026-11-27; the fixed load is P5 and needs an ADR against 0021 |
| Tool-output filters | Raised billed cost 6.8% in the one independent study (plan § What the literature adds) |
| Batch reviews to the end of a plan | A late finding costs rework across tasks |
| Terse notation (JSON, TOON) for reports | Gains inside noise; strict formats lower reasoning |
| `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` to make the main wait | Also removes background Bash (owner, D3) |

## Consequences

- Users who pasted the offload table or the routing text, in Claude Code or Codex, must paste the new version (CHANGELOG).
- `CODEX_REWRITES` anchors on four exact source sentences; editing one breaks `port.py` until the rewrite changes too.
- The `skeptical-reviewer-quality` graders judge the new low-line format.
- Hooks that enforce the cap or the call economy stay escalations (plan stage 7), Claude Code only.

## Revisit if

The after-read (plan stage 7, five working days after the release) hits a "Revert or escalate" row: follow-ups above 15% of dispatches, `implementer` redo above 33%, reports with a high finding below 12%, a defect that a skipped review would have caught, or a Codex role child whose first request exceeds 40k input tokens.

## Measurement 2026-11-27

Eval protocol, Sonnet main model, `--runs 2`, `--scaffold --allow-tools Bash Edit Write`, `claude plugin eval` 2.1.332, branch `feat/main-context-budget` at `a52a2da` (stages 1–5 and review round 1). Records: ADR 0032 Measurement 2026-11-26 (`-with-policy`, `-with-hook`), ADR 0017 (`offload-skeptical-reviewer-quality`). Spend: 6.9 USD, of which 1.6 USD on a first run stopped and discarded after review round 1 changed the measured text.

| Case | `-with-policy` | `-with-hook` | Record |
|---|---|---|---|
| `offload-check-runner` | 2/2 | 2/2 | 2/2 · 2/2 |
| `offload-skeptical-reviewer` | 2/2 | 2/2 | 2/2 · 2/2 |
| `offload-summarizer` | 2/2 | 2/2 | 2/2 · 2/2 |
| `offload-summarizer-extract` | 2/2 | 2/2 | 2/2 · 2/2 |
| `offload-implementer` | 0/2 (`delegated` 0/2) | 0/2 (`delegated` 0/2) | 0/2 · 0/2 |
| `offload-ui-verifier` | 1/2 (browser graders) | 0/2 (browser graders) | 0/2 · 0/2, environment (backlog 3g) |
| `offload-skeptical-reviewer-quality` | 2/2 | — | 3/3, 4/6 |
| `offload-check-runner` (no policy) | 0/2, then 1/6 at 6 runs | — | none recorded; `dev` at 6 runs the same day: 1/6 |
| `neg-*` (5 cases) | 10/10 silent | — | 10/10 |
| Canary: `offload-summarizer` (no table, passes only when delegated) · `offload-summarizer-with-hook` | 0/2 · 2/2, both on the final text | — | same |

- The first run, before review round 1, had `offload-skeptical-reviewer-with-policy` at 0/2 (`delegated` 0/2): the main wrote a 60-line, two-file change and replied without a review. The call-economy rule then said "this rule covers the rest", and a change that small probably fell under its eight-call threshold (inferred: the eval deleted the traces). Round 1 added "`skeptical-reviewer` has no size threshold: it reviews every change", and the case returned to 2/2.
- Report size: in four runs (`-quality`, `-with-hook`) the reviewer's report text measured 1,680, 1,902, 1,910 and 2,039 characters (261 to 328 whitespace-separated tokens, table pipes included), 2,228 to 2,516 as it lands in the main with the hand-back frame. Against the baseline of 3,605 characters of text and 4,750 landed, that is about 47% shorter, under the 2,900 landed target. The 270-word cap (1,782 characters at 6.6 per word) held in one run of four; the largest was 1.21 times the cap, below the 1.3 times that triggers the stage 7 hook escalation. The other agents' sizes are left to the after-read (stage 7), because the cases dispatch them with briefs of their own.
- Two runs per case are too few to claim equivalence or a gain. `implementer` stays at its record: the main never delegated the 60-line task (`delegated` 0/2 in every arm, before and after).
- `offload-skeptical-reviewer-quality` ran with its graders changed in `a52a2da` (`hedged.md` also judges low lines; `clean-file.md` counts low findings, including a `Left out: K` line); its records 3/3 and 4/6 were scored by the older graders.

## Review 2026-11-28

D1 assigns the first code check in a plan-loop fix round to the fix worker. The caller retains the verdict on disputed evidence and scope. Worker handoffs should carry the evidence needed for the next decision; follow-ups should identify what changed. The effect on Codex sessions is unmeasured. In the stage 7 after-read, track repeated investigations and requests for missing evidence alongside the existing follow-up and missed-defect criteria.

## Measurement 2026-12-04

After-read (plan stage 7). Result: no row meets its "Keep when" target and none hits its "Revert or escalate when" trigger. The plan does not define that middle case; the ruling applied here: the text stays (nothing to revert) and the row counts as not effective. Moves were mixed: reviewer reports with a high finding rose from 15% to 27% and calls with two or more tools from 11.3% to 16.0%, while the report budget did not hold (`pre-mortem` and `Explore` unchanged, `implementer` 10% larger). For that row the stage 7 escalation "Report cap not held" applies; the owner approved it the same day (ADR 0058).

Scripts `docs/studies/scripts/usage_{main_calls,dispatch_value,reviewer,main_context}.py`, default 7-day window from 2026-11-27 10:39Z: 64 main sessions and 6,696 main calls (`usage_main_calls.py`; `usage_dispatch_value.py` counts 67 sessions), 1,026 dispatches. Baselines from the plan's stage 7 table (7 days to 2026-11-27: 6,824 main calls).

| Row | Baseline | 2026-12-04 | Keep when | Ruling |
|---|---|---|---|---|
| Call economy | single shell 60.0%; calls in runs of 3+ 44% of main calls; 2+ tools 11.3% | 55.9%; 38.2% (2,557 of 6,696); 16.0% | runs ≤ 33% or 2+ tools ≥ 20%: no | Not effective; the text stays (2+ tools moved over a fifth, so the "no figure moves" trigger does not fire) |
| Delegation thresholds | ratio under 3: 13%; `implementer` redo 27.3% | 13%; 28.6%; median context per call 248k → 230k | ≤ 9%: no | Not effective; the text stays |
| Report budget, landed characters (`usage_main_context.py`) | reviewer 4,750; `implementer` 2,976; `pre-mortem` 9,458; `Explore` 8,592; `researcher` 6,689 | 3,784; 3,265; 9,622; 8,566; 5,180 | each at target or 25% under baseline: no (best: reviewer −20%, `researcher` −23%) | Not effective; follow-ups 53 of 1,026 (5.2%), under the 15% trigger. Escalation item "Report cap not held" proposed |
| Brief by reference | `implementer` brief 3,573; stop rate 4.0% | 3,427; 2.4% | ≤ 2,400: no | Not effective; the text stays (stop rate 2.4%, trigger above 6.0%) |
| Reviewer | 6.0 dispatches per 100 main calls; high finding in 15%; 3.5 calls opening reported files | 5.27; 27%; 3.16 | ≤ 4.8 and ≤ 2.5: no | Not effective on volume; the text stays (high-finding share rose) |
| Codex fork (stage 5) | 29 of 30 role spawns forked | not measured: needs a Codex rollout | — | Not ruled: waits for a Codex rollout |
| Waiting (D3 text) | 1,000 text-only calls with a dispatch pending (15%) | 952 (14.2%) | ≤ 10%: no | Not effective; the text stays. Its triggers were not measured (parallel dispatch counts; no owner report of missed progress) |

Limits: the windows differ in work mix (this one holds the memory 0.29.0–0.30.0 releases) and in model mix (Fable main sessions appear); figures are single readings, not distributions, so moves under a fifth may be noise.
