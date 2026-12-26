# Changelog

All notable changes to this plugin. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions: [SemVer](https://semver.org/).

## [Unreleased]

## [0.6.0] - 2026-12-26

### Changed

- The numbers are at the right edge, so those of several plans line up: `56% · 2/6` on the title line (was `2/6 tasks · 56%`) and each task's `1/3`, dimmed. A long title or phrase is cut before them.

## [0.5.0] - 2026-12-26

### Added

- Agents on no task of a plan say what they are doing: `+1 other agent: ▶ general-worker › run the tests` (type and launch description) replaces `+1 agent, task not identified`.

### Changed

- The `✓` branch of an agent that ended goes after a minute; with one agent left the tree closes and the task shows its current step again.

## [0.4.0] - 2026-12-26

### Added

- Every plan with a running agent has its own block (title, bar, lines), at most three; only agents of further plans are counted as on other plans.
- Boxes a subagent ticks in its own worktree show before the merge. Unticking a box from the main conversation drops them.
- Agents that share a task show as a tree under it, with their type and what they were launched for; one that ended stays as a dimmed `✓` branch while another is on the task. With no room for the tree the task shows their number (`×3`).

### Changed

- A task stays in progress while an agent is on it, also with all its boxes ticked, and an agent launched on a ticked-off task is shown on it, not as unidentified. If its whole plan is finished, that plan must be the one shown or be named in the prompt or brief.
- The toast of a finished task waits until no running agent is on it, and is not given if the task is unticked before that.

### Fixed

- A running agent is always counted, also when it was launched while the plan shown was finished or before any plan existed.
- A folder whose name only ends in `plans` (`docs/roadmap-plans/`) is no longer taken for a plan folder.
- A plan with two tasks of the same title no longer announces the one finished earlier again.
- A subagent with its own worktree no longer makes the card read that worktree's plans in place of the session's.

## [0.3.1] - 2026-12-26

### Fixed

- Agents whose task is not known are counted (`+2 agents, task not identified`) also while others have a line; before, they were left out.
- A brief kept in a `briefs/` folder is read, so its agents show on their plan and task; before, the report path the prompt also gave could be read instead.

## [0.3.0] - 2026-12-25

### Added

- Running agents that match no task show as `▷ N agents at work, task not identified`; those on other plans as `+N agents on other plans: …`.
- An agent's plan and task are also read from the brief its prompt names, so prompts that only say "Your brief is …" are matched.

### Changed

- The card follows the work: the plan you last edited or agents were last given, no longer the newest file, so a `git merge` does not move it. The newest file is used only before the session shows any work, or when that plan's file is gone ([README](README.md#which-plan-is-shown)).
- Plan files named in prompts and commands are read, also outside the session's folder, and Haiku may receive up to 600 characters of a brief and the unfinished tasks of up to three plans ([PRIVACY.md](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md)).

### Fixed

- `▷ next:` no longer shows while agents work on the plan shown without a known task, and agents on other plans are no longer ignored.

## [0.2.0] - 2026-12-25

### Added

- Up to four tasks in progress show at once, each with its own `▶` line; with more, the last line gives a phrase (or name) for each of the rest.
- A task in progress (`▶`, pulsing where drawn) is told apart from the next one (`▷ next:`, dimmed) shown while nobody is at work.
- Running agents mark the task or step they work on (their assignment names it, or Haiku picks it); the line goes when the agent finishes.
- The bar has one segment per task; those in progress are thicker.

### Changed

- Progress counts tasks, each with the same weight, instead of steps.
- One short plain-words phrase per task in progress replaces the description of the remaining work.
- Haiku now also receives, for each agent started while a plan is unfinished, the unfinished tasks and steps and the start of the agent's assignment ([PRIVACY.md](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md)).

## [0.1.5] - 2026-12-11

### Fixed

- Progress phrases are no longer dropped when Haiku thinks before answering (thinking tokens were counted as a cut reply), a reply cut after its first line still gives that line, and replies that think aloud ("Wait, …", "The user asks …") are filtered as in tool-fold.

## [0.1.4] - 2026-12-02

### Changed

- Fixed three type warnings reported by `claude plugin validate`; nothing changes for users.

## [0.1.3] - 2026-12-02

### Added

- An icon for the plugin listing (`.claude-plugin/icon.png`).
- The manifest states the MIT license, and the README links to [PRIVACY.md](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md): what the plugin reads, stores and sends.

## [0.1.2] - 2026-11-29

### Fixed

- The progress card ignores fenced Markdown examples and refreshes the remaining-work summary when tasks are renamed or reordered.

## [0.1.1] - 2026-11-19

### Changed

- The README states the plan format the card depends on, and what to check if Superpowers changes its plan template.

## [0.1.0] - 2026-11-19

### Added

- First versioned release: a progress card and a status line for the active implementation plan, shown only while one exists. License: MIT.
