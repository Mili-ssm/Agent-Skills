import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { linkRequest, namedTask, readChoice } from '../hooks/links'
import { parsePlan } from '../hooks/plan'
import { joinCounts } from './helpers/counts'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

const PATH = 'docs/plans/a.md'

/** Markdown of a headed plan from `[title, ticks]` pairs: `x` is a ticked step, `-` an unticked one. */
function markdown(...tasks: [string, string][]): string {
  const body = tasks.map(([title, ticks]) =>
    `### ${title}\n${[...ticks].map((tick, index) => `- [${tick === 'x' ? 'x' : ' '}] ${title} s${index + 1}`).join('\n')}\n`)
  return `# Camp\n${body.join('')}`
}

const TASKS: [string, string][] = [['Task 1', 'xx'], ['Task 3a', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--']]
const PLAN = parsePlan(PATH, markdown(...TASKS))

test('namedTask finds the one task whose id the text names', () => {
  for (const text of ['Read /x/task-6a/brief.md', 'task-6a-mends', 'TASK 6A', 'task_6a_notes', 'Task 6a, then task-6a again']) {
    expect(namedTask(PLAN, text)?.title, text).toBe('Task 6a')
  }
  for (const text of ['task-6h', 'Task 3a and Task 6a', 'a task: 6 files', 'subtask 6a', 'nothing']) {
    expect(namedTask(PLAN, text), text).toBeUndefined()
  }
})

test('linkRequest numbers the unfinished tasks and unticked steps as one list', () => {
  const { prompt, choices } = linkRequest(PLAN, 'do the tents')
  expect(choices).toEqual([
    { task: 'Task 3a' }, { task: 'Task 3a', step: 'Task 3a s2' },
    { task: 'Task 6a' }, { task: 'Task 6a', step: 'Task 6a s2' }, { task: 'Task 6a', step: 'Task 6a s3' },
    { task: 'Task 6c' }, { task: 'Task 6c', step: 'Task 6c s1' }, { task: 'Task 6c', step: 'Task 6c s2' },
  ])
  expect(prompt).toContain('1. Task 3a\n  2. Task 3a s2\n3. Task 6a\n  4. Task 6a s2\n')
  expect(prompt).toContain('<assignment>\ndo the tents\n</assignment>')
  expect(prompt).not.toContain('Task 1')
  expect(prompt).not.toContain('Task 6a s1')
  const only = linkRequest(PLAN, 'w', namedTask(PLAN, 'task 6c'))
  expect(only.choices.map(choice => choice.task)).toEqual(['Task 6c', 'Task 6c', 'Task 6c'])
  expect(only.prompt).not.toContain('Task 3a')
})

test('linkRequest stays bounded on a large plan', () => {
  const long = 'x'.repeat(400)
  const big = parsePlan(PATH, Array.from({ length: 60 }, (_, task) =>
    `### Task ${task + 1}: ${long}\n${Array.from({ length: 30 }, () => `- [ ] ${long}`).join('\n')}\n`).join(''))
  const { prompt, choices } = linkRequest(big, 'w')
  expect(choices.length).toBe(40 * 11)
  expect(Math.max(...prompt.split('\n').filter(line => /^\s*\d+\. /.test(line)).map(line => line.replace(/^\s*\d+\. /, '').length))).toBe(160)
})

test('readChoice accepts one bare number of the list', () => {
  const { choices } = linkRequest(PLAN, 'w')
  for (const reply of ['3', ' 3.', '**3**', '**3.**\n']) expect(readChoice(reply, choices), reply).toEqual({ task: 'Task 6a' })
  for (const reply of ['6a', '**6A**', 'Task 6a']) expect(readChoice(reply, choices), reply).toEqual({ task: 'Task 6a' })
  for (const reply of ['none', '', '0', '99', '9z', 'Task 3', 'I think 3', '3 or 4']) expect(readChoice(reply, choices), reply).toBeUndefined()
})

const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** A promise with its resolver, to answer a faked call when the test says. */
function gate<T>() {
  let open: (value: T) => void = () => undefined
  const wait = new Promise<T>(resolve => { open = resolve })
  return { wait, open }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

type Listed = { id: string; status: string }

/** The engine beneath the mod: one plan folder, agents, Haiku's link replies held until the test answers. */
async function camp(...[$, on]: Parameters<TestBody>) {
  const engine = {
    files: [{ name: 'a.md', mtimeMs: 1 }] as { name: string; mtimeMs: number }[],
    text: markdown(...TASKS),
    agents: [] as Listed[],
    isListBroken: false,
    listGate: undefined as ReturnType<typeof gate<Listed[]>> | undefined,
    toolGate: undefined as ReturnType<typeof gate<void>> | undefined,
    requests: [] as { prompt: string; answer: (text: string) => void }[],
  }
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: engine.files.map(file => ({ ...file, kind: 'file' as const, size: 1, isLink: false })) }
    : { value: [] })
  on('fs.read', (_, e) => ({ value: e.path.endsWith('b.md') ? markdown(['Task 8', '-'], ['Task 9', '-']) : engine.text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', async (_, e) => {
    if (!e.prompt.startsWith("This is a plan's unfinished work")) return { value: { isAnswered: false, reason: 'aborted' } } as never
    const reply = gate<string>()
    engine.requests.push({ prompt: e.prompt, answer: reply.open })
    return { value: { isAnswered: true, text: await reply.wait, usage } } as never
  })
  on('agent.spawn', (_, e) => e.description === 'denied' ? { deny: 'no' } : { model: 'm', agentId: e.tool_use_id })
  mock.clock(on)
  on('agent.list', async () => {
    if (engine.isListBroken) throw new Error('no list')
    const listed = engine.listGate === undefined ? engine.agents : await engine.listGate.wait
    return { value: listed } as never
  })
  on('tool.call', async (_, e) => {
    if (e.tool === 'Bash') await engine.toolGate?.wait
    return { result: 'ok' }
  })
  on('turn.complete', () => ({ text: '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })

  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await start()
  const card = await $.ui.mount({
    plugin: 'plan-progress',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
  })
  const spawn = async (id: string, prompt: string, extra: Record<string, unknown> = {}) => {
    const started = await $.agent.spawn({
      tool_use_id: id,
      prompt,
      description: 'work',
      subagentType: 'implementer',
      provider: { plugin: 'engine', tier: 'core' },
      parentModel: 'm',
      background: true,
      fork: false,
      ...extra,
    })
    await flush()
    return started
  }
  /** Answers the `index`-th link request with the number of that line of its list. */
  const choose = async (index: number, line: string) => {
    const request = engine.requests[index]
    const number = request === undefined ? undefined : new RegExp(`^\\s*(\\d+)\\. ${line}$`, 'm').exec(request.prompt)?.[1]
    request?.answer(number ?? line)
    await flush()
  }
  const turn = async (agentId?: string) => {
    await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', usage: { model: 'm', ...usage }, ...(agentId === undefined ? {} : { agentId }) })
    await flush()
  }
  const call = async (agentId: string, tool = 'Read') => {
    await $.tool.call({ tool, file_path: 'src/x.ts', agentId } as never)
    await flush()
  }
  const rows = async () => joinCounts((await card.findAll({ type: 'Text' })).map(found => found.text)).filter(text => /^([▶▷] |\+)/.test(text))
  const branches = async () => (await card.findAll({ type: 'Text', text: /^ {2}[├└]/ })).map(found => found.text)
  return { engine, start, spawn, choose, turn, call, rows, branches }
}

const FALLBACK = ['▷ next: 6a 1/3']

test('each agent marks its step, and its line goes when its turn ends', async ($, on) => {
  const at = await camp($, on)
  expect(await at.spawn('a1', 'one')).toEqual({ model: 'm', agentId: 'a1' })
  await at.spawn('a2', 'two')
  await at.choose(0, 'Task 3a s2')
  await at.choose(1, 'Task 6c s2')
  expect(await at.rows()).toEqual(['▶ 3a 1/2', '▶ 6c 0/2'])
  await at.turn('a1')
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  await at.turn('a2')
  expect(await at.rows()).toEqual(FALLBACK)
})

test('a named task shows before Haiku answers and stays on none; a finished one is linked without a request', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'Do task-6c now')
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  expect(at.engine.requests[0]?.prompt).not.toContain('Task 3a')
  await at.choose(0, 'none')
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  await at.spawn('a2', 'Review Task 1')
  expect(at.engine.requests.length).toBe(1)
  expect(await at.rows()).toEqual(['▶ 1 2/2', '▶ 6c 0/2'])
  // Unticked again, the agent is still on it.
  at.engine.text = markdown(['Task 1', 'x-'], ...TASKS.slice(1))
  at.engine.agents = [{ id: 'a1', status: 'running' }, { id: 'a2', status: 'running' }]
  await at.turn()
  expect(await at.rows()).toEqual(['▶ 1 1/2', '▶ 6c 0/2'])
})

test("Haiku's answers do not change the order of the agents", async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c', { description: 'first' })
  await at.spawn('a2', 'task 6c', { description: 'second' })
  await at.choose(0, 'Task 6c s1')
  expect(await at.branches()).toEqual(['  ├ ✎ implementer › first', '  └ ✎ implementer › second'])
})

test('a reply that arrives after the agent ended shows no line', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'one')
  await at.turn('a1')
  await at.choose(0, 'Task 6c s1')
  expect(await at.rows()).toEqual(FALLBACK)
})

