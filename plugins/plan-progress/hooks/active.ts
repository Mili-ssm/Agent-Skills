// Chooses which tasks of a plan are in progress. Pure: everything arrives as a parameter.
import type { AgentLink, Plan, PlanTask, TickedTask } from '../types'
import { isSamePlan, isTaskDone, planName } from './plan'

/** An agent of a task: the type it was spawned as and the description it was launched with. */
export type Crew = { kind?: string; work?: string; isLive: boolean }

/**
 * A task in progress, its current step and how many live agents are on it (0 for the one the ticks point at). `crew`
 * holds its live agents in link order, then the ended ones, latest link first.
 */
export type ActiveTask = { task: PlanTask; step?: string; agents: number; crew: Crew[] }
export type { TickedTask }

/** Tasks in progress that can have a line of their own on the card. */
const MAX_LINES = 4

// `Task 6a: Title`, `Phase 2 — Title`, `Stage 1.2: Title`, `Task 12e1: Title`.
const NUMBERED = /^(?:Task|Phase|Stage)\s+(\d+(?:\.\d+)*(?:[a-z]\d*)?)\b\s*(?:[:.)—–-]\s*)?(.*)$/i

export function taskId(title: string): string | undefined {
  return NUMBERED.exec(title)?.[1]
}

/** `Task 6a: Tents` reads `6a Tents`; a title without a number stays as it is. */
export function shortTitle(title: string): string {
  const match = NUMBERED.exec(title)
  return match === null ? title : `${match[1]} ${match[2]}`.trim()
}

/** The `occurrence`-th task with that title, the way tasks are paired across reads of a plan. */
function taskAt(plan: Plan, title: string, occurrence: number): PlanTask | undefined {
  return plan.tasks.filter(task => task.title === title)[occurrence]
}

/** The task a link names: among repeated titles an unfinished one, the one that holds its step, else a finished one. */
function linkedTask(plan: Plan, link: AgentLink): PlanTask | undefined {
  const named = plan.tasks.filter(task => task.title === link.task)
  const open = named.filter(task => !isTaskDone(task))
  return open.find(task => task.steps.some(step => !step.isDone && step.text === link.step)) ?? open[0] ?? named[0]
}

/** The task with the chosen step while that step is unticked, else with its first unticked one. */
function activeOf(task: PlanTask, chosen?: string): ActiveTask {
  const unticked = task.steps.filter(step => !step.isDone)
  const step = (unticked.find(candidate => candidate.text === chosen) ?? unticked[0])?.text
  return step === undefined ? { task, agents: 0, crew: [] } : { task, step, agents: 0, crew: [] }
}

/** Without a linked agent: last ticked, else last started, else first after the last finished, else first unfinished. */
function fallbackTask(plan: Plan, lastTicked: TickedTask | null): PlanTask | undefined {
  const unfinished = plan.tasks.filter(task => !isTaskDone(task))
  const ticked = lastTicked !== null && isSamePlan(lastTicked.path, plan.path) ? taskAt(plan, lastTicked.task, lastTicked.occurrence) : undefined
  if (ticked !== undefined && !isTaskDone(ticked)) return ticked
  const lastFinished = plan.tasks.reduce((last, task, index) => (isTaskDone(task) ? index : last), -1)
  return (
    unfinished.filter(task => task.done > 0).at(-1) ??
    plan.tasks.slice(lastFinished + 1).find(task => !isTaskDone(task)) ??
    unfinished[0]
  )
}

/** The tasks being worked on, in plan order: those of live agents' links, else the one the ticked boxes point at. */
export function currentTasks(plan: Plan, links: readonly AgentLink[], lastTicked: TickedTask | null): ActiveTask[] {
  const linked = new Map<PlanTask, ActiveTask>()
  const own = links.filter(link => isSamePlan(link.path, plan.path))
  // Live agents first: only they open an entry, so an ended one only joins it.
  for (const link of [...own.filter(one => one.isLive), ...own.filter(one => !one.isLive).reverse()]) {
    const task = linkedTask(plan, link)
    if (task === undefined) continue
    // Agents on the same task share one entry, with the first link's step.
    const entry = linked.get(task) ?? (link.isLive ? activeOf(task, link.step) : undefined)
    if (entry === undefined) continue
    const member: Crew = { isLive: link.isLive }
    if (link.kind !== undefined) member.kind = link.kind
    if (link.work !== undefined) member.work = link.work
    linked.set(task, { ...entry, agents: entry.agents + (link.isLive ? 1 : 0), crew: [...entry.crew, member] })
  }
  if (linked.size > 0) {
    return plan.tasks.flatMap(task => linked.get(task) ?? [])
  }
  const task = fallbackTask(plan, lastTicked)
  return task === undefined ? [] : [activeOf(task)]
}

/** Live agents without a line of their own: on no task of the plan shown (none known, or gone since), or on other plans. */
export type Aside = { unidentified: number; others: { agents: number; titles: string[] } }

export function agentsAside(plan: Plan, links: readonly AgentLink[]): Aside {
  const live = links.filter(link => link.isLive)
  const elsewhere = live.filter(link => link.path !== undefined && !isSamePlan(link.path, plan.path))
  const titles = new Map(elsewhere.map(link => [planName(link.path ?? ''), link.title ?? planName(link.path ?? '')]))
  return {
    unidentified: live.filter(link => !elsewhere.includes(link) && linkedTask(plan, link) === undefined).length,
    others: { agents: elsewhere.length, titles: [...titles.values()] },
  }
}

/**
 * Which tasks in progress get a line of their own: all of up to four; of more, the three with most agents, ties to
 * the earlier in the plan. The rest share the fourth line. Both groups keep plan order.
 */
export function splitActive(active: readonly ActiveTask[]): { own: ActiveTask[]; rest: ActiveTask[] } {
  if (active.length <= MAX_LINES) return { own: [...active], rest: [] }
  // The sort is stable, so equal counts stay in plan order.
  const busiest = new Set([...active].sort((a, b) => b.agents - a.agents).slice(0, MAX_LINES - 1))
  return { own: active.filter(entry => busiest.has(entry)), rest: active.filter(entry => !busiest.has(entry)) }
}

/**
 * Whether the tasks chosen are being worked on: an agent is on one, or the main conversation is at work after it
 * ticked a box of this plan. Otherwise the task shown is only the one that comes next.
 */
export function isUnderWay(plan: Plan, active: readonly ActiveTask[], lastTicked: TickedTask | null, isWorking: boolean): boolean {
  if (active.some(entry => entry.agents > 0)) return true
  return active.length > 0 && isWorking && isSamePlan(lastTicked?.path, plan.path)
}

/** The later task, in plan order, that gained ticks between two reads of the same plan. */
export function lastTickedTask(previous: Plan | null, next: Plan | null): TickedTask | undefined {
  if (previous === null || next === null || previous.path !== next.path) return undefined
  const seen = new Map<string, number>()
  let ticked: TickedTask | undefined
  for (const task of next.tasks) {
    const occurrence = seen.get(task.title) ?? 0
    seen.set(task.title, occurrence + 1)
    const before = taskAt(previous, task.title, occurrence)
    if (before !== undefined && task.done > before.done) {
      ticked = { path: next.path, task: task.title, occurrence }
    }
  }
  return ticked
}
