// Adds up the boxes ticked in the copies of one plan. Pure.
import type { Plan, PlanStep, PlanTask } from '../types'
import { occurrenceOf, taskAt } from './active'
import { isTaskDone } from './plan'

/** The task of `other` paired with a task of `plan`: the same title, repeated ones in order. */
function paired(plan: Plan, task: PlanTask, other: Plan): PlanTask | undefined {
  return taskAt(other, task.title, occurrenceOf(plan, task))
}

/** The step of `other` paired with the `index`-th step of `task`: the same text, repeated ones in order. */
function pairedStep(task: PlanTask, index: number, other: PlanTask | undefined): PlanStep | undefined {
  const text = task.steps[index]?.text
  const earlier = task.steps.slice(0, index).filter(step => step.text === text).length
  return other?.steps.filter(step => step.text === text)[earlier]
}

function addTicks(plan: Plan, task: PlanTask, copies: readonly Plan[]): PlanTask {
  const others = copies.map(copy => paired(plan, task, copy))
  const ticked = task.ticked === undefined ? undefined : task.ticked || others.some(other => other?.ticked === true)
  // A ticked parent completes its subtasks, as the parser reads it.
  const steps = task.steps.map((step, index) =>
    !step.isDone && (ticked === true || others.some(other => pairedStep(task, index, other)?.isDone === true)) ? { ...step, isDone: true } : step,
  )
  if (ticked === task.ticked && steps.every((step, index) => step === task.steps[index])) return task
  const done = task.solo === true ? (ticked === true ? 1 : 0) : steps.filter(step => step.isDone).length
  return ticked === undefined ? { ...task, steps, done } : { ...task, steps, done, ticked }
}

/** The plan with the boxes ticked in any of the copies; tasks and texts stay its own. `plan` itself when none is added. */
export function withTicks(plan: Plan, copies: readonly Plan[]): Plan {
  const tasks = plan.tasks.map(task => addTicks(plan, task, copies))
  if (tasks.every((task, index) => task === plan.tasks[index])) return plan
  const done = plan.unit === 'tasks' ? tasks.filter(isTaskDone).length : tasks.reduce((sum, task) => sum + task.done, 0)
  return { ...plan, tasks, done }
}

/** Whether a box ticked in `before` is there, unticked, in `after`. */
export function hasUnticked(before: Plan, after: Plan): boolean {
  return before.tasks.some(task => {
    const next = paired(before, task, after)
    if (next === undefined) return false
    if (task.ticked === true && next.ticked === false) return true
    return task.steps.some((step, index) => step.isDone && pairedStep(task, index, next)?.isDone === false)
  })
}
