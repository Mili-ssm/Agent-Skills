import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Plan, PlanTask } from '../types'
import type { ActiveTask, TickedTask } from './active'
import { agentsAside, currentTasks, isUnderWay, lastTickedTask, occurrenceOf, taskAt } from './active'
import { endAtTurn, endHandedBack, fadeEnded, linkAgent, pruneLinks, readLinks, resumeAgent } from './agents'
import { cardLines, planCards } from './card'
import { hasUnticked, withTicks } from './copies'
import { absolutePath, editTargets, localPath } from './edits'
import { callFolder, noteFolder, planFolder, readPlanText, readText } from './files'
import { focusEdited, forgetMark, forgetWorked, noteWorked, readFocus } from './focus'
import { layOut } from './layout'
import { phraseKey, phraseOf, phrasePrompt, PHRASE_TOKENS } from './phrases'
import { isPlanPath, isSamePlan, isTaskDone, parsePlan, PLAN_DIRS, planName } from './plan'
import { copyPaths, otherPaths, workPaths } from './shown'

// Slash command name.
const COMMAND = 'plan-progress'
// One atom, so a plan that moves between `shown` and `others` is never drawn twice or not at all.
// Bump the shape tag when Plan's fields change: older stored plans are then read as absent.
const plans = atom({ plugin: 'plan-progress', key: 'plans' } as const, { shown: null, others: [] }, { shape: 'plans-1' })
// Plans drawn besides the one shown.
const MAX_OTHERS = 2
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
    const entries = await $.fs.list(absolutePath(await planFolder($), dir)).catch(() => [])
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
    const before = taskAt(previous, task.title, occurrenceOf(next, task))
    return isTaskDone(task) && before !== undefined && !isTaskDone(before)
  })
}

type Plans = { shown: Plan | null; others: Plan[] }

/** The plans that get a block: the shown one first. A file without checkboxes gets none. */
function blockPlans({ shown, others }: Plans): Plan[] {
  return [shown, ...others].filter(plan => plan !== null && plan.total > 0) as Plan[]
}

/**
 * Stores the plans and clears the status line that older versions set.
 * Returns the tasks this write completed, with their plan: judged against the value the update replaces, so two
 * overlapping refreshes never both see the same task as new. `gone` are the plans that lose their block, re-read.
 * `own` holds each plan as its file reads, before the copies' ticks: only those move `lastTicked`.
 */