test('a waiting agent keeps its line until it hands back', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c')
  at.engine.agents = [{ id: 'a1', status: 'waiting' }]
  await at.turn('a1')
  await at.turn()
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  await at.call('a1', 'SubagentHandback')
  expect(await at.rows()).toEqual(FALLBACK)
  await at.turn('a1')
  expect(await at.rows()).toEqual(FALLBACK)
})

test('an ended agent that calls a tool or is spawned again gets its line back without a new request', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c')
  await at.turn('a1')
  expect(await at.rows()).toEqual(FALLBACK)
  await at.call('a1')
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  await at.turn('a1')
  await at.spawn('a1', 'go on')
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  expect(at.engine.requests.length).toBe(1)
  // A call that began before the end and settles after it brings nothing back.
  at.engine.toolGate = gate<void>()
  const running = at.call('a1', 'Bash')
  await flush()
  await at.turn('a1')
  at.engine.toolGate.open()
  await running
  expect(await at.rows()).toEqual(FALLBACK)
})

test('a second spawn naming another task moves the line, and the older reply changes nothing', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'one')
  await at.spawn('a1', 'now task 3a')
  expect(at.engine.requests.length).toBe(2)
  expect(await at.rows()).toEqual(['▶ 3a 1/2'])
  await at.choose(0, 'Task 6c s1')
  expect(await at.rows()).toEqual(['▶ 3a 1/2'])
})

