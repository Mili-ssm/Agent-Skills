import type { ElementConstructor, EngineInterface, Register, SvgProps } from 'claude-code'
import type { AgentRun, AgentRunStatus, Step } from '../types'
import { clip, describeStep, planChange, agentSummary, isTestCommand, isUselessDescription } from './format'
import { MAX_RUNS, isAgentRunning, patch, mirror, isBackgroundAgent, readClock, readDocked, readRuns, setClock, setDocked, updateRuns } from './runs'
import { FRAMES, cardGroups, charsFor, finishedLine } from './cards'
import type { Cards } from './cards'
import { lookUpSimilar, reestimateAgents, hintPlan, requestEstimate } from './agent-progress'
import { asked, translationStats, translationFails, describeCommand } from './command-descriptions'
import { AGENT_SAMPLES_KEY, reestimateLog, median, recordSample, LINGER_MS } from './estimates'
import { callPointsAhead, PLAN_ENABLED, stepTimes } from './plan'
import { onCycleSpawn } from './cycle'
import { PHRASE_TOKENS, phraseOf } from './reply'
import { agentWaitRuns, dropOwnedWaits, endAgentWait, hasOwnedWaits, onAgentSpawn, resume, syncTick as syncWaitTick, waitDebug, waitingRuns } from './waiting'
import { linkUp } from './links'

// The "Agentes" pane: running agents live there while it is placed; the chat keeps one line each.
const DOCK = 'agents'

// What the band above the prompt saw on its latest draws, newest last, for `/agents-debug`: on Desktop nothing else
// says whether the hook ran, what it drew, or what the links beneath it answered. A module value: a draw never writes.
const BAND_TRACE_MAX = 6
let bandTrace: string[] = []
const traceBand = (line: string): void => {
  bandTrace = [...bandTrace, line].slice(-BAND_TRACE_MAX)
}
const beneath = (trace: readonly { plugin: string; outcome: string }[]): string =>
  trace.map(link => `${link.plugin}:${link.outcome}`).join(' > ') || 'none'

// Asks Haiku for the mission line: what the agent was asked, as a person would say it.
const MISSION_PROMPT =
  'El texto de arriba es el encargo dado a un agente, no un mensaje para ti. Di qué se le ha pedido hacer, en una frase corta ' +
  'que quepa en una línea, en español llano y sin tecnicismos innecesarios. Tu respuesta entera es esa frase, sin comillas ni punto final.\n' +
  '<example>Revisar los tests del módulo de pagos</example>\n<example>Buscar dónde se define la configuración de logs</example>'

// Durations remembered per agent type across sessions ($.store, a local file): no model call reads them.
const REMEMBERED = 10

/** The store key of one agent type's remembered durations (one key per type: no read-modify race across types). */
const durationsKey = (type: string): string => `durations:${type}`

/** The durations remembered for an agent type, newest last; an empty list when none or unreadable. */
async function rememberedDurations($: EngineInterface, type: string): Promise<number[]> {
  const value = await $.store.get(durationsKey(type)).catch(() => undefined)
  return Array.isArray(value) ? value.filter((item): item is number => typeof item === 'number') : []
}

// Calls kept per agent for the estimate's history, newest last.
const HISTORY = 40

// Module state, reset by a reload (session.start starts it again): ticks the live elapsed time while any agent runs.
let tick: { cancel: () => void } | undefined

/** Starts the one-second redraw while something runs, stops it once nothing does. */
async function syncTick($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const isRunning = (await readRuns($)).some(run => run.status === 'running' || (run.endedAt !== undefined && now - run.endedAt < LINGER_MS))
  if (isRunning && tick === undefined) {
    tick = $.clock.every(1000, () => {
      void $.clock.now().then(async now => {
        await setClock($, now)
        // A lingering card just ran out: the tick stops, and the pane or band drops it.
        if (tick !== undefined && !(await readRuns($)).some(run => run.status === 'running' || (run.endedAt !== undefined && now - run.endedAt < LINGER_MS))) {
          await syncTick($)
          await closeDockWhenIdle($)
        }
      })
      void reestimateAgents($).catch(error => $.ui.log(`tool-fold: re-estimate: ${String(error)}`, { to: 'debug' }))
      void settleHandedBack($)
    })
  } else if (!isRunning && tick !== undefined) {
    tick.cancel()
    tick = undefined
  }
}

