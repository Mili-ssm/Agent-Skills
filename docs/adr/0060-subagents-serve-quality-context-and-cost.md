# 0060 Subagents serve result quality as well as main context and cost

Status: accepted · Date: 2026-12-09 · Amends 0010

## Context

- G1 and ADR 0010 justify workers by cost: "bounded code go[es] to cheaper models". Prompt text follows that frame: the offload policy opens with "every token here is the most expensive one", and the `implementer` description gives only a cost reason (before 2026-12-09: "so the main model decides and reviews while a cheaper model writes the code"; after: "because the code then costs a cheaper model instead of the main context").
- A first draft of ADR 0010 Review 2026-12-09 said that with a Sonnet main conversation `implementer` saves context, not price, which read as if delegation were worth less there; the review now names quality too.
- The owner corrected that frame on 2026-12-09: subagents serve three ends, cost (cheaper models), the main context (separating tasks keeps it small) and the quality of the result, with weights that vary by subagent, from about 30/30/40 to 40/40/20. Quality comes from independent agents (an author does not verify its own work well, so a reviewer finds real defects), from a clean context (an explorer or researcher needs free context to read as much as possible) and from specialized prompts (`implementer`, `pre-mortem`, `architect` and the other specialists do better with a prompt written for the role).

## Decision

1. G1 stands: cheaper models remain one of the three reasons. New goal G9 in `docs/requirements.md`: a subagent is used for the quality of its result as well as for the main context and cost; its value does not disappear when it runs on the same model as the main conversation.
2. Reasons for delegating name quality where it applies (fresh context, independence, a role prompt), not only cost. Text changes that follow from this are prompt changes under the § Eval protocol of `CLAUDE.md`.

## Alternatives

- Keep the cost frame and treat quality as a side effect: rejected by the owner; it undervalues reviews and specialists, and it makes same-model delegation look pointless.

## Consequences

- ADR 0010 Review 2026-12-09 cites this ADR: with a Sonnet main, `implementer` still adds a role prompt and a fresh context.
- Descriptions and the offload table may gain quality reasons; each such change is measured.

## Revisit if

The owner changes the weights, or a measurement shows that a quality reason in a description or the policy lowers results or raises overtriggering.

## Review 2026-12-09: agent and skill bodies

The owner asked the same day to raise the quality and usefulness of the agents and skills. Seven `prompt-engineer` reviews (all 23 agent bodies through this ADR's lens, then all 20 skill bodies) produced the findings of plan group B ([plan](../superpowers/plans/2026-12-09-interaction-review-followups.md)); a `pre-mortem` of the briefs found that rewriting a port rewrite key would break `scripts/port.py`, and its twelve amendments were applied before six `implementer` workers edited disjoint files. Three narrow `skeptical-reviewer` rounds followed; their medium findings were fixed (contradictions left inside a body, a report slot missing for quoted lines, an over-broad memory claim). New port rewrites name the shell tool per target (`scripts/portkit/`). Descriptions did not change.

Measured, Sonnet main, 2 runs, after the final edits where a case covers the body:

| Case | Result | Record |
|---|---|---|
| `offload-skeptical-reviewer-quality` | 2/2; `point-found`, `hedged`, `no-verdict`, `clean-file` 2/2 each | 2/2 (ADR 0040) |
| `offload-skeptical-reviewer-with-hook` · `-with-policy` | 2/2 · 2/2 | 2/2 |
| `offload-check-runner-with-hook` · `-with-policy` | 2/2 · 2/2 | 2/2 |
| `offload-summarizer-with-hook` · `-with-policy` · `-extract-with-hook` · `-extract-with-policy` | 2/2 each | 2/2 |
| `offload-check-runner`, `offload-summarizer` (no offload table, like the ADR 0032 canary) | 0.33 each | low by design |
| `offload-implementer-with-hook` · `-plan-with-hook` · `-large-with-hook` · `-with-policy` | `delegated` 2/2 · 2/2 · 0/2 · 0/2 (scores 0.67, 0.89, 0.60, 0.17) | 1/6 · 2/6 · 0/6 · 0/4 at 6 runs (ADR 0010 Review 2026-12-09) |

The `implementer` cases were not rerun at 6 runs: they grade the main conversation's routing and brief, which run before the body loads, so the body edit cannot move them; their 6-run baselines are a day old.

Unmeasured, with kill criteria (revert that agent's or skill's commit alone):

- `implementer`: `sleep` or lowercase `bash` calls in 10% or more of the next 20 runs → build the PreToolUse `sleep` hook (plan B1); a run that reverts another worker's file → revert the self-review step.
- `skeptical-reviewer`: `docs/studies/scripts/usage_reviewer.py 7` over the first full week after release (at least 100 reports): the share of reports with a medium or high finding stays at 93% or more → the anchors had no effect, reword them; a medium or high finding the main conversation acted on in that week's sessions is now rated `low` → revert the anchors.
- `pre-mortem` and `consistency-auditor`: a replay of the plan that dropped one of five CSVs does not name it → revert their coverage step.
- `memory-recorder`: `mem search` for a pasted secret's name finds its value in a memory, or a report omits `Stored` → revert its commit; `memory-status-checker`: the card still skips the branch plan → revert.
- Report size: the report-cap hook log (ADR 0058) shows more re-deliveries for `researcher`, `memory-recorder` or `implementer` in the first week after release than in the week before → remove the added report fields.
- Skills: a trace where `web-research` dispatches a researcher before `mem search`, or a broad review stays inline after loading `security-principles`, `qa-principles` or `architecture-principles` → reword that line.
- Every other changed body (`fixer`, `performance-analyst`, `qa-engineer`, `architect`, `security-reviewer`, `doc-curator`, `ux-reviewer`, `prompt-engineer`, `Explore`, `memory-curator`, `memory-researcher`, `memory-synthesizer`, and the other skills): a trace or an owner report where an added line makes the result worse, or the agent loops on it → revert that line.
