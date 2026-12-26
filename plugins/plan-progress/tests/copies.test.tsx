import { expect, test } from 'claude-code/testing'

import { hasUnticked, withTicks } from '../hooks/copies'
import { parsePlan } from '../hooks/plan'

const read = (text: string) => parsePlan('docs/plans/p.md', text)

/** A headed plan from `[title, boxes]` pairs, a box being `[ticked, text]`. */
function headed(...tasks: [string, [boolean, string][]][]) {
  return read(tasks.map(([title, boxes]) =>
    `### ${title}\n${boxes.map(([isDone, text]) => `- [${isDone ? 'x' : ' '}] ${text}`).join('\n')}\n`).join(''))
}

const ticks = (plan: ReturnType<typeof read>) => plan.tasks.map(task => task.steps.map(step => (step.isDone ? 'x' : '-')).join(''))

const BASE = headed(['A', [[false, 'one'], [false, 'two']]], ['B', [[false, 'three']]])

test('the ticks of two copies add up, and a step missing from the plan is ignored', () => {
  const first = headed(['A', [[true, 'one'], [false, 'two'], [true, 'extra']]], ['B', [[false, 'three']]])
  const second = headed(['A', [[false, 'one'], [false, 'two']]], ['B', [[true, 'three']]])
  const merged = withTicks(BASE, [first, second])
  expect(ticks(merged)).toEqual(['x-', 'x'])
  expect([merged.done, merged.total, merged.tasks[0]?.done]).toEqual([2, 3, 1])
})

test('a copy with nothing new gives the plan itself', () => {
  expect(withTicks(BASE, [BASE]) === BASE).toBe(true)
})

test('two steps with one text and one tick in the copy tick one box', () => {
  const plan = headed(['A', [[false, 'run'], [false, 'run']]], ['B', [[false, 'x']]])
  const copy = headed(['A', [[true, 'run'], [false, 'run']]], ['B', [[false, 'x']]])
  expect(ticks(withTicks(plan, [copy]))).toEqual(['x-', '-'])
})

test('a repeated task title pairs by order', () => {
  const plan = headed(['V', [[false, 'run']]], ['V', [[false, 'run']]])
  const copy = headed(['V', [[false, 'run']]], ['V', [[true, 'run']]])
  expect(ticks(withTicks(plan, [copy]))).toEqual(['-', 'x'])
})

test('a ticked parent of a task list counts, with its subtasks', () => {
  const plan = read('- [ ] big\n  - [ ] part\n- [ ] small\n')
  const merged = withTicks(plan, [read('- [x] big\n  - [ ] part\n- [x] small\n')])
  expect(merged.tasks.map(task => [task.ticked, task.done, task.total])).toEqual([[true, 1, 1], [true, 1, 1]])
  expect(merged.done).toBe(2)
})

for (const [name, before, after, expected] of [
  ['a box unticked', '- [x] a\n- [ ] b\n', '- [ ] a\n- [ ] b\n', true],
  ['a parent unticked', '- [x] a\n  - [ ] p\n', '- [ ] a\n  - [ ] p\n', true],
  ['a box ticked', '- [ ] a\n', '- [x] a\n', false],
  ['a ticked box removed', '- [x] a\n- [ ] b\n', '- [ ] b\n', false],
  ['a ticked box reworded', '- [x] a\n', '- [ ] c\n', false],
] as const) {
  test(`hasUnticked: ${name}`, () => {
    expect(hasUnticked(read(before), read(after))).toBe(expected)
  })
}
