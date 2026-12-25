// Chooses which tasks of a plan are in progress. Pure: everything arrives as a parameter.
import type { AgentLink, Plan, PlanTask } from '../types'
import { isTaskDone } from './plan'

export type ActiveTask = { task: PlanTask; step?: string }
/** `occurrence`: 0 for the first task with that title, 1 for the second. */
export type TickedTask = { path: string; task: string; occurrence: number }

// `Task 6a: Title`, `Phase 2 — Title`.
const NUMBERED = /^(?:Task|Phase)\s+(\d+[a-z]?)\b\s*(?:[:.)—–-]\s*)?(.*)$/i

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

/** The unfinished task a link names: among repeated titles, the one that holds its step. */
function linkedTask(plan: Plan, link: AgentLink): PlanTask | undefined {
  const named = plan.tasks.filter(task => task.title === link.task && !isTaskDone(task))
  return named.find(task => task.steps.some(step => !step.isDone && step.text === link.step)) ?? named[0]
}

/** The task with the chosen step while that step is unticked, else with its first unticked one. */
function activeOf(task: PlanTask, chosen?: string): ActiveTask {
  const unticked = task.steps.filter(step => !step.isDone)
  const step = (unticked.find(candidate => candidate.text === chosen) ?? unticked[0])?.text
  return step === undefined ? { task } : { task, step }
}

/** Without a linked agent: last ticked, else last started, else first after the last finished, else first unfinished. */
function fallbackTask(plan: Plan, lastTicked: TickedTask | null): PlanTask | undefined {
  const unfinished = plan.tasks.filter(task => !isTaskDone(task))
  const ticked = lastTicked?.path === plan.path ? taskAt(plan, lastTicked.task, lastTicked.occurrence) : undefined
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
  for (const link of links) {
    if (!link.isLive || link.path !== plan.path) continue
    const task = linkedTask(plan, link)
    // Agents on the same task share one entry, with the first link's step.
    if (task !== undefined && !linked.has(task)) linked.set(task, activeOf(task, link.step))
  }
  if (linked.size > 0) {
    return plan.tasks.flatMap(task => linked.get(task) ?? [])
  }
  const task = fallbackTask(plan, lastTicked)
  return task === undefined ? [] : [activeOf(task)]
}

/** Tasks started and unfinished that nobody is working on. */
export function leftOpen(plan: Plan, active: readonly ActiveTask[]): PlanTask[] {
  return plan.tasks.filter(task => task.done > 0 && !isTaskDone(task) && !active.some(entry => entry.task === task))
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
