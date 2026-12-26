# `plan-progress` shows every plan at work and who does each task: design

Status: approved by the owner on 2026-12-26 · Mod: `plugins/plan-progress` 0.4.0 (starts from 0.3.1) · Replaces what it contradicts in [the design of 2026-12-25](2026-12-25-plan-progress-active-tasks-design.md)

## Goal

With several agents running, the card accounts for every one of them: on which plan and task, next to whom, and what they already ticked in their own worktrees.

Not a goal: time, model or tokens of an agent (`tool-fold` shows them), an estimate for the plan, a warning when two agents share a step (Haiku picks some steps, so it would cry wolf), roadmaps or backlogs (a percent means something only for work that ends).

## Why

- Agents on one task share a line that shows only the first one's step.
- An implementer often ticks all its boxes in its own worktree before the commit; they show only after the merge.
- A task with every box ticked accepts no agent, so its reviewer would count as unidentified.
- In an AgeOfWars session (2026-12-26) three agents worked on two plans; the card named one agent.

## What the card shows

```
One river dressed with the library…          2/7 tasks · 29%
━━━━ ━━━━ ──── ──── ━━━━ ──── ────
▶ 3c Things on the bed 0/4 › where riverbed stones gather

The first hours, to be played…               9/15 tasks · 64%
━━━━ ━━━━ ━━━━ ━━━━ ━━━─ ━━━━ ──── ────
▶ 6g A better store 5/5
  ├ ✓ implementer › better store and storehouse
  └ ⌕ skeptical-reviewer › review the store
▶ 6h Paths 0/4 › paths around the fire
+1 agent, task not identified
```

| Part | Rule |
|---|---|
| Plans | A block (title, bar, lines) per plan: the shown one of today's rules (pinned, focus, newest) first, then the others with a live agent, latest link first. At most 3 blocks; agents on further plans stay in `+N agents on other plans: …` |
| Tree | A task opens when it has two or more agents, counting ended ones, and at least one is live. A branch gives the agent's type (without plugin prefix, with the icon `tool-fold` uses) and the description it was launched with, less a leading `Task 6g:`. No model call. An open task shows its count and no phrase |
| Hand-over | An agent that ended stays as a dimmed `✓` branch while another is live on the task: the latest two. `✓` says it ended, not that it did well |
| Height | 6 lines of tasks and branches over all blocks. Every block first gets its task lines, dealt one per block in turn, at most 4 per block, the last of a block that has more tasks standing for the rest as today. What is left opens trees, most live agents first; live branches are all shown or none, `✓` ones only in what remains. A task with several live agents that does not open shows `×3` after its count |
| Count | Every live agent is in exactly one place: a task of a block, `+N … on other plans`, or `task not identified` |

## Which agent is on which task

- A task with a live agent is in progress even when all its boxes are ticked, and an agent launched on a task already ticked off is linked to it, also when its plan is finished. Haiku is still offered unfinished tasks only.
- The toast of a finished task waits until no live agent is on it, and is given up if the task is reopened.

## Ticks made in worktrees

- A subagent's `Edit`, `Write` or `Bash` call that changes a plan file it names marks that file as a copy of the plan. The rules for finding the file are those of the main conversation. It does not move the focus.
- A box counts as ticked when it is in the copy shown or in any marked copy. Copies only add ticks: tasks, steps and texts come from the copy shown. Boxes are paired by task title and step text, repeated ones in order.
- A copy that cannot be read (its worktree was removed) adds nothing.
- When the main conversation unticks a box, the marked copies of that plan are forgotten, so its word stands; a copy counts again when a subagent next changes it.

## Approaches

| Approach | Trade-off | |
|---|---|---|
| Add up the ticks of all copies | Parallel agents each hold a part; needs pairing by text | **Chosen** |
| Show the copy edited last | No merge; the card would jump between copies that each miss the others' ticks | Rejected |
| A compact line per extra plan | Lower; hides which tasks of the second plan are at work, the thing that was missing | Rejected |
| Read the plan's kind (roadmap, plan) from the file | Labels to keep up; live agents already say what is being carried out | Rejected |

## Limits

- Ticks in a worktree arrive in bursts, when the agent ticks, and only if its call names the plan file.
- A task number that exists in several plans needs the plan's file in the brief.
- `✓` branches are lost for agents beyond the 50 links kept.
