---
name: "premortem"
description: "Runs only when the user types its slash command; never invoke it on your own. Runs the pre-mortem agent on a plan or spec before execution and returns failure stories, risks, amendments and kill criteria."
disable-model-invocation: true
---

Arguments hint: [plan path]

Dispatch the `pre-mortem` subagent with the task below instead of doing its work inline, because it runs with its own model and tools in a fresh context and returns only a report.

Task: <the arguments the user gave with this command; empty if none>

- Brief it self-contained: the task plus the files, plan or constraints from this conversation that it refers to, because it starts without this conversation.
- No arguments: use the plan under discussion in this conversation; otherwise leave the agent's default (the only plan file under `docs/plans/`, `docs/superpowers/plans/`, `plans/` or `specs/`) and say which you assumed.
- If it stops for a missing input (which plan, when several or none are found), ask the owner for exactly that, then dispatch once more with it added.
- Relay its report in full, dropping no findings; then list the decisions or open questions it leaves to the owner, or say there are none.
