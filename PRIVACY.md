# Privacy

What each plugin of this repository reads, stores and sends. Updated: 2026-12-26.

**For every plugin**: the author runs no server and receives no data, and the code holds no telemetry or analytics. Model calls go through your own Claude Code (or Codex) and fall under the terms of that account. Questions: [issues](https://github.com/Mili-ssm/Agent-Skills/issues).

| Plugin | Sends to a model by default | Other network | Stored on your machine |
|---|---|---|---|
| `agent-skills` | Nothing from its hooks; its agents run as normal subagents of your session | None from its hooks; agents may search the web when dispatched (`researcher`) | With the option `report_cap` on (default): in the plugin's data folder, `report-cap/log.jsonl`, one line per worker report (time, path, agent type, a 12-character hash of the agent id, word count, cap, action; no report text), kept until you delete it, and empty marker files deleted after a day |
| `plan-progress` | Yes, Haiku | None | Plan state and paths, agent-to-task links and step phrases, in the plugin state of Claude Code |
| `tool-fold` | Yes, Haiku | None | Names and durations of finished work, command first lines included |
| `memory` | No (every background pass is off) | Only when asked | Your notes and memories |

## plan-progress

- **Reads**: Markdown plans in `docs/superpowers/plans/`, `docs/plans/` and `plans/`, or the plan you pin; the plan files named in agents' prompts and briefs and in the `Edit`, `Write` and `Bash` calls of the main conversation and of subagents, also outside the session's folder; the brief a prompt names (the first of up to four `.md` files whose file name contains `brief`, in a `brief` or `briefs` folder, or under `.superpowers/`).
- **Sends to Haiku**:
  - for each agent started while there is an unfinished plan it could work on: the unfinished tasks and unticked steps of up to three plans, the agent's description, the first 300 characters of its prompt and up to 600 characters of its brief;
  - for each step that becomes current: the plan's title, the task's title and the step.
- No option turns these calls off; uninstall the mod to stop them.
- **Keeps**, in the plugin state of Claude Code: the plan, the session's folder, the paths of the plan in focus, of edited plan copies and of the copies subagents changed, the links between agents and tasks, with each agent's type and launch description, and the step phrases.

## tool-fold

No option turns its model calls off; uninstall the mod to stop them. Text goes to Haiku clipped, and may hold whatever your commands and messages hold, secrets included.

| Sent to Haiku | For |
|---|---|
| Your request and the labels of the latest actions | What Claude does now |
| Claude's answer | Its conclusion, and the wait it announces |
| Bash commands | One phrase per command |
| Tool names and labels | The summary of a group of calls |
| An agent's task, action history, messages and thinking | Mission line, progress, step plan and its checks |
| A wait's subject; names and durations of similar past work | Labels and estimates |
| A sample of your latest prompt: at most 300 characters, `<` and `>` removed, only when `language` is not set and your prompt is not recognized as Spanish or English (recognition runs on your machine and only the name is sent; a short or unusual prompt in either language may not be recognized) | The language of each phrase, plan and label |

When it applies, the sample goes with each phrase, plan and label call. It is kept in memory only, and forgotten on reload.

**Stored** through the plugin store of Claude Code, across sessions: at most 50 entries per kind of work (agent type and description or wait label, duration, time, keywords, step titles) and 10 durations per agent type. A wait label is the call's description; without one, Haiku's label, the first line of the command or the agent type, up to 120 characters, so a secret typed there can stay on disk.

## memory

The `mem` command is the separate package [memory-cli](https://github.com/Mili-ssm/memory-cli); these lines describe its version 0.7.0.

- **Stored**: notes and memories in the store folder and in each project's `.memory/` (or, for a project the owner linked, in the store under `projects/<slug>/`), until you delete them; state, logs and run folders in the state folder ([locations](https://github.com/Mili-ssm/Agent-Skills/blob/main/plugins/memory/README.md#where-state-and-logs-live)). Capture keeps its newest 20 run folders, 14 days at most; research keeps its run folders 30 days. Later runs do the deleting. Git commits of the store happen only after `mem history init`; they stay on your machine unless you list the store for the sync with a remote (below).
- **Added to your session**: the memory index and, unless `loaded_rules` is off, the established lessons. They reach the model as part of your session.

| Feature | Default | Sends to a model |
|---|---|---|
| `auto_capture` | off | New transcript text of the session, the claims already recorded (those of parent folders too, at most 100), the project's `CLAUDE.md` and `AGENTS.md` and your user `CLAUDE.md` (30,000 characters each); then the lessons captured so far (to compare them) and, while `loaded_rules` is on, the claim and context of lessons without a short form, and the digest's lessons when `rules_layout` is `digest` |
| `auto_curation` | off | Memories, notes and syntheses |
| `auto_settle` | off | A new global memory and its look-alikes |
| `auto_reword` | off; needs `auto_capture` and `loaded_rules` | A loaded lesson and its short form |
| `mem-research` | only when run | The question and chosen note claims; unless the depth is `memory`, also web searches and page fetches built from them |

With a store listed in `~/.config/agent-memory/push` (under `$XDG_CONFIG_HOME` when set; off by default), the store's history syncs with the git remote you configured at each commit of the history and at each session start (memory-cli 0.6.0 or later; before, it only pushed): it fetches the remote, merges it and pushes. Every file git tracks in the store leaves the machine: notes, global memories, syntheses, research and the other files there, not project `.memory/` folders. A project the owner linked is the exception: its memories, slug, aliases and normalized git remotes are in the store and leave with it. Linking is the owner's act: a command (`mem projects link`) or the owner's own patterns in `link-remotes`. What you delete later stays in the pushed history. What the remote holds enters your store and so your sessions: whoever can push to that remote can add a memory.

Commands that save a source fetch the URL you give. The secret filter on research questions lowers the risk of sending a secret; it does not remove it.