/** Asks Haiku for the run's mission line and stores it; a miss leaves the description. */
async function writeMission($: EngineInterface, agentId: string, prompt: string): Promise<void> {
  const reply = await $.model.complete({
    model: 'haiku',
    prompt: `<encargo>${prompt.slice(0, 4000)}</encargo>\n\n${MISSION_PROMPT}`,
    maxTokens: PHRASE_TOKENS,
    timeoutMs: 20000,
  })
  const text = phraseOf(reply)
  if (text !== '') {
    const mission = clip(text, 160)
    await patch($, agentId, run => ({ ...run, mission }))
  }
}

/** The running agents, with the main agent's wait apart from the subagents (none under a survey, which owns the band). */
async function runningWithWait($: EngineInterface, hasSurvey: boolean): Promise<Cards> {
  const all = await readRuns($)
  const now = await $.clock.now()
  // A run that just ended well stays a few seconds, full and green; the filter is by the clock, so nothing is written.
  const lingering = all
    .filter(run => run.status === 'done' && run.endedAt !== undefined && now - run.endedAt < LINGER_MS)
    .map(run => ({ ...run, isLingering: true }))
  const running = all.filter(run => run.status === 'running')
  return hasSurvey
    ? { main: [], agents: running }
    : { main: await waitingRuns($), agents: [...running, ...(await agentWaitRuns($, all)), ...lingering] }
}

