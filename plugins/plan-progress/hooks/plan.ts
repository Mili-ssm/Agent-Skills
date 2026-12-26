// Reads a plan's Markdown into tasks and steps. Pure.
import type { Plan, PlanStep, PlanTask } from '../types'

// Folders where plans are written: Superpowers (current and older layouts), then a generic one.
export const PLAN_DIRS = ['docs/superpowers/plans', 'docs/plans', 'plans']
// `- [ ] step` / `* [x] step`, at any indentation.
const CHECKBOX = /^\s*[-*] \[([ xX])\]/
// `## Task 3: Title` / `### Step group`: a heading level 2-4 opens a task.
const HEADING = /^#{2,4}\s+(.+?)\s*#*\s*$/

/** The checkbox's text: the line without its list marker, on one line. */
const BOX_TEXT = /^\s*[-*] \[[ xX]\]\s*/

// Any list item, checkbox or not: `- text`, `* text`, `1. text`.
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/
// A fence opens after optional indentation or a list marker. Closing needs the same delimiter, at least the
// opening length and nothing else on the line.
const FENCE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(`{3,}|~{3,})(.*)$/

/** A step's text for one line of the card: no Markdown marks, no `Step N:` prefix; code spans keep their content. */
export function stepText(raw: string): string {
  const spans: string[] = []
  return raw
    .replace(/`+([^`]*)`+/g, (_, code: string) => `\u0000${spans.push(code) - 1}\u0000`)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|~~)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/(?<![\w*])\*(?=[^\s*])(.*?[^\s*])\*(?![\w*])/g, '$1')
    .replace(/(?<!\w)(__|_)(?=[^\s_])(.*?[^\s_])\1(?!\w)/g, '$2')
    .replace(/^\s*Step\s+\d+[a-z]?\s*[:.—–-]\s*/i, '')
    .replace(/\u0000(\d+)\u0000/g, (_, index: string) => spans[Number(index)] ?? '')
    .trim()
}

function stepOf(line: string, isDone: boolean): PlanStep {
  return { text: stepText(line.replace(BOX_TEXT, '')), isDone }
}

/** Fence delimiter and info string of a line, or undefined: a backtick fence whose info has a backtick is inline code. */
function fenceOf(line: string): { delimiter: string, info: string } | undefined {
  const match = FENCE.exec(line)
  const delimiter = match?.[1]
  const info = match?.[2] ?? ''
  if (delimiter === undefined || (delimiter[0] === '`' && info.includes('`'))) return undefined
  return { delimiter, info }
}

/**
 * Drops fenced code. A fence that never closes is more likely a typo than an example running to the end of a
 * progress plan, so its opener stays plain text and the lines after it are kept.
 */
export function withoutFences(lines: string[]): string[] {
  const kept: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const open = fenceOf(line)
    const close = open === undefined ? -1 : lines.findIndex((candidate, at) => {
      const end = at > index ? fenceOf(candidate) : undefined
      return end !== undefined && end.delimiter[0] === open.delimiter[0] && end.delimiter.length >= open.delimiter.length && end.info.trim() === ''
    })
    if (close === -1) kept.push(line)
    else index = close
  }
  return kept
}

