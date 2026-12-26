import type { AgentRun, StepKind } from '../types'
import { PROGRESS_CHARS, percentAt, MAX_PERCENT } from './estimates'
import type { ReaskFields } from './estimates'
import { planView } from './plan'
import type { PlanState } from './plan'

/** `claude-haiku-5-5` → `haiku-5-5`: shorter on a card. */
export const shortModel = (model: string): string => model.replace(/^claude-/, '')

/** Model family (`haiku`, `sonnet`, `opus`, ...), which picks the model dot's color. */
export const family = (model: string): string =>
  /haiku|sonnet|opus|fable/.exec(model)?.[0] ?? shortModel(model)

/** Dot color per family (the model name stays dim). */
export const FAMILY_COLOR: Record<string, string> = {
  opus: '#9478d8',
  sonnet: '#d97aaa',
  haiku: '#46b0b8',
  fable: '#cba14a',
}

/** The model dot's color: its family's, else the dim theme color. */
export const dotColor = (model: string): string => FAMILY_COLOR[family(model)] ?? 'subtle'

/** 1234 → `1s`, 75000 → `1m 15s`, 3725000 → `1h 02m` (Codex's compact elapsed). */
export const formatDuration = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) {
    return `${seconds}s`
  }
  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
  }
  return `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}m`
}

/** Minute-granular age: 20000 → `<1m`, 840000 → `14m`, 3725000 → `1h 02m`. */
export const formatAge = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / 60000)
  if (minutes < 1) {
    return '<1m'
  }
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