/** The agent hooks: spawns, their calls and ends, the spinner block; tool-fold's register adds them. */
export const registerAgents: Register = (on, options) => {
  // Record each spawn after the engine resolved its model and id.
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    await onAgentSpawn($, e, started).catch(() => undefined)
    await onCycleSpawn($, started.model).catch(() => undefined)
    if (started.deny !== undefined || started.agentId === undefined) {
      return started
    }
    const id = started.agentId
    let isNew = true
    const record = async (): Promise<void> => {
      const startedAt = await $.clock.now()
      const list = await updateRuns($, all => {
        // A resumed agent keeps its card and its original start: mark it running again.
        if (all.some(run => run.id === id)) {
          isNew = false
          return all.map(run => (run.id === id ? withoutDuration({ ...run, status: 'running' }) : run))
        }
        const run: AgentRun = {
          id,
          toolUseId: e.tool_use_id,
          type: e.subagentType,
          description: e.description,
          model: started.model,
          status: 'running',
          startedAt,
          background: e.background,
          current: [],
          recent: [],
          counts: {},
        }
        return [...all, run].slice(-MAX_RUNS)
      })
      await mirror($, list, id)
      // How long agents of this type took before: a reference for the estimate, read once per spawn.
      const past = await rememberedDurations($, e.subagentType)
      const typical = median(past)
      if (typical !== undefined) {
        await patch($, id, run => ({ ...run, typical: { ms: typical, of: past.length } }))
      }
      await setClock($, startedAt)
      await syncTick($)
      await openDockUnlessDesktop($)
      if (isNew) {
        await lookUpSimilar($, id, e.subagentType, e.description, e.workflow === undefined ? e.prompt : undefined)
      }
    }
    // A failure here costs the card, never the spawn.
    await record().catch(error => $.ui.log(`tool-fold: ${String(error)}`, { to: 'debug' }))
    // The mission arrives later; the spawn does not wait for it.
    // A workflow's agents draw no Agent card (and may carry a placeholder prompt): no Haiku call.
    if (isNew && e.workflow === undefined) {
      void writeMission($, id, e.prompt).catch(error =>
        $.ui.log(`tool-fold: mission: ${String(error)}`, { to: 'debug' }),
      )
    }

    return started
    // The card is a view: a failing hook lets the call go on as if the mod were not there.
  }).catch(($, e, next) => next(e))


  // After a load or a hot reload (which drops the timer and module state): pick up running agents again.
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // The lower modules call these two upward through closures (see links.ts); a reload drops them.
    linkUp({ syncTick: () => syncWaitTick($), retitleDock: () => retitleDock($) })
    // Earlier versions kept running agents on the status line: clear what one left there.
    $.ui.status(undefined)
    await $.command.register({ name: 'agents-dock', description: 'Show running agents in the "Agentes" pane' })
    await $.command.register({ name: 'agents-debug', description: 'tool-fold: what the agent band and pane see here' })
    // A reload may drop runs or waits an older version kept: the pane title must count what is there now.
    await retitleDock($).catch(() => undefined)
    await syncTick($)
    await resume($).catch(() => undefined)
    if ((await readRuns($)).some(run => run.status === 'running')) {
      await openDockUnlessDesktop($)
    }

    return started
  })

  // Field notes for a surface nobody can watch from here: the surfaces, the panes the engine records, the runs, and
  // the band's latest draws.
  on('command.run', { command: 'agents-debug' }, async $ => {
    const surfaces = await $.session.surfaces().catch(error => [`error ${String(error)}`])
    const panes = await $.ui.panes().catch(() => [])
    const list = await readRuns($)
    const engine = await $.agent.list().catch(() => [])
    const lines = [
      `surfaces: ${surfaces.join(', ') || 'none'}`,
      `panes: ${panes.map(pane => `${pane.id} shown=${pane.isShown} placed=${pane.isPlaced}`).join('; ') || 'none'}`,
      `docked: ${await readDocked($)}`,
      `runs: ${list.filter(run => run.status === 'running').length} running of ${list.length}`,
      `engine agents: ${engine.map(item => `${item.id} ${item.status} ${item.type}`).join('; ') || 'none'}`,
      ...list.map(run => `  run ${run.id} ${run.status} background=${run.background === true} ${run.type}`),
      ...(await waitDebug($)),
      `translations: ok=${translationStats.ok} retried=${translationStats.retried} failed=${translationStats.failed} cached=${translationStats.cached}${translationFails.size === 0 ? '' : ` · tries failed: ${[...translationFails].map(([why, n]) => `${why}=${n}`).join(' ')}`}`,
      're-estimates (newest last):',
      ...(reestimateLog.length === 0 ? ['  none yet'] : reestimateLog.map(line => `  ${line}`)),
      'band draws (newest last):',
      ...(bandTrace.length === 0 ? ['  none yet'] : bandTrace.map(line => `  ${line}`)),
    ]
    return { text: lines.join('\n') }
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'agents-dock' }, async $ => {
    await openDock($)
    const isPlaced = await readDocked($)
    return { text: isPlaced ? 'Agentes pane opened.' : 'The pane could not be placed here; agents stay in the chat.' }
  }).catch(($, e, next) => next(e))

  // The person (or the engine) closed the pane: running agents draw in full in the chat again.
  on('ui.close', { id: 'agents' }, async ($, e, next) => {
    const closed = await next(e)
    await setDocked($, false)

    return closed
  }).catch(($, e, next) => next(e))

  // Desktop's running agents draw in the band above the prompt, as VS Code's inline pane sits there (their chat rows
  // stay empty while they run). Desktop does not tell the engine when the person closes its docked pane (`ui.close`
  // never comes, `$.ui.panes()` still says shown), so the band never waits on the pane; `/agents-dock` adds it.
  // The band is shared: other mods' cards stack below, from `next(e)`.
  // VS Code draws like Desktop: its pane's title bar cannot be removed, so the pane is not auto-opened there and the
  // band holds the main card and the subagents (chat rows stay empty while they run); the terminal band draws none.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // The pane already draws these cards where it is up (Desktop never reports its pane closed: no pane check there).
    const isPaneUp =
      e.surface !== 'desktop' &&
      ((await readDocked($)) || (await $.ui.panes().catch(() => [])).some(pane => pane.id === DOCK && pane.isShown && pane.isPlaced))
    const none: Cards = { main: [], agents: [] }
    const cards = isPaneUp ? none : await runningWithWait($, e.props.hasSurvey)
    const total = cards.main.length + cards.agents.length
    const seen = `${new Date().toISOString().slice(11, 19)} ${e.surface} survey=${e.props.hasSurvey} running=${total}`
    if (e.surface === 'terminal' || e.props.hasSurvey || total === 0) {
      const rest = await next(e)
      traceBand(`${seen} passed; beneath ${beneath(next.trace)}`)
      return rest
    }
    const { Box, Text, Svg } = $.ui.resolve(e)
    await readClock($)
    const now = await $.clock.now()
    const frame = FRAMES[Math.floor(now / 250) % FRAMES.length] ?? '•'
    const maxChars = charsFor(e.surface, e.props.bodyColumns)
    const rest = await next(e)
    traceBand(`${seen} drew ${total} cards; beneath ${beneath(next.trace)}`)
    return (
      // The engine's node (other mods' cards) may not sit under a Box with minWidth: only the cards' box shrinks.
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column" gap={1} minWidth={0} overflow="hidden">
          {cardGroups({ Box, Text, Svg }, cards, now, frame, maxChars)}
        </Box>
        {rest}
      </Box>
    )
  }).catch(($, e, next) => {
    traceBand(`${e.surface} failed: ${next.error.kind} ${next.error.message ?? ''}`.trim())
    return next(e)
  })

  // The "Agentes" pane: every running agent's live card, as the chat draws it, oldest first.
  on('ui.render', { component: 'Pane', requestId: 'agents' }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const cards = await runningWithWait($, false)
    if (cards.main.length + cards.agents.length === 0) {
      return <Text dimColor>No agents running.</Text>
    }
    await readClock($)
    const now = await $.clock.now()
    const frame = FRAMES[Math.floor(now / 250) % FRAMES.length] ?? '•'
    const maxChars = charsFor(e.surface, e.props.bodyColumns)
    return (
      <Box flexDirection="column" gap={1} minWidth={0} overflow="hidden">
        {cardGroups({ Box, Text, ...(e.surface === 'terminal' ? {} : { Svg: (ui as { Svg: ElementConstructor<SvgProps> }).Svg }) }, cards, now, frame, maxChars)}
      </Box>
    )
  })

}

