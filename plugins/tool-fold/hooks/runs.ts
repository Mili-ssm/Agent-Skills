import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { AgentRun } from '../types'
import type { ReaskFields } from './estimates'

// Keep the list bounded: a long session can spawn hundreds of agents.
export const MAX_RUNS = 100
// Bump the shape tag when AgentRun's fields change: an older stored list is then read as empty.
const runs = atom({ plugin: 'tool-fold', key: 'runs' } as const, [], {
  shape: 'runs-4',
})
// The runs drawn on one Agent call's row, keyed by its tool_use_id: a change to one agent
// redraws its own card, not every card in the chat.
export const byCall = atom({ plugin: 'tool-fold', key: 'byCall' } as const, [], { shape: 'runs-4' })
// The clock the live elapsed times read: only running cards and the spinner block subscribe,
// so its tick redraws them alone (an invalidate would redraw every row this plugin hooks).
const clock = atom({ plugin: 'tool-fold', key: 'now' } as const, 0)
// Whether the "Agentes" pane is placed (see `DOCK` in agents.tsx).
const docked = atom({ plugin: 'tool-fold', key: 'docked' } as const, false)

// The state scan reads an atom only where this file defines it: other files go through these accessors.
export function readRuns($: EngineInterface) {
  return read($, runs)
}
export function updateRuns($: EngineInterface, fn: (all: AgentRun[]) => AgentRun[]) {
  return update($, runs, fn)
}
export function readCall($: EngineInterface, toolUseId: string) {
  return read($, memberOf(byCall, { requestId: toolUseId }))
}
export function readClock($: EngineInterface) {
  return read($, clock)
}
export function setClock($: EngineInterface, now: number) {
  return update($, clock, () => now)
}
export function readDocked($: EngineInterface) {
  return read($, docked)
}
export function setDocked($: EngineInterface, isPlaced: boolean) {
  return update($, docked, () => isPlaced)
}

/** True while this subagent's turn runs (false once it ended, or for an agent this mod never saw). */
export async function isAgentRunning($: EngineInterface, agentId: string): Promise<boolean> {
  return (await read($, runs)).some(run => run.id === agentId && run.status === 'running')
}

/** True when a run of this agent exists, running or not. */
export async function isTrackedRun($: EngineInterface, agentId: string): Promise<boolean> {
  return (await read($, runs)).some(run => run.id === agentId)
}

/** True while any run this mod tracks is running. */
export async function hasRunningAgents($: EngineInterface): Promise<boolean> {
  return (await read($, runs)).some(run => run.status === 'running')
}

/** Applies `fn` to the run with this agent id; never throws (a tool call must not fail on it). */
export async function patch($: EngineInterface, agentId: string, fn: (run: AgentRun & ReaskFields) => AgentRun & ReaskFields): Promise<void> {
  try {
    const list = await update($, runs, all => all.map(run => (run.id === agentId ? fn(run) : run)))
    await mirror($, list, agentId)
  } catch (error) {
    $.ui.log(`tool-fold: ${String(error)}`, { to: 'debug' })
  }
}

/** Copies the runs of `agentId`'s Agent call into that call's family member, which its card reads. */
export async function mirror($: EngineInterface, list: readonly AgentRun[], agentId: string): Promise<void> {
  const toolUseId = list.find(run => run.id === agentId)?.toolUseId
  if (toolUseId !== undefined) {
    const cards = list.filter(run => run.toolUseId === toolUseId)
    await update($, memberOf(byCall, { requestId: toolUseId }), () => cards)
  }
}

/** True when this agent was spawned in the background (its Agent call returned at once; its own turns go on). */
export async function isBackgroundAgent($: EngineInterface, agentId: string): Promise<boolean> {
  return (await read($, runs)).some(run => run.id === agentId && run.background === true)
}

/** True while an agent of this Agent call still runs: its card stays in view, folded group or not. */
export async function isAgentLive($: EngineInterface, toolUseId: string): Promise<boolean> {
  return (await read($, memberOf(byCall, { requestId: toolUseId }))).some(run => run.status === 'running')
}
