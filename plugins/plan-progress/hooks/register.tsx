import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Plan, PlanTask } from '../types'
import type { TickedTask } from './active'
import { currentTasks, isUnderWay, lastTickedTask } from './active'
import { endAtTurn, endHandedBack, linkAgent, pruneLinks, readLinks, resumeAgent } from './agents'
import { activeLines, planCard } from './card'
import { phraseKey, phraseOf, phrasePrompt, PHRASE_TOKENS } from './phrases'
import { isPlanPath, isTaskDone, parsePlan, PLAN_DIRS } from './plan'

// Slash command name.
const COMMAND = 'plan-progress'
// Bump the shape tag when Plan's fields change: an older stored plan is then read as absent.
const plan = atom({ plugin: 'plan-progress', key: 'plan' } as const, null, { shape: 'plan-3' })
const pinned = atom({ plugin: 'plan-progress', key: 'pinned' } as const, null)
// The task whose box was ticked last in this session.
const lastTicked = atom({ plugin: 'plan-progress', key: 'lastTicked' } as const, null)
// Haiku's plain words per step, the newest `MAX_PHRASES`.
const phrases = atom({ plugin: 'plan-progress', key: 'phrases' } as const, [], { shape: 'phrases-1' })
const MAX_PHRASES = 50

/** Newest `.md` across the plan folders, or undefined when there is none. */
async function newestPlan($: EngineInterface): Promise<string | undefined> {
  let best: { path: string; mtimeMs: number } | undefined
  for (const dir of PLAN_DIRS) {
    // A missing folder rejects: treat it as empty.
    const entries = await $.fs.list(dir).catch(() => [])
    for (const entry of entries) {
      if (entry.kind === 'file' && entry.name.endsWith('.md')) {
        if (best === undefined || entry.mtimeMs > best.mtimeMs) {
          best = { path: `${dir}/${entry.name}`, mtimeMs: entry.mtimeMs }
        }
      }
    }
  }
  return best?.path
}

/** Tasks that reached their total between two reads of the same plan. */
function justFinished(previous: Plan | null, next: Plan | null): PlanTask[] {
  if (previous === null || next === null || previous.path !== next.path || next.done <= previous.done) {
    return []
  }
  return next.tasks.filter(task => {
    const before = previous.tasks.find(old => old.title === task.title)
    return isTaskDone(task) && before !== undefined && !isTaskDone(before)
  })
}

/**
 * Stores the plan (or null) and clears the status line that older versions set.
 * Returns the tasks this write completed: judged against the value the update replaces, so two
 * overlapping refreshes never both see the same task as new.
 */
async function publish($: EngineInterface, next: Plan | null, revision: number): Promise<PlanTask[]> {
  let finished: PlanTask[] = []
  let ticked: TickedTask | undefined
  // The updater may run again on a version miss: it only assigns, so the last run wins.
  await update($, plan, previous => {
    if (revision !== refreshRevision) return previous
    finished = justFinished(previous, next)
    ticked = lastTickedTask(previous, next)
    return next
  })
  // No revision check: only the write that saw the tick knows of it, a newer refresh cannot.
  if (ticked !== undefined) {
    await update($, lastTicked, previous => ticked ?? previous)
  }
  $.ui.status(undefined)
  return finished
}

let refreshRevision = 0

// Steps already asked about, answered or not, so none is asked twice; a reload may ask again.
const asked = new Set<string>()

