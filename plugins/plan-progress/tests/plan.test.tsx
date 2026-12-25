import { expect, test } from 'claude-code/testing'

import { currentTasks } from '../hooks/active'
import { isPlanPath, parsePlan, stepText, withoutFences } from '../hooks/plan'
import { bar, cleanPhrase, glyphBar, phraseOf, PHRASE_TOKENS, progressSvg } from '../hooks/register'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

// A plan in the shape Superpowers' writing-plans produces.
const PLAN = `# Login with magic links

## Context
Some prose, no steps.

### Task 1: Token model
- [x] **Step 1: Write the failing test**
- [x] **Step 2: Implement**

### Task 2: Email sender
- [x] **Step 1: Write the failing test**
- [ ] **Step 2: Implement**
- [ ] **Step 3: Commit**

### Task 3: Login route
- [ ] **Step 1: Write the failing test**
`

// The band above the prompt as a surface would mount it.
const BAND = {
  plugin: 'plan-progress',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

test('parsePlan counts steps per task and skips headings without steps', () => {
  const plan = parsePlan('docs/plans/login.md', PLAN)

  expect(plan.title).toBe('Login with magic links')
  expect(plan.tasks.map(task => `${task.title} ${task.done}/${task.total}`)).toEqual([
    'Task 1: Token model 2/2',
    'Task 2: Email sender 1/3',
    'Task 3: Login route 0/1',
  ])
  expect([plan.done, plan.total]).toEqual([3, 6])
})

test('parsePlan keeps each step, with its text free of Markdown marks', () => {
  const headed = parsePlan('docs/plans/login.md', PLAN)
  expect(headed.tasks[1]?.steps).toEqual([
    { text: 'Write the failing test', isDone: true },
    { text: 'Implement', isDone: false },
    { text: 'Commit', isDone: false },
  ])

  const listed = parsePlan('p.md', '- [ ] one\n  - [x] **a**\n  - [ ] b\n- [ ] solo\n- [x] two\n  - [ ] c\n')
  expect(listed.tasks.map(task => task.steps)).toEqual([
    [{ text: 'a', isDone: true }, { text: 'b', isDone: false }],
    [],
    [{ text: 'c', isDone: true }],
  ])
})

test('stepText drops Markdown marks and the step number only', () => {
  const cases: [string, string][] = [
    ['**Step 1: Write the failing test**', 'Write the failing test'],
    ['**An income** ([the owner\'s words](../x.md#a)), with `mem`', 'An income (the owner\'s words), with mem'],
    ['keep snake_case and 2 * 3', 'keep snake_case and 2 * 3'],
    ['_keep_ `__init__` and *that*', 'keep __init__ and that'],
  ]
  for (const [raw, text] of cases) expect(stepText(raw), raw).toBe(text)
})

const row = (task: { title: string; done: number; total: number }): string => `${task.title} ${task.done}/${task.total}`

test('parsePlan keeps the headings shape for a plan with two task headings', () => {
  const plan = parsePlan('docs/plans/a.md', '# A\n### Task 1: Parser\n- [x] Step 1\n- [ ] Step 2\n### Task 2: Card\n- [ ] Step 1\n')
  expect(plan.tasks.map(row)).toEqual(['Task 1: Parser 1/2', 'Task 2: Card 0/1'])
  expect([plan.done, plan.total, plan.unit]).toEqual([1, 3, 'steps'])
  expect(plan.tasks.every(task => task.solo === undefined && task.ticked === undefined)).toBe(true)
})

test('parsePlan reads a task list: top-level checkboxes are tasks, nested ones their subtasks', () => {
  const plan = parsePlan(
    'docs/plans/m.md',
    '# Migration plan\n## Tasks\n- [x] Inventory the endpoints\n- [ ] Migrate the login\n  - [x] move the route\n  - [ ] port the tests\n- [ ] Remove the old client\n',
  )
  expect(plan.tasks.map(row)).toEqual(['Inventory the endpoints 1/1', 'Migrate the login 1/2', 'Remove the old client 0/1'])
  expect([plan.done, plan.total, plan.unit]).toEqual([1, 3, 'tasks'])
  const active = currentTasks(plan, [], null)[0]?.task
  expect([active?.title, active?.done, active?.total, active?.solo]).toEqual(['Migrate the login', 1, 2, undefined])
  expect(plan.tasks[2]?.solo).toBe(true)
})

test('parsePlan task list: flat list, stale subtasks under a ticked task, indented top level, no heading', () => {
  const flat = parsePlan('p.md', '- [x] one\n- [ ] two\n')
  expect([flat.done, flat.total, flat.tasks.map(row)]).toEqual([1, 2, ['one 1/1', 'two 0/1']])

  const stale = parsePlan('p.md', '- [x] one\n  - [ ] left over\n  - [x] other\n- [ ] two\n')
  expect(stale.tasks.map(row)).toEqual(['one 2/2', 'two 0/1'])
  expect([stale.done, stale.total]).toEqual([1, 2])

  const nested = parsePlan('p.md', '# P\n1. Phase\n   - [x] a\n   - [ ] b\n     - [ ] sub\n\t- [ ] c\n')
  // Top level is the smallest indentation (3), a tab counts as 4: `sub` and `c` are b's subtasks.
  expect(nested.tasks.map(row)).toEqual(['a 1/1', 'b 0/2'])
  expect(nested.total).toBe(2)

  // Subtasks all ticked but the task itself not: still the current task.
  const open = parsePlan('p.md', '- [ ] one\n  - [x] a\n- [ ] two\n')
  expect(currentTasks(open, [], null)[0]?.task.title).toBe('one')
  expect(open.done).toBe(0)

  // A plain bullet at task level ends the task above it: the checkboxes under it are tasks, not its subtasks.
  const plain = parsePlan('p.md', '- [x] one\n- Phase 2\n  - [ ] two\n  - [ ] three\n')
  expect(plain.tasks.map(row)).toEqual(['one 1/1', 'two 0/1', 'three 0/1'])
  expect([plain.done, plain.total]).toEqual([1, 3])
  const deeper = parsePlan('p.md', '- [ ] root\n- Group\n  - [ ] g1\n  - Phase 2\n    - [ ] p2a\n')
  expect(deeper.tasks.map(row)).toEqual(['root 0/1', 'g1 0/1', 'p2a 0/1'])

  // Checkboxes inside fenced code are examples, not tasks.
  const fenced = parsePlan('p.md', '- [ ] real\n```md\n- [ ] example\n  - [ ] nested\n```\n')
  expect(fenced.tasks.map(row)).toEqual(['real 0/1'])
})

test('fenced examples cannot change title, shape or counts', () => {
  const example = '````md\n# Fake title\n### Fake heading\n- [ ] fake\n```\n~~~\n- [ ] still fake\n````\n'
  const headed = parsePlan('p.md', example + '# Real\n### First\n- [x] done\n### Second\n- [ ] open\n')
  expect([headed.title, headed.unit, headed.done, headed.total, headed.tasks.map(row)]).toEqual(['Real', 'steps', 1, 2, ['First 1/1', 'Second 0/1']])
  const nestedFence = parsePlan('p.md', '# Real\n- [ ] parent\n    ```md\n    - [ ] example\n    ```\n  - [ ] real nested\n- [ ] other\n')
  expect(nestedFence.tasks.map(row)).toEqual(['parent 0/1', 'other 0/1'])
  const listed = parsePlan('p.md', example + '# Real\n- [x] done\n- [ ] open\n')
  expect([listed.title, listed.unit, listed.done, listed.total, listed.tasks.map(row)]).toEqual(['Real', 'tasks', 1, 2, ['done 1/1', 'open 0/1']])
})

test('withoutFences handles inline code, list-marker openers and unclosed fences', () => {
  const cases: [string, string[], string[]][] = [
  ['inline triple-backtick code is not a fence', ['- [ ] Step A', '```npm install``` then run', '## Two', '- [ ] Step B'], ['- [ ] Step A', '```npm install``` then run', '## Two', '- [ ] Step B']],
  ['a fence opened after a list marker', ['- ```md', '  - [ ] example', '  ```', '- [ ] real'], ['- [ ] real']],
  ['a fence opened after an ordered marker', ['1. ~~~', '- [ ] example', '~~~', 'after'], ['after']],
  ['an unclosed fence keeps the lines after its opener', ['# P', '## A', '- [x] one', '```', '## B', '- [ ] two'], ['# P', '## A', '- [x] one', '```', '## B', '- [ ] two']],
  ]
  for (const [name, lines, expected] of cases) expect(withoutFences(lines), name).toEqual(expected)
})

test('bar and isPlanPath', () => {
  expect(bar(3, 6, 10)).toBe('█████░░░░░')
  expect(bar(0, 0, 4)).toBe('░░░░')
  expect(isPlanPath('/repo/docs/superpowers/plans/2026-10-28-login.md')).toBe(true)
  expect(isPlanPath('/repo/docs/adr/0001.md')).toBe(false)
})

test('glyphBar', () => {
  expect(glyphBar(5, 10, 10)).toBe('▰▰▰▰▰▱▱▱▱▱')
})

test('progressSvg is a continuous line: 1px track, 2px fill by done/total, green when finished', () => {
  const svg = progressSvg(3, 6, 160, '#d97757')
  expect(svg).toContain('class="track" x="0" y="0.5" width="160" height="1"')
  expect(svg).toContain('class="done" x="0" y="0" width="80.00" height="2"')
  expect(svg).toContain('height="1" fill="#d97757" fill-opacity="0.45"')
  expect(svg).not.toContain('#3fb950')
  expect(progressSvg(0, 6, 160, '#d97757')).not.toContain('class="done"')
  expect(progressSvg(4, 4, 160, '#3fb950')).toContain('width="160.00" height="2" rx="1" fill="#3fb950"')
})

test('cards show the newest plan and Haiku\'s remaining line; the status line stays clear; no plan passes', async ($, on) => {
  let files = 1
  const statuses: (string | undefined)[] = []
  // These hooks stand for the engine: one plan folder with one file.
  on('fs.list', (_, e) =>
    e.path.endsWith('/docs/plans') && files > 0
      ? { value: [{ name: 'login.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
      : { value: [] },
  )
  let text = PLAN
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', (_, e) => {
    statuses.push(e.text)
    return { value: undefined }
  })
  let haiku: string | null = 'finish the email sender and the login route'
  on('model.complete', () => ({
    value: haiku === null ? { isAnswered: false, text: '' } : { isAnswered: true, text: `"${haiku}."`, usage: { model: 'claude-haiku-5-5', input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  // The engine's own band is empty: what the chain falls to when the card passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine band</Text>
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // Haiku's call is fire and forget: let it land.
  await waitForHooks()
  expect(statuses.at(-1)).toBeUndefined()

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await terminal.find({ type: 'Text', text: /Login/ }))?.text).toBe('Login with magic links')
  expect((await terminal.find({ type: 'Text', text: /3\/6/ }))?.text).toContain('3/6')
  expect((await terminal.find({ type: 'Text', text: /50%/ }))?.text).toContain('50%')
  expect((await terminal.find({ type: 'Text', text: /▰▰▰▰▰▱▱▱▱▱/ }))?.text).toBe('▰▰▰▰▰▱▱▱▱▱')
  expect((await terminal.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ finish the email sender and the login route')
  await terminal.unmount()

  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await desktop.find({ type: 'Svg' }))?.props.alt).toBe('3 of 6 steps done')
  expect((await desktop.find({ type: 'Text', text: /Login/ }))?.text).toBe('Login with magic links')
  expect((await desktop.find({ type: 'Text', text: /▶/ }))?.text).toContain('finish the email sender')
  await desktop.unmount()
  expect(statuses.every(status => status === undefined)).toBe(true)

  // Haiku not answering: the active task line stays.
  haiku = null
  text = PLAN.replace('- [ ] **Step 2: Implement**', '- [x] **Step 2: Implement**')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await waitForHooks()
  const fallback = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await fallback.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ Task 2: Email sender · 2/3')
  await fallback.unmount()

  // The chain passes (nothing beneath draws) when a survey is up, or there is no plan.
  files = 0
  await $.turn.complete({
    answer: 'ok',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
    usage: { model: 'm', input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  })
  expect(statuses.at(-1)).toBeUndefined()
  const survey = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true }, surface: 'terminal' })
  expect((await survey.find({ type: 'Text' }))?.text).toBe('engine band')
  await survey.unmount()
  const empty = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await empty.find({ type: 'Text' }))?.text).toBe('engine band')
  await empty.unmount()
})

const waitForHooks = () => new Promise(resolve => setTimeout(resolve, 0))

test('summary follows renamed tasks and ignores late replies and reads', async ($, on) => {
  let text = '# Freshness\n- [ ] Old task\n'
  const replies: ((value: never) => void)[] = []
  const reads: ((value: { value: string }) => void)[] = []
  let deferReads = false
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'fresh.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => deferReads ? new Promise(resolve => reads.push(resolve)) : { value: text })
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', () => new Promise(resolve => replies.push(resolve)) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const answer = (index: number, phrase: string) => replies[index]?.({ value: { isAnswered: true, text: phrase } } as never)
  await start()
  await start()
  expect(replies.length).toBe(1)
  text = '# Freshness\n- [ ] New task\n'
  await start()
  expect(replies.length).toBe(2)
  answer(1, 'New summary')
  await waitForHooks()
  let card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await card.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ New summary')
  await card.unmount()
  text = '# Freshness\n- [ ] Old task\n'
  await start()
  expect(replies.length).toBe(3)
  answer(0, 'Obsolete old summary')
  await waitForHooks()
  card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await card.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ Old task')
  await card.unmount()
  answer(2, 'Current old summary')
  await waitForHooks()
  text = '# Freshness\n- [ ] New task\n'
  await start()
  expect(replies.length).toBe(4)
  deferReads = true
  const older = start()
  await waitForHooks()
  const newer = start()
  await waitForHooks()
  reads[1]?.({ value: '# Freshness\n- [ ] Latest task\n' })
  await newer
  reads[0]?.({ value: '# Freshness\n- [ ] New task\n' })
  await older
  expect(replies.length).toBe(5)
  answer(4, 'Latest summary')
  await waitForHooks()
  card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await card.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ Latest summary')
  await card.unmount()
})

test('summary refreshes when two unfinished tasks are swapped', async ($, on) => {
  let text = '# Swap\n- [ ] Alpha\n- [ ] Beta\n'
  let calls = 0
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'swap.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', () => { calls += 1; return new Promise(() => {}) as never })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(calls).toBe(1)
  text = '# Swap\n- [ ] Beta\n- [ ] Alpha\n'
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(calls).toBe(2)
})

