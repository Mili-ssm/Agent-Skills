// State contract of the tool-fold mod: what it keeps in `$.state` (survives hot reloads).

/** Where one subagent run stands. */
export type AgentRunStatus = 'running' | 'done' | 'failed' | 'aborted'

/** What a tool call does, as the card groups it: `Explored 3 files, 2 searches`. */
export type StepKind = 'read' | 'list' | 'search' | 'edit' | 'run' | 'web' | 'agent' | 'skill' | 'other'

/** One tool call of a subagent. */
export type Step = {
  /** The call's `tool_use_id`. */
  id: string
  kind: StepKind
  /** `Read register.tsx`, `Search "foo" in src/`, `Run npm test`. */
  label: string
  /** A few words on what it does: the model's own description of a command, else Haiku's. */
  detail?: string
  /** Clock time it started, for its duration. */
  startedAt?: number
  status: 'running' | 'done' | 'failed'
}

/** One subagent spawned in this session, drawn as a card on its Agent call's row. */
export type AgentRun = {
  /** Agent id from `agent.spawn` (the same id `tool.call` and `turn.complete` carry). */
  id: string
  /** The Agent call whose transcript row draws this run (a workflow's agents share one). */
  toolUseId: string
  /** Agent type: `Explore`, `general-purpose`, `agent-skills:researcher`, ... */
  type: string
  /** The Agent call's short task description. */
  description: string
  /** One plain-language sentence (Spanish) of what the agent was asked, from Haiku; absent until it answers. */
  mission?: string
  /** Resolved model id, e.g. `claude-haiku-5-5`. */
  model: string
  status: AgentRunStatus
  /** Clock time of the spawn, for the live elapsed time. */
  startedAt: number
  /** Wall time of the run (from `turn.complete`), set when it ends. */
  durationMs?: number
  /** Clock time the run ended well: its card lingers full and green for a few seconds. */
  endedAt?: number
  /** Drawn only: the card of work that just ended well (100%, green). */
  isLingering?: boolean
  /** Drawn only: the main agent's card while a main turn runs (orange, not the blue wait card). */
  isWorking?: boolean
  /** Drawn only: the elapsed time the header shows (the main card: since the owner's prompt), instead of the run's own. */
  elapsedMs?: number
  /** Drawn only: the main card's activity line and stats line. */
  main?: MainInfo
  /** Calls still running, oldest first. */
  current: Step[]
  /** The last two finished calls: the card shows the newest two of these and the live ones. */
  recent: Step[]
  /** Finished calls per kind, for the summary line. */
  counts: Partial<Record<StepKind, number>>
  /** Finished calls that failed (absent on runs stored before it was counted). */
  failures?: number
  /** The agent's own task list (TodoWrite or Task tools): done of total, and the task ids finished. */
  todo?: { done: number; total: number; completed: string[] }
  /** Its finished calls, newest last (bounded): what each did, how long it took, whether it worked. */
  history?: { what: string; ms: number; ok: boolean }[]
  /** The agent's last text blocks (newest last, 3 at most, 300 chars each): a claim for the step check, never proof. */
  said?: { text: string; at: number }[]
  /** Distinct files its edits touched, for the finished card's count. */
  files?: string[]
  /** Skills it used, by name. */
  skills?: string[]
  /** Haiku's rough percentage done, for an agent with no task list, shown in the pane while it runs. */
  estimate?: number
  /** How long agents of its type took before (median of the remembered ones, and how many): a reference. */
  typical?: { ms: number; of: number }
  /** Haiku found no measurable end (a watcher): the pane shows time against `typical` instead. */
  isOpenEnded?: boolean
  /** The main agent's wait has no estimate: its card draws the empty track only. */
  isTrackOnly?: boolean
  /** Where the wait's estimate came from, drawn as a dim icon before the right datum: `✦` a stated duration or Claude's message, `⟲` similar runs, `?` Haiku's guess. */
  etaSource?: EtaSource
  /** The agent's step plan with its progress (see `hooks/plan.tsx`), while it runs. */
  plan?: PlanState
  /** Typical duration of similar past agents (ms), from the agent memory: progress is elapsed over it. */
  etaMs?: number
  /** The main agent's wait ran past its estimate: the card says so instead of the time left. */
  isOverdue?: boolean
  /** Clock time of the last estimate asked for (one per call, at most every 30 s). */
  estimatedAt?: number
  /** Clock time Haiku was last asked for the minutes (at spawn, then again when overdue, at most every 30 s). */
  etaAskedAt?: number
  /** Canonical English keywords of the task, from its first estimate; kept until the finished run is recorded as a sample. */
  keywords?: string[]
  /** Runs in the background (the main loop does not wait on it). */
  background?: boolean
}


/** What a background task is: a shell command, a monitor or an agent. */
export type WaitKind = 'shell' | 'monitor' | 'agent'

