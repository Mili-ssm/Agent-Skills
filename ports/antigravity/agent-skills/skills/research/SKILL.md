---
name: "research"
description: "Runs only when the user types its slash command; never invoke it on your own. Offloads web research on one or more concrete questions to parallel researcher subagents and returns cited findings."
disable-model-invocation: true
---

Arguments hint: <question(s)>

Load the `web-research` skill and follow its workflow for: <the arguments the user gave with this command; empty if none>

If no question was given, ask for it in one question first. Take at most 5 questions; merge related ones first, and ask which matter most only if more than 5 remain.