/**
 * A subagent's tool call starts: shown as its live call. Returns the step to close with `endAgentCall`,
 * or undefined for a loop this mod does not track. Never throws.
 */
export async function startAgentCall(
  $: EngineInterface,
  agentId: string,
  tool: string,
  toolUseId: string,
  input: Record<string, unknown>,
): Promise<Step | undefined> {
  const isTracked = await readRuns($)
    .then(list => list.some(run => run.id === agentId))
    .catch(() => false)
  if (!isTracked) {
    return undefined
  }
  const step: Step = { id: toolUseId, ...describeStep(tool, input), status: 'running', startedAt: await $.clock.now() }
  await patch($, agentId, run => ({ ...run, current: [...run.current, step] }))
  // Only a Bash call's own description is Spanish-or-natural text to match on; a useless one waits for its translation.
  if (step.kind === 'run' && step.detail !== undefined && !isUselessDescription(step.detail, typeof input.command === 'string' ? input.command : '')) {
    await hintPlan($, agentId, step.detail, step.startedAt ?? 0)
  }
  if (
    step.kind === 'run' &&
    typeof input.command === 'string' &&
    (step.detail === undefined || isUselessDescription(step.detail, input.command)) &&
    !asked.has(step.id)
  ) {
    asked.add(step.id)
    void describeCommand($, agentId, step.id, input.command).catch(error =>
      $.ui.log(`tool-fold: command: ${String(error)}`, { to: 'debug' }),
    )
  }
  return step
}

/** A subagent's tool call ended: folded into its summary, and into its task count when it plans. */
export async function endAgentCall(
  $: EngineInterface,
  agentId: string,
  step: Step,
  tool: string,
  input: Record<string, unknown>,
  status: Step['status'],
): Promise<void> {
  const change = status === 'done' ? planChange(tool, input) : undefined
  const endedAt = await $.clock.now()
  await patch($, agentId, ({ plan: ownPlan, ...run }) => ({
    ...run,
    lastCallEndedAt: endedAt,
    // The agent's own task list wins over a step plan: a call that changes it drops the plan.
    ...(change === undefined && ownPlan !== undefined ? { plan: ownPlan } : {}),
    // The call as the pane last named it (its words may have arrived after it started), and how long it took.
    history: [
      ...(run.history ?? []),
      {
        what: (run.current.find(item => item.id === step.id) ?? step).detail ?? step.label,
        ms: endedAt - (step.startedAt ?? endedAt),
        ok: status === 'done',
      },
    ].slice(-HISTORY),
    ...(change === undefined ? {} : { todo: change(run.todo) }),
    current: run.current.filter(item => item.id !== step.id),
    recent: [...run.recent, { ...(run.current.find(item => item.id === step.id) ?? step), status }].slice(-2),
    counts: { ...run.counts, [step.kind]: (run.counts[step.kind] ?? 0) + 1 },
    ...(status === 'done' && tool === 'Write' ? { created: (run.created ?? 0) + 1 } : {}),
    ...(tool === 'Bash' && typeof input.command === 'string' && isTestCommand(input.command) ? { testRuns: (run.testRuns ?? 0) + 1 } : {}),
    failures: (run.failures ?? 0) + (status === 'failed' ? 1 : 0),
    ...(status === 'done' ? touched(run, step, input) : {}),
  }))
  await requestEstimate($, agentId)
}