/** Background work the main loop launched and still waits on, drawn as a synthetic main-agent run on the agent card. */
export type WaitTask = {
  /** The task id its launch answered (a shell's `backgroundTaskId`, a monitor's `taskId`, an agent's id). */
  id: string
  kind: WaitKind
  /** What the estimate calls the same work: `bash:cargo bench`. */
  key: string
  /** What the card's mission says it waits on, from the model's description or the command. */
  label: string
  /** True once `label` came from Haiku (the call had no description). */
  isLabelGuessed?: boolean
  /** The subagent that launched it (its turn may have ended): the wait is that agent's, not the main agent's. */
  owner?: string
  /** An agent's type, else its description: what the card names when it waits on this one agent. */
  name?: string
  /** True when the engine listed the agent and this mod had no record of its launch (a reload lost it): ends when the engine stops listing it. */
  isAdopted?: true
  /** Clock time it launched, for the elapsed time. */
  startedAt: number
  /** The text Haiku estimates from (command, else description), kept for the re-estimate. */
  subject?: string
  /** Clock time Haiku was last asked for the minutes (at launch, then when overdue, at most every 30 s). */
  askedAt?: number
  /** The estimate in ms; absent with none. */
  etaMs?: number
  /** Where `etaMs` came from; a stronger source (message over similar over guess) replaces a weaker one. */
  etaSource?: EtaSource
}

/** The duration written in the command or description, Claude's own message, similar finished runs, or Haiku's guess from the command. */
export type EtaSource = 'stated' | 'message' | 'similar' | 'guess'

/** One finished wait, remembered across sessions: its label and how long it took. */
export type WaitSample = {
  summary: string
  durationMs: number
  at: number
  /** Canonical English keywords of the work (5–8, from the first estimate's reply): compared with the summary's terms (absent on older entries). */
  keywords?: string[]
  /** A planned agent run that reached its last step: each step's planned and real ms (absent on older entries and on runs that ended early). */
  steps?: { title: string; estMs: number; ms: number }[]
}

/** One call of a group, in the order the model made them. */
export type GroupCall = {
  /** The call's `tool_use_id`. */
  id: string
  tool: string
  /** The name a group line lists it by: a skill's or an agent type's name, else the tool's (absent in groups stored before it). */
  tag?: string
  /** What the folded row says it does. */
  label: string
  status: 'running' | 'done' | 'failed'
}

/** A run of main-loop tool calls with no reply text between them. */
export type ToolRun = {
  /** `g-` and the first call's id. */
  id: string
  calls: GroupCall[]
  /** True once reply text, an Agent call or the turn's end closed it. */
  isClosed: boolean
  /** One plain-language sentence (Spanish) for the whole run, from Haiku once closed. */
  summary?: string
  /** Clock time it opened and closed, for its duration (absent in runs stored before them). */
  startedAt?: number
  endedAt?: number
}

declare module 'claude-code' {
  interface PluginState {
    'tool-fold': {
      /** Unfolded or not, keyed by a call's `tool_use_id` or a group's id. */
      isOpen: StateFamily<boolean>
      /** The group a call belongs to (its id), keyed by the call's `tool_use_id`. */
      groupOf: StateFamily<string>
      /** A group, keyed by its id. */
      group: StateFamily<ToolRun | null>
      /** The id of the group new calls join, or null between runs. */
      current: string | null
      /** Every subagent of the session, newest last. */
      runs: Shaped<AgentRun[]>
      /** The runs drawn on one Agent call's row, keyed by its tool_use_id. */
      byCall: StateFamily<Shaped<AgentRun[]>>
      /** Clock time of the last tick, read by what shows a live elapsed time. */
      now: number
      /** Background work the main loop waits on, oldest first. */
      waits: Shaped<WaitTask[]>
      /** Clock time the main loop's turn ended; null while a turn runs. */
      idleAt: number | null
      /** Bumped each second while the main agent's wait shows. */
      waitTick: number
      /** Waits that completed in the last few seconds: their card lingers full and green. */
      lingeringWaits: (WaitTask & { endedAt: number })[]
      /** The interaction cycle the main card follows: from the owner's prompt to the next one. */
      cycle: Shaped<Cycle>
      /** The session so far: busy time, tokens and compactions. */
      session: Shaped<Usage>
      /** True while the "Agentes" pane is placed: running agents draw there, one line each in the chat. */
      docked: boolean
      /** The agents whose hand-back carried one report key, keyed by the key: one entry per hand-back. */
      handBackAgents: StateFamily<string[]>
      /** An agent's newest hand-back key not yet taken by a notification (zero or one entry), keyed by agentId. */
      pendingHandBack: StateFamily<string[]>
      /** The notification a hand-back key was paired with when it arrived (newest last), keyed by the key. */
      pairedHandBack: StateFamily<(FinishedAgent & { agentId: string })[]>
      /** One agent's notifications in the order they came, keyed by agentId. */
      finishedAgents: StateFamily<FinishedAgent[]>
      /** The newest report keys recorded, for `/agents-debug` (a family cannot be listed). */
      handBackIndex: string[]
    }
  }
}

