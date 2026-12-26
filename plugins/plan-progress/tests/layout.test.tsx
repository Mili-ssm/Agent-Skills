import { expect, test } from 'claude-code/testing'

import type { ActiveTask, Crew } from '../hooks/active'
import { branchText, layoutBlocks } from '../hooks/layout'
import type { BlockRows } from '../hooks/layout'

/** A task with `live` agents at work and `ended` ones, the latest first: `<title> L1`, `<title> E1`. */
function entry(title: string, live = 1, ended = 0): ActiveTask {
  const members = (count: number, isLive: boolean): Crew[] =>
    Array.from({ length: count }, (_, index) => ({ work: `${title} ${isLive ? 'L' : 'E'}${index + 1}`, isLive }))
  return { task: { title, steps: [], done: 0, total: 1 }, agents: live, crew: [...members(live, true), ...members(ended, false)] }
}

/** Each task line as its title, `×` when collapsed, and its branches; then the rest. */
const drawn = (blocks: BlockRows[]) =>
  blocks.map(({ own, rest }) => [
    ...own.map(row => `${row.entry.task.title}${row.isCollapsed ? ' ×' : ''}${row.branches.map(member => ` | ${member.work?.split(' ')[1]}`).join('')}`),
    ...(rest.length === 0 ? [] : [`+ ${rest.map(one => one.task.title).join(' ')}`]),
  ])

const used = (blocks: BlockRows[]) =>
  blocks.reduce((lines, { own, rest }) => lines + own.reduce((sum, row) => sum + 1 + row.branches.length, 0) + (rest.length === 0 ? 0 : 1), 0)

const five = (name: string) => [1, 2, 3, 4, 5].map(number => entry(`${name}${number}`))

const CASES: [string, ActiveTask[][], string[][]][] = [
  ['one live agent', [[entry('a')]], [['a']]],
  ['two live agents', [[entry('a', 2)]], [['a | L1 | L2']]],
  ['the latest two ended', [[entry('a', 1, 3)]], [['a | E2 | E1 | L1']]],
  ['no room for the tree', [[entry('a'), entry('b', 3), entry('c'), entry('d')]], [['a', 'b ×', 'c', 'd']]],
  ['the busiest opens first', [[entry('a', 3), entry('b', 2), entry('c')]], [['a | L1 | L2 | L3', 'b ×', 'c']]],
  ['room for one ended branch', [[entry('a', 2, 2), entry('b'), entry('c')]], [['a | E1 | L1 | L2', 'b', 'c']]],
  ['two full blocks', [five('a'), five('b')], [['a1', 'a2', '+ a3 a4 a5'], ['b1', 'b2', '+ b3 b4 b5']]],
  ['no room for a hand-over', [[entry('a', 1, 1), entry('b'), entry('c'), entry('d')], [entry('e')]], [['a', 'b', 'c', 'd'], ['e']]],
  ['a tree too big is skipped', [[entry('a', 4), entry('b', 2), entry('c'), entry('d')]], [['a ×', 'b | L1 | L2', 'c', 'd']]],
  ['live trees before ended branches', [[entry('a', 1, 2)], [entry('b', 2)]], [['a | E1 | L1'], ['b | L1 | L2']]],
]

for (const [name, blocks, expected] of CASES) {
  test(`layoutBlocks: ${name}`, () => {
    const rows = layoutBlocks(blocks)
    expect(drawn(rows)).toEqual(expected)
    expect(used(rows) <= 6).toBe(true)
  })
}

test('branchText: the type without its plugin, the description without its task', () => {
  const cases: [Crew, string, string][] = [
    [{ kind: 'agent-skills:implementer', work: 'Task 6g: better store', isLive: true }, 'implementer', 'better store'],
    [{ kind: 'fixer', work: 'Task 12e1 — paths', isLive: true }, 'fixer', 'paths'],
    [{ work: 'Task 1.2 - two\nlines', isLive: true }, 'agent', 'two lines'],
    [{ kind: 'fixer', work: 'Task 6g', isLive: true }, 'fixer', ''],
    [{ kind: 'fixer', work: 'review Task 8', isLive: true }, 'fixer', 'review Task 8'],
    [{ kind: 'fixer', isLive: true }, 'fixer', ''],
  ]
  for (const [crew, kind, work] of cases) expect(branchText(crew)).toEqual({ kind, work })
})
