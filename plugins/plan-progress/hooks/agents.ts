// The life cycle of the links between running agents and a plan's tasks: the only writer of the `links` state.
// Every function logs its own failure and returns: a link is a detail of the card, never worth a tool call or a spawn.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { AgentLink, Plan, PlanTask } from '../types'
import { taskOf } from './assign'
import type { Spawn } from './assign'
import { readAssignment } from './files'
import { focusLinked } from './focus'
import { linkRequest, readChoice } from './links'
import { isSamePlan } from './plan'

const links = atom({ plugin: 'plan-progress', key: 'links' } as const, [], { shape: 'links-4' })

const MAX_LINKS = 50
/** How long an ended agent keeps its `✓` branch, in ms. */
const FADE_MS = 60_000
// An agent that handed back is listed as `waiting` too, so its hand-back also ends the link (see tool-fold).
const BUSY: readonly string[] = ['pending', 'running', 'waiting']

// When each agent last showed it was alive: an end judged on an older `agent.list` answer leaves it alone.
let moment = 0
const seenAt = new Map<string, number>()

const see = (agentId: string): void => {
  seenAt.set(agentId, ++moment)
}

// A function declaration: the engine follows `$` past an import only into one.
function log($: EngineInterface, error: unknown): void {
  $.ui.log(`plan-progress: ${String(error)}`, { to: 'debug' })
}

/** The stored links. Read through here: the engine reads an atom only in the file that declares it. */
export async function readLinks($: EngineInterface): Promise<AgentLink[]> {
  return read($, links)
}

/** At most `MAX_LINKS`, the oldest ended ones out first: a running agent keeps its line. */
function capped(all: readonly AgentLink[]): AgentLink[] {
  let excess = all.length - MAX_LINKS
  // `excess` counts down as ended links are left out; live ones never take a turn.
  return all.filter(link => link.isLive || excess-- <= 0).slice(-MAX_LINKS)
}

/** The link of an agent at work again: nothing is left of its end. */
function revived({ endedAt: _ended, isFaded: _faded, ...link }: AgentLink): AgentLink {
  return { ...link, isLive: true }
}

/** Turns the agent's ended link on again; writes only when it is off. True when it did. */
async function relight($: EngineInterface, agentId: string): Promise<boolean> {
  const link = (await read($, links)).find(item => item.agentId === agentId)
  if (link === undefined || link.isLive) return false
  await update($, links, all => all.map(item => (item.agentId === agentId ? revived(item) : item)))
  return true
}

/** Turns off the links that `isOver` names, unless their agent showed life after `since`. True when it did. */
async function end($: EngineInterface, isOver: (agentId: string) => boolean, since: number): Promise<boolean> {
  const isEnding = (link: AgentLink): boolean => link.isLive && isOver(link.agentId) && (seenAt.get(link.agentId) ?? 0) <= since
  if (!(await read($, links)).some(isEnding)) return false
  const endedAt = await $.clock.now()
  await update($, links, all => all.map(link => (isEnding(link) ? { ...link, isLive: false, endedAt } : link)))
  return true
}

/**
 * Writes a link's assignment, when `isDue` still holds for the stored link, and makes it the latest one, unless it only
 * adds detail to the same spawn's plan: Haiku's answers come in any order and would shuffle the card.
 */
async function assign(
  $: EngineInterface,
  agentId: string,
  isDue: (link: AgentLink) => boolean,
  change: Partial<AgentLink>,
): Promise<boolean> {
  let isWritten = false
  let isDetail = false
  // The updater may run again on a version miss: it only assigns, so the last run wins.
  await update($, links, all => {
    const link = all.find(item => item.agentId === agentId)
    isWritten = link !== undefined && isDue(link)
    if (link === undefined || !isWritten) return all
    isDetail = change.at === undefined && isSamePlan(link.path, change.path)
    if (isDetail) return all.map(item => (item === link ? { ...link, ...change } : item))
    return [...all.filter(item => item !== link), { ...link, ...change }]
  })
  if (isWritten && !isDetail && change.path !== undefined) await focusLinked($, change.path)
  return isWritten
}

/** Asks Haiku which part of the plans the agent does and writes it into that link. */
async function choose(
  $: EngineInterface,
  plans: readonly Plan[],
  agentId: string,
  at: number,
  work: string,
  named: PlanTask | undefined,
  onChange: () => unknown,
): Promise<void> {
  const { prompt, choices, owners } = linkRequest(plans, work, named)
  const reply = await $.model.complete({ model: 'haiku', prompt, maxTokens: 40, timeoutMs: 15000 })
  const choice = reply.isAnswered ? readChoice(reply.text, choices) : undefined
  if (choice === undefined) return
  const plan = owners[choices.indexOf(choice)]
  if (plan === undefined) return
  // A later spawn may have moved the agent: this answer is for the assignment it had when asked.
  if (await assign($, agentId, link => link.at === at, { ...choice, path: plan.path, title: plan.title })) {
    void onChange()
  }
}