test('a refresh drops the lines of agents the list no longer has, and keeps them when the list fails', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c')
  at.engine.isListBroken = true
  await at.turn()
  await at.turn('a1')
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
  at.engine.isListBroken = false
  at.engine.listGate = gate<Listed[]>()
  const main = at.turn()
  await flush()
  await at.spawn('a2', 'task 3a')
  at.engine.listGate.open([])
  await main
  expect(await at.rows()).toEqual(['▶ 3a 1/2'])
  at.engine.listGate = undefined
  await at.turn()
  expect(await at.rows()).toEqual(FALLBACK)
})

test('a denied spawn and a workflow agent make no link', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c', { description: 'denied' })
  await at.spawn('a2', 'task 6c', { workflow: { runId: 'r' } })
  expect(at.engine.requests.length).toBe(0)
  expect(await at.rows()).toEqual(FALLBACK)
})

test('without an unfinished plan a spawn keeps its agent, on a task it names in the plan shown, without a request', async ($, on) => {
  const at = await camp($, on)
  at.engine.agents = [{ id: 'a1', status: 'running' }, { id: 'a2', status: 'running' }]
  at.engine.files = []
  await at.turn()
  await at.spawn('a1', 'task 6c')
  at.engine.files = [{ name: 'a.md', mtimeMs: 1 }]
  at.engine.text = markdown(['Task 1', 'x'], ['Task 6c', 'x'])
  await at.turn()
  await at.spawn('a2', 'task 6c')
  expect(at.engine.requests.length).toBe(0)
  at.engine.text = markdown(...TASKS)
  await at.turn()
  expect(await at.rows()).toEqual(['▶ 6c 0/2', '+1 other agent: ✎ implementer › work'])
})

test('a link keeps the type and description of the spawn, also of a later one', async ($, on) => {
  let kept: { kind?: string; work?: string }[] = []
  on('state.set', { plugin: 'plan-progress', key: 'links' }, ($, e, next) => {
    kept = (e.value as unknown as { value: typeof kept }).value
    return next(e)
  })
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c', { description: 'tents' })
  expect(kept.map(({ kind, work }) => [kind, work])).toEqual([['implementer', 'tents']])
  await at.spawn('a1', 'go on', { description: 'poles', subagentType: 'fixer' })
  expect(kept.map(({ kind, work }) => [kind, work])).toEqual([['fixer', 'poles']])
})

test('once there is a focus, a changed mtime alone does not move the card', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('a1', 'task 6c')
  at.engine.agents = [{ id: 'a1', status: 'running' }]
  at.engine.files = [{ name: 'a.md', mtimeMs: 1 }, { name: 'b.md', mtimeMs: 2 }]
  await at.turn()
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
})

test('the cap on links drops ended ones before a running one', async ($, on) => {
  const at = await camp($, on)
  await at.spawn('old', 'task 6c')
  await at.spawn('done', 'task 3a')
  await at.turn('done')
  for (let index = 0; index < 50; index += 1) {
    await at.spawn(`a${index}`, 'task 3a')
    await at.turn(`a${index}`)
  }
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
})
