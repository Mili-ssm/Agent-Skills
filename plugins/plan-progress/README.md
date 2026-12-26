# plan-progress

Opt-in mod of the [`mili-ssm` marketplace](https://github.com/Mili-ssm/Agent-Skills/blob/main/README.md), installed apart from `agent-skills` (ADR 0011). It tracks Superpowers plans.

## What it shows

- Only while a plan exists (`docs/superpowers/plans/`, `docs/plans/`, `plans/`): a borderless card above the prompt, plus a toast per finished task, given once no running agent is on it (not at all if the task is unticked before that). No status line

| Card line | Shows |
|---|---|
| Block | A title, bar and task lines per plan at work: the one [shown first](#which-plan-is-shown), then up to 2 others with a running agent, the latest link first. A gap between blocks where the bar is drawn, none in the terminal |
| Title and headline | The plan's title and, at the right edge, `56% · 2/6` (tasks done). Every task weighs the same, and a started one adds its share of steps |
| Bar | One segment per task, filled by its progress; a task in progress is drawn thicker (`▶` in the terminal). A single bar over 20 tasks. Glyphs in the terminal, SVG elsewhere |
| `▶ 6a Tents › …` `1/3` | A task in progress: name, a few plain words for its current step and, dimmed at the right edge, steps done. At most 4 `▶` lines; with more tasks, the three with most agents keep their own and the fourth counts the rest and gives each one's phrase, or its name while it has none |
| `  ├ ✎ implementer › better store` | Under its `▶` line, a tree of the task's agents, when it has two or more counting ended ones and at least one runs: the type (without plugin prefix, with `tool-fold`'s icon) and the launch description, less a leading `Task 6g:`. The open task shows its count and no phrase |
| `  ├ ✓ implementer › …` | Dimmed: an agent that ended (not that it did well) while another still runs on the task; the latest two, each for a minute |
| `▶ 6a Tents ×3 › …` `1/3` | A task with several running agents and no room for their tree; also marked ` ×3` in the line of the rest |
| `▷ next: 6a Tents › …` `1/3` | Instead of `▶` while nobody is at work on the plan: the task that comes next, dimmed. A plan whose running agents match no task shows none |
| `▷ 1 agent at work: ▶ general-worker › run the tests` | Instead of `▷ next:`, or after the main conversation's `▶` line, when no agent has a line in any block: running agents that match no task, each with its type and launch description |
| `+1 other agent: ▶ general-worker › run the tests` | The same agents, dimmed, when others do have a `▶` line |
| `+2 agents on other plans: <title> · <title>` | Last line, dimmed: running agents of plans without a block |

- A task is **in progress** while a running agent was given it, also when all its boxes are ticked (`▶ 8` … `2/2`), or, with no such agent, while the main conversation works after ticking a box of the plan. The task is then the one the ticked boxes point at: the last ticked, else the last started, else the next unfinished; it is also the one `▷ next:` names
- Tasks and branches take at most 6 lines over all blocks: task lines first, dealt one per block in turn, then whole trees of running agents, busiest task first, then `✓` branches
- The `▶` pulses in the desktop app and VS Code, unless the system asks for reduced motion; in the terminal it is still
- A running agent is always accounted for, identified or not, whatever plan is shown. Its line goes when it hands back or ends, and returns if it works again. Workflow agents mark nothing
- Haiku does two things: picks the task or step of each started agent, and words each current step (the line shows without words until it answers, or if it fails)

## Which plan is shown

The first block; the other blocks are the other plans with a running agent.

1. The one pinned with `/plan-progress <path>` (`auto` unpins).
2. The plan the main conversation edited last or an agent was last linked to, whichever is later (Haiku naming the task within that plan afterwards is not a new link). With no running agent on it and some on others, the plan with most running agents (ties: latest link).
3. The newest file, while the session has given no sign yet or when that plan's file is gone.

- `/plan-progress [path|auto]`: pass a path to pin a plan, or `auto` to follow the work
- An edit is an `Edit`, `Write` or `Bash` call of the main conversation that changes the text of a plan file it names; a Bash path is tried in the session's folder and in each `cd` target. The edited copy is the one shown; if it is removed, the session folder's copy of the same name
- The same file name in two folders is the same plan

## Ticks made in worktrees

- A subagent's `Edit`, `Write` or `Bash` call that changes a plan file it names marks that file as a copy of the plan. It changes neither which plan comes first nor which task counts as ticked last by the main conversation
- A box shows ticked when it is in the copy shown or in a marked one, paired by task title and step text. Tasks and texts come from the copy shown; a removed copy adds nothing
- When the main conversation unticks a box, in any copy, the marked copies of that plan are forgotten until a subagent changes one again
- Plans are always read in the session's folder, also while a subagent's call refreshes the card

## Which plan and task an agent gets

1. The first plan file named in its description or the first 300 characters of its prompt, else in its brief (the first `.md` file of the prompt that exists and has `brief` in its name, lies in a `brief` or `briefs` folder, or under `.superpowers/`). A relative path is read in the session's folder, then in the brief's worktree
2. The task is the `Task 6a` the opening names, else the brief's first 300 characters; otherwise Haiku picks among unfinished tasks. A task already ticked off can be named; in a finished plan only a task named this way counts, when that plan is the one shown or its file is named too, and an unfinished plan the prompt or brief names wins
3. With no plan named in those places, Haiku picks among the unfinished tasks of the first two plans named in the rest of the prompt and of the shown one
4. No match: the agent is listed apart, as another agent. **To make the match certain, name `Task N` and the plan's file in the brief**

## Limits

- A subagent's ticks in a worktree show only when its call names the plan file, so they arrive in bursts
- A box the main conversation unticked only in its own copy shows ticked again once a subagent changes a copy where it is still ticked
- A Bash edit that does not name the plan file as `…plans/<name>.md` (a `~` path, a `cd` into the folder, `git merge`) does not move the card; neither does a background command still running

## Plans it reads

- Two plan shapes: several headings each owning checkboxes (Superpowers; every checkbox is a step) or a task list (top-level checkboxes are tasks, nested ones the subtasks of the task above them; a task without subtasks shows no own `n/m`). Two or more headings with checkboxes pick the first; otherwise the second
- Depends on the plan format, not on Superpowers code: Markdown checkboxes (`- [ ]`, `- [x]`) in those folders, grouped under headings such as the `### Task N: …` that Superpowers `writing-plans` writes. If a Superpowers update changes its plan template, open a fresh plan with the card shown; `tests/plan.test.tsx` holds the shapes the parser accepts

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
