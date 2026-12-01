import type { EngineInterface } from 'claude-code'
import type { WaitSample } from '../types'
import { logReestimate, similarity } from './estimates'
import { askPlan } from './plan'
import type { ParsedStep } from './plan'
import { readRuns } from './runs'

// Siblings (an issue-review batch, parallel researchers) are spawned together with near-identical briefs; each
// asking Haiku for its own plan gave different steps (4 vs 5, other titles and minutes), so their cards were not
// comparable and the calls were wasted. A run whose sibling already asked reuses that plan.
// Spawned this close, agents of one type belong to one batch (a later one is a new task that merely sounds alike).
export const SIBLING_WINDOW_MS = 60_000
// Brief similarity (`similarity` of the plan-ask text) from which two briefs count as the same task; the plan
// estimate threshold (`SIMILARITY_MIN`) is looser because it only picks durations, not the steps themselves.
export const SIBLING_SIMILARITY_MIN = 0.6
const PRUNE_AFTER_MS = 10 * SIBLING_WINDOW_MS
const MIN_STEP_MS = 60_000
// Largest estimate ratio between two siblings that still share a plan: Haiku sized the steps for the sibling's duration, and stretching them further gives steps that no longer describe the work.
export const SIBLING_ETA_RATIO_MAX = 2

type Entry = { type: string; startedAt: number; etaMs: number; text: string; steps: Promise<ParsedStep[] | undefined> }
// Plan requests by run id, in flight or answered: a sibling that starts later awaits or copies them. Module state: a reload drops them.
const plans = new Map<string, Entry>()

/** The steps with their minutes spread over `etaMs` in proportion, each at least a minute while the estimate allows; the sum is exactly `etaMs`. */
export function rescaleSteps(steps: readonly ParsedStep[], etaMs: number): ParsedStep[] {
  const total = steps.reduce((sum, step) => sum + step.minutes, 0)
  const floor = etaMs >= steps.length * MIN_STEP_MS ? MIN_STEP_MS : 0
  const spread = etaMs - steps.length * floor
  const ms = steps.map(step => floor + Math.round((step.minutes / total) * spread))
  // Rounding drift goes to the longest step.
  const drift = etaMs - ms.reduce((sum, value) => sum + value, 0)
  const longest = ms.indexOf(Math.max(...ms))
  ms[longest] = (ms[longest] ?? 0) + drift
  return steps.map((step, index) => ({ ...step, minutes: (ms[index] ?? 0) / 60_000 }))
}

/**
 * The plan steps for a run about to ask: a sibling's (same type, spawned within SIBLING_WINDOW_MS, brief similar enough),
 * awaited when its ask is still in flight and rescaled to this run's estimate; else its own Haiku ask. A failed
 * sibling ask means one ask of its own, as without sharing.
 */
export async function planStepsFor($: EngineInterface, id: string, etaMs: number, text: string, similar: readonly WaitSample[]): Promise<ParsedStep[] | undefined> {
  const run = (await readRuns($)).find(item => item.id === id)
  const now = await $.clock.now()
  if (run === undefined) {
    return askPlan($, { text, totalMs: etaMs, id, similar })
  }
  for (const [otherId, entry] of plans) {
    if (now - entry.startedAt > PRUNE_AFTER_MS) {
      plans.delete(otherId)
    }
  }
  let best: { id: string; entry: Entry; score: number } | undefined
  for (const [otherId, entry] of plans) {
    if (otherId === id || entry.type !== run.type || Math.abs(entry.startedAt - run.startedAt) > SIBLING_WINDOW_MS) {
      continue
    }
    const ratio = Math.max(etaMs, entry.etaMs) / Math.max(1, Math.min(etaMs, entry.etaMs))
    if (ratio > SIBLING_ETA_RATIO_MAX) {
      continue
    }
    const score = similarity(text, entry.text)
    if (score >= SIBLING_SIMILARITY_MIN && (best === undefined || score > best.score)) {
      best = { id: otherId, entry, score }
    }
  }
  // Registered before the first await below: a sibling asking in the same tick finds it.
  const register = (steps: Promise<ParsedStep[] | undefined>): Promise<ParsedStep[] | undefined> => {
    const entry: Entry = { type: run.type, startedAt: run.startedAt, etaMs, text, steps }
    plans.set(id, entry)
    // A failed ask is no plan to share: later siblings ask for themselves.
    void steps.then(result => (result === undefined && plans.get(id) === entry ? plans.delete(id) : undefined)).catch(() => plans.delete(id))
    return steps
  }
  if (best !== undefined) {
    const sibling = best
    const reused = sibling.entry.steps.catch(() => undefined).then(steps => {
      if (steps === undefined) {
        return undefined
      }
      logReestimate(`${id} plan reused from ${sibling.id}`)
      return rescaleSteps(steps, etaMs)
    })
    const shared = await register(reused)
    return shared ?? register(askPlan($, { text, totalMs: etaMs, id, similar }))
  }
  return register(askPlan($, { text, totalMs: etaMs, id, similar }))
}