/** Asks Haiku for one step's phrase and stores it; keeps the line without one on a miss. Never throws. */
async function askPhrase($: EngineInterface, current: Plan, task: string, step: string, key: string): Promise<void> {
  try {
    const reply = await $.model.complete({
      model: 'haiku',
      prompt: phrasePrompt(current, task, step),
      maxTokens: PHRASE_TOKENS,
      timeoutMs: 15000,
    })
    const text = phraseOf(reply)
    if (text !== '') {
      await update($, phrases, stored => [...stored.filter(phrase => phrase.key !== key), { key, text }].slice(-MAX_PHRASES))
    }
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
}

/** Asks for the missing phrase of every task in progress, or of the next one. Never throws. */
async function askPhrases($: EngineInterface): Promise<void> {
  try {
    const current = await read($, plan)
    if (current === null) return
    const active = currentTasks(current, await readLinks($), await read($, lastTicked))
    const stored = await read($, phrases)
    await Promise.all(active.map(({ task, step }) => {
      if (step === undefined) return undefined
      const key = phraseKey(current.path, task.title, step)
      if (asked.has(key) || stored.some(phrase => phrase.key === key)) return undefined
      asked.add(key)
      return askPhrase($, current, task.title, step, key)
    }))
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
}

/** `2/6`: tasks done of all tasks. */
function tasksDone(current: Plan): string {
  return `${current.tasks.filter(isTaskDone).length}/${current.tasks.length}`
}

/** Re-reads the active plan into state; toasts when a task has just been completed. */
async function refresh($: EngineInterface): Promise<void> {
  const revision = ++refreshRevision
  await pruneLinks($)
  const path = (await read($, pinned)) ?? (await newestPlan($))
  const text = path === undefined ? undefined : await $.fs.read(path).catch(() => undefined)
  if (revision !== refreshRevision) return
  if (path === undefined || text === undefined) {
    await publish($, null, revision)
    return
  }
  const next = parsePlan(path, text)
  // Same plan, more steps done: name the tasks that just reached their total.
  for (const task of await publish($, next, revision)) {
    $.ui.toast(`✓ ${task.title} (${tasksDone(next)})`)
  }
  // Fire and forget: each line shows its count until Haiku answers.
  void askPhrases($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: COMMAND,
      description: 'Show plan progress; pass a path to pin a plan, or "auto" to follow the newest',
    })
    await refresh($)

    return started
  })

  // `/plan-progress` summarizes and refreshes; `/plan-progress <path>` pins a plan; `auto` unpins.
  on('command.run', { command: 'plan-progress' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg !== '') {
      await update($, pinned, () => (arg === 'auto' ? null : arg))
    }
    await refresh($)
    const current = await read($, plan)

    return {
      text:
        current === null
          ? `No plan found (looked in ${PLAN_DIRS.join(', ')}).`
          : `Plan: ${current.path} (${tasksDone(current)} tasks).`,
    }
  }).catch(($, e, next) => next(e))

  // An agent starts: link it to the part of the plan it was given. A workflow's agents carry a placeholder prompt.
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    if (started.agentId !== undefined && e.workflow === undefined) {
      await linkAgent($, await read($, plan), started.agentId, e, () => askPhrases($))
    }

    return started
  }).catch(($, e, next) => next(e))

  // A subagent's call shows it at work, and its hand-back that it is done.
  // A plan file written or edited (by the main loop or a subagent): re-read it after the write.
  on('tool.call', async ($, e, next) => {
    const tool: string = e.tool
    const isHandback = tool === 'SubagentHandback'
    // Before the call runs: one that settles after the agent ended must not bring its line back.
    if (e.agentId !== undefined && !isHandback) {
      await resumeAgent($, e.agentId)
    }
    const ran = await next(e)
    if (e.agentId !== undefined && isHandback && ran.deny === undefined) {
      await endHandedBack($, e.agentId)
    }
    if ((e.tool === 'Edit' || e.tool === 'Write') && isPlanPath(e.file_path)) {
      await refresh($)
    }

    return ran
  }).catch(($, e, next) => next(e))

  // Catch edits made by other means (Bash, the person): re-read at the end of each main turn.
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    if (e.agentId === undefined) {
      await refresh($)
    } else {
      await endAtTurn($, e.agentId)
    }

    return completed
  })

  // The card next to the prompt (no border). The band is shared:
  // other mods' cards (tool-fold's agents) stack below this one, from `next(e)`.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const current = await read($, plan)
    const agents = await readLinks($)
    const ticked = await read($, lastTicked)
    const stored = await read($, phrases)
    if (e.props.hasSurvey || current === null || current.total === 0) {
      return next(e)
    }

    const active = currentTasks(current, agents, ticked)
    const underWay = isUnderWay(current, active, ticked, e.props.isWorking)
    const lines = activeLines(active, ({ task, step }) =>
      step === undefined ? undefined : stored.find(phrase => phrase.key === phraseKey(current.path, task.title, step))?.text, underWay)
    const inProgress = new Set(underWay ? active.map(entry => entry.task) : [])
    const { Box, Text } = $.ui.resolve(e)
    // The terminal has no Svg: its card draws the bar with glyphs.
    const Svg = e.surface === 'terminal' ? undefined : $.ui.resolve(e).Svg
    const rest = await next(e)
    // The band is one tree shared by every mod: cards from the mods beneath (tool-fold's agents) go first, the plan
    // after them, so what is running reads before what is planned.
    return (
      <Box flexDirection="column" gap={1}>
        {rest}
        {planCard({ Box, Text, Svg }, current, lines, inProgress, e.props.bodyColumns)}
      </Box>
    )
  })
}
