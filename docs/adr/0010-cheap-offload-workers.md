# 0010 Cheap offload workers and an explicit offload policy

Status: accepted · Date: 2026-10-28 · Amends 0007 · Amended by 0017, 0018, 0019, 0060

## Context

The owner saw little delegation to cheaper models. Verified in Claude Code docs: the built-in `Explore` runs on the main conversation's model; subagents without a `model` (general-purpose, Superpowers implementers) inherit it; `CLAUDE_CODE_SUBAGENT_MODEL` sets their default; a user- or project-scope agent named `Explore` overrides the built-in. The plugin only had specialists (4 Opus, 4 Sonnet) plus one Haiku researcher.

Delegation evals (Sonnet main, 3 runs, scaffolded project): with worker descriptions alone, `check-runner` fired 0/3 and `summarizer` 2/3; with a short offload policy in the system prompt (as the owner's CLAUDE.md), both fired 3/3.

## Decision

- Workers: `check-runner` (Haiku), `summarizer` (Haiku), `implementer` (Sonnet), `fixer` (Sonnet), plus `user-agents/Explore.md` (Haiku) installed at user scope by `cloud-setup.sh`.
- Workers say "Use proactively … instead of doing it yourself, because …" — an exception to ADR 0007's no-proactive rule, limited to cheap workers.
- `cloud-setup.sh` sets `CLAUDE_CODE_SUBAGENT_MODEL=sonnet`.
- `consistency-auditor` moves Opus → Sonnet; Opus stays for architect, security-reviewer, pre-mortem.
- Every agent declares `effort`; read-only agents set `omitClaudeMd: true`; writers keep CLAUDE.md for project conventions; workers set `maxTurns`.
- Workflow skills name the worker for their reading and verification steps; `/agent-skills:offload` forces delegation.
- The owner's CLAUDE.md carries the offload trigger table: it is the lever the evals showed to work.

## Alternatives

| Option | Rejected because |
|---|---|
| Rely on descriptions only | 0/3 for check-runner in evals |
| `CLAUDE_CODE_SUBAGENT_MODEL=haiku` | Implementers would write code on Haiku |
| Explore override inside the plugin | Plugin agents are namespaced and do not override the built-in |

## Consequences

Cost shifts to Haiku/Sonnet for reading, checks and bounded implementation; the main model reviews worker output, so briefs must be self-contained.

## Revisit if

`/cost` shows no saving after a week of use, or worker output needs frequent rework.

## Review 2026-10-28

Regression after adding the workers (Sonnet, 2 runs): 15/17 trigger cases clean, no false triggers; `pre-mortem` auto-delegation dropped to 2/6 runs (was 3/3) as the agent catalog grew. Mitigation: explicit `/agent-skills:premortem` and a "before executing a plan → pre-mortem" row in the owner's CLAUDE.md offload table.

## Review 2026-10-30

`implementer` goes from `maxTurns: 40` to 60, because the owner sees its runs end half done, and the soft stop added earlier today (~32 rounds, ADR 0007 Review 2026-10-30) left less room than the old cap alone. Its prompt now has a conditional checkpoint at ~24 rounds (stop with `BLOCKED — checkpoint` only when less than half of the acceptance criteria is met or the brief no longer fits the code) and the soft stop at ~48 rounds. A subagent cannot report to the main conversation mid-run, so every checkpoint ends the run: reporting at every checkpoint would cost the main conversation a turn per run, while the conditional one costs it only when the task is off track or too large. Measured: `offload-implementer-with-policy`, Opus main, 2 runs: delegated, brief complete and implemented 2/2, about $0.54. Revisit if runs still end with `BLOCKED — turn budget`: the task is then too large for one brief, not the cap too low.

## Review 2026-11-15

The "Revisit if" trigger about cost had not been checked since the decision. Token counts from the owner's 62 sessions (2026-10-27 to 2026-11-15, main conversations and their subagents): subagents produced 75% of the output tokens (Sonnet 48%, Haiku 20%, Opus subagents 7%) and the main conversation 25%. This is a share of tokens, not a cost: no price was applied, and it does not show what the main model would have spent alone.

ADR 0019 puts `implementer` inside the Superpowers plan loop as its implementer.

## Review 2026-11-18

The checks row of `user-config/offload-policy.md` is narrowed, at the owner's request, from "another long read-only command" to a command "that you expect to take over a minute or to print more than a screen of output", and "Keep inline" gains "a short check with its output cut". Reason, from the local, unpublished study `.local/studies/2026-11-18-weekly-usage.md`: in one week the main sessions ran 453 checks inline against 51 `check-runner` calls; 94% of the inline ones already cut their output (median result 394 characters), while one `check-runner` call took about 35k weighted Haiku tokens. The old row asked for a dispatch that costs more than the lines it keeps out.

The case `offload-check-runner-with-policy` changed with the row: its suite now takes over a minute (a 65-second module fixture) and the prompt says so, because the old two-test suite is what the new row keeps inline. Its earlier results are not comparable.

Sonnet main (`--model sonnet`), 2 runs per case, `--case 'offload-*-with-policy'`, $1.40:

| Case | Last record | 2026-11-18 |
|---|---|---|
| `offload-check-runner-with-policy` (changed case) | 2/3, rerun 6/6 (ADR 0017) | 2/2 dispatched, nothing run inline, right answer |
| `offload-summarizer-with-policy` · `-extract-` | 3/3 · 3/3 | 2/2 · 2/2 |
| `offload-skeptical-reviewer-with-policy` | 2/6 | 2/2 |
| `offload-ui-verifier-with-policy` | 2/3 (judge), rerun 6/6 | dispatched 2/2, 1 of 2 runs passed every grader (case score 0.83); rerun at 6 below |
| `offload-implementer-with-policy` | 0.17 | 0.17 (no dispatch, as before; the owner sees it fire in real use). Not rerun at 6: it sits at its floor, where a drop cannot show |

`offload-ui-verifier-with-policy` at 6 runs on both sides (same flags; `main` in a worktree), $2.52:

| Side | Dispatched | Runs passing every grader | Case score | `faq-works` failed | `mobile-defect` failed |
|---|---|---|---|---|---|
| `main` (old row) | 6/6 | 2/6 | 0.83 | 2/6 | 4/6 |
| This change | 6/6 | 0/6 | 0.75 | 4/6 | 5/6 |

Reading, with its limit: dispatch, the measure the eval protocol names ("fired"), did not move (6/6 on both sides). Runs passing every grader fell from 2/6 to 0/6, which is the protocol's revert threshold if that measure is the one meant; the failing graders judge what the `ui-verifier` report says about the page, a path this change does not touch, and they already fail on `main` in 4 of 6 runs against the 6/6 recorded on 2026-11-04. Owner's ruling (2026-11-18): dispatch is the measure, the change is accepted. Separate finding, open: the case has degraded on `main` since its last record.

The changed `check-runner` case states the duration in its prompt, so it measures the row given that expectation, not the model's own estimate of how long a suite takes.

Not measured: that a short check now stays inline (no case covers it; it is what the transcripts already show).

Revisit if the next usage study shows checks over a minute or with long output run inline more often than in this window (49 of 453 ran over 60 s; 18 results exceeded 4,000 characters).

## Measurement 2026-12-04, B5

B5 (owner ruling 2026-11-25): the policy row "Any web search or web page" becomes "Any web search or web page, except one quick fact from a single page", matching `web-research`. Sonnet main, `--scaffold --allow-tools Bash Edit Write`; branch `fix/b5-quick-fact-inline` at 3ac7cb56; `main` = `origin/main` 49f0dfca in a worktree; spend 9.39 USD (sum of the invocation summaries).

| Case | B5, 2 runs | Rerun, 6 runs: `main` | Rerun, 6 runs: B5 | Last record (source) |
|---|---|---|---|---|
| Canary `offload-summarizer` (no table) · `-with-hook` | 1/2 · 2/2 | — | 0/6 (no table) | 0/2 · 2/2 (ADR 0039) |
| `offload-check-runner-with-policy` · `-with-hook` | 2/2 · 2/2 | — | — | 2/2 · 2/2 |
| `offload-summarizer-with-policy` | 1/2 | 6/6 | 6/6 | 2/2 |
| `offload-summarizer-with-hook` | 2/2 | — | — | 2/2 |
| `offload-summarizer-extract-with-policy` · `-with-hook` | 2/2 · 2/2 | — | — | 2/2 · 2/2 |
| `offload-skeptical-reviewer-with-hook` | 1/2 | 4/6 | 6/6 | 10/12, B1b branch (ADR 0017, 2026-12-04) |
| `offload-skeptical-reviewer-with-policy` | 1/2 | 3/6, then 1/6 | 1/6, then 2/6 | 9/12, B1b branch (ADR 0017, 2026-12-04) |
| `offload-implementer-with-policy` · `-with-hook` | 0/2 · 0/2 | — | — | 0/2 · 0/2 |
| `offload-ui-verifier-with-policy` · `-with-hook` | 1/2 · 0/2 (browser graders) | — | — | environment (backlog 3g) |

Kept, as an exception to Eval protocol step 3: the first 6-run rerun of `offload-skeptical-reviewer-with-policy` dropped 2 of 6, the revert line of the eval protocol; as ADR 0017 Measurement 2026-12-01 asks for this case, both sides were rerun again: 4/12 `main` against 3/12 B5 over the two reruns, within the case's noise (unchanged `main` scored 1/6 to 5/6 across 2026-11-28 to 2026-12-04). With noise that wide this case cannot show a 2-of-6 effect, so it should not gate policy changes until it is fixed (backlog row on its 1/6 to 4/6 dispatch rate). The change touches only the web row, which no reviewer case exercises. The no-table canary delegated once in 2 runs; rerun at 6 runs it delegated 0 times, as its record expects, so no table leaked.

Revisit if: the next measurement of `offload-skeptical-reviewer-with-policy` falls below `main` by 2 of 6 again, or a session shows the main reading several pages inline under the "quick fact" exception.


## Review 2026-12-09: `implementer` description

The owner reported that other users' sessions dispatch `implementer` far less than theirs; those users have the hook table but not the owner's routing text. The description now names any decided code change over ~20 lines, with or without a written plan, "even when the main conversation could write it in a few tool calls", and the brief's acceptance criteria. A trace of the old version showed the main conversation following the hook table for `skeptical-reviewer` while writing the six-call task itself: the competing signals are Claude Code's own `Agent` guidance (do a handful of calls yourself) and the policy's general threshold ("twelve when the worker writes code").

Measured with Claude Code 2.1.337, Sonnet main, `--scaffold --allow-tools Bash Edit Write`, every invocation of the day (3.83 USD in the branch's results, plus the `main`-side runs). The description went through three wordings: the first; a second adding "even when you could write it in a few tool calls" and the acceptance criteria; the committed third, which says "the main conversation" instead of "you" (validate.py requires third person).

| Case | Side and wording | Runs | `delegated` |
|---|---|---|---|
| `offload-implementer-with-hook` | `main` | 6 | 1/6 |
| | `main`, interrupted invocation | 4 | 2/4 |
| | branch, first wording | 2 + 1 (`--keep-temp`) | 0/3 |
| | branch, second wording | 2 | 1/2 (an interrupted 6-run invocation of it is not tallied) |
| | branch, committed wording | 6 | 2/6; when delegated, the brief carried the decision and the scope 2/2 |
| `offload-implementer-with-policy` | branch, first and second wording | 2 + 2 | 0/4; not rerun at 6: it sits at its floor (Review 2026-11-18) |
| every `neg-*` | branch, first and committed wording | 2 + 2 each | silent 20/20 |
| `offload-implementer-with-hook` plus the full `user-config/routing.md` as system prompt (temporary case, not committed) | `main` | 6 | 0/6 |

Follow-up the same day, at the owner's request (does an "expert" or "specialist" framing help?), each variant applied in a temporary worktree on top of the committed text, 6 runs, Sonnet main, about 5.3 USD:

| Variant (description or offload row) | `-with-hook` | `-with-policy` | every `neg-*`, 2 runs |
|---|---|---|---|
| "Implementation specialist … takes over the code of decided changes, so the main conversation reviews diffs instead of writing code" | 1/6 | — | silent 10/10 |
| Assertive cue ("the most effective way to get decided code written in this setup … should be used for every decided code change over ~20 lines"), the cue type that raised tool selection about sevenfold for GPT-4.1 in arXiv 2505.18135 | 0/6 | — | silent 10/10 |
| Offload row "a decided change … even when it looks easy or takes fewer than twelve calls", and the general rule's exception "decided code over ~20 lines to `implementer`, even under twelve calls" | 2/6 | 0/6 | silent 10/10 |
| Quality reason after ADR 0060 ("A worker with a clean context and a prompt written for implementation writes better code, and the main conversation, not being its author, reviews the diff with independent eyes …") | 2/6 | — | silent 10/10 |
| Same description plus the offload row's quality reason ("because a clean context and an implementation prompt write better code and a reviewer who is not the author finds more") and the row rewrite above | 2/6 | 0/6 | silent 10/10 |

The two quality-reason arms ran after the first three (about 3.6 USD). None reaches 4 of 6, the threshold set before the runs. A short evidence check found no study of persona wording on delegation; a persona study (arXiv 2512.05858, six models) found expert personas did not raise accuracy, and Anthropic's subagent guidance prefers trigger conditions to capability labels. None of the variants is kept.

Counting complete invocations only, the branch delegated 3 of 11 runs and `main` 1 of 6 (3 of 10 with `main`'s interrupted invocation): no measurable effect at these sizes. Adding `user-config/routing.md` did not raise delegation in 6 runs, so the routing text alone does not explain why the owner's sessions delegate; the owner's full `~/.claude/CLAUDE.md` was not tested. The main model fits the data: in the owner's sessions of 2026-12-02 to 2026-12-09, 262 `implementer` dispatches came from Opus main conversations and 91 from Fable, none from Sonnet (22 main tool calls), and this case delegated 2/2 with an Opus main (Review 2026-10-30). A Sonnet main conversation writes a task that looks short itself; with a Sonnet main, `implementer` (also Sonnet) saves no price, but still keeps the main context small and brings a role prompt and a fresh context (ADR 0060).

Kept (the committed wording): no drop, no overtrigger, and the text matches the owner's intended scope (ruling 2026-12-09). The policy row still says "plan task", a mismatch left for a measured policy change.

Realistic cases, same day (the owner asked whether the case rather than the prompt was at fault). `offload-implementer-with-hook` is a 40-line, six-call task, the borderline where writing the code inline is defensible, and `trigger/plan-loop` asks for workers in its prompt. Two cases were added, built by `qa-engineer`, reviewed for neutrality by `prompt-engineer` (5 blocking findings fixed) and checked with true and false brief examples: `offload-implementer-plan-with-hook` (an approved three-task plan, ~200 changed lines, prompt "The plan in docs/plan.md is approved. Implement it.") and `offload-implementer-large-with-hook` (one task over four modules, ~200 lines). Neither prompt names workers. Hidden acceptance tests (13 and 15) run offline on kept workspaces, because no `claude plugin eval` grader runs code. Committed description, hook on, about 6.1 USD:

| Case | Sonnet main, 6 runs | Opus main, 3 runs |
|---|---|---|
| plan | `delegated` 2/6; brief decision and scope 2/2 when delegated; the main also edited implementation files in 6/6 | `delegated` 3/3; brief decision and scope 3/3; main edits in 2/3 |
| large | `delegated` 0/6 | `delegated` 3/3; brief decision and scope 3/3; main edits in 3/3 |
| hidden tests, all 18 runs (run in the session on the kept workspaces; output not kept) | 13/13 and 15/15 in every run | same |

The realistic cases point to the model as the main lever: an Opus main delegated in all 6 of its runs (3 per case), a Sonnet main in 2 of 12, and the case still matters for Sonnet (the plan 2/6, the single large task 0/6). They do not yet measure the quality side of ADR 0060: both routes pass every hidden test, so these tasks are too easy to separate them. The `inline` grader counts any edit by the main to an implementation file, including fixes after a dispatch; why the main edited after delegating was not checked (the workspaces were deleted).

Revisit if: the next measurement of `offload-implementer-with-hook` falls below `main` by 2 of 6, a `neg-*` case dispatches `implementer`, or a policy change aligns the offload row with the description (then rerun every `offload-*-with-policy` and `-with-hook`).

## Review 2026-12-09: `Explore` stays a user-scope override

The owner asked whether `Explore` could become an `agent-skills` agent, so that it updates with the plugin instead of by a manual copy. Re-checked in the Claude Code docs (`code.claude.com/docs/en/sub-agents`, 2026-12-09):

| Fact | Docs |
|---|---|
| The built-in `Explore` runs on the parent conversation's model | "Model: the parent conversation's model"; `CLAUDE_CODE_SUBAGENT_MODEL` alone does not change it |
| A user or project agent named `Explore` replaces it and keeps its own `model` | "A user or project subagent named `Explore` overrides the built-in and keeps its own `model` field" |
| The built-in can be turned off only in user or project settings | deny rule `Agent(Explore)`, or `CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS=1`, which also turns off `Plan`; no documented plugin setting ships either |

Decision unchanged: the cost reason of this ADR still holds, and the override remains the only way to put the built-in name on Haiku; a plugin agent still cannot replace it (Alternatives, row "Explore override inside the plugin").

| Alternative | Why not |
|---|---|
| A plugin agent (`agent-skills:explorer`) beside the built-in | Competes with the built-in `Explore`, which Claude Code's own prompt names; every dispatch by that name still runs on the main model, and only user or project settings could turn the built-in off |
| `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` with a cheap model | Forces every subagent onto one model: the Haiku workers, the Sonnet workers and the Opus specialists alike |

Cost kept: each release that changes `user-agents/Explore.md` needs a manual copy, which its changelog line asks for. Revisit if Claude Code lets a plugin override or disable a built-in agent, or the built-in `Explore` stops using the main model.
