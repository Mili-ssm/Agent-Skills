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