/** Indentation width of a line, a tab counting as 4. */
function indentOf(line: string): number {
  return (/^\s*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length
}

/** True when a task is complete: a ticked top-level checkbox (task list) or all its steps. */
export function isTaskDone(task: PlanTask): boolean {
  return task.ticked ?? task.done >= task.total
}

/**
 * Task-list shape: each top-level checkbox (the smallest indentation among all checkboxes) is a task; the deeper
 * checkboxes after it are its subtasks. The plan counts tasks, not subtasks, so its total ignores subtask edits.
 */
function parseTaskList(path: string, title: string, lines: string[]): Plan {
  const boxes = lines.filter(line => CHECKBOX.test(line))
  if (boxes.length === 0) {
    return { path, title, tasks: [], done: 0, total: 0, unit: 'tasks' }
  }
  const top = Math.min(...boxes.map(indentOf))
  const tasks: PlanTask[] = []
  let current: { task: PlanTask; level: number; subtasks: PlanStep[] } | undefined
  const close = (): void => {
    if (current === undefined) {
      return
    }
    const { task, subtasks } = current
    if (subtasks.length === 0) {
      tasks.push({ ...task, done: task.ticked === true ? 1 : 0, total: 1, solo: true })
    } else {
      // A ticked parent completes its subtasks, whatever their own boxes say.
      const steps = task.ticked === true ? subtasks.map(step => ({ ...step, isDone: true })) : subtasks
      tasks.push({ ...task, steps, done: steps.filter(step => step.isDone).length, total: steps.length })
    }
  }
  for (const line of lines) {
    const box = CHECKBOX.exec(line)
    if (box === null) {
      // A plain list item no deeper than the task above it ends that task: checkboxes nested under it are tasks of their own.
      if (LIST_ITEM.test(line) && indentOf(line) <= (current?.level ?? top)) {
        close()
        current = undefined
      }
      continue
    }
    const ticked = box[1] !== ' '
    const indent = indentOf(line)
    // A checkbox no deeper than the task above it is a task too (its level is `top`, or deeper under a plain bullet).
    if (current === undefined || indent <= current.level) {
      close()
      current = { task: { title: line.replace(BOX_TEXT, '').trim(), steps: [], done: 0, total: 0, ticked }, level: indent, subtasks: [] }
    } else {
      current.subtasks.push(stepOf(line, ticked))
    }
  }
  close()
  const done = tasks.filter(isTaskDone).length
  return { path, title, tasks, done, total: tasks.length, unit: 'tasks' }
}

/**
 * Parses a plan's Markdown. Two shapes: when two or more level 2-4 headings own checkboxes, each such heading is a
 * task and every checkbox a step (Superpowers); otherwise each top-level checkbox is a task (task list).
 * Checkboxes before any heading go to an unnamed task in the first shape. Pure, so it is unit-tested directly.
 */
export function parsePlan(path: string, text: string): Plan {
  const lines = withoutFences(text.split('\n'))
  const title = /^#\s+(.+)$/m.exec(lines.join('\n'))?.[1]?.trim() ?? path.split('/').pop() ?? path
  const tasks: PlanTask[] = []
  let current: PlanTask = { title: '(no heading)', steps: [], done: 0, total: 0 }
  let headed = 0

  for (const line of lines) {
    const heading = HEADING.exec(line)
    if (heading?.[1] !== undefined) {
      if (current.total > 0) {
        tasks.push(current)
        headed += current.title === '(no heading)' ? 0 : 1
      }
      current = { title: heading[1], steps: [], done: 0, total: 0 }
      continue
    }
    const box = CHECKBOX.exec(line)
    if (box !== null) {
      const isDone = box[1] !== ' '
      current.steps.push(stepOf(line, isDone))
      current.total += 1
      current.done += isDone ? 1 : 0
    }
  }
  if (current.total > 0) {
    tasks.push(current)
    headed += current.title === '(no heading)' ? 0 : 1
  }
  if (headed < 2 && tasks.length > 0) {
    return parseTaskList(path, title, lines)
  }

  const done = tasks.reduce((sum, task) => sum + task.done, 0)
  const total = tasks.reduce((sum, task) => sum + task.total, 0)
  return { path, title, tasks, done, total, unit: 'steps' }
}

/** True when every step of a plan with steps is done. */
export function isFinished(plan: Plan): boolean {
  return plan.total > 0 && plan.done === plan.total
}

/** A plan's file name, which is what identifies it: the copies of a plan in several folders are one plan. */
export function planName(path: string): string {
  return path.split('/').pop() ?? path
}

/** True when both paths are copies of one plan. */
export function isSamePlan(path: string | undefined, other: string | undefined): boolean {
  return path !== undefined && other !== undefined && planName(path) === planName(other)
}

/** True when the path is inside one of the plan folders. */
export function isPlanPath(path: string): boolean {
  return PLAN_DIRS.some(dir => `/${path}`.includes(`/${dir}/`)) && path.endsWith('.md')
}