/** Time left as a rough hint: 45000 → `<1 min`, 180000 → `~3 min`, 3900000 → `~1 h 5 min`. */
export const formatRemaining = (ms: number): string => {
  const minutes = Math.round(Math.max(0, ms) / 60000)
  if (ms < 60000 || minutes < 1) {
    return '<1 min'
  }
  if (minutes < 60) {
    return `~${minutes} min`
  }
  return minutes % 60 === 0 ? `~${minutes / 60} h` : `~${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Time left from elapsed time and the estimated percent; undefined with no estimate or one under 5% (too unreliable). */
export function remainingOf(elapsedMs: number, percent: number | undefined, etaLeftMs?: number): string | undefined {
  // From 1%: under 5% the time left is rough, so it reads `?40 min` instead of `~40 min`.
  if (percent === undefined || percent < 1 || percent >= 100) {
    return undefined
  }
  // With an estimated end, the time to it (the bar's own end, which an anchored percent no longer gives by elapsed / percent).
  const left = formatRemaining(etaLeftMs ?? (Math.max(0, elapsedMs) * (100 - percent)) / percent)
  return percent < 5 ? `?${left.replace(/^~/, '')}` : left
}

/** The synthetic card of the main agent's wait (see waiting.tsx). */
export const isMainCard = (run: Pick<AgentRun, 'id'>): boolean => run.id === 'wait-main'
/** Any synthetic waiting card: the main agent's, or a subagent's that ended its turn with a process still running. */
export const isWaitCard = (run: Pick<AgentRun, 'id'>): boolean => run.id.startsWith('wait-')

/** Cuts `text` to `max` characters with an ellipsis. */
export const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`

/** Last path segment: `src/app/main.py` → `main.py`. */
const base = (path: string): string => path.split('/').filter(Boolean).pop() ?? path

/**
 * The part of a shell command that says what runs: drops leading `cd <dir> &&` and
 * `VAR=value;` segments and shortens long absolute paths to their last two segments.
 */
export function commandOf(command: string): string {
  const prefix = /^\s*(?:cd\s+\S+|export\s+\w+=\S*|\w+=\S*)\s*(?:&&|;)\s*/
  // A line that only changes directory or sets a variable says nothing: the first other line does.
  const setup = /^\s*(?:cd\s+\S+|export\s+\w+=\S*|\w+=\S*)\s*(?:&&|;)?\s*\\?\s*$/
  const lines = command.split('\n').filter(item => item.trim() !== '')
  let line = lines.find(item => !setup.test(item)) ?? lines[0] ?? ''
  // `VAR=value cmd`: an assignment in front of the command itself.
  const env = /^\s*\w+=(?:"[^"]*"|'[^']*'|\S*)\s+(?=\S)/
  while (prefix.test(line) || env.test(line)) {
    line = line.replace(prefix, '').replace(env, '')
  }
  return line.replace(/(?:\/[^\s/'"]+){3,}/g, path =>
    path.length <= 24 ? path : `…/${path.split('/').slice(-2).join('/')}`,
  )
}

/** What a tool call does and how a card names it, from its name and input. */
export function describeStep(tool: string, input: Record<string, unknown>): { kind: StepKind; label: string; detail?: string } {
  const text = (key: string): string => (typeof input[key] === 'string' ? (input[key] as string) : '')
  const where = text('path') === '' ? '' : ` in ${base(text('path'))}/`
  switch (tool) {
    case 'Read':
      return { kind: 'read', label: `Read ${base(text('file_path'))}` }
    case 'Glob':
      return { kind: 'list', label: `List ${clip(text('pattern'), 80)}${where}` }
    case 'Grep':
      return { kind: 'search', label: `Search ${clip(`"${text('pattern')}"`, 80)}${where}` }
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return { kind: 'edit', label: `${tool === 'Write' ? 'Write' : 'Edit'} ${base(text('file_path') || text('notebook_path'))}` }
    case 'Bash':
      // The model's own few words on what the command does, when it gave them.
      return {
        kind: 'run',
        label: `Run ${clip(commandOf(text('command')), 120)}`,
        ...(text('description') === '' ? {} : { detail: clip(text('description'), 120) }),
      }
    case 'WebSearch':
      return { kind: 'web', label: `Web search ${clip(`"${text('query')}"`, 80)}` }
    case 'WebFetch':
      return { kind: 'web', label: `Fetch ${clip(text('url').replace(/^https?:\/\//, ''), 80)}` }
    case 'Agent':
      return { kind: 'agent', label: `Agent ${clip(text('description'), 80)}` }
    case 'Skill':
      return { kind: 'skill', label: text('skill').replace(/^[\w-]+:/, '') || 'Skill' }
    default:
      return { kind: 'other', label: tool.replace(/^mcp__/, '').replace(/__/g, ' ') }
  }
}

export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`

/**
 * How a call changes the agent's own task list, for its `3/7` progress: TodoWrite states the whole
 * list; TaskCreate adds one task; TaskUpdate to `completed` finishes one (once per task id).
 */
export function planChange(tool: string, input: Record<string, unknown>): ((todo: AgentRun['todo']) => AgentRun['todo']) | undefined {
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    const todos = input.todos as readonly Record<string, unknown>[]
    const done = todos.filter(item => item.status === 'completed').length
    return () => ({ done, total: todos.length, completed: [] })
  }
  if (tool === 'TaskCreate') {
    return todo => ({ done: todo?.done ?? 0, total: (todo?.total ?? 0) + 1, completed: todo?.completed ?? [] })
  }
  if (tool === 'TaskUpdate' && input.status === 'completed' && typeof input.taskId === 'string') {
    const id = input.taskId
    return todo =>
      todo === undefined || todo.completed.includes(id)
        ? todo
        : { ...todo, done: Math.min(todo.total, todo.done + 1), completed: [...todo.completed, id] }
  }
  return undefined
}

/** `▰▰▰▱▱` for done/total over `width` cells. */
export const progressBar = (done: number, total: number, width: number): string => {
  const filled = total === 0 ? 0 : Math.round((done / total) * width)
  return '▰'.repeat(filled) + '▱'.repeat(width - filled)
}

const INTERPRETER = /^(python[\d.]*|node|bash|sh|ruby|perl|deno|bun)$/
const INLINE_FLAG: Record<string, RegExp> = { python: /^-[a-zA-Z]*c$/, bash: /^-[a-zA-Z]*c$/, sh: /^-[a-zA-Z]*c$/, node: /^-[a-zA-Z]*e$/, ruby: /^-[a-zA-Z]*e$/, perl: /^-[a-zA-Z]*e$/ }

/** A command that runs an interpreter: with an inline body (heredoc, -c, -e) or on a script file. Undefined for anything else. */
export function scriptOf(command: string): { inline: true } | { file: string } | undefined {
  const head = command.split(/\n/)[0] ?? ''
  const words = head.replace(/^\s*(?:cd\s+\S+\s*(?:&&|;)\s*)*/, '').trim().split(/\s+/)
  while (words[0] !== undefined && (words[0] === 'time' || /^\w+=\S*$/.test(words[0]))) {
    words.shift()
  }
  const name = (words[0] ?? '').split('/').pop() ?? ''
  if (!INTERPRETER.test(name)) {
    return undefined
  }
  const flag = INLINE_FLAG[name.replace(/[\d.]+$/, '')]
  if (command.includes('<<') || words.some(word => flag?.test(word) === true)) {
    return { inline: true }
  }
  const file = words.slice(1).find(word => !word.startsWith('-') && word !== '')
  return file === undefined ? undefined : { file: file.replace(/^['"]|['"]$/g, '').split('/').pop() ?? file }
}

/** A running agent with no call in progress this long after its last call ended is thinking. */
export const THINKING_AFTER_MS = 10_000

/** When the agent's thinking began (its last call's end), or undefined: not running, a call in progress, no call yet, or under THINKING_AFTER_MS. */
export function thinkingSince(run: AgentRun & ReaskFields, now: number): number | undefined {
  const ended = run.lastCallEndedAt
  return run.status === 'running' && run.current.length === 0 && ended !== undefined && now - ended > THINKING_AFTER_MS ? ended : undefined
}

/** What the agent memory calls an agent: `Explore: map the hooks`. */
export const agentSummary = (type: string, description: string): string => `${type}: ${description}`

/** The percent from real progress (task list, else Haiku's %-estimator); undefined when there is none (elapsed / estimate is not progress). */
export function realPercent(run: Pick<AgentRun, 'todo' | 'estimate'>): number | undefined {
  return run.todo !== undefined && run.todo.total > 0 ? Math.round((run.todo.done / run.todo.total) * 100) : run.estimate
}

/** What the agent did so far, for `<progress>`: its task list, then the newest calls that fit PROGRESS_CHARS. */
export function progressText(run: AgentRun & ReaskFields, now: number): string {
  const head = run.todo !== undefined && run.todo.total > 0 ? `Tasks: ${run.todo.done}/${run.todo.total}\n` : ''
  // One short line per call: a long first line must never empty the list.
  const oneLine = (text: string): string => clip(text.replace(/\s+/g, ' ').trim(), 120)
  const lines = (run.history ?? []).map(call => oneLine(`- ${formatDuration(call.ms)} ${call.ok ? '✓' : '✗'} ${call.what}`))
  const live = run.current.map(step => oneLine(`- running (${formatDuration(now - (step.startedAt ?? now))}): ${step.detail ?? step.label}`))
  const kept: string[] = []
  let size = head.length
  for (const line of [...live, ...lines.reverse()]) {
    if (size + line.length + 1 > PROGRESS_CHARS) {
      break
    }
    kept.push(line)
    size += line.length + 1
  }
  const since = thinkingSince(run, now)
  const thinking = since === undefined ? '' : `Now: thinking for ${formatDuration(now - since)} (no tools)`
  return `${head}${kept.join('\n')}${kept.length === 0 ? '' : '\n'}${thinking}`.trim()
}

// A command that runs tests, by its text.
const TEST_COMMAND = /\b(?:test|pytest|cargo test|bun test|jest|vitest)/i
/** Whether a Bash command runs tests. */
export const isTestCommand = (command: string): boolean => TEST_COMMAND.test(command)

/** What the run did so far, as the plan check counts it (G7: the "since the current step" part is a difference from a snapshot). */
export function activityCounts(run: Pick<AgentRun, 'counts'> & ReaskFields): Record<string, number> {
  const n = (kind: StepKind): number => run.counts[kind] ?? 0
  const created = run.created ?? 0
  return {
    reads: n('read') + n('list') + n('search'),
    edits: Math.max(0, n('edit') - created),
    created,
    commands: n('run'),
    tests: run.testRuns ?? 0,
    calls: Object.values(run.counts).reduce((sum, count) => sum + (count ?? 0), 0),
  }
}

const activityLine = (c: Record<string, number>): string =>
  `${c.reads ?? 0} reads, ${c.edits ?? 0} edits, ${c.created ?? 0} created, ${c.commands ?? 0} commands, ${c.tests ?? 0} tests`

/** The `<activity>` block: counts since the start and since the current step began (the plan's `countsAtStep` snapshot). */
export function activitySummary(run: Pick<AgentRun, 'counts'> & ReaskFields, plan: PlanState): string {
  const now = activityCounts(run)
  const before = plan.countsAtStep ?? {}
  const since = Object.fromEntries(Object.entries(now).map(([key, value]) => [key, Math.max(0, value - (before[key] ?? 0))]))
  return `since the start: ${activityLine(now)}\nsince the current step: ${activityLine(since)}`
}

/** The last `limit` finished calls as `- 2s ✓ what` lines, newest last (the translated text when there is one). */
export const callLines = (run: Pick<AgentRun, 'history'>, limit: number): string =>
  (run.history ?? [])
    .slice(-limit)
    .map(call => `- ${formatDuration(call.ms)} ${call.ok ? '✓' : '✗'} ${clip(call.what.replace(/\s+/g, ' ').trim(), 120)}`)
    .join('\n')

/** The `<calls>` block: the last 8 finished calls. */
export const recentCalls = (run: Pick<AgentRun, 'history'>, _now: number): string => callLines(run, 8)

/** The agent's last text blocks as the `<agent_says>` block reads them (a claim, never proof). */
export const saidText = (run: Pick<AgentRun, 'said'>): string => (run.said ?? []).map(item => item.text.replace(/\s+/g, ' ').trim()).join('\n')

/** The agent type without its plugin prefix: `agent-skills:researcher` → `researcher`. */
export const agentName = (run: AgentRun): string => run.type.replace(/^[\w-]+:/, '')

/** `Explored 3 files · Ran 2 commands · 1 failed`. */
export const summaryOf = (run: AgentRun): string => countsLine(run)

/**
 * `34 calls · 9 searches · 4 edits · 20 commands · qa-review · 1 failed`: what an agent did, in one
 * condensed line. Searches are reads, listings, searches and web calls; edits are distinct files.
 */
export function countsLine(run: Pick<AgentRun, 'counts' | 'files' | 'skills' | 'failures'>): string {
  const n = (kind: StepKind): number => run.counts[kind] ?? 0
  const total = Object.values(run.counts).reduce((sum, count) => sum + (count ?? 0), 0)
  const searches = n('read') + n('list') + n('search') + n('web')
  const edits = run.files?.length || n('edit')
  const parts = [
    total > 0 ? plural(total, 'call') : '',
    searches > 0 ? plural(searches, 'search').replace('searchs', 'searches') : '',
    edits > 0 ? plural(edits, 'edit') : '',
    n('run') > 0 ? plural(n('run'), 'command') : '',
    (run.skills ?? []).join(', '),
    (run.failures ?? 0) > 0 ? `${run.failures} failed` : '',
  ]
  return parts.filter(Boolean).join(' · ')
}

/**
 * The percentage a running card shows: Haiku's reading, or for an open-ended mission (a watcher) the
 * time against how long its type usually takes, worked out as it draws (no model call), capped at 99.
 */
export function estimateOf(
  run: Pick<AgentRun, 'estimate' | 'isOpenEnded' | 'typical' | 'startedAt' | 'etaMs'> & Pick<ReaskFields, 'anchor' | 'plan'>,
  now: number,
): number | undefined {
  // A step plan (long agents): the bar is step time over plan time.
  const view = planView(run, now)
  if (view !== undefined) {
    return view.percent
  }
  // The estimate in minutes (similar runs, Haiku, Claude's message): elapsed over it, held under 99, never back past the anchor.
  if (run.etaMs !== undefined && run.etaMs > 0) {
    return percentAt(now - run.startedAt, run.etaMs, run.anchor)
  }
  if (run.estimate !== undefined) {
    return run.estimate
  }
  if (run.isOpenEnded === true && run.typical !== undefined && run.typical.ms > 0) {
    return Math.min(MAX_PERCENT, Math.round(((now - run.startedAt) / run.typical.ms) * 100))
  }
  return undefined
}

/** A description that only echoes the command ("Run rm -rf x; …"): it starts with Run/Execute/Ejecutar, has shell syntax, or mostly overlaps the command. */
export function isUselessDescription(description: string, command: string): boolean {
  const text = description.trim()
  const echoed = /^(?:run|execute|ejecutar?)\s+(\S+)/i.exec(text)?.[1]
  if ((echoed !== undefined && command.includes(echoed)) || /;|&&|\||\$|\/|(^|\s)--/.test(text)) {
    return true
  }
  const words = (value: string): string[] => value.toLowerCase().match(/[\p{L}\p{N}_.-]+/gu) ?? []
  const own = words(text)
  const used = new Set(words(command))
  return own.length > 0 && own.filter(word => used.has(word)).length / own.length >= 0.6
}
