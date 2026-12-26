// The only writer of the `focus` state: the plan last worked on, the edited copies and those subagents changed.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Focus } from '../types'
import { isSamePlan, planName } from './plan'

const focus = atom({ plugin: 'plan-progress', key: 'focus' } as const, { path: null, edited: [], worked: [] }, { shape: 'focus-2' })

/** Edited copies remembered, the latest of each plan. */
const MAX_EDITED = 20
/** Copies changed by subagents remembered, the latest ones. */
const MAX_WORKED = 20

// When the copies of each plan were last forgotten, by file name: a call older than that marks none.
let moment = 0
const forgottenAt = new Map<string, number>()

/** Taken before a subagent's call runs, for `noteWorked`. */
export function forgetMark(): number {
  return moment
}

/** Read through here: the engine reads an atom only in the file that declares it. */
export async function readFocus($: EngineInterface): Promise<Focus> {
  return read($, focus)
}

/** A spawn was linked to the plan at `path`. Another copy of the plan in focus changes nothing. */
export async function focusLinked($: EngineInterface, path: string): Promise<void> {
  await update($, focus, now => (isSamePlan(now.path ?? undefined, path) ? now : { ...now, path }))
}

/** The main conversation changed the plan file at `path`. */
export async function focusEdited($: EngineInterface, path: string): Promise<void> {
  await update($, focus, now => ({
    ...now,
    path,
    edited: [...now.edited.filter(other => !isSamePlan(other, path)), path].slice(-MAX_EDITED),
  }))
}

/** A subagent changed the plan file at `path`, in a call that began at `since`. */
export async function noteWorked($: EngineInterface, path: string, since: number): Promise<void> {
  await update($, focus, now =>
    (forgottenAt.get(planName(path)) ?? 0) > since
      ? now
      : { ...now, worked: [...now.worked.filter(other => other !== path), path].slice(-MAX_WORKED) },
  )
}

/** The main conversation unticked a box of the plan: the ticks of its copies no longer count. */
export async function forgetWorked($: EngineInterface, path: string): Promise<void> {
  forgottenAt.set(planName(path), ++moment)
  await update($, focus, now => ({ ...now, worked: now.worked.filter(other => !isSamePlan(other, path)) }))
}
