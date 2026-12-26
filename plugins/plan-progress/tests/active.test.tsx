import { expect, test } from 'claude-code/testing'

import type { AgentLink, Plan } from '../types'
import { currentTasks, isUnderWay, lastTickedTask, shortTitle, taskId } from '../hooks/active'
import type { TickedTask } from '../hooks/active'
import { parsePlan } from '../hooks/plan'

const PATH = 'docs/plans/camp.md'

/** A headed plan from `[title, ticks]` pairs: `x` is a ticked step, `-` an unticked one; step n of task T is `T sn`. */
function headed(...tasks: [string, string][]): Plan {
  const body = tasks.map(([title, ticks]) =>
    `### ${title}\n${[...ticks].map((tick, index) => `- [${tick === 'x' ? 'x' : ' '}] ${title} s${index + 1}`).join('\n')}\n`)
  return parsePlan(PATH, `# Camp\n${body.join('')}`)
}

const CAMP = headed(['Task 1', 'xx'], ['Task 3a', 'x-'], ['Task 3', 'x'], ['Task 4', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--'])

const link = (task?: string, step?: string, rest: Partial<AgentLink> = {}): AgentLink => ({
  agentId: 'a',
  path: PATH,
  isLive: true,
  ...(task === undefined ? {} : { task }),
  ...(step === undefined ? {} : { step }),
  ...rest,
})

const shown = (plan: Plan, links: AgentLink[] = [], ticked: TickedTask | null = null) =>
  currentTasks(plan, links, ticked).map(active => `${active.task.title} > ${active.step ?? '-'}`)

test('taskId and shortTitle read the task number off a heading', () => {
  const cases: [string, string | undefined, string][] = [
    ['Task 6a: Tents for everybody', '6a', '6a Tents for everybody'],
    ['Phase 2 — Move the route', '2', '2 Move the route'],
    ['Stage 2: Move', '2', '2 Move'],
    ['Task 1.2: X', '1.2', '1.2 X'],
    ['Task 12e1: X', '12e1', '12e1 X'],
    ['Migrate the login', undefined, 'Migrate the login'],
  ]
  for (const [title, id, short] of cases) expect([taskId(title), shortTitle(title)], title).toEqual([id, short])
})

test('currentTasks follows live links, then the ticked boxes', () => {
  const none = ['Task 6a > Task 6a s2']
  const cases: [string, AgentLink[], TickedTask | null, string[]][] = [
    ['no links', [], null, none],
    ['last ticked', [], { path: PATH, task: 'Task 3a', occurrence: 0 }, ['Task 3a > Task 3a s2']],
    ['last ticked, other path', [], { path: 'other.md', task: 'Task 3a', occurrence: 0 }, none],
    ['last ticked but finished', [], { path: PATH, task: 'Task 1', occurrence: 0 }, none],
    ['two links, plan order', [link('Task 6c'), link('Task 6a', 'Task 6a s3')], null, ['Task 6a > Task 6a s3', 'Task 6c > Task 6c s1']],
    ['two agents on one task', [link('Task 6a', 'Task 6a s3'), link('Task 6a', 'Task 6a s2')], null, ['Task 6a > Task 6a s3']],
    ['ticked step', [link('Task 6a', 'Task 6a s1')], null, none],
    ['step gone', [link('Task 6a', 'Removed')], null, none],
    ['not live', [link('Task 6c', undefined, { isLive: false })], null, none],
    ['other path', [link('Task 6c', undefined, { path: 'other.md' })], null, none],
    ['unknown title', [link('Task 9')], null, none],
    ['finished task', [link('Task 1')], null, ['Task 1 > -']],
    ['no task', [link()], null, none],
  ]
  for (const [name, links, ticked, active] of cases) {
    expect(shown(CAMP, links, ticked), name).toEqual(active)
  }
})

test('currentTasks counts the live agents on each task, 0 for the fallback one', () => {
  const links = [link('Task 6a'), link('Task 6c'), link('Task 6a'), link('Task 6c', undefined, { isLive: false })]
  expect(currentTasks(CAMP, links, null).map(active => active.agents)).toEqual([2, 1])
  expect(currentTasks(CAMP, [], null).map(active => active.agents)).toEqual([0])
})

test('currentTasks keeps a live agent on a finished task, its crew live first and then the ended ones latest first', () => {
  const ended = (work: string) => link('Task 1', undefined, { isLive: false, work })
  const live = (work: string) => link('Task 1', undefined, { work, kind: 'implementer' })
  const [only, ...more] = currentTasks(CAMP, [live('a')], null)
  expect([only?.task.title, only?.agents, only?.step, more.length]).toEqual(['Task 1', 1, undefined, 0])
  const [mixed] = currentTasks(CAMP, [ended('old'), live('first'), ended('new'), live('second')], null)
  expect(mixed?.agents).toBe(2)
  expect(mixed?.crew.map(member => `${member.work} ${member.isLive}`)).toEqual(['first true', 'second true', 'new false', 'old false'])
  expect(mixed?.crew[0]?.kind).toBe('implementer')
  expect(shown(CAMP, [ended('x')])).toEqual(['Task 6a > Task 6a s2'])
})

test('currentTasks without links: nothing started, after the last finished, all finished', () => {
  expect(shown(headed(['A', '-'], ['B', '-']))).toEqual(['A > A s1'])
  expect(shown(headed(['1', 'x'], ['2', '-'], ['3', '-']))).toEqual(['2 > 2 s1'])
  expect(shown(headed(['1', '-'], ['2', 'x'], ['3', '-']))).toEqual(['3 > 3 s1'])
  expect(shown(headed(['1', '-'], ['2', 'x']))).toEqual(['1 > 1 s1'])
  expect(shown(headed(['1', 'x'], ['2', 'x']))).toEqual([])
  expect(shown(parsePlan(PATH, '- [ ] solo\n'))).toEqual(['solo > -'])
})

test('repeated titles: a link never points at a finished one, and follows its step', () => {
  const text = (first: string) => parsePlan(PATH, `### Tests\n- [${first}] unit\n### Other\n- [ ] x\n### Tests\n- [ ] browser\n`)
  const finished = currentTasks(text('x'), [link('Tests')], null)
  expect(finished.map(active => active.step)).toEqual(['browser'])
  expect(shown(text(' '), [link('Tests', 'browser')])).toEqual(['Tests > browser'])
  expect(shown(text(' '), [link('Tests')])).toEqual(['Tests > unit'])
  expect(shown(text(' '), [], { path: PATH, task: 'Tests', occurrence: 1 })).toEqual(['Tests > browser'])
})

test('lastTickedTask names the later task that gained ticks, by title and occurrence', () => {
  const before = headed(['Tests', '--'], ['B', '--'], ['Tests', '--'])
  expect(lastTickedTask(before, headed(['Tests', 'x-'], ['B', 'x-'], ['Tests', '--']))).toEqual({ path: PATH, task: 'B', occurrence: 0 })
  expect(lastTickedTask(before, headed(['Tests', '--'], ['B', '--'], ['Tests', 'x-']))).toEqual({ path: PATH, task: 'Tests', occurrence: 1 })
  expect(lastTickedTask(before, before)).toBeUndefined()
  expect(lastTickedTask(null, before)).toBeUndefined()
  expect(lastTickedTask(before, null)).toBeUndefined()
  expect(lastTickedTask({ ...before, path: 'other.md' }, headed(['Tests', 'x-'], ['B', '--'], ['Tests', '--']))).toBeUndefined()
})

test('isUnderWay: live agents, or the main conversation at work after ticking a box of this plan', () => {
  const ticked: TickedTask = { path: PATH, task: 'Task 1', occurrence: 0 }
  const linked = currentTasks(CAMP, [link('Task 6c')], null)
  const fallback = currentTasks(CAMP, [], ticked)
  expect(isUnderWay(CAMP, linked, null, false)).toBe(true)
  expect(isUnderWay(CAMP, linked, null, true)).toBe(true)
  // The ticked task may be finished by now: the box still shows work on this plan.
  expect(isUnderWay(CAMP, fallback, ticked, true)).toBe(true)
  expect(isUnderWay(CAMP, fallback, ticked, false)).toBe(false)
  expect(isUnderWay(CAMP, fallback, { ...ticked, path: 'other.md' }, true)).toBe(false)
  expect(isUnderWay(CAMP, fallback, null, true)).toBe(false)
  expect(isUnderWay(CAMP, [], ticked, true)).toBe(false)
})
