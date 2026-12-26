import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Plan, PlanTask } from '../types'
import type { TickedTask } from './active'
import { agentsAside, currentTasks, isUnderWay, lastTickedTask } from './active'
import { endAtTurn, endHandedBack, linkAgent, pruneLinks, readLinks, resumeAgent } from './agents'
import { activeLines, planCard } from './card'
import { editTargets, localPath } from './edits'
import { readText, sessionFolder } from './files'
import { focusEdited, readFocus } from './focus'
import { layoutBlocks } from './layout'
import { phraseKey, phraseOf, phrasePrompt, PHRASE_TOKENS } from './phrases'
import { isPlanPath, isSamePlan, isTaskDone, parsePlan, PLAN_DIRS, planName } from './plan'
import { workPaths } from './shown'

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

/** The path and text of the plan to show: the pinned one, else the one being worked on, else the newest. */
async function readShown($: EngineInterface): Promise<{ path: string; text: string } | undefined> {
  const pin = await read($, pinned)
  const paths = pin === null ? workPaths(await readFocus($), await readLinks($)) : [pin]
  for (const path of paths) {
    const text = await readText($, path)
    if (text !== undefined) return { path, text }
  }
  const newest = pin === null ? await newestPlan($) : undefined
  const text = newest === undefined ? undefined : await readText($, newest)
  return newest === undefined || text === undefined ? undefined : { path: newest, text }
}

// Finished tasks whose toast is not given yet, by plan, title and occurrence; a reload forgets them.
const held = new Map<string, { path: string; title: string; occurrence: number }>()

function holdToast(next: Plan, task: PlanTask): void {
  const occurrence = next.tasks.filter(other => other.title === task.title).indexOf(task)
  held.set(`${planName(next.path)}\n${task.title}\n${occurrence}`, { path: next.path, title: task.title, occurrence })
}

/** Gives the held toasts of the stored plan's tasks no live agent is on; drops those of tasks reopened or gone. */
async function giveToasts($: EngineInterface): Promise<void> {
  const current = await read($, plan)
  const links = await readLinks($)
  if (current === null) return
  const busy = new Set(currentTasks(current, links, null).filter(entry => entry.agents > 0).map(entry => entry.task))
  // No await from here on, so an overlapping refresh cannot give one twice.
  for (const [key, { path, title, occurrence }] of held) {
    if (!isSamePlan(path, current.path)) continue
    const task = current.tasks.filter(other => other.title === title)[occurrence]
    if (task !== undefined && busy.has(task)) continue
    held.delete(key)
    if (task !== undefined && isTaskDone(task)) $.ui.toast(`✓ ${title} (${tasksDone(current)})`)
  }
}

/** Re-reads the plan to show into state; toasts a completed task once no agent is on it. Never throws. */
async function show($: EngineInterface): Promise<void> {
  try {
    const revision = ++refreshRevision
    const found = await readShown($)
    if (revision !== refreshRevision) return
    if (found === undefined) {
      await publish($, null, revision)
      return
    }
    const next = parsePlan(found.path, found.text)
    // Same file, more steps done: the tasks that just reached their total.
    for (const task of await publish($, next, revision)) holdToast(next, task)
    await giveToasts($)
    // Fire and forget: each line shows its count until Haiku answers.
    void askPhrases($)
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
}

/** Ends the links of agents no longer at work, then re-reads the plan. */
async function refresh($: EngineInterface): Promise<void> {
  await pruneLinks($)
  await show($)
}

/** The plan files a main conversation's call names, with their text before it runs. Never throws. */
async function beforeEdit($: EngineInterface, call: { tool: string; file_path?: unknown; command?: unknown }) {
  try {
    const targets = editTargets(call)
    if (targets.length === 0) return []
    const cwd = await sessionFolder($)
    return await Promise.all(targets.map(async target => {
      const path = localPath(cwd, target)
      return { path, text: await readText($, path) }
    }))
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
    return []
  }
}

/** Moves the focus to each of those plans whose text the call changed, noting the task it ticked. Never throws. */
async function noteEdits($: EngineInterface, before: readonly { path: string; text: string | undefined }[]): Promise<boolean> {
  let isChanged = false
  try {
    for (const { path, text } of before) {
      const after = await readText($, path)
      if (after === undefined || after === text) continue
      isChanged = true
      await focusEdited($, path)
      const ticked = text === undefined ? undefined : lastTickedTask(parsePlan(path, text), parsePlan(path, after))
      if (ticked !== undefined) await update($, lastTicked, () => ticked)
    }
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
  return isChanged
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: COMMAND,
      description: 'Show plan progress; pass a path to pin a plan, or "auto" to follow the work',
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
      await linkAgent($, await read($, plan), started.agentId, e, () => show($))
    }

    return started
  }).catch(($, e, next) => next(e))

  // A subagent's call shows it at work, and its hand-back that it is done.
  // A plan file edited by the main loop moves the card there; any `Edit` or `Write` of one re-reads it.
  on('tool.call', async ($, e, next) => {
    const tool: string = e.tool
    const isHandback = tool === 'SubagentHandback'
    // Before the call runs: one that settles after the agent ended must not bring its line back.
    if (e.agentId !== undefined && !isHandback && (await resumeAgent($, e.agentId))) {
      void show($)
    }
    const before = e.agentId === undefined ? await beforeEdit($, e) : []
    const ran = await next(e)
    const isEnded = e.agentId !== undefined && isHandback && ran.deny === undefined && (await endHandedBack($, e.agentId))
    const isEdited = await noteEdits($, before)
    if (isEnded || isEdited || ((e.tool === 'Edit' || e.tool === 'Write') && isPlanPath(e.file_path))) {
      await refresh($)
    }

    return ran
  }).catch(($, e, next) => next(e))

  // Catch edits made by other means (Bash, the person): re-read at the end of each main turn.
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    if (e.agentId === undefined) {
      await refresh($)
    } else if (await endAtTurn($, e.agentId)) {
      await show($)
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
    // One block, the shown plan's.
    const [rows = { own: [], rest: [] }] = layoutBlocks([active])
    const lines = activeLines(rows, ({ task, step }) =>
      step === undefined ? undefined : stored.find(phrase => phrase.key === phraseKey(current.path, task.title, step))?.text, underWay,
      agentsAside(current, agents))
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
