import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { FinishedAgent } from '../types'
import { formatDuration } from './format'
import { readRuns } from './runs'
import { tagOf } from './waiting'

// A finished background subagent draws as two rows: its hand-back (a message) and its task notification. The
// engine names neither row's partner, so `prompt.submit` records both sides and the rows pair them when drawn.
// Records last with the conversation; they hold hashes and short fields, never report bodies.
const handBackKeys = atom({ plugin: 'tool-fold', key: 'handBackKeys' } as const, [])
const handBackAgents = atom({ plugin: 'tool-fold', key: 'handBackAgents' } as const, [])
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

/** A hand-back reaches `prompt.submit`: records its report key under the agent that sent it. Never throws. */
export async function onHandBack($: EngineInterface, text: string): Promise<void> {
  const agentId = /<agent-message\s+from="([^"]+)"/.exec(text)?.[1]
  const key = text.includes('[Subagent hand-back]') ? reportKey(text) : undefined
  if (agentId === undefined || key === undefined) {
    return
  }
  // The keys by agent come first: a row reads `handBackAgents` last, so no row merges before both are there.
  await update($, memberOf(handBackKeys, { requestId: agentId }), list => [...list, key], { lasts: 'transcript' })
  await update($, memberOf(handBackAgents, { requestId: key }), list => [...list, agentId], { lasts: 'transcript' })
  await update($, handBackIndex, list => [...list.filter(item => item !== key), key].slice(-MAX_INDEX), { lasts: 'transcript' })
}

/** A subagent's task notification reaches `prompt.submit`: records how it ended. Other tasks' notifications are left out. */
export async function onAgentFinished($: EngineInterface, text: string): Promise<void> {
  const id = tagOf(text, 'task-id')
  const status = tagOf(text, 'status')
  if (id === undefined || status === undefined) {
    return
  }
  const named = /<summary>\s*Agent "([\s\S]*)" [^"<]*<\/summary>/.exec(text)?.[1]
  const run = (await readRuns($)).find(item => item.id === id)
  const description = named ?? run?.description
  if (description === undefined) {
    return
  }
  const took = /<duration_ms>\s*(\d+)\s*<\/duration_ms>/.exec(text)?.[1]
  const finished: FinishedAgent = { status, ...(took === undefined ? {} : { durationMs: Number(took) }), description: description.slice(0, 120) }
  await update($, memberOf(finishedAgents, { requestId: id }), list => [...list, finished], { lasts: 'transcript' })
}

/** The notification a hand-back row merges with: its key maps to exactly one agent, and that agent's n-th notification is recorded. */
export async function finishedFor($: EngineInterface, key: string): Promise<FinishedAgent | undefined> {
  const agents = await read($, memberOf(handBackAgents, { requestId: key }))
  const agentId = agents[0]
  if (agents.length !== 1 || agentId === undefined) {
    return undefined
  }
  const keys = await read($, memberOf(handBackKeys, { requestId: agentId }))
  const finished = await read($, memberOf(finishedAgents, { requestId: agentId }))
  return finished[keys.indexOf(key)]
}

/**
 * True when this notification row is the one a hand-back row merged: every recorded notification of the agent that
 * looks like it (status and duration) has a hand-back that merges with it. Reads subscribe the row, so it
 * redraws when the other side lands.
 */
export async function isMerged($: EngineInterface, task: { id?: string; status?: string; durationMs?: number } | undefined): Promise<boolean> {
  if (task?.id === undefined) {
    return false
  }
  const finished = await read($, memberOf(finishedAgents, { requestId: task.id }))
  const keys = await read($, memberOf(handBackKeys, { requestId: task.id }))
  const same = finished.flatMap((item, i) => (item.status === task.status && item.durationMs === task.durationMs ? [i] : []))
  if (same.length === 0) {
    return false
  }
  for (const i of same) {
    const key = keys[i]
    const agents = key === undefined ? [] : await read($, memberOf(handBackAgents, { requestId: key }))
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
      const state = agents.length > 1 ? 'ambiguous' : (await finishedFor($, key)) === undefined ? 'no notification yet' : 'merged'
      return `  hand-back ${key} agents=${agents.join(',')} ${state}`
    }),
  )
  return ['hand-backs:', ...(lines.length === 0 ? ['  none yet'] : lines)]
}