/** What an agent's task notification said, kept to merge its row with the hand-back's (short fields only). */
export type FinishedAgent = {
  status: string
  durationMs?: number
  /** The agent call's description: from the notification's summary, else the stored run. */
  description: string
  /** The report key of the hand-back this notification was paired with, when it had one pending. */
  pairedKey?: string
}

/** Tokens of one model family (`opus`, `sonnet`, `haiku`, ...): every token counted, and the output ones. */
export type ModelTokens = { total: number; output: number }

/** Tokens per model family. */
export type Tally = Record<string, ModelTokens>

/**
 * The session so far: Claude's busy time over every cycle, tokens, and the main conversation's compactions
 * (optional: a value stored before the fields existed reads as none; a stored `turns` is ignored).
 */
export type Usage = { durationMs: number; byModel: Tally; compactions?: number; lastCompactionAt?: number }

/**
 * One interaction cycle: from the owner's prompt to the next one. The main card shows it: `startedAt` to `endedAt` is
 * the header's time; `activeMs` (busy time, no pauses) feeds the session total.
 */
export type Cycle = {
  /** Tokens of the main loop and of every subagent that ended in the cycle. */
  byModel: Tally
  /** Clock time of the prompt (or of the first work seen) that opened the cycle; null before any. */
  startedAt: number | null
  /** Clock time Claude went idle (nothing open, no agent working); null while it works. */
  endedAt: number | null
  /** Busy time (ms) of the closed stretches, and when the open one began (null while idle). */
  activeMs: number
  busySince: number | null
  /** The owner's prompt, clipped: the card's activity until a call arrives. */
  prompt: string
  /** What Claude does now (Haiku's phrase, else the latest call's label); null while idle. */
  doing: string | null
  /** The last answer's conclusion (Haiku), once idle. */
  conclusion: string | null
  /** Tool calls, `Skill` calls and `Agent` calls of the main loop and its agents. */
  calls: number
  skills: number
  agents: number
  /** Model of each agent spawned in the cycle: the dots show its families. */
  agentModels?: string[]
}

/** What the main card draws besides the header: the activity line and the stats line. */
export type MainInfo = {
  /** `▸ doing` / `✓ conclusion`; absent when there is none yet. */
  activity?: string
  calls: number
  skills: number
  agents: number
  /** One entry per model family the cycle's agents ran on (its color; undefined: other, dim). */
  dots: (string | undefined)[]
  /** The context share first on the stats line: `◔ 13%` and its color (see `formatContext`); null while unknown. */
  ctx: { text: string; color: string } | null
  /** Main-conversation compactions after the context share: `↻2 14m`; `↻0` above 80% context with none; null otherwise. */
  compactions: string | null
  /** `Σ 28m 03s` (busy time), null before any time. */
  session: string | null
}

/** One step of an agent's plan (see `hooks/plan.tsx`). */
export type PlanStep = {
  title: string
  /** Estimated duration (ms), unscaled: the factor applies to the steps still to run. */
  estMs: number
  /** Real duration once finished. */
  realMs?: number
  /** What a tool call can show when the step is done ("listo cuando"): the yes/no check judges against it. */
  criterion?: string
}

/** The plan stored on a run. Times `...At` of the run are elapsed ms (since the spawn); `askedAt` is a clock time. */
/** The plan stored on a run (see `hooks/plan.tsx`). */
export type PlanState = {
  steps: PlanStep[]
  /** Real over estimated time of the finished steps, 1 to 3: lengthens the steps still to run, never shortens them. */
  factor: number
  /** Steps finished (the count can only grow). */
  done: number
  /** When the current step began / is expected to end. */
  stepAt: number
  stepEndAt: number
  /** The current step's planned duration when it began (or was lengthened): what Haiku is told was planned. */
  stepEstMs: number
  /** The bar never shows less than this percent. */
  anchor: number
  /** Clock time of the latest check. */
  askedAt: number
  /** Clock time an event pointed at a later step (a call, thinking, the agent's text): the next tick may check (see `nextPlanCheck`). */
  hintAt?: number
  /** The latest check's number, so an older answer is dropped. */
  seq: number
  /** The run's activity counts when the current step began (G7): the "since the current step" summary is the difference. */
  countsAtStep?: Record<string, number>
  /** Calls the run had finished at the latest check (G1: a step only advances if calls were added since). */
  callsAtCheck?: number
  /** Overdue checks the current step has had (absent = 0): picks the backoff gap; reset when the step advances. */
  overdueChecks?: number
  /** Clock time of the latest advance, so a replan right after another is skipped (M7). */
  advancedAt?: number
}
