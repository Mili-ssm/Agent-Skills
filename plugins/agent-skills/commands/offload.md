---
description: Forces delegation of a task to the cheapest suitable worker subagent and returns only its distilled result.
argument-hint: <task to offload>
disable-model-invocation: true
---

Delegate this task instead of doing it inline: $ARGUMENTS

If no task was given, ask what to offload in one question first.

Use the matching specialist first, even for a long search or read. For other tasks choose by the final outcome. If it requires weighing conflicting evidence or recommending action, send the whole lookup to `agent-skills:general-worker`. Assign relevant trusted knowledge skills and permitted operations in the brief. Pick the worker by the task and send it a brief that stands on its own with the files it names, with the row's fields, because workers start without this conversation. Every brief also carries what only this conversation knows: decisions already taken, each with its reason, and what the worker must not touch. Name a file the worker can open (a committed plan task, a spec, a commit range) instead of restating it; every worker already has its stop rule and report format, so state one only to change it. State the what, the limits and the check, not each step.

| Task | Worker | Brief fields |
|---|---|---|
| Search or read more than 3 files, or an unfamiliar codebase | `Explore` | question, paths, thoroughness, length (Explore has no report format of ours) |
| Run tests, lint, typecheck, a build or another long read-only command | `agent-skills:operator` | commands (or "detect"), scope, result wanted (failures, numbers or last lines verbatim), max rows |
| For retrieval only, read a file over ~200 lines (log, document, PDF, large diff, source), map it or pull one part out | `agent-skills:operator` | path, mode (`answer` + question, `outline`, `extract` + what) |
| Web research | `agent-skills:researcher` | one question, the decision it feeds, preferred sources, max words |
| A bounded implementation task with clear acceptance, including a plan-loop fix round | `agent-skills:implementer` | task, owned files, checks, acceptance criteria, constraints, required knowledge skills and trusted installed paths if available; for a plan-loop fix round, reported material findings and their evidence (see Routing) |
| Mechanical lint/type/test fixes after a change | `agent-skills:fixer` | checks, files in scope, behavior that must not change |
| Verify a changed web UI in a browser | `agent-skills:ui-verifier` | URL or start command, flows with acceptance criteria, viewports |
| Review what changed in the project since its last review (code, docs, files, a deletion, an image description) | `agent-skills:skeptical-reviewer` | paths, diff, commit range or task file (named, not pasted), intent, owner rules not already in `CLAUDE.md` or `AGENTS.md`, what is already verified, round (1 or 2; round 2 only when the fix reaches beyond the findings: it touches a file or behavior no finding named), for a process review, the rules that applied and the steps taken, each with its evidence, findings already rejected; a change already reviewed is not sent again |
| Read-only retrieval through a multi-step CLI or authorized read-only MCP | `agent-skills:operator` | authorized operations and targets, trusted knowledge skills, expected evidence. If the outcome requires a recommendation or resolving conflicting evidence, delegate the whole task to `agent-skills:general-worker`. |
| Judgment, writes or other multi-step CLI or browser work with no matching specialist | `agent-skills:general-worker` | permitted tools or MCP operations, targets, authorized effects, required knowledge skills (trusted installed paths when available), completion check |

- Long runs go in the background, so this conversation keeps working until the result arrives.
- Independent tasks (for example one researcher per question) run in parallel in one message; dependent steps run in order, for example implementer, then operator, then fixer.
- No row fits: do the task inline and say why.
- The design is still open (two valid approaches, an unsettled contract): settle it with the owner first; a worker would pick one silently.
- Review each worker's result, then relay only the distilled answer; a BLOCKED result or a question from a worker goes to the owner.
- `Explore` runs on Haiku only with the user-scope override from the README; without it, it runs on the main model.
