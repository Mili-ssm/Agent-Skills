# `plan-progress` shows the tasks in progress and their step: design

Status: approved by the owner on 2026-12-25; revised the same day at their request (tasks as the unit, plain phrases, four lines) · Mod: `plugins/plan-progress` (starts from 0.1.5)

## Goal

The card above the prompt says at a glance how far the plan is, by task, and which tasks are being worked on now, including several in parallel, in words understood without knowing the plan's details, without growing beyond what that needs (owner, 2026-12-25).

Not a goal: a third level (phase over tasks). Of the owner's 45 most recent plans, 3 have tasks under more than one parent heading.

## Problem

`activeTask` returns the first unfinished task. In `2026-12-25-first-hours-trial.md` (AgeOfWars) that is Task 3a, with one box left open, while work is on Task 6a. Haiku's phrase is told that the first task is the current one, so it repeats the error and mixes every pending task into one line.

## What the card shows

```
The first hours, to be played…                    5/13 tasks · 55%
━━━━ ━━━━ ━━━─ ━━━━ ━━━─ ━━━━ ━━━━ ━━── ──── ──── ──── ──── ────
▶ 6a Tents for everybody, and a fishing hut 6/10 › steady food income
▶ 6c Workshop and training ground 1/6 › make spears at camp
▶ 6d Soldiers who patrol and explore 0/4 › guard the camp in turns
▶ +2: mood shapes work pace · all game text prepared for translation
```

| Line | Rule |
|---|---|
| Title | Tasks done of all tasks, and a percent in which every task weighs the same and a started one adds its share. No step count: it hid how far the plan is (owner) |
| Bar | One segment of equal width per task, filled by its own progress. Thickness tells its state (owner): in progress 4 px, finished or left started 2 px, the unfilled part of these 1 px. Terminal: one glyph per task (`▶` in progress, `▰` done, `◐` started, `▱` not started). More than 20 tasks: a single bar |
| `▶` | One line per task in progress, up to 4: short label (`Task 6a: …` → `6a …`) in the normal color, then dimmed its step count, `›` and a phrase for its current step. With 5 or more, three such lines and a fourth that counts the rest and gives each one's phrase instead of its name (owner: a name may confuse or add nothing), or its name while it has no phrase. The three are those with most agents, then the earliest in the plan |
| `▷ next:` | Instead of a `▶` line when nobody is working on the plan: the task that comes next, dimmed, with its count and phrase (owner) |

- The phrase is 3 to 6 plain words from Haiku on what the step is for, in the plan's language, because the step's own text is too detailed to understand at a glance (owner). One call per step that becomes current; without a usable answer a full line ends at the count, never with the raw step.
- It replaces the phrase about the remaining work.
- The `▶` of a task in progress pulses softly where the surface draws an `Svg` (an animation inside the drawing, so no timer redraws the card); in the terminal it is still, in the card's color. `▷` never moves.
- The count opens the line of the rest (`+2`), so cutting never hides it.
- Labels are English, as in `tool-fold` (ADR 0046); titles keep the plan's language.
- A finished plan shows the title line and the bar only.

## Which tasks are in progress

1. **Live agents.** `agent.spawn` gives an agent's description and prompt. One Haiku call per spawn, only while an unfinished plan exists, gets the plan's unfinished tasks and steps, numbered, plus the description and the first 300 characters of the prompt, and answers with one number or `none`.
   - A task named in that text (`Task 6a`, `task-6a`) is linked at once without the model; Haiku then only chooses among its steps.
   - No link on `none`, a failure, a timeout or a number outside the list: a missing line is better than a wrong one.
   - Agents linked to the same task share one line.
2. **No linked agent**: the task whose box was ticked last in this session, while it is unfinished; otherwise the last started and unfinished task in plan order; otherwise the first unfinished one after the last finished; otherwise the first unfinished one.

That task is **in progress** (`▶`) only while the main conversation is working and a box of this plan was ticked in this session; otherwise it is **next** (`▷`). A session busy with something else then does not pass for work on the plan; the price is that work done without agents reads as next until its first tick.

The current step is the one Haiku chose while it is unticked; otherwise the task's first unticked step.

A link ends when the agent hands back, when its turn ends without waiting on its own background work, when `$.agent.list()` no longer has it, or when its task is finished; a resumed agent gets it back. A hand-back must be watched because the engine keeps listing that agent as `waiting`. Agents of a workflow, and work that names another plan's file, get no link. Links are kept by task title and step text, so editing the plan drops a stale link instead of moving it to another task.

## Approaches

| Approach | Trade-off | |
|---|---|---|
| Agents, then boxes | Sees parallel work from its start; costs one Haiku call per spawn and may miss a match | **Chosen** (owner) |
| Boxes only | No model call; a parallel task is invisible until its first tick | Rejected |
| `[~]` mark in the plan | Exact while kept up; shows something false when Claude forgets it | Rejected |
| Fixed height of 3 lines | Loses the step with several tasks | Rejected (owner chose a card that grows) |
| The step's own text after `›` | No model call; too detailed to understand | Rejected (owner) |
| A line naming tasks started and left unfinished | Keeps them from being forgotten; confusing in every wording tried. Their segment of the bar shows the gap | Rejected (owner) |
| Progress counted in steps | Finer; a task with many boxes weighs more, and the count says little | Rejected (owner) |

## Limits

- The card reads the plan in the session's folder. Boxes ticked in another worktree count once they are merged; this is unchanged.
- Work the main conversation does itself is seen only through ticked boxes.

## Also changes

- `PRIVACY.md`: Haiku now receives the unfinished tasks and steps with an agent's description and the start of its prompt, and each current step with its task, instead of the remaining-work request.
- `README.md` and `CHANGELOG.md` of the mod; `Plan` gains step texts, so its shape tag is bumped.

## Verification

- Unit tests: parsing of steps; the choice of tasks in progress (the AgeOfWars shape: 3a and 4 left open, 6a in progress); linking by name, by number and on bad replies; a link ending with its agent; the line cap; segments.
- `claude plugin validate`, `claude plugin test`, `tsc`.
- In VS Code, the owner's surface, with two agents running: both lines appear and go. Unverified until then: that `agent.spawn` reaches two mods at once with the same fields (`tool-fold` already relies on it alone).
