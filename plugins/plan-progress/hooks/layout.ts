// Chooses which lines of the card the tasks and their agents get. Pure: everything arrives as a parameter.
import type { AgentLink, Plan, TickedTask } from '../types'
import { currentTasks } from './active'
import type { ActiveTask, Crew } from './active'
import { isSamePlan } from './plan'

/** A task's own line and the agents drawn under it; collapsed: several live agents, not drawn. */
export type TaskRow = { entry: ActiveTask; branches: Crew[]; isCollapsed: boolean }

/** The lines of one plan: tasks with their own line, and those that share the last one. */
export type BlockRows = { own: TaskRow[]; rest: ActiveTask[] }

/** Lines of tasks and branches over all blocks. */
const BUDGET = 6
/** Task lines of one block, the one for the rest among them. */
const MAX_LINES = 4
/** Ended agents kept as branches of a task. */
const MAX_ENDED = 2

/**
 * With more tasks than lines, those with most agents keep their own, ties to the earlier in the plan, and the rest
 * share the last line. Both groups keep plan order.
 */
function splitActive(active: readonly ActiveTask[], lines: number): { own: ActiveTask[]; rest: ActiveTask[] } {
  if (active.length <= lines) return { own: [...active], rest: [] }
  // The sort is stable, so equal counts stay in plan order.
  const busiest = new Set([...active].sort((a, b) => b.agents - a.agents).slice(0, Math.max(0, lines - 1)))
  return { own: active.filter(entry => busiest.has(entry)), rest: active.filter(entry => !busiest.has(entry)) }
}

/**
 * Every block first gets its task lines, dealt one per block in turn. The lines left open trees, by most live agents,
 * ties to the earlier block and task: first the live branches of the tasks with several (all or none), then the ended
 * ones of the open tasks and of those with one live agent.
 */
export function layoutBlocks(blocks: readonly (readonly ActiveTask[])[], budget = BUDGET): BlockRows[] {
  const lines = blocks.map(() => 0)
  let left = budget
  for (let turn = 0; turn < MAX_LINES; turn += 1) {
    blocks.forEach((tasks, index) => {
      const given = lines[index] ?? 0
      if (left === 0 || given >= Math.min(tasks.length, MAX_LINES)) return
      lines[index] = given + 1
      left -= 1
    })
  }
  const rows = blocks.map((tasks, index): BlockRows => {
    const { own, rest } = splitActive(tasks, lines[index] ?? 0)
    return { own: own.map(entry => ({ entry, branches: [], isCollapsed: entry.agents > 1 })), rest }
  })

  const busiest = rows.flatMap(block => block.own).sort((a, b) => b.entry.agents - a.entry.agents)
  for (const row of busiest) {
    const { agents, crew } = row.entry
    if (agents < 2 || agents > left) continue
    row.branches = crew.filter(member => member.isLive)
    row.isCollapsed = false
    left -= agents
  }
  for (const row of busiest) {
    const { agents, crew } = row.entry
    if (agents === 0 || row.isCollapsed) continue
    // A lone live agent has no branch yet: its tree takes that line too.
    const live = agents === 1 ? crew.filter(member => member.isLive) : []
    const ended = crew.filter(member => !member.isLive).slice(0, Math.max(0, Math.min(MAX_ENDED, left - live.length)))
    if (ended.length === 0) continue
    // In the order the work passed on: who ended, the earliest first, then who is at it.
    row.branches = [...ended.reverse(), ...row.branches, ...live]
    left -= live.length + ended.length
  }
  return rows
}

/** A plan's part of the card. `isUnplaced`: running agents are on the plan, none on a task of it. */
export type Block = { plan: Plan; active: ActiveTask[]; rows: BlockRows; isUnplaced: boolean }

/**
 * The blocks of the plans, in order. An unplaced plan takes no lines, unless the last tick is its own: then the main
 * conversation may be at work on it. Nothing here depends on that work, so phrases and card take the same lines.
 */
export function layOut(plans: readonly Plan[], links: readonly AgentLink[], lastTicked: TickedTask | null): Block[] {
  const blocks = plans.map(plan => {
    const active = currentTasks(plan, links, lastTicked)
    const isUnplaced =
      !active.some(entry => entry.agents > 0) && links.some(link => link.isLive && isSamePlan(link.path, plan.path))
    return { plan, active, isUnplaced }
  })
  const rows = layoutBlocks(blocks.map(block => (block.isUnplaced && !isSamePlan(lastTicked?.path, block.plan.path) ? [] : block.active)))
  return blocks.map((block, index) => ({ ...block, rows: rows[index] ?? { own: [], rest: [] } }))
}

// The task a description may open with: `Task 6g:`, `Task 12e1 —`.
const LEADING_TASK = /^Task\s+\d+(?:\.\d+)*(?:[a-z]\d*)?\b\s*(?:[:—–-]\s*)?/i

/** What a branch says of an agent: its type without the plugin, and its description without the task it names. */
export function branchText(crew: Crew): { kind: string; work: string } {
  const kind = crew.kind?.replace(/^[\w-]+:/, '') ?? 'agent'
  const work = (crew.work ?? '').replace(/\s+/g, ' ').trim().replace(LEADING_TASK, '')
  return { kind, work }
}
