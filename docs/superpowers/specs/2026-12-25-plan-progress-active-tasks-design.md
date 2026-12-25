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

1. **Live agents.** `agent.spawn` gives an agent's description and prompt. One Haiku call per spawn, only while an unfinished plan exists, gets the plan's unfinished tasks and steps, numbered, plus the description and the first 300 characters of the prompt, and answers with one number (a task id such as `6a` is accepted too) or `none`.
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

- Work the main conversation does itself is seen only through ticked boxes.

## Also changes

- `PRIVACY.md`: Haiku now receives the unfinished tasks and steps with an agent's description and the start of its prompt, and each current step with its task, instead of the remaining-work request.
- `README.md` and `CHANGELOG.md` of the mod; `Plan` gains step texts, so its shape tag is bumped.

## Verification

- Unit tests: parsing of steps; the choice of tasks in progress (the AgeOfWars shape: 3a and 4 left open, 6a in progress); linking by name, by number and on bad replies; a link ending with its agent; the line cap; segments.
- `claude plugin validate`, `claude plugin test`, `tsc`.
- In VS Code, the owner's surface, with two agents running: both lines appear and go. Unverified until then: that `agent.spawn` reaches two mods at once with the same fields (`tool-fold` already relies on it alone).

## Revision 2026-12-25: the card follows the work

Asked for by the owner after 0.2.0 showed `▷ next:` with three agents running. It replaces what it contradicts above.

**What went wrong** (one AgeOfWars afternoon, 26 spawns):

| Cause | Evidence |
|---|---|
| The newest file wins, and a `git merge` into the session's folder dates files | A merge at 21:36 put `smooth-levels.md` on the card while most agents worked on `first-hours-trial.md` |
| Only the first 300 characters of a prompt are read | No spawn named a task of the plan shown there. They open with "Your brief is …/brief.md"; that brief opens with "Task 6a … of `docs/plans/2026-12-25-first-hours-trial.md`" |
| A link is made only to the plan shown at the spawn | Work on another plan is dropped, and the card says nobody is at work |

### Which plan a spawn belongs to

Sources, in order: the **opening** (description and first 300 characters of the prompt), the **brief** (first 2,000 characters of the first `.md` path in the prompt whose file name contains `brief` or that lies under `.superpowers/`; unreadable: skipped), the **rest** of the prompt.

1. The first plan file named in the opening, else in the brief, is the agent's plan. Its task is the one the opening names (`namedTask`), else the one the brief's first 300 characters name; Haiku chooses among its steps, or among the plan's tasks when none is named.
2. Otherwise Haiku chooses among the unfinished tasks of up to three plans, without repeats: the first two named in the rest of the prompt, then the one shown. A plan named late is often only context, so it is a candidate and not the answer.
3. Haiku is sent the opening and the first 600 characters of the brief as the assignment.

A named plan is read at its absolute path; a relative one in the session's folder, then in the worktree the brief's path belongs to (what precedes `/.superpowers/`). A plan that cannot be read, or is finished, counts as not named.

A link carries its own plan (path and title), so a change of the plan shown never drops it. The same file name in two worktrees is the same plan. An agent Haiku matches to nothing keeps a link without a task: it counts as **unidentified** while it runs. A task named and already finished still makes no link.

### Which plan is shown

1. The pinned one.
2. The **focus**: the plan the main conversation edited last or a spawn was last linked to, whichever is later. When no live agent is on the focus and some are on other plans, the plan with most live agents, ties to the latest link.
3. The newest file, when the session has given no sign yet or the plan's file is gone.

The main conversation edited a plan when a call of `Edit`, `Write` or `Bash` of its own changed the text of a plan file it names: the text is compared before and after the call. In a Bash command a relative path is tried in the session's folder and in each `cd` target of the command; `~` paths are skipped, the API has no home folder. The comparison also gives the ticked task when the plan was not on the card. The copy that was edited is the one shown, so ticks in another worktree count at once; when that file is gone, the copy of the same name in the session's folder.

Edits by subagents re-read the plan shown and never move the focus: their link says what they do.

### What the card adds

| Line | When |
|---|---|
| `▷ 3 agents at work, task not identified` (`1 agent …`) | When unidentified agents run and no agent has a `▶` line: instead of `▷ next:`, or after the `▶` of the main conversation's own work |
| `+2 agents on other plans: <title> · <title>` | Last line, dimmed, while live agents are linked to plans not shown |

An agent whose task was finished meanwhile counts as unidentified. `▷ next:` is left for when nobody is at work on the plan shown.

### Limits

- A subagent's ticks in its own worktree show once merged, or once the main conversation edits that copy.
- Without a plan or task in the opening or the brief the match depends on Haiku; naming `Task N` and the plan's file in the brief makes it certain.