// The agent's last text blocks kept per run, and how much of each.
const SAID_KEPT = 3
const SAID_CHARS = 300

/**
 * A tracked subagent's reply arrived: its text blocks become `said` (the last 3, 300 characters each), what the step
 * check shows Haiku as the agent's own claim. Text whose words point at a later step (title or criterion) also hints a
 * check. Main-loop text and text of an agent this mod does not track never get here or are dropped. Never throws.
 */
export async function noteAgentText($: EngineInterface, agentId: string, content: readonly unknown[]): Promise<void> {
  const texts = content.flatMap(item => {
    const block = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : {}
    return block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '' ? [block.text.trim().slice(0, SAID_CHARS)] : []
  })
  // Every subagent text block lands here: an agent this mod does not run a card for costs no store write.
  if (texts.length === 0 || !(await isAgentRunning($, agentId))) {
    return
  }
  const at = await $.clock.now()
  await patch($, agentId, run => {
    if (run.status !== 'running') {
      return run
    }
    const said = [...(run.said ?? []), ...texts.map(text => ({ text, at }))].slice(-SAID_KEPT)
    const { plan } = run
    const isAhead = PLAN_ENABLED && plan !== undefined && texts.some(text => callPointsAhead(plan, text))
    return { ...run, said, ...(isAhead && plan !== undefined ? { plan: { ...plan, hintAt: at } } : {}) }
  })
}

/** The distinct files an edit touched and skills a call used, kept for the finished card's line. */
function touched(run: AgentRun, step: Step, input: Record<string, unknown>): Pick<AgentRun, 'files' | 'skills'> {
  const path = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : ''
  if (step.kind === 'edit' && path !== '' && !(run.files ?? []).includes(path)) {
    return { files: [...(run.files ?? []), path] }
  }
  if (step.kind === 'skill' && !(run.skills ?? []).includes(step.label)) {
    return { skills: [...(run.skills ?? []), step.label] }
  }
  return {}
}

/**
 * True when the subagent's last finished call was its hand-back: its task is over. The engine still lists such an
 * agent as `waiting` (it can be resumed), which once kept its card running for hours. A wake starts new calls.
 */
const hasHandedBack = (run: AgentRun): boolean => (run.history?.at(-1)?.what ?? run.recent.at(-1)?.label ?? '').includes('SubagentHandback')

/**
 * Each clock tick: a running background agent that handed back and is no longer running in the engine ends as done
 * (its turn end was read as parked, or arrived before this fix). Never throws.
 */
async function settleHandedBack($: EngineInterface): Promise<void> {
  try {
    const stuck = (await readRuns($)).filter(run => run.status === 'running' && run.current.length === 0 && hasHandedBack(run))
    if (stuck.length === 0) {
      return
    }
    const engine = await $.agent.list().catch(() => undefined)
    for (const run of stuck) {
      if (engine?.some(info => info.id === run.id && info.status === 'running') !== true) {
        await endAgentTurn($, run.id, 'answer', 0)
        await endAgentWait($, run.id)
      }
    }
  } catch (error) {
    $.ui.log(`tool-fold: settle: ${String(error)}`, { to: 'debug' })
  }
}

/** True when the engine says the agent's loop is parked on work it owns: its turn ended but it is not finished. */
async function isParked($: EngineInterface, agentId: string): Promise<boolean> {
  const list = await $.agent.list().catch(() => [])
  return list.some(info => info.id === agentId && info.status === 'waiting')
}

/** The run without the duration of its last end: it is running again. */
function withoutDuration(run: AgentRun): AgentRun {
  const { durationMs: _ended, endedAt: _at, ...rest } = run
  return rest
}

/** A parked background agent woke for a new turn: its run is running again. */
export async function wakeAgentRun($: EngineInterface, agentId: string): Promise<void> {
  const run = (await readRuns($)).find(item => item.id === agentId)
  if (run !== undefined && run.background === true && run.status !== 'running') {
    // startedAt stays the spawn time: progress and elapsed count the whole task, not the turn after the wake.
    await patch($, agentId, item => {
      return withoutDuration({ ...item, status: 'running' })
    })
    await syncTick($)
  }
}

