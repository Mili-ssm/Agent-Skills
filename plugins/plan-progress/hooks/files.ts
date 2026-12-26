// Reads of the plans and of the files a spawn or a tool call names, and the only writer of the `folder` state.
// A file that cannot be read counts as absent.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Plan } from '../types'
import { briefPaths, MAX_LATE_PLANS, pathsOf, sourcesOf, taskOf } from './assign'
import type { Spawn } from './assign'
import { absolutePath, localPath } from './edits'
import { isFinished, isSamePlan, parsePlan } from './plan'

/** Plan paths tried for one spawn, so a prompt that lists many stays a few reads. */
const MAX_TRIED = 6

export async function readText($: EngineInterface, path: string): Promise<string | undefined> {
  // A function declaration around an `async` try: a missing file and a denied read both count as absent.
  try {
    return await $.fs.read(path)
  } catch {
    return undefined
  }
}

const folder = atom({ plugin: 'plan-progress', key: 'folder' } as const, null)

/** The folder of the conversation whose hook runs, an agent's own worktree included, or '' when the engine does not say. */
export async function callFolder($: EngineInterface): Promise<string> {
  try {
    return await $.session.cwd()
  } catch {
    return ''
  }
}

/** Keeps the session's folder. Only for `session.start` and hooks of the main conversation. */
export async function noteFolder($: EngineInterface): Promise<void> {
  const now = await callFolder($)
  if (now !== '' && now !== (await read($, folder))) await update($, folder, () => now)
}

/** The session's own folder, whichever conversation's hook runs. */
export async function planFolder($: EngineInterface): Promise<string> {
  return (await read($, folder)) ?? (await callFolder($))
}

/** The text of a plan, a relative path being read in the session's folder. */
export async function readPlanText($: EngineInterface, path: string): Promise<string | undefined> {
  return readText($, absolutePath(await planFolder($), path))
}

/**
 * The first `limit` unfinished plans among the named paths, one per file name. With none, the first finished one that
 * `isWanted` accepts, when it is given.
 */
async function readPlans(
  $: EngineInterface,
  named: readonly string[],
  brief: string | undefined,
  limit: number,
  isWanted?: (plan: Plan) => boolean,
): Promise<Plan[]> {
  const cwd = await callFolder($)
  const plans: Plan[] = []
  let finished: Plan | undefined
  let tried = 0
  for (const name of named) {
    if (plans.length >= limit || tried >= MAX_TRIED) break
    if (plans.some(plan => isSamePlan(plan.path, name))) continue
    tried += 1
    for (const path of pathsOf(name, brief)) {
      const text = await readText($, path)
      if (text === undefined) continue
      const plan = parsePlan(localPath(cwd, path), text)
      if (plan.total > 0 && !isFinished(plan)) plans.push(plan)
      else if (plan.total > 0 && isWanted?.(plan) === true) finished ??= plan
      break
    }
  }
  return plans.length === 0 && finished !== undefined ? [finished] : plans
}

/** The spawn's brief: the first of its candidates that can be read, else the first one with no text. */
async function readBrief($: EngineInterface, prompt: string): Promise<{ path: string | undefined; text: string }> {
  const paths = briefPaths(prompt)
  for (const path of paths) {
    const text = await readText($, path)
    if (text !== undefined) return { path, text }
  }
  return { path: paths[0], text: '' }
}

/**
 * Reads what a spawn names: its brief, then its own plan, or, without one, the candidates (the first plans named
 * late in the prompt and the one shown). A finished plan counts only when it holds the task the spawn names: its own plan,
 * or the one shown when there is no other.
 */
export async function readAssignment($: EngineInterface, spawn: Spawn, shown: Plan | null) {
  const { path: brief, text } = await readBrief($, spawn.prompt)
  const sources = sourcesOf(spawn, text)
  const holdsTask = (plan: Plan): boolean => taskOf(plan, sources) !== undefined
  const [own] = await readPlans($, sources.own, brief, 1, holdsTask)
  if (own !== undefined) return { sources, own, plans: [own] }
  const late = await readPlans($, sources.late, brief, MAX_LATE_PLANS)
  if (shown === null || late.some(plan => isSamePlan(plan.path, shown.path))) return { sources, own, plans: late }
  const isCandidate = !isFinished(shown) || (late.length === 0 && holdsTask(shown))
  return { sources, own, plans: isCandidate ? [...late, shown] : late }
}
