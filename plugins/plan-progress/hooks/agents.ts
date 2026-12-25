// The life cycle of the links between running agents and a plan's tasks: the only writer of the `links` state.
// Every function logs its own failure and returns: a link is a detail of the card, never worth a tool call or a spawn.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { AgentLink, Plan, PlanTask } from '../types'
import { isOtherPlan, linkRequest, namedTask, readChoice } from './links'
import { isFinished, isTaskDone } from './plan'

const links = atom({ plugin: 'plan-progress', key: 'links' } as const, [], { shape: 'links-1' })

const MAX_LINKS = 50
/** Characters of a spawn's prompt that are read and sent. */
const PROMPT_CHARS = 300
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

async function drop($: EngineInterface, agentId: string): Promise<void> {
  await update($, links, all => all.filter(link => link.agentId !== agentId))
}

/** At most `MAX_LINKS`, the oldest ended ones out first: a running agent keeps its line. */
function capped(all: readonly AgentLink[]): AgentLink[] {
  let excess = all.length - MAX_LINKS
  // `excess` counts down as ended links are left out; live ones never take a turn.
  return all.filter(link => link.isLive || excess-- <= 0).slice(-MAX_LINKS)
}

/** Turns the agent's ended link on again; writes only when it is off. */
async function relight($: EngineInterface, agentId: string): Promise<void> {
  const link = (await read($, links)).find(item => item.agentId === agentId)
  if (link === undefined || link.isLive) return
  await update($, links, all => all.map(item => (item.agentId === agentId ? { ...item, isLive: true } : item)))
}

/** Turns off the links that `isOver` names, unless their agent showed life after `since`. */
async function end($: EngineInterface, isOver: (agentId: string) => boolean, since: number): Promise<void> {
  const isEnding = (link: AgentLink): boolean => link.isLive && isOver(link.agentId) && (seenAt.get(link.agentId) ?? 0) <= since
  if ((await read($, links)).some(isEnding)) {
    await update($, links, all => all.map(link => (isEnding(link) ? { ...link, isLive: false } : link)))
  }
}

/** Asks Haiku which part of the plan the agent does and writes it into that link. */
async function choose(
  $: EngineInterface,
  plan: Plan,
  agentId: string,
  work: string,
  named: PlanTask | undefined,
  onChange: () => unknown,
): Promise<void> {
  try {
    const { prompt, choices } = linkRequest(plan, work, named)
    const reply = await $.model.complete({ model: 'haiku', prompt, maxTokens: 40, timeoutMs: 15000 })
    const choice = reply.isAnswered ? readChoice(reply.text, choices) : undefined
    if (choice === undefined) return
    // A later spawn may have moved the agent: this answer is for the task it had when asked.
    await update($, links, all => all.map(link =>
      link.agentId === agentId && link.path === plan.path && link.task === named?.title ? { ...link, ...choice } : link))
    void onChange()
  } catch (error) {
    log($, error)
  }
}

/**
 * Links a spawned agent to the plan: at once to the task its assignment names, then to what Haiku picks.
 * A known agent spawned again keeps its link unless it now names another task. `onChange` runs after each write.
 */
export async function linkAgent(
  $: EngineInterface,
  plan: Plan | null,
  agentId: string,
  spawn: { description: string; prompt: string },
  onChange: () => unknown,
): Promise<void> {
  try {
    see(agentId)
    if (plan === null || isFinished(plan)) return await relight($, agentId)
    const work = `${spawn.description}\n${spawn.prompt.slice(0, PROMPT_CHARS)}`
    if (isOtherPlan(plan, work)) return await drop($, agentId)
    const named = namedTask(plan, work)
    const known = (await read($, links)).find(link => link.agentId === agentId)
    if (known !== undefined && (named === undefined || (known.path === plan.path && known.task === named.title))) {
      return await relight($, agentId)
    }
    if (named !== undefined && isTaskDone(named)) return await drop($, agentId)
    const link: AgentLink = { agentId, path: plan.path, isLive: true, ...(named === undefined ? {} : { task: named.title }) }
    await update($, links, all => capped([...all.filter(item => item.agentId !== agentId), link]))
    void onChange()
    // A named task without unticked steps leaves nothing to choose.
    if (named === undefined || named.steps.some(step => !step.isDone)) {
      void choose($, plan, agentId, work, named, onChange)
    }
  } catch (error) {
    log($, error)
  }
}

/** The agent began a tool call: it is at work again. */
export async function resumeAgent($: EngineInterface, agentId: string): Promise<void> {
  try {
    see(agentId)
    await relight($, agentId)
  } catch (error) {
    log($, error)
  }
}

/** The agent handed its report back: its work is over. */
export async function endHandedBack($: EngineInterface, agentId: string): Promise<void> {
  try {
    await end($, id => id === agentId, moment)
  } catch (error) {
    log($, error)
  }
}

/** The agent's turn ended: so did its work, unless it waits on background work of its own. */
export async function endAtTurn($: EngineInterface, agentId: string): Promise<void> {
  try {
    if (!(await read($, links)).some(link => link.agentId === agentId && link.isLive)) return
    const since = moment
    const agents = await $.agent.list()
    if (agents.some(agent => agent.id === agentId && agent.status === 'waiting')) return
    await end($, id => id === agentId, since)
  } catch (error) {
    log($, error)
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
