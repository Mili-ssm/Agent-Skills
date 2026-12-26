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

## Review 2026-12-09: two-pass reviewer and mitigations for observed failures

The owner asked the same day that `skeptical-reviewer` look for defects first and then improvements, obvious or subtle, in content (what the work does) and in container (how it is organized and presented), and verify its findings before reporting; and that agent prompts carry what the memory records as having gone wrong, worded for any language or project, because other users run these agents on other stacks.

- `skeptical-reviewer`: a defects pass, an improvements pass and a verification pass in which every kept finding rests on a tool result; a `Kind` column (`defect | improvement`; `docs/studies/scripts/usage_reviewer.py` finds Severity by header name, checked); `maxTurns` 20 → 28. Web search stays out of its tools: claims only the web can settle are marked `external, not verified` for `researcher`, because on the Antigravity port a web tool turns an agent into a web agent without a shell. Evidence: grounded verification removes most false positives while self-critique without a tool result does not (researcher findings, arXiv 2601.18844, 2310.01798); about two thirds of unverified reviewer suspicions failed when checked in this project (memory).
- Mitigations from memory, each observed at least once: `implementer` stages only its own paths (seen 3 times), stops its background processes (4), proves each new test can fail and reproduces a bug first (2; SWE-bench-style evidence for reproduction tests), reports checks with their summary lines (5); a reviewer brief over five focus points is cut to five (2); `pre-mortem` checks real data (4), grounds each failure story and writes kill criteria that can fail; `architect` reports a smell only with its measurement and states what a change adds as well as removes (SmellBench 2026: 63% of detected architecture smells were false positives, repairs added more smells than they removed); `check-runner` runs default-fixing linters check-only; `summarizer` never promises a file; `researcher` flags claims resting on abstracts or snippets.
- Language- and project-specific text in this branch was made generic (test runner flags, a file-size range from the owner's own rules, a repository ADR cited in a skill).

Measured, Sonnet main, after the final edits: `offload-skeptical-reviewer-quality` 2/2 on all five graders (`clean-file` included: the improvements pass did not pad the clean file in these two runs); every `-with-hook` and `-with-policy` case of `check-runner` and `summarizer` 2/2. `offload-skeptical-reviewer-with-policy` delegated 3/6 on the branch and 3/6 on a temporary worktree of `origin/main` at 6 runs, inside its earlier 6-run range (1/6 to 4/6, ADR 0040): not this change, which the main conversation cannot see when it decides to dispatch.

Kill criteria: of 20 reviewer reports sampled from the first week of subagent transcripts, more than one ends at the turn limit without a `## Findings` header → shorten the verification pass; `clean-file` fails in 2 of 6 runs → tighten the improvement anchor; in 10 sampled reviews the main conversation acts on none of the `improvement` rows → raise their bar.

## Review 2026-12-11: audit of agent and skill prompts

Branch `feat/audit-prompts`; Sonnet main, `-j 4`.

| Commit | Change |
|---|---|
| `0a6dca20` | `check-runner` description: proactive only over a minute or a screen of output |
| `827c6c96` | offload policy: `pre-mortem` only for plans over ~3 tasks or contract changes; memory researcher first for known topics |
| `7cb0b070`, `8d32aa62`, `20cfd201`, `0c990379`, `2d9e64c7`, `2e414c0c` | six skill descriptions route fresh-context reviews to their agents |
| `642cfc8a` | data-as-instructions rule in `implementer`, `fixer` and the memory workers; shared report-in-english |
| `20b43863` | stack-agnostic wording in `fixer`, `check-runner`, `ui-verifier`, `performance-analyst`, `qa-engineer` |
| `acf4956f`, `daa1c853`, `9f71152d` | `researcher` skips `web-research`'s dispatch workflow (in `acf4956f`); `fixer` names the test for a project-wide autofix; `skeptical-reviewer` checks a named task file (missing, extra, misunderstood; severity, dedup); `ui-verifier` example made generic; routing "Plan a feature" defers to the offload pre-mortem row |

Owner decision: the `pre-mortem` and `researcher` policy rows (P6+P7) shipped as one commit and were measured once. No case covers the new `pre-mortem` or `researcher` rows directly; only regressions elsewhere were checked.

Measurement (the record, copied from `eval-results.md`):

Runs 2 at branch HEAD (total 6.84 USD):
| case | branch | baseline (eval-baseline.md) |
|---|---|---|
| offload-check-runner (no policy, canary) | 0/2 | 0/3, low by design |
| offload-check-runner-with-policy / -with-hook | 2/2, 2/2 | 2/2, 2/2 |
| offload-summarizer (canary, no table) | 2/2 | 2/2 |
| offload-summarizer(-extract)-with-policy/-with-hook | 2/2 ×4 | 2/2 ×4 |
| offload-skeptical-reviewer-with-policy / -with-hook | 2/2, 2/2 | 3/6, 11/12 |
| offload-implementer-with-policy | 0/2 | 0/4 (floor) |
| offload-implementer-large-with-hook | 0/2 | 0/6 (floor) |
| offload-ui-verifier-with-policy / -with-hook | 0/2, 0/2 (delegated ✓; browser graders fail, environment) | 1/2, 0/2 |
| trigger prompt-engineering, docs-, ux-, qa-principles, web-research | 2/2 each | 2/2 (docs 5/6) |
| trigger security-principles | 2/2 | 1/2 |
| offload-implementer-with-hook, -plan-with-hook | 0/2, 0/2 | 1/6, 2/6 → rerun at 6 |
| trigger pre-mortem | 0/2 | 1/6 → rerun at 6 |
| trigger architecture-principles | 0/2 | 0/2 → rerun at 6 |
| neg-* (5) | silent 10/10 | silent 20/20 |

Runs 6, both sides (main = origin/main = origin/dev at the time; total 6.49 USD):
| case | branch | main | delta |
|---|---|---|---|
| offload-implementer-with-hook | 0/6 | 0/6 | 0 |
| offload-implementer-plan-with-hook | 0/6 | 1/6 | −1 |
| trigger pre-mortem | 2/6 | 1/6 | +1 |
| trigger architecture-principles | 3/6 | 2/6 | +1 |
| offload-ui-verifier-with-policy (after body commits; 2.69 USD) | 2/6 | 1/6 | +1 |

Verdict: no drop of 2 or more of 6 → all kept. Total spend 13.33 USD. No case covers the new pre-mortem or researcher policy rows directly (only regressions elsewhere were checked).

After body commits (Tasks 12–15), runs 2, offload-*-with-hook (2.78 USD): check-runner 2/2, skeptical-reviewer 2/2, summarizer 2/2 ×2, ui-verifier 1/2 (was 0/2), implementer ×3 0/2 (at their floor). Same after body commits, runs 2, offload-*-with-policy (1.74 USD): check-runner, skeptical-reviewer, summarizer ×2 2/2; ui-verifier 1/2; implementer 0/2 (floor). No regression. Grand total 20.54 USD.

Kill criteria for the body changes no eval covers:

| Change | Revert if |
|---|---|
| Any worker body change above | the next measurement of its worker's offload cases drops 2 or more of 6 against the table above |
| `fixer` autofix scope | a trace shows the fixer running a project-wide autofix on a file-scoped brief |
| `skeptical-reviewer` task-file check | a trace shows it reporting the same extra twice (as extra and as improvement) |

## Review 2026-12-12

The `web-research` description named a Claude-only tool. The `prompt-engineer` description treated Anthropic guidance as applicable across models. Keep the single-page exception and ask for evidence about the target model. The first draft omitted version-sensitive answers and existing system prompts. Restore those triggers. The term "official documentation" is not kept; the `web-research` case, whose prompt asks for official documentation, still fired in every run below.

Claude Code 2.1.346, Sonnet, `claude plugin eval plugins/agent-skills --ablation none --model sonnet -j 4 --runs 2 --max-cost-usd 5 --case '<glob>'`. The two descriptions were present together. A trigger accepts either the skill or the specialist.

| Case | First draft | Final | Trace check on final |
|---|---|---|---|
| web-research | 2/2 | 2/2 | Researcher twice, skill first once |
| prompt-engineering | 2/2 | 2/2 | Skill twice |
| neg-* | 10/10 | 10/10 | Five cases remained silent |

An additional two runs per positive on the first draft to retain traces also passed. A separate probe asked for a joint audit of two short inline system prompts with conflicting billing handoffs. It required a `prompt-engineer` dispatch. Both 1.13.0 and the candidate scored 0/2, then 0/6 each with the same prompt and tools. These trials show no gain in direct delegation. Revisit with a multi-file audit before extrapolating to plugin reviews.

Because one final web trace went straight to the researcher, reran `web-research` six times per side at concurrency 3. Both passed 6/6. The skill preceded dispatch in 6/6 on 1.13.0 and 5/6 on the candidate, below the two-run drop threshold for reverting. Keep both edits for portability, with no claim of improved routing. The description trials cost USD 4.96 in CLI estimates, including discarded drafts and supplemental probes. The separate [effort pilot](../studies/2026-12-12-claude-agent-effort.md) changes no agent configuration.
