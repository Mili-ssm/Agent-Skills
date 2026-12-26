// State contract of the plan-progress mod: what it keeps in `$.state` (survives hot reloads).

/** One checkbox of a task, its text free of Markdown marks. */
export type PlanStep = { text: string; isDone: boolean }

/** One task of a plan: a heading with checkbox steps under it, or a top-level checkbox with its subtasks. */
export type PlanTask = {
  title: string
  /** The checkboxes under its heading, or its subtasks in a task list (empty when `solo`). */
  steps: PlanStep[]
  /** Steps (or subtasks) ticked. */
  done: number
  total: number
  /** Task-list shape only: the top-level checkbox itself is ticked. */
  ticked?: boolean
  /** Task-list shape only: the task has no subtasks, so `done/total` is not its own progress. */
  solo?: boolean
}

/** The active plan as parsed from its Markdown file. */
export type Plan = {
  /** Path of the copy read: relative to the working directory inside it, else absolute. */
  path: string
  /** The file's first `# ` heading, else its file name. */
  title: string
  tasks: PlanTask[]
  /** What `done` and `total` count: steps under headings, or top-level tasks of a task list. */
  unit: 'steps' | 'tasks'
  done: number
  total: number
}

/**
 * A live or past agent and the part of a plan it was given. Without `path` no plan is known, and without `task` the
 * agent is unidentified. `at` numbers the spawn that set the assignment (0: not read yet). `kind` and `work` are the
 * last spawn's `subagentType` and description.
 */
export type AgentLink = {
  agentId: string
  isLive: boolean
  /** When it ended, by the clock, while it is not live. */
  endedAt?: number
  /** It ended a while ago: its `✓` is gone. */
  isFaded?: boolean
  kind?: string
  work?: string
  path?: string
  title?: string
  task?: string
  step?: string
  at?: number
}

/**
 * The plan last worked on, the copy of each plan the main conversation edited last, and the copies subagents changed
 * (absolute paths, latest last), whose ticks count.
 */
export type Focus = { path: string | null; edited: string[]; worked: string[] }

/** The task whose box was ticked last; `occurrence` is 0 for the first task with that title, 1 for the second. */
export type TickedTask = { path: string; task: string; occurrence: number }

/** Haiku's plain words for one step; `key` names the plan, task and step. */
export type Phrase = { key: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    'plan-progress': {
      /** The plan shown first and the other plans with a running agent, latest link first. */
      plans: Shaped<{ shown: Plan | null; others: Plan[] }>
      /** Path set with `/plan-progress <path>`; null follows the work. */
      pinned: string | null
      /** Agents and the part of the plan each was given. */
      links: Shaped<AgentLink[]>
      lastTicked: TickedTask | null
      focus: Shaped<Focus>
      /** The session's own folder: plans are read there, also from a hook of an agent with its own worktree. */
      folder: string | null
      /** The newest phrases, one per step asked about. */
      phrases: Shaped<Phrase[]>
    }
  }
}
