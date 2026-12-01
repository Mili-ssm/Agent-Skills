---
name: "brief"
description: "Runs only when the user types its slash command; never invoke it on your own. Runs a feature briefing - brainstorm, parallel evidence gathering, options decision, plan and pre-mortem."
disable-model-invocation: true
---

Arguments hint: <feature or change>

Load the `feature-briefing` skill and run its workflow for: <the arguments the user gave with this command; empty if none>

If no feature or change was given, ask for it in one question first.
