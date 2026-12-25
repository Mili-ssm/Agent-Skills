// The only writer of the `focus` state: the plan last worked on and the edited copies.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Focus } from '../types'
import { isSamePlan } from './plan'

const focus = atom({ plugin: 'plan-progress', key: 'focus' } as const, { path: null, edited: [] }, { shape: 'focus-1' })

/** Edited copies remembered, the latest of each plan. */
const MAX_EDITED = 20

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
    path,
    edited: [...now.edited.filter(other => !isSamePlan(other, path)), path].slice(-MAX_EDITED),
  }))
}