async function publish(
  $: EngineInterface,
  next: Plans,
  gone: readonly Plan[],
  own: readonly Plan[],
  revision: number,
): Promise<[Plan, PlanTask][]> {
  let finished: [Plan, PlanTask][] = []
  let ticked: TickedTask | undefined
  // The updater may run again on a version miss: it only assigns, so the last run wins.
  await update($, plans, previous => {
    finished = []
    ticked = undefined
    if (revision !== refreshRevision) return previous
    const before = blockPlans(previous)
    // The shown plan last, so its tick wins.
    for (const plan of [...gone, ...blockPlans(next).reverse()]) {
      const old = before.find(other => isSamePlan(other.path, plan.path)) ?? null
      for (const task of justFinished(old, plan)) finished.push([plan, task])
      ticked = lastTickedTask(old, own.find(other => other.path === plan.path) ?? null) ?? ticked
    }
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

/** Asks for the missing phrase of every task line that shows one, in any block: an open tree shows none. Never throws. */
async function askPhrases($: EngineInterface): Promise<void> {
  try {
    const blocks = layOut(blockPlans(await read($, plans)), await readLinks($), await read($, lastTicked))
    const stored = await read($, phrases)
    const wanted = blocks.flatMap(({ plan, active, rows }) => {
      const drawn = new Set([...rows.own.filter(row => row.branches.length === 0).map(row => row.entry), ...rows.rest])
      return active.filter(entry => drawn.has(entry)).map(entry => ({ plan, ...entry }))
    })
    await Promise.all(wanted.map(({ plan, task, step }) => {
      if (step === undefined) return undefined
      const key = phraseKey(plan.path, task.title, step)
      if (asked.has(key) || stored.some(phrase => phrase.key === key)) return undefined
      asked.add(key)
      return askPhrase($, plan, task.title, step, key)
    }))
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
}

/** `2/6`: tasks done of all tasks. */
function tasksDone(current: Plan): string {
  return `${current.tasks.filter(isTaskDone).length}/${current.tasks.length}`
}

/** The one read of a plan, shown or not: undefined when the file cannot be read. */
async function readPlan($: EngineInterface, path: string): Promise<Plan | undefined> {
  const text = await readPlanText($, path)
  return text === undefined ? undefined : parsePlan(path, text)
}

/** The plan with the ticks of the other copies of it that subagents changed and that can be read. */
async function addCopyTicks($: EngineInterface, plan: Plan): Promise<Plan> {
  const cwd = await planFolder($)
  const paths = (await readFocus($)).worked.filter(
    path => isSamePlan(path, plan.path) && path !== absolutePath(cwd, plan.path),
  )
  return paths.length === 0 ? plan : withTicks(plan, await reread($, paths))
}

/** The first of the paths that can be read. */
async function readFirst($: EngineInterface, paths: readonly string[]): Promise<Plan | undefined> {
  for (const path of paths) {
    const plan = await readPlan($, path)
    if (plan !== undefined) return plan
  }
  return undefined
}

/** The plan to show first: the pinned one, else the one being worked on, else the newest. */
async function readShown($: EngineInterface): Promise<Plan | null> {
  const pin = await read($, pinned)
  const found = await readFirst($, pin === null ? workPaths(await readFocus($), await readLinks($)) : [pin])
  if (found !== undefined) return found
  const newest = pin === null ? await newestPlan($) : undefined
  return (newest === undefined ? undefined : await readPlan($, newest)) ?? null
}

/** The other plans with a running agent that get a block. */
async function readOthers($: EngineInterface, shown: Plan | null): Promise<Plan[]> {
  const focus = await readFocus($)
  const others: Plan[] = []
  for (const path of otherPaths(shown?.path ?? '', await readLinks($))) {
    if (others.length === MAX_OTHERS) break
    const plan = await readFirst($, copyPaths(focus, path))
    if (plan !== undefined && plan.total > 0) others.push(plan)
  }
  return others
}

/** Re-reads the plans at these paths, leaving out those that cannot be read. */
async function reread($: EngineInterface, paths: readonly string[]): Promise<Plan[]> {
  const found = await Promise.all(paths.map(path => readPlan($, path)))
  return found.filter(plan => plan !== undefined)
}

// Finished tasks whose toast is not given yet, by plan, title and occurrence; a reload forgets them.
const held = new Map<string, { path: string; title: string; occurrence: number }>()

function holdToast(next: Plan, task: PlanTask): void {
  const occurrence = occurrenceOf(next, task)
  held.set(`${planName(next.path)}\n${task.title}\n${occurrence}`, { path: next.path, title: task.title, occurrence })
}

/** Gives the held toasts of tasks no live agent is on; drops those of tasks reopened or gone. */
async function giveToasts($: EngineInterface): Promise<void> {
  const stored = blockPlans(await read($, plans))
  // A held toast outlives the block of its plan: that plan is read again.
  const hidden = [...held.values()].filter(({ path }) => !stored.some(plan => isSamePlan(plan.path, path)))
  const unseen = await reread($, [...new Set(hidden.map(toast => toast.path))])
  const known = [...stored, ...(await Promise.all(unseen.map(plan => addCopyTicks($, plan))))]
  const links = await readLinks($)
  // No await from here on, so an overlapping refresh cannot give one twice.
  for (const [key, { path, title, occurrence }] of held) {
    const current = known.find(plan => isSamePlan(plan.path, path))
    if (current === undefined) continue
    const task = current.tasks.filter(other => other.title === title)[occurrence]
    if (task !== undefined && currentTasks(current, links, null).some(entry => entry.task === task && entry.agents > 0)) continue
    held.delete(key)
    if (task !== undefined && isTaskDone(task)) $.ui.toast(`✓ ${title} (${tasksDone(current)})`)
  }
}

// One timer at a time: when it fires, the refresh sets the next one. A reload drops it, and the next refresh sets it again.
let isFading = false

/** Takes the overdue `✓` branches off the card and comes back when the next one is due. */
async function fade($: EngineInterface): Promise<void> {
  const wait = await fadeEnded($)
  if (wait === undefined || isFading) return
  isFading = true
  $.clock.after(wait, () => {
    isFading = false
    void show($)
  })
}

/**
 * Re-reads the plans into state; toasts a completed task once no agent is on it. `theirs` are the files a subagent's
 * call just changed: their ticks are not the main conversation's. Never throws.
 */
async function show($: EngineInterface, theirs: readonly string[] = []): Promise<void> {
  try {
    const revision = ++refreshRevision
    const shown = await readShown($)
    const others = await readOthers($, shown)
    const cwd = await planFolder($)
    const next = {
      shown: shown === null ? null : await addCopyTicks($, shown),
      others: await Promise.all(others.map(plan => addCopyTicks($, plan))),
    }
    // A plan that loses its block is read once more: what it finished would go unseen.
    const kept = blockPlans(next)
    const lost = blockPlans(await read($, plans)).filter(old => !kept.some(plan => isSamePlan(plan.path, old.path)))
    const left = await reread($, lost.map(plan => plan.path))
    const gone = await Promise.all(left.map(plan => addCopyTicks($, plan)))
    const own = [shown, ...others, ...left].filter(plan => plan !== null && !theirs.includes(absolutePath(cwd, plan.path))) as Plan[]
    if (revision !== refreshRevision) return
    // Same file, more steps done: the tasks that just reached their total.
    for (const [plan, task] of await publish($, next, gone, own, revision)) holdToast(plan, task)
    await giveToasts($)
    await fade($)
    // Fire and forget: each line shows its count until Haiku answers.
    void askPhrases($)
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
}

/** Ends the links of agents no longer at work, then re-reads the plan. */
async function refresh($: EngineInterface, theirs?: readonly string[]): Promise<void> {
  await pruneLinks($)
  await show($, theirs)
}

/**
 * The plan files a call names, with their text before it runs: a subagent's by absolute path, as the main conversation
 * must find its copy. `since` marks the moment, for `noteWorked`. Never throws.
 */
async function beforeEdit($: EngineInterface, call: { tool: string; file_path?: unknown; command?: unknown; agentId?: string }) {
  try {
    const targets = editTargets(call)
    if (targets.length === 0) return []
    const since = forgetMark()
    const cwd = await callFolder($)
    return await Promise.all(targets.map(async target => {
      const path = call.agentId === undefined ? localPath(cwd, target) : absolutePath(cwd, target)
      return { path, since, text: await readText($, path) }
    }))
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
    return []
  }
}

/**
 * The paths whose text the call changed. A subagent's are marked as copies with its ticks; the main conversation's move
 * the focus, note the task they ticked and, unticking a box, forget the plan's copies. Never throws.
 */
async function noteEdits(
  $: EngineInterface,
  before: readonly { path: string; since: number; text: string | undefined }[],
  agentId: string | undefined,
): Promise<string[]> {
  const changed: string[] = []
  try {
    for (const { path, since, text } of before) {
      const after = await readText($, path)
      if (after === undefined || after === text) continue
      changed.push(path)
      if (agentId !== undefined) {
        await noteWorked($, path, since)
        continue
      }
      await focusEdited($, path)
      if (text === undefined) continue
      const [old, now] = [parsePlan(path, text), parsePlan(path, after)]
      if (hasUnticked(old, now)) await forgetWorked($, path)
      const ticked = lastTickedTask(old, now)
      if (ticked !== undefined) await update($, lastTicked, () => ticked)
    }
  } catch (error) {
    $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
  }
  return changed
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: COMMAND,
      description: 'Show plan progress; pass a path to pin a plan, or "auto" to follow the work',
    })
    await noteFolder($)
    await refresh($)

    return started
  })

  // `/plan-progress` summarizes and refreshes; `/plan-progress <path>` pins a plan; `auto` unpins.
  on('command.run', { command: 'plan-progress' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg !== '') {
      await update($, pinned, () => (arg === 'auto' ? null : arg))
    }
    await noteFolder($)
    await refresh($)
    const current = (await read($, plans)).shown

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
      await linkAgent($, (await read($, plans)).shown, started.agentId, e, () => show($))
    }

    return started
  }).catch(($, e, next) => next(e))

  // A subagent's call shows it at work, and its hand-back that it is done.
  // A plan file edited by the main loop moves the card there, one edited by a subagent adds its ticks; any `Edit` or
  // `Write` of one re-reads it.
  on('tool.call', async ($, e, next) => {
    const tool: string = e.tool
    const isHandback = tool === 'SubagentHandback'
    // Before the call runs: one that settles after the agent ended must not bring its line back.
    if (e.agentId !== undefined && !isHandback && (await resumeAgent($, e.agentId))) {
      void show($)
    }
    if (e.agentId === undefined) await noteFolder($)
    const before = await beforeEdit($, e)
    const ran = await next(e)
    const isEnded = e.agentId !== undefined && isHandback && ran.deny === undefined && (await endHandedBack($, e.agentId))
    const edited = await noteEdits($, before, e.agentId)
    if (isEnded || edited.length > 0 || ((e.tool === 'Edit' || e.tool === 'Write') && isPlanPath(e.file_path))) {
      await refresh($, e.agentId === undefined ? [] : edited)
    }

    return ran
  }).catch(($, e, next) => next(e))

  // Catch edits made by other means (Bash, the person): re-read at the end of each main turn.
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    if (e.agentId === undefined) {
      await noteFolder($)
      await refresh($)
    } else if (await endAtTurn($, e.agentId)) {
      await show($)
    }

    return completed
  })

  // The card next to the prompt (no border). The band is shared:
  // other mods' cards (tool-fold's agents) stack below this one, from `next(e)`.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = blockPlans(await read($, plans))
    const agents = await readLinks($)
    const ticked = await read($, lastTicked)
    const stored = await read($, phrases)
    if (e.props.hasSurvey || shown.length === 0) {
      return next(e)
    }

    const blocks = layOut(shown, agents, ticked).map(block => ({
      ...block,
      isUnderWay: isUnderWay(block.plan, block.active, ticked, e.props.isWorking),
      phraseFor: ({ task, step }: ActiveTask) =>
        step === undefined ? undefined : stored.find(phrase => phrase.key === phraseKey(block.plan.path, task.title, step))?.text,
    }))
    const lines = cardLines(blocks, agentsAside(shown, agents))
    const cards = blocks.map((block, index) => ({
      plan: block.plan,
      lines: lines[index] ?? [],
      inProgress: new Set(block.isUnderWay ? block.active.map(entry => entry.task) : []),
    }))
    const { Box, Text } = $.ui.resolve(e)
    // The terminal has no Svg: its card draws the bar with glyphs.
    const Svg = e.surface === 'terminal' ? undefined : $.ui.resolve(e).Svg
    const rest = await next(e)
    // The band is one tree shared by every mod: cards from the mods beneath (tool-fold's agents) go first, the plan
    // after them, so what is running reads before what is planned.
    return (
      <Box flexDirection="column" gap={1}>
        {rest}
        {planCards({ Box, Text, Svg }, cards, e.props.bodyColumns)}
      </Box>
    )
  })
}
