// Which plans the card shows, short of a pinned one and of the newest file, and where each is read from. Pure.
import type { AgentLink, Focus } from '../types'
import { isSamePlan, PLAN_DIRS, planName } from './plan'

/**
 * The paths to read the plan of the work from, first readable wins; none when the session has given no sign yet.
 * It is the focus, unless no live agent is on it and some are on other plans: then the plan with most of them, ties
 * to the latest link. The copy last edited goes first, and the session folder's copies stand in for a removed one.
 */
export function workPaths(focus: Focus, links: readonly AgentLink[]): string[] {
  if (focus.path === null) return []
  let path = focus.path
  const live = links.flatMap(link => (link.isLive && link.path !== undefined ? [link.path] : []))
  if (live.length > 0 && !live.some(other => isSamePlan(other, path))) {
    const agents = (candidate: string): number => live.filter(other => isSamePlan(other, candidate)).length
    // `>=`: a later link wins a tie.
    path = live.reduce((best, candidate) => (agents(candidate) >= agents(best) ? candidate : best))
  }
  return copyPaths(focus, path)
}

/** The paths to read one plan from, first readable wins: the edited copy, else `path`, then the session folder's. */
export function copyPaths(focus: Focus, path: string): string[] {
  const edited = focus.edited.find(other => isSamePlan(other, path))
  return [...new Set([edited ?? path, ...PLAN_DIRS.map(dir => `${dir}/${planName(path)}`)])]
}

/** One path per plan with a running agent, other than the one at `shown`, the latest link first. */
export function otherPaths(shown: string, links: readonly AgentLink[]): string[] {
  const paths = new Map<string, string>()
  for (const { isLive, path } of [...links].reverse()) {
    if (!isLive || path === undefined || isSamePlan(path, shown)) continue
    if (!paths.has(planName(path))) paths.set(planName(path), path)
  }
  return [...paths.values()]
}
