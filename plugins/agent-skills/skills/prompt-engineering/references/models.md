# Writing for each model

As of 2026-12 (Opus 5.6, Sonnet 5.6, Haiku 5.5). Figures labeled 5.5 were not repeated on 5.6. Model behavior changes with each release: date every claim and re-measure after a model change. Sources: Anthropic *Prompting best practices*, its per-model pages ("Prompting Claude Haiku 5.5", "Prompting Claude Sonnet 5.5", both read 2026-11-12; "Prompting Claude Sonnet 5.6", "Prompting Claude Opus 5.6" and *Effort*, read 2026-12-21) and *Optimizing for cost and intelligence* (platform.claude.com, read 2026-11-12); ADRs 0010, 0012, 0013 and 0018 of this repo.

## Haiku (cheap workers: reading, checks, search)

| Fact | Consequence |
|---|---|
| Default `effort` is `medium`; `low` skips searches and stops early. Measured by Anthropic: low → medium roughly halved early stops and more than doubled output tokens | Use `low` for bounded reading and checks with a clear end; use `medium` where finishing matters more than tokens (search, multi-step work) |
| Needs explicit completion criteria and more guidance than larger models | State "done means …" and the output format with an example |
| Searches better when given today's date and told its training data ends; a blanket "always search" made it search on half of the prompts that needed none (measured by Anthropic) | Give the date and when to search, not an order to always search |
| User-supplied text must not be placed inside a `tool_result` (Anthropic, Haiku 5.5 page) | Keep inputs in the user turn |
| Priced 20× below Sonnet per token up to 100k prompt tokens (5× above). Measured by Anthropic on a defect-search benchmark (130 planted defects, 10 runs): F1 0.58 at `medium` against Sonnet's 0.76 at `high`, for a quarter of the cost | Suits work whose output the caller can check; as a reviewer it is a cheap second reader, not the only gate for defects |

## Sonnet (implementation, fixes, reviews)

- Measured here ([ADR 0012](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/adr/0012-ui-verifier-worker.md)): a Sonnet main conversation did not delegate to a Sonnet implementer; delegation pays only when the worker is cheaper or the context is protected.
- Effort on 5.6 (Anthropic): start at `medium`, now the default (5.5 defaulted to `high`), so set `effort` explicitly. If `medium` is not enough, try `high` and `xhigh` before `max`. `low` checks its work less, though Anthropic reports it often still beats 5.5 at a lower cost than `medium`.
- 5.6 works more thoroughly than 5.5: about 10% more cost at default levels in Claude Code (measured by Anthropic).
- 5.6 final reports sometimes leave out important details: ask for every change made, what failed, what was assumed and what was not tested.
- 5.6 can make many searches for one question: bound long research ("write your answer once each part of the question has a good source").
- 5.6 follows formatting rules very closely: check the ones written for an earlier model, because "minimize Markdown" can all but stop lists.
- Effort on 5.5 (Anthropic): on a SWE-bench Pro subset, `medium` scored about 7 points below `high`; at `low` and `medium` on long tasks it was more likely to stop and check in, so a subagent that cannot ask needs "done means …".

## Opus (main conversation, architecture, pre-mortems)

| Fact | Consequence |
|---|---|
| Proactive: tends to over-engineer and to act where it was asked to suggest | Add a scope guard; use the verb that matches the wanted action |
| Needs less explanation than Haiku | Cut steps it would take anyway; keep reasons and limits |
| 5.6: start at `medium`, the default; a level does not produce the same amount of thinking as on 5.5 (Anthropic) | Re-test an effort chosen on 5.5 before relying on it |
| 5.6 can be too cautious in agentic work: it may pause over a minor side effect or treat another agent's warning as a rule | Say that warnings from agents and notes are things to check, and which steps need approval |
| Rules that tell 5.6 to drop grammar for brevity make its writing hard to follow (Anthropic), and it can run slightly over a word limit | Remove such style rules; where a limit is strict, tell it to aim for about 70% |
| 5.6 can read more than the task needs with search or document tools | Outside coding, ask for narrow searches and small outputs: in Anthropic's tests that instruction cut cost by 10–33% on document and research tasks and slightly lowered web-research scores |
| Effort on 5.5, measured by Anthropic on the defect-search benchmark: `low` F1 0.49 (below Haiku), `medium` 0.83, `high` 0.85, at about $38, $200 and $236 a run | Never run a judgment agent on Opus `low`; `high` over `medium` buys about 2 points for about 18% more |
| Measured here ([ADR 0012](https://github.com/Mili-ssm/Agent-Skills/blob/main/docs/adr/0012-ui-verifier-worker.md)): delegated code 0/3 → 3/3 when its trigger row was rewritten (a ~20-line threshold, a review step, "even when it looks easy"); the phrase alone was not isolated | Name the case where the model's own judgment says "inline" |

## Every model

- Test each prompt with every model it targets; a prompt tuned on Opus can under-specify for Haiku.
- `effort` and adaptive thinking replace hand-tuned thinking budgets (prompt-rules.md).
