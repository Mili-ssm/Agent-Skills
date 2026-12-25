# `plan-progress` shows the tasks in progress and their step: design

Status: approved by the owner on 2026-12-25 · Mod: `plugins/plan-progress` (starts from 0.1.5)

## Goal

The card above the prompt says at a glance how far the plan is, by task and by step, and which tasks are being worked on now, including several in parallel, without growing beyond what that needs (owner, 2026-12-25).

Not a goal: a third level (phase over tasks). Of the owner's 45 most recent plans, 3 have tasks under more than one parent heading.

## Problem

`activeTask` returns the first unfinished task. In `2026-12-25-first-hours-trial.md` (AgeOfWars) that is Task 3a, with one box left open, while work is on Task 6a. Haiku's phrase is told that the first task is the current one, so it repeats the error and mixes every pending task into one line.

## What the card shows

```
The first hours, to be played…      5/13 tasks · 44/70 steps · 63%
━━━━ ━━━━ ━━─ ━━━━━ ━━━━─ ━━━━━ ━━━ ━━━━──── ──── ─── ── ─── ──
▶ 6a Tents and a fishing hut 6/10 › An income that can be counted on
▶ 6c Workshop 0/6 › The workshop is built beside the camp
◌ left open: 3a 3/4 · 4 6/7
```

| Line | Rule |
|---|---|
| Title | Tasks done, steps done, percent of steps. A task list (`unit: 'tasks'`) shows tasks only. When width is short, the step count goes first, then the title is cut |
| Bar | One segment per task, as wide as its steps, each filled by its own progress. Terminal: one glyph per task (`▰` done, `◐` started, `▱` not started). More than 20 tasks: today's single bar |
| `▶` | One line per task in progress: short label (`Task 6a: …` → `6a …`), its count, `›`, its current step. At most 3 lines; the rest as `+2` at the end of the third |
| `◌` | Tasks started, unfinished and not in progress. Absent when there are none |

- The step is its text without Markdown marks, cut to the line. It replaces Haiku's phrase about the remaining work, so that call goes away.
- Labels are English, as in `tool-fold` (ADR 0046); titles and steps keep the plan's language.
- A finished plan shows the title line and the bar only.

## Which tasks are in progress

1. **Live agents.** `agent.spawn` gives an agent's description and prompt. One Haiku call per spawn, only while an unfinished plan exists, gets the plan's unfinished tasks and steps, numbered, plus the description and the first 300 characters of the prompt, and answers with one number or `none`.
   - A task named in that text (`Task 6a`, `task-6a`) is linked at once without the model; Haiku then only chooses among its steps.
   - No link on `none`, a failure, a timeout or a number outside the list: a missing line is better than a wrong one.
   - Agents linked to the same task share one line.
2. **No linked agent**: the task whose box was ticked last in this session, while it is unfinished; otherwise the last started and unfinished task in plan order; otherwise the first unfinished one after the last finished; otherwise the first unfinished one.

The step shown is the one Haiku chose while it is unticked; otherwise the task's first unticked step.

A link ends when the agent hands back, when its turn ends without waiting on its own background work, when `$.agent.list()` no longer has it, or when its task is finished; a resumed agent gets it back. A hand-back must be watched because the engine keeps listing that agent as `waiting`. Agents of a workflow, and work that names another plan's file, get no link. Links are kept by task title and step text, so editing the plan drops a stale link instead of moving it to another task.

## Approaches

| Approach | Trade-off | |
|---|---|---|
| Agents, then boxes | Sees parallel work from its start; costs one Haiku call per spawn and may miss a match | **Chosen** (owner) |
| Boxes only | No model call; a parallel task is invisible until its first tick | Rejected |
| `[~]` mark in the plan | Exact while kept up; shows something false when Claude forgets it | Rejected |
| Fixed height of 3 lines | Loses the step with several tasks | Rejected (owner chose a card that grows) |

## Limits

- The card reads the plan in the session's folder. Boxes ticked in another worktree count once they are merged; this is unchanged.
- Work the main conversation does itself is seen only through ticked boxes.

## Also changes

- `PRIVACY.md`: Haiku now receives the unfinished tasks and steps with an agent's description and the start of its prompt, instead of the remaining-work request.
- `README.md` and `CHANGELOG.md` of the mod; `Plan` gains step texts, so its shape tag is bumped.

## Verification

- Unit tests: parsing of steps; the choice of tasks in progress (the AgeOfWars shape: 3a and 4 left open, 6a in progress); linking by name, by number and on bad replies; a link ending with its agent; the line cap; segments.
- `claude plugin validate`, `claude plugin test`, `tsc`.
- In VS Code, the owner's surface, with two agents running: both lines appear and go. Unverified until then: that `agent.spawn` reaches two mods at once with the same fields (`tool-fold` already relies on it alone).
