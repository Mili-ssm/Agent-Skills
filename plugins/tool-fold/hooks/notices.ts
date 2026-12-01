import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { FinishedAgent } from '../types'
import { formatDuration } from './format'
import { readRuns } from './runs'
import { tagOf } from './waiting'

// A finished background subagent draws as two rows: its hand-back (a message) and its task notification. The
// engine names neither row's partner, so `prompt.submit` pairs them as they arrive: per agent one pending
// hand-back key (the newest), which the agent's next notification takes. The rows only read the pairs.
// Records last with the conversation; they hold hashes and short fields, never report bodies.
const handBackAgents = atom({ plugin: 'tool-fold', key: 'handBackAgents' } as const, [])
const pendingHandBack = atom({ plugin: 'tool-fold', key: 'pendingHandBack' } as const, [])
const pairedHandBack = atom({ plugin: 'tool-fold', key: 'pairedHandBack' } as const, [])
const finishedAgents = atom({ plugin: 'tool-fold', key: 'finishedAgents' } as const, [])
const handBackIndex = atom({ plugin: 'tool-fold', key: 'handBackIndex' } as const, [])
// Report keys `/agents-debug` remembers.
const MAX_INDEX = 100

/** FNV-1a (32 bit) of a string, in hex: a small pure hash, enough to tell a few dozen reports apart. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${hash.toString(16).padStart(8, '0')}-${text.length.toString(36)}`
}

/**
 * The key both sides of a hand-back compute: the stored text wraps the report in `<agent-message>` with an
 * indented body and a trailing paragraph; the row's text is the framed body alone. Both reduce to the text after
 * `The report follows:` with every whitespace run collapsed, so the indentation cannot tell them apart.
 */
export function reportKey(text: string): string | undefined {
  const wrapped = /<agent-message\b[^>]*>([\s\S]*)<\/agent-message>/.exec(text)
  const inner = wrapped?.[1] ?? text
  const marker = /The report follows:/i.exec(inner)
  const report = marker === null ? inner.replace(/^\s*\[Subagent hand-back\][^\n]*\n/, '') : inner.slice(marker.index + marker[0].length)
  const flat = report.replace(/\s+/g, ' ').trim()
  return flat === '' ? undefined : fnv1a(flat)
}

/** `↩ doc-curator · Review task 2 · 81s`, with ` · failed` when the agent did not complete. */
export function mergedLine(from: string, finished: FinishedAgent): string {
  const took = finished.durationMs === undefined ? '' : formatDuration(finished.durationMs)
  const status = finished.status === 'completed' ? '' : finished.status
  return ['↩ ' + from.replace(/^@/, ''), finished.description, took, status].filter(part => part !== '').join(' · ')
}

/** A hand-back reaches `prompt.submit`: it becomes its agent's pending key (an older pending one stays unpaired). Never throws. */
export async function onHandBack($: EngineInterface, text: string): Promise<void> {
  const agentId = /<agent-message\s+from="([^"]+)"/.exec(text)?.[1]
  const key = text.includes('[Subagent hand-back]') ? reportKey(text) : undefined
  if (agentId === undefined || key === undefined) {
    return
  }
  // The agents by key come first: a row reads them before the pair, so no row merges before both are there.
  await update($, memberOf(handBackAgents, { requestId: key }), list => [...list, agentId], { lasts: 'transcript' })
  await update($, memberOf(pendingHandBack, { requestId: agentId }), () => [key], { lasts: 'transcript' })
  await update($, handBackIndex, list => [...list.filter(item => item !== key), key].slice(-MAX_INDEX), { lasts: 'transcript' })
}

/**
 * A subagent's task notification reaches `prompt.submit`: records how it ended and pairs it with the agent's pending
 * hand-back, if any. It always clears the pending slot. Other tasks' notifications are left out.
 */
export async function onAgentFinished($: EngineInterface, text: string): Promise<void> {
  const id = tagOf(text, 'task-id')
  const status = tagOf(text, 'status')
  if (id === undefined || status === undefined) {
    return
  }
  const named = /<summary>\s*Agent "([\s\S]*)" [^"<]*<\/summary>/.exec(text)?.[1]
  const description = (named ?? (await readRuns($)).find(item => item.id === id)?.description ?? '').slice(0, 120)
  const took = /<duration_ms>\s*(\d+)\s*<\/duration_ms>/.exec(text)?.[1]
  const finished: FinishedAgent = { status, ...(took === undefined ? {} : { durationMs: Number(took) }), description }
  const pendingSlot = memberOf(pendingHandBack, { requestId: id })
  const pairedKey = (await read($, pendingSlot))[0]
  if (pairedKey !== undefined) {
    // The pair comes first: the notification row reads it only once its own record names the key.
    await update($, memberOf(pairedHandBack, { requestId: pairedKey }), () => [{ ...finished, agentId: id }], { lasts: 'transcript' })
    await update($, pendingSlot, () => [], { lasts: 'transcript' })
  }
  await update($, memberOf(finishedAgents, { requestId: id }), list => [...list, pairedKey === undefined ? finished : { ...finished, pairedKey }], { lasts: 'transcript' })
}

/** The notification a hand-back row merges with: its key has exactly one agent and a pair made when they arrived. */
export async function finishedFor($: EngineInterface, key: string): Promise<FinishedAgent | undefined> {
  const agents = await read($, memberOf(handBackAgents, { requestId: key }))
  const agentId = agents[0]
  if (agents.length !== 1 || agentId === undefined) {
    return undefined
  }
  const pair = (await read($, memberOf(pairedHandBack, { requestId: key }))).at(-1)
  if (pair === undefined || pair.agentId !== agentId) {
    return undefined
  }
  const { agentId: _agent, ...finished } = pair
  return finished
}

/**
 * True when this notification row is the one a hand-back row merged: every recorded notification of the agent that
 * looks like it (status and duration) is paired with a key that merges. Reads subscribe the row, so it redraws
 * when the other side lands.
 */
export async function isMerged($: EngineInterface, task: { id?: string; status?: string; durationMs?: number } | undefined): Promise<boolean> {
  if (task?.id === undefined) {
    return false
  }
  const finished = await read($, memberOf(finishedAgents, { requestId: task.id }))
  const same = finished.filter(item => item.status === task.status && item.durationMs === task.durationMs)
  if (same.length === 0) {
    return false
  }
  for (const item of same) {
    const agents = item.pairedKey === undefined ? [] : await read($, memberOf(handBackAgents, { requestId: item.pairedKey }))
    if (agents.length !== 1 || agents[0] !== task.id) {
      return false
    }
  }
  return true
}

/** For `/agents-debug`: each recorded report key and whether its row merges. */
export async function noticeDebug($: EngineInterface): Promise<string[]> {
  const index = await read($, handBackIndex)
  const lines = await Promise.all(
    index.map(async key => {
      const agents = await read($, memberOf(handBackAgents, { requestId: key }))
      const pending = (await Promise.all(agents.map(agent => read($, memberOf(pendingHandBack, { requestId: agent }))))).some(slot => slot[0] === key)
      const state = agents.length > 1 ? 'ambiguous' : (await finishedFor($, key)) !== undefined ? 'merged' : pending ? 'pending' : 'unpaired'
      return `  hand-back ${key} agents=${agents.join(',')} ${state}`
    }),
  )
  return ['hand-backs:', ...(lines.length === 0 ? ['  none yet'] : lines)]
}
