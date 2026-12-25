import { expect, test } from 'claude-code/testing'

import type { AgentLink, Plan } from '../types'
import { currentTasks, lastTickedTask, leftOpen, shortTitle, taskId } from '../hooks/active'
import type { TickedTask } from '../hooks/active'
import { parsePlan } from '../hooks/plan'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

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

const open = (plan: Plan, links: AgentLink[] = [], ticked: TickedTask | null = null) =>
  leftOpen(plan, currentTasks(plan, links, ticked)).map(task => task.title)

test('taskId and shortTitle read the task number off a heading', () => {
  const cases: [string, string | undefined, string][] = [
    ['Task 6a: Tents for everybody', '6a', '6a Tents for everybody'],
    ['Phase 2 — Move the route', '2', '2 Move the route'],
    ['Migrate the login', undefined, 'Migrate the login'],
  ]
  for (const [title, id, short] of cases) expect([taskId(title), shortTitle(title)], title).toEqual([id, short])
})

test('currentTasks and leftOpen follow live links, then the ticked boxes', () => {
  const none = ['Task 6a > Task 6a s2']
  const cases: [string, AgentLink[], TickedTask | null, string[], string[]][] = [
    ['no links', [], null, none, ['Task 3a', 'Task 4']],
    ['last ticked', [], { path: PATH, task: 'Task 3a', occurrence: 0 }, ['Task 3a > Task 3a s2'], ['Task 4', 'Task 6a']],
    ['last ticked, other path', [], { path: 'other.md', task: 'Task 3a', occurrence: 0 }, none, ['Task 3a', 'Task 4']],
    ['last ticked but finished', [], { path: PATH, task: 'Task 1', occurrence: 0 }, none, ['Task 3a', 'Task 4']],
    ['two links, plan order', [link('Task 6c'), link('Task 6a', 'Task 6a s3')], null, ['Task 6a > Task 6a s3', 'Task 6c > Task 6c s1'], ['Task 3a', 'Task 4']],
    ['two agents on one task', [link('Task 6a', 'Task 6a s3'), link('Task 6a', 'Task 6a s2')], null, ['Task 6a > Task 6a s3'], ['Task 3a', 'Task 4']],
    ['ticked step', [link('Task 6a', 'Task 6a s1')], null, none, ['Task 3a', 'Task 4']],
    ['step gone', [link('Task 6a', 'Removed')], null, none, ['Task 3a', 'Task 4']],
    ['not live', [link('Task 6c', undefined, { isLive: false })], null, none, ['Task 3a', 'Task 4']],
    ['other path', [link('Task 6c', undefined, { path: 'other.md' })], null, none, ['Task 3a', 'Task 4']],
    ['unknown title', [link('Task 9')], null, none, ['Task 3a', 'Task 4']],
    ['finished task', [link('Task 1')], null, none, ['Task 3a', 'Task 4']],
    ['no task', [link()], null, none, ['Task 3a', 'Task 4']],
  ]
  for (const [name, links, ticked, active, left] of cases) {
    expect(shown(CAMP, links, ticked), name).toEqual(active)
    expect(open(CAMP, links, ticked), name).toEqual(left)
  }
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

test('the card names the last started task, not an earlier one left open', async ($, on) => {
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: '# Camp\n### Task 3a: Fish\n- [x] a\n- [ ] b\n### Task 6a: Tents\n- [x] c\n- [ ] d\n' }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', () => ({ value: { isAnswered: false, text: '' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(resolve => setTimeout(resolve, 0))
  const card = await $.ui.mount({
    plugin: 'plan-progress',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 80, scroll: { offset: 0, bodyRows: 4 }, view: {} },
    surface: 'terminal',
  })
  expect((await card.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ Task 6a: Tents · 1/2')
  await card.unmount()
})
