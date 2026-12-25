# plan-progress

Opt-in mod of the [`mili-ssm` marketplace](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md), installed apart from `agent-skills` (ADR 0011). It tracks Superpowers plans.

## What it shows

- Only while a plan exists (`docs/superpowers/plans/`, `docs/plans/`, `plans/`): a borderless card above the prompt, plus a toast per finished task. No status line

| Card line | Shows |
|---|---|
| Title and headline | The plan's title; `2/6 tasks · 56%`. Every task weighs the same, and a started one adds its share of steps |
| Bar | One segment per task, filled by its progress; a single bar over 20 tasks. Glyphs in the terminal, SVG elsewhere |
| `▶ 6a Tents 1/3 › …` | A task in progress: name, steps done, and a few plain words for its current step. At most 4 `▶` lines; with more tasks, the three with most agents keep their own and the fourth names the rest |

- A task is **in progress** while a running agent was given it. With no such agent, the one task the ticked boxes point at: the last ticked, else the last started, else the next unfinished
- An agent is given a task by the `Task 6a` its assignment names, else by what Haiku picks. Its line goes when it hands back or ends, and returns if it works again. Work on another plan file and workflow agents mark nothing
- Haiku does two things: picks the task or step of each started agent, and words each current step (the line shows without words until it answers, or if it fails)
- Two plan shapes: several headings each owning checkboxes (Superpowers; every checkbox is a step) or a task list (top-level checkboxes are tasks, nested ones the subtasks of the task above them; a task without subtasks shows no own `n/m`). Two or more headings with checkboxes pick the first; otherwise the second
- Depends on the plan format, not on Superpowers code: Markdown checkboxes (`- [ ]`, `- [x]`) in those folders, grouped under headings such as the `### Task N: …` that Superpowers `writing-plans` writes. If a Superpowers update changes its plan template, open a fresh plan with the card shown; `tests/plan.test.tsx` holds the shapes the parser accepts
- `/plan-progress [path|auto]`: pass a path to pin a plan, or `auto` to follow the newest

Privacy: [what it reads, stores and sends](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md).

## Install

```bash
claude plugin install plan-progress --marketplace Mili-ssm/Agent-Skills
```

In a cloud environment, list it in `AGENT_SKILLS_MODS` (for example `AGENT_SKILLS_MODS="plan-progress"`): [`scripts/cloud-setup.sh`](https://github.com/Mili-ssm/Agent-Skills/blob/main/scripts/cloud-setup.sh) installs the mods named there. Update it like the other plugins ([Update](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md#update)).

The mod hooks API may change between Claude Code releases; a failing hook is skipped and never blocks a session (ADR 0011).

## Develop

From the repository root:

```bash
claude plugin validate plugins/plan-progress
claude plugin test plugins/plan-progress
claude --plugin-dir plugins/plan-progress   # once: lays its types and tsconfig (git-ignored)
tsc -p plugins/plan-progress
```

Which surfaces the UI tests mount on: see [Develop](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md#develop).
