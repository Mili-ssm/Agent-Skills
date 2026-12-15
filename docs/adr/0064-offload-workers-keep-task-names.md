# 0064 Offload workers keep names that say their task; check-runner and summarizer stay separate

Status: accepted · Date: 2026-12-13 · Superseded by 0066

## Context

- The owner asked (2026-12-12) for fewer, less specialized agents: one read-only Haiku worker in place of `check-runner` and `summarizer` (ADR 0010), beside the Sonnet `general-worker` (ADR 0063).
- The merge was built on the branch of ADR 0063: one agent with modes `checks`, `extract`, `outline`, `answer`, every rule of both bodies kept, the two offload rows unchanged except for the delegate, eval case names unchanged. It was reviewed (`pre-mortem`, `prompt-engineer`, `skeptical-reviewer`) and measured.
- `user-config/offload-policy.md` is a measured text: a change that drops a case by 2 or more of 6 is reverted (CLAUDE.md § Eval protocol).

## Decision

- `check-runner` and `summarizer` stay as two agents. The merge is reverted.
- A worker named in an offload row keeps a name that says the task of that row. A merge or rename of such a worker is measured on the `-with-policy` case of every row it serves, at 6 runs against the base, before any other work on it.

## Measurement 2026-12-13

Claude Code 2.1.346, Sonnet main, `claude plugin eval plugins/agent-skills --trust-plugin --ablation none --model sonnet --runs 6 --max-cost-usd 5 --case <case> --scaffold --allow-tools Bash Edit Write`. Same merged prompt and description in every merged row; only the agent's name, and the delegate in the embedded table, change. `delegated` counts dispatches to the agent the table names.

| Agent the table names | `offload-check-runner-with-policy` | `offload-summarizer-with-policy` |
|---|---|---|
| Base: `check-runner`, `summarizer` (two agents) | 6/6 | 5/6 |
| Merged, `cheap-worker` | 3/6; 2/6 with "(it runs the checks)" added to the row | 2/2 |
| Merged, `check-reader` | 6/6 in a scratch copy with the same text; 1/2, then 4/6 on the branch (the formal run against the base's 6/6) | 5/6, 2/2 |
| Merged, `runner-reader` | 5/6 | 5/6 |
| Merged, `run-read-worker` | 5/6 | 4/6 |
| Merged, `check-runner` | 6/6, 6/6 | 2/6 (the main model delegated the read to another agent in the other four) |

- The right answer was returned in every run but one (`runner-reader`, checks, 5/6); the loss is in who does the work, not in the result.
- With the table loaded by the session-start hook, the merged agent delegated 2/2 on `offload-check-runner-with-hook` and `offload-summarizer-with-hook` under both `cheap-worker` and `check-reader`.
- A probe of the mode rule (`run this command and give its last lines verbatim`) delegated and ran the command 2/2 as `cheap-worker` and 6/6 and 1/2 as `check-reader`.
- At 2 runs with the merge in place: `neg-*` 10/10 silent; `offload-skeptical-reviewer-with-policy` and `-with-hook` 2/2; `offload-ui-verifier-with-policy` and `-with-hook` delegated 2/2; `offload-implementer-with-policy` 0/2, `-with-hook` 1/2, `-large-with-hook` 0/2, `-plan-with-hook` 2/2, each within its recorded range (ADR 0060: 0/2, 2/2 and 1/6, 0/2 and 0/6, 2/2 and 2/6), so not rerun at 6. The `ui-verifier` quality graders varied (`faq-works` 1/2 and 1/2, `mobile-defect` 2/2 and 0/2); not rerun, because the merge does not touch that agent.
- One eval trace listed the branch's agents only, so the installed plugin did not leak into the runs.
- A first batch was stopped before it finished, to apply the prompt review, and is not counted.
- Cost: about USD 19 (CLI estimates), raw results in the owner's local folder `~/.cache/agent-skills-evals/2026-12-13-cheap-worker/`.

## Alternatives

| Option | Verdict |
|---|---|
| Keep the merged agent as `check-reader` | Rejected (owner): 4/6 against 6/6 on the formal run is the revert threshold, for a gain of one description |
| Keep `cheap-worker` and name the mode in the row | Rejected: 2/6 |
| One prompt body shared by two agent names | Not pursued: it removes neither an agent nor a description |
| Merge under the name `check-runner` | Rejected: reads then go to other agents (2/6) |

## Consequences

- The agent count is unchanged by this ADR; `general-worker` (ADR 0063) is the only addition of the branch.
- The merged prompt, its fragments and the probe case `offload-check-reader-tail-with-policy` exist only on the local branch `experiment/check-reader-merge`.
- The same effect may limit `general-worker`: its fallback row delegated 4/6 and 5/6 (ADR 0063). Its 50-dispatch review should compare names before judging the prompt.

## Revisit if

- The main model or the host changes how it picks a subagent (a new Claude Code release note on delegation, or a case that moves by 2 of 6 with no change here).
- The offload table is delivered only by the hook on every supported host: then the pasted-table cases stop being the binding ones.

## Review 2026-12-15

See ADR 0066 for the measured operator replacement and tool boundaries.
