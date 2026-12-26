import { expect, test } from 'claude-code/testing'

import { currentTasks } from '../hooks/active'
import { isPlanPath, parsePlan, stepText, withoutFences } from '../hooks/plan'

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

test('isPlanPath', () => {
  expect(isPlanPath('/repo/docs/superpowers/plans/2026-10-28-login.md')).toBe(true)
  expect(isPlanPath('/repo/docs/adr/0001.md')).toBe(false)
  expect(isPlanPath('plans/a.md')).toBe(true)
  expect(isPlanPath('docs/roadmap-plans/notes.md')).toBe(false)
})