/**
 * A loop's turn ended: a subagent's stores its outcome; the main loop's moves agents back to the status line.
 * Returns false when a background agent's turn ended but the agent is parked on its own work: its run stays running.
 */
export async function endAgentTurn(
  $: EngineInterface,
  agentId: string | undefined,
  reason: string,
  turnMs: number,
): Promise<boolean> {
  if (agentId === undefined) {
    return true
  }
  const handedBack = (await readRuns($)).some(run => run.id === agentId && hasHandedBack(run))
  if (handedBack) {
    await dropOwnedWaits($, agentId)
  } else if (reason === 'answer' && (await isBackgroundAgent($, agentId)) && (await isParked($, agentId))) {
    return false
  }
  const status: AgentRunStatus = reason === 'answer' ? 'done' : reason === 'aborted' ? 'aborted' : 'failed'
  // The whole task counts, from the spawn: a parked agent that woke would otherwise show only its last turn.
  const endedAt = await $.clock.now()
  const started = (await readRuns($)).find(run => run.id === agentId)?.startedAt
  const total = started === undefined ? turnMs : Math.max(turnMs, endedAt - started)
  // A run that ends well while it still waits on background work shows its waiting card instead of lingering.
  const isLingering = status === 'done' && !(await hasOwnedWaits($, agentId))
  await patch($, agentId, run => ({ ...run, status, durationMs: total, current: [], ...(isLingering ? { endedAt } : {}) }))
  const ended = (await readRuns($)).find(run => run.id === agentId)
  // The newest line of the chat when it stops: what ended and what it did. A dim log row is the one
  // bottom row a mod can add on every surface; the styled card stays on the Agent call's own row.
  if (ended !== undefined) {
    $.ui.log(finishedLine(ended))
  }
  // A finished run teaches how long its type takes (only those that ended well).
  const type = ended?.type
  // One that ended while it still waits on background work did not do its work in that time: nothing to learn.
  if (status === 'done' && type !== undefined && !(await hasOwnedWaits($, agentId))) {
    const past = await rememberedDurations($, type)
    await $.store.set(durationsKey(type), [...past, total].slice(-REMEMBERED)).catch(() => undefined)
    // M4: a planned run that ended before its last step has step times that would teach a wrong split; store them only from the last step on.
    const plan = ended?.plan
    const steps = plan !== undefined && plan.done >= plan.steps.length - 1 ? stepTimes(plan, total) : []
    await recordSample($, AGENT_SAMPLES_KEY, agentSummary(type, ended?.description ?? ''), total, await $.clock.now(), steps.length === 0 ? undefined : steps, ended?.keywords)
  }
  await syncTick($)
  await closeDockWhenIdle($)
  return true
}

/** Opens the "Agentes" pane and records whether a surface placed it. Never throws. */
async function openDock($: EngineInterface): Promise<void> {
  // The surface draws the title bar; a fixed title never retitles (that blinked), the count sits on the Agentes line.
  const title = 'Agentes'
  const opened = await $.ui.open({ id: DOCK, title }).catch(() => ({ isPlaced: false }))
  await setDocked($, opened.isPlaced)
}

/** Retitles the pane with the cards it shows now (the main agent's wait comes and goes with its turns). Never throws. */
export async function retitleDock($: EngineInterface): Promise<void> {
  if (await readDocked($)) {
    await closeDockWhenIdle($)
  }
}

/** Opens the pane, except where every surface is Desktop or VS Code: there the band above the prompt holds the agents. */
async function openDockUnlessDesktop($: EngineInterface): Promise<void> {
  const surfaces = await $.session.surfaces().catch(() => [])
  if (surfaces.length > 0 && surfaces.every(surface => surface === 'desktop' || surface === 'vscode')) {
    return
  }
  await openDock($)
}

/** Closes the pane once no agent runs: they all sit in the chat again. Never throws. */
async function closeDockWhenIdle($: EngineInterface): Promise<void> {
  const cards = await runningWithWait($, false)
  if (cards.main.length + cards.agents.length > 0) {
    // Still some card to show: retitle with the new count, if the pane is up.
    if (await readDocked($)) {
      await openDock($)
    }
    return
  }
  await setDocked($, false)
  await $.ui.close({ id: DOCK }).catch(() => undefined)
}
