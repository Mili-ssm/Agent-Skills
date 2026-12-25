import { expect, test } from 'claude-code/testing'

import type { Plan } from '../types'
import { activeLines, glyphBar, headline, openLine, progressSvg, segmentGlyphs, segmentsSvg } from '../hooks/card'
import { currentTasks, leftOpen } from '../hooks/active'
import { parsePlan } from '../hooks/plan'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

const PATH = 'docs/plans/camp.md'

/** Markdown of a headed plan from `[title, ticks]` pairs: `x` is a ticked step, `-` an unticked one. */
function markdown(...tasks: [string, string][]): string {
  const body = tasks.map(([title, ticks]) =>
    `### ${title}\n${[...ticks].map((tick, index) => `- [${tick === 'x' ? 'x' : ' '}] ${title} s${index + 1}`).join('\n')}\n`)
  return `# Camp\n${body.join('')}`
}

const headed = (...tasks: [string, string][]): Plan => parsePlan(PATH, markdown(...tasks))

const CAMP_TASKS: [string, string][] = [['Task 1', 'xx'], ['Task 3a', 'x-'], ['Task 3', 'x'], ['Task 4', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--']]
const CAMP = headed(...CAMP_TASKS)
const LIST = parsePlan(PATH, '# L\n- [x] one\n- [ ] two\n  - [x] a\n  - [ ] b\n- [ ] three\n')
const MANY = headed(...Array.from({ length: 21 }, (_, index): [string, string] => [`Task ${index + 1}`, index < 7 ? 'x' : '-']))

/** `[x, width]` of every rect of a class, in order. */
const rects = (svg: string, name: string): [number, number][] =>
  [...svg.matchAll(new RegExp(`class="${name}" x="([\\d.]+)" y="[\\d.]+" width="([\\d.]+)"`, 'g'))].map(match => [Number(match[1]), Number(match[2])])

test('headline counts tasks, steps and percent; narrow drops the steps', () => {
  expect(headline(CAMP, false)).toBe('2/6 tasks · 6/12 steps · 50%')
  expect(headline(CAMP, true)).toBe('2/6 tasks · 50%')
  expect(headline(LIST, false)).toBe('1/3 tasks · 33%')
  expect(headline(LIST, true)).toBe('1/3 tasks · 33%')
})

test('segmentGlyphs draws one glyph per task, and the step bar over 20 tasks', () => {
  expect(segmentGlyphs(CAMP)).toBe('▰◐▰◐◐▱')
  expect(segmentGlyphs(MANY)).toBe(glyphBar(7, 21, 10))
})

test('segmentsSvg draws one segment per task, as wide as its steps and filled by its own progress', () => {
  const svg = segmentsSvg(CAMP, 1200, '#d97757')
  const tracks = rects(svg, 'track')
  expect(tracks.length).toBe(6)
  // 12 steps over 1200 - 5 gaps of 24 = 1080 units: 90 per step.
  expect(tracks.map(([, width]) => width)).toEqual([180, 180, 90, 180, 270, 180])
  expect(tracks.map(([x]) => x)).toEqual([0, 204, 408, 522, 726, 1020])
  expect(rects(svg, 'done')).toEqual([[0, 180], [204, 90], [408, 90], [522, 90], [726, 90]])
  const list = rects(segmentsSvg(LIST, 1248, '#d97757'), 'track')
  expect(list).toEqual([[0, 400], [424, 400], [848, 400]])
  const uneven = rects(segmentsSvg(CAMP, 4000, '#d97757'), 'track').at(-1)
  expect(Math.round((uneven?.[0] ?? 0) + (uneven?.[1] ?? 0))).toBe(4000)
  expect(segmentsSvg(MANY, 4000, '#d97757')).toBe(progressSvg(7, 21, 4000, '#d97757'))
})

test('glyphBar and progressSvg: 1px faded track, 2px fill by done/total', () => {
  expect(glyphBar(5, 10, 10)).toBe('▰▰▰▰▰▱▱▱▱▱')
  const svg = progressSvg(3, 6, 160, '#d97757')
  expect(svg).toContain('class="track" x="0" y="0.5" width="160" height="1"')
  expect(svg).toContain('class="done" x="0" y="0" width="80.00" height="2"')
  expect(svg).toContain('height="1" fill="#d97757" fill-opacity="0.45"')
  expect(svg).not.toContain('#3fb950')
  expect(progressSvg(0, 6, 160, '#d97757')).not.toContain('class="done"')
  expect(progressSvg(4, 4, 160, '#3fb950')).toContain('width="160.00" height="2" rx="1" fill="#3fb950"')
})

test('activeLines names each task, its count and step, three lines at most', () => {
  const task = (title: string, done: number, total: number, solo?: boolean) => ({ title, steps: [], done, total, ...(solo === true ? { solo } : {}) })
  const tents = task('Task 6a: Tents', 1, 3)
  expect(activeLines([{ task: tents, step: 'Third step' }])).toEqual(['▶ 6a Tents 1/3 › Third step'])
  expect(activeLines([{ task: tents }])).toEqual(['▶ 6a Tents 1/3'])
  expect(activeLines([{ task: task('solo', 0, 1, true) }])).toEqual(['▶ solo'])
  const five = ['a', 'b', 'c', 'd', 'e'].map(title => ({ task: task(title, 0, 1, true) }))
  expect(activeLines(five)).toEqual(['▶ a', '▶ b', '▶ c +2'])
  expect(activeLines([])).toEqual([])
})

test('openLine lists the tasks left open, four at most', () => {
  expect(openLine(leftOpen(CAMP, currentTasks(CAMP, [], null)))).toBe('◌ left open: 3a 1/2 · 4 1/2')
  const open = (title: string) => ({ title, steps: [], done: 1, total: 2 })
  expect(openLine([open('Migrate every single login route')])).toBe('◌ left open: Migrate every single lo… 1/2')
  expect(openLine(['Task 1', 'Task 2', 'Task 3', 'Task 4', 'Task 5', 'Task 6'].map(open))).toBe('◌ left open: 1 1/2 · 2 1/2 · 3 1/2 · 4 1/2 +2')
  expect(openLine([])).toBeUndefined()
})

const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

// The band above the prompt as a surface would mount it.
const BAND = {
  plugin: 'plan-progress',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
} as const

test('the mounted card shows title, headline, bar, tasks in progress and left open; the model is not called', async ($, on) => {
  let files = 1
  let text = markdown(...CAMP_TASKS)
  let calls = 0
  // These hooks stand for the engine: one plan folder with one file.
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans') && files > 0
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('model.complete', () => { calls += 1; return { value: { isAnswered: false, text: '' } } as never })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const texts = async (surface: 'terminal' | 'desktop' | 'vscode', props: { bodyColumns?: number; hasSurvey?: boolean } = {}) => {
    const card = await $.ui.mount({ ...BAND, props: { ...BAND.props, ...props }, surface })
    const lines = (await card.findAll({ type: 'Text', text: /^[▶◌]/ })).map(found => found.text)
    const all = (await card.findAll({ type: 'Text' })).map(found => found.text)
    const svg = await card.find({ type: 'Svg' })
    await card.unmount()
    return { lines, all, svg }
  }

  await start()
  const terminal = await texts('terminal')
  expect(terminal.lines).toEqual(['▶ 6a 1/3 › Task 6a s2', '◌ left open: 3a 1/2 · 4 1/2'])
  expect(terminal.all).toContain('Camp')
  expect(terminal.all).toContain('▰◐▰◐◐▱')
  expect(terminal.all).toContain('2/6 tasks · 6/12 steps · 50%')
  for (const surface of ['desktop', 'vscode'] as const) {
    const card = await texts(surface)
    expect(card.lines, surface).toEqual(['▶ 6a 1/3 › Task 6a s2', '◌ left open: 3a 1/2 · 4 1/2'])
    expect(card.all, surface).toContain('Camp')
    expect(card.all, surface).toContain('2/6 tasks · 6/12 steps · 50%')
    expect(card.svg?.props.alt, surface).toBe('6 of 12 steps done')
    expect(card.svg?.props.source, surface).toBe(segmentsSvg(CAMP, 4000, '#d97757'))
  }
  expect((await texts('terminal', { bodyColumns: 69 })).all).toContain('2/6 tasks · 50%')

  // A box of 3a ticked between two refreshes: 3a is now the task in progress.
  text = markdown(['Task 1', 'xx'], ['Task 3a', 'xx-'], ['Task 3', 'x'], ['Task 4', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--'])
  await start()
  expect((await texts('terminal')).lines[0]).toBe('▶ 3a 2/3 › Task 3a s3')

  // A finished plan has neither line.
  text = markdown(['Task 1', 'x'], ['Task 2', 'x'])
  await start()
  const finished = await texts('desktop')
  expect(finished.lines).toEqual([])
  expect(finished.all).toContain('✓ 2/2 tasks · 2/2 steps · 100%')

  // The chain passes when a survey is up, or there is no plan.
  expect((await texts('terminal', { hasSurvey: true })).all).toEqual(['engine band'])
  files = 0
  await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer', usage: { model: 'm', ...usage } })
  for (const surface of ['terminal', 'desktop', 'vscode'] as const) expect((await texts(surface)).all, surface).toEqual(['engine band'])
  expect(calls).toBe(0)
})

test('the terminal cuts each line to the body width, keeping the count of tasks not shown', async ($, on) => {
  const long = 'a very long step text that cannot fit in a narrow terminal at all'
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: `# Camp\n### Task 6a: Tents\n- [x] a\n- [ ] ${long}\n### Task 7: B\n- [ ] b\n` }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const card = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 30 }, surface: 'terminal' })
  expect((await card.find({ type: 'Text', text: /^▶/ }))?.text).toBe('▶ 6a Tents 1/2 › a very long…')
  await card.unmount()
})

test('a file read that ends last does not win over a newer one', async ($, on) => {
  const reads: ((value: { value: string }) => void)[] = []
  let deferReads = false
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'fresh.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => deferReads ? new Promise(resolve => reads.push(resolve)) : { value: '# Freshness\n- [ ] First task\n' })
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const waitForHooks = () => new Promise(resolve => setTimeout(resolve, 0))
  await start()
  deferReads = true
  const older = start()
  await waitForHooks()
  const newer = start()
  await waitForHooks()
  reads[1]?.({ value: '# Freshness\n- [ ] Latest task\n' })
  await newer
  reads[0]?.({ value: '# Freshness\n- [ ] Obsolete task\n' })
  await older
  const card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await card.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶ Latest task')
  await card.unmount()
})