/** Reads what the spawn was given and writes it into the agent's link. Never throws. */
async function identify(
  $: EngineInterface,
  shown: Plan | null,
  agentId: string,
  at: number,
  isNew: boolean,
  spawn: Spawn,
  onChange: () => unknown,
): Promise<void> {
  try {
    const { sources, own, plans } = await readAssignment($, spawn, shown)
    const [only, ...more] = plans
    const named = only !== undefined && more.length === 0 ? taskOf(only, sources) : undefined
    const isOlder = (link: AgentLink): boolean => (link.at ?? 0) < at
    const known = (await read($, links)).find(link => link.agentId === agentId)
    if (known === undefined || !isOlder(known)) return
    // A known agent spawned again keeps its assignment unless it now names a plan or a task, and another one.
    if (!isNew) {
      if (own === undefined && named === undefined) return
      const isSame = isSamePlan(known.path, only?.path) && (named === undefined || known.task === named.title)
      if (isSame) return
    }
    // Nothing to match it against: the agent stays unidentified.
    if (only === undefined) return
    // The plan is certain when the spawn names it or one of its tasks; else it waits for Haiku.
    const isCertain = own !== undefined || named !== undefined
    const change: Partial<AgentLink> = {
      at,
      path: isCertain ? only.path : undefined,
      title: isCertain ? only.title : undefined,
      task: named?.title,
      step: undefined,
    }
    if (!(await assign($, agentId, isOlder, change))) return
    void onChange()
    // A named task without unticked steps leaves nothing to choose.
    if (named === undefined || named.steps.some(step => !step.isDone)) {
      await choose($, plans, agentId, at, sources.sent, named, onChange)
    }
  } catch (error) {
    log($, error)
  }
}

/**
 * Links a spawned agent: at once as unidentified, then, without holding the spawn, to what its texts name or Haiku
 * picks. `shown` is the plan on the card; `onChange` runs after each later write.
 */
export async function linkAgent(
  $: EngineInterface,
  shown: Plan | null,
  agentId: string,
  spawn: Spawn,
  onChange: () => unknown,
): Promise<void> {
  try {
    see(agentId)
    const at = moment
    const isNew = !(await read($, links)).some(link => link.agentId === agentId)
    const told: Partial<AgentLink> = { work: spawn.description }
    if (spawn.subagentType !== undefined) told.kind = spawn.subagentType
    if (isNew) await update($, links, all => capped([...all, { agentId, isLive: true, ...told }]))
    else await update($, links, all => all.map(link => (link.agentId === agentId ? { ...revived(link), ...told } : link)))
    void identify($, shown, agentId, at, isNew, spawn, onChange)
  } catch (error) {
    log($, error)
  }
}

/** The agent began a tool call: it is at work again. True when that brought its line back. */
export async function resumeAgent($: EngineInterface, agentId: string): Promise<boolean> {
  try {
    see(agentId)
    return await relight($, agentId)
  } catch (error) {
    log($, error)
    return false
  }
}

/** The agent handed its report back: its work is over. */
export async function endHandedBack($: EngineInterface, agentId: string): Promise<boolean> {
  try {
    return await end($, id => id === agentId, moment)
  } catch (error) {
    log($, error)
    return false
  }
}

/** The agent's turn ended: so did its work, unless it waits on background work of its own. */
export async function endAtTurn($: EngineInterface, agentId: string): Promise<boolean> {
  try {
    if (!(await read($, links)).some(link => link.agentId === agentId && link.isLive)) return false
    const since = moment
    const agents = await $.agent.list()
    if (agents.some(agent => agent.id === agentId && agent.status === 'waiting')) return false
    return await end($, id => id === agentId, since)
  } catch (error) {
    log($, error)
    return false
  }
}

/** Takes the `✓` of agents that ended a while ago off the card. Answers in how many ms the next one is due, if any. */
export async function fadeEnded($: EngineInterface): Promise<number | undefined> {
  try {
    const isShown = (link: AgentLink): boolean => !link.isLive && link.isFaded !== true
    if (!(await read($, links)).some(isShown)) return undefined
    const now = await $.clock.now()
    const left = (link: AgentLink): number => (link.endedAt ?? 0) + FADE_MS - now
    const isDue = (link: AgentLink): boolean => isShown(link) && left(link) <= 0
    if ((await read($, links)).some(isDue)) {
      await update($, links, all => all.map(link => (isDue(link) ? { ...link, isFaded: true } : link)))
    }
    const waits = (await read($, links)).filter(isShown).map(left)
    return waits.length === 0 ? undefined : Math.max(1, Math.min(...waits))
  } catch (error) {
    log($, error)
    return undefined
  }
}

/** Turns off the links of agents the engine no longer has at work: an end that no event told of. */
export async function pruneLinks($: EngineInterface): Promise<void> {
  try {
    if (!(await read($, links)).some(link => link.isLive)) return
    const since = moment
    const agents = await $.agent.list()
    const busy = new Set(agents.filter(agent => BUSY.includes(agent.status)).map(agent => agent.id))
    await end($, id => !busy.has(id), since)
  } catch (error) {
    log($, error)
  }
}
