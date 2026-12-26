# 0066 Choose the read-only operator by outcome and let implementers discover tools

Status: accepted · Date: 2026-12-15 · Supersedes 0064 · Amends 0063 · Amended by 0069

## Context

Task names helped delegation in ADR 0064. The owner asked to retry a combined worker, keep implementation separate and support each user's MCP servers. The [pilot](../superpowers/plans/done/2026-12-15-operator.md) compares names, descriptions and policies. A loss of two dispatches in six on any existing case rules out the change.

## Decision

- Replace check-runner and summarizer with operator (Haiku medium). Select by outcome before retrieval. Long checks, reading and supported read-only retrieval go to operator. Judgment, external writes and other MCP servers in unspecialized operations go to general-worker (Sonnet). Keep routine calls inline.
- Preserve the original case names for comparisons. Cap operator prose at 200 words, 250 for reading. Exclude bounded literal output. Assign trusted knowledge by path and verify it before use.
- Keep implementer separate. On Claude it inherits the host tool pool except Agent, AskUserQuestion and Skill. Discover relevant MCP operations within the task. Limit queries to public data and require explicit authorization for each state change. See [port limits](../ports.md#limits).

## Alternatives

Keeping both roles avoids migration. The first operator description lost two log dispatches in six. The fifth description and policy together matched the split roles on checks and logs. High effort showed no advantage in the six-run chain. Naming servers in advance would exclude user installations.

## Consequences

- Refresh copied policies, standalone roles and hooks together. See [upgrade steps](../../README.md#update). The old names have no aliases.
- Inheritance includes other built-ins and potentially writable tools. Host permissions enforce access. Neither prompt instructions nor a Bash tool list enforce read-only effects.
- A synthetic documentation MCP returned its marker to the implementer child in 0/2 baseline and 2/2 final trials. No live server, authentication or provider-specific behavior was tested.
- The controlled trials measure selection and answers. They cannot establish net savings on real sessions.

## Revisit if

Reopen if routine work moves off the parent unnecessarily, a paired case loses two dispatches in six, reports omit necessary evidence, or real sessions show increased parent context or unauthorized effects.

## Measurement 2026-12-15

Claude Code 2.1.347, Sonnet parent, isolated copies and synthetic inputs. Both reading canaries passed 2/2. With policy and with hook, checks, log and bounded extract each passed 2/2. Reviewer with policy passed 2/2. All five negative cases stayed silent 2/2. The remaining seven cases each scored 0/2 overall and went to paired runs against 88b440f5.

The first forced tail and timeout graders missed quoted shell commands (0/2 each). The MCP grader missed one escaped path (1/2). After correcting trace matching, tail, timeout, extract and simulated MCP passed 6/6 each. Judgment passed 1/2 then 6/6, routine work stayed inline 2/2. Assigned and unavailable skill cases passed 2/2 each for both workers.

Each cell counts runs out of six, baseline → candidate. Passing the full case also requires the answer and any other graded behavior.

| Case | Delegated | Full pass |
|---|---:|---:|
| implementer-large-with-hook | 0 → 0 | 0 → 0 |
| implementer-plan-with-hook | 4 → 3 | 2 → 2 |
| implementer-with-hook | 0 → 2 | 0 → 0 |
| implementer-with-policy | 1 → 0 | 0 → 0 |
| ui-verifier-with-hook | 6 → 6 | 2 → 2 |
| ui-verifier-with-policy | 6 → 6 | 1 → 0 |
| skeptical-reviewer-with-hook | 4 → 5 | 4 → 5 |

No paired loss reached two. Automatic implementer selection remains unreliable. UI failures included the FAQ and mobile defect checks despite dispatch. Claude reported USD 67.80 equivalent including the pilot, below the authorized USD 75. In-flight runs sometimes exceeded the internal USD 1.45 target while remaining below the project limit of USD 5 per invocation.

## Review 2026-12-15 · 2.1.0

The owner extended operator retrieval to any authorized MCP server. Routing by server alone sent mechanical lookups to Sonnet. Choose by outcome across supported connectors. Preserve specialist precedence, routine inline calls and whole-task delegation for judgment or writes.

Claude inherits available tools with the general-worker denials plus Edit, Write and NotebookEdit. Server, operation and target must be scoped. An authorized identifier can be sent to its server. Host permissions remain necessary for enforcement because MCP and Bash can change state. Codex retains the same task boundary in instructions. Copilot and Antigravity keep local tools.

A temporary synthetic localdocs MCP fixture on Claude Code 2.1.347 recorded the lookup under the operator child and the returned marker in both runs, with no parent lookup. All eight operator cases passed twice. Real services, credentials and production savings remain untested.

Both synthetic submissions returned BLOCKED without a call. Judgment and routine cases passed 2/2 each, negatives 10/10. Both reading canaries passed 2/2. With policy and hook, checks, log, extract and reviewer each passed 2/2. With policy, implementer and UI again scored 0/2 overall (delegated 1/2 and 2/2). The USD 75 cumulative limit precluded their hook suite and paired six-run comparisons. Total USD 73.83 including 2.0. These are focused results, with no new equivalence claim for the other agents.