test('cleanPhrase keeps the first line and drops thinking aloud', () => {
  expect(cleanPhrase('Spike de densidad, luego spec v7.4.\n\nLet me count words: ...')).toBe('Spike de densidad, luego spec v7.4')
  expect(cleanPhrase('"Cerrar R1-T2."')).toBe('Cerrar R1-T2')
  expect(cleanPhrase('Let me count the words first')).toBe('')
  expect(cleanPhrase('')).toBe('')
})

test('cleanPhrase keeps "Wait for the build" and "Counting bytes per table", drops thinking aloud and the owner echoed', () => {
  expect(cleanPhrase('Wait for the build to finish')).toBe('Wait for the build to finish')
  expect(cleanPhrase('Counting bytes per table')).toBe('Counting bytes per table')
  expect(cleanPhrase('Wait, let me check')).toBe('')
  expect(cleanPhrase('The user asks for tests')).toBe('')
})

test('phraseOf keeps a short phrase when thinking tokens push output_tokens past the phrase budget', () => {
  const reply = (output_tokens: number, text: string) => ({ isAnswered: true as const, text, usage: { output_tokens } })
  expect(phraseOf(reply(PHRASE_TOKENS + 500, 'Cerrar R1-T2.'))).toBe('Cerrar R1-T2')
  // Text long enough to have used the budget, or the full budget plus thinking: cut.
  expect(phraseOf(reply(PHRASE_TOKENS, 'x'.repeat(PHRASE_TOKENS * 3)))).toBe('')
  expect(phraseOf(reply(PHRASE_TOKENS + 2048, 'Cerrar R1-T2.'))).toBe('')
  expect(phraseOf({ isAnswered: false })).toBe('')
  // No usage reported: never cut.
  expect(phraseOf({ isAnswered: true, text: 'Cerrar R1-T2.' })).toBe('Cerrar R1-T2')
  // Cut by the budget, but the first line ended before the cut: it still counts.
  expect(phraseOf(reply(PHRASE_TOKENS, 'Cerrar R1-T2.\n' + 'x'.repeat(PHRASE_TOKENS * 3)))).toBe('Cerrar R1-T2')
})
