import { expect, test } from 'claude-code/testing'

import type { AgentLink, Plan, PlanTask } from '../types'
import { cardLines, glyphBar, headline, percentOf, playSvg, progressSvg, segmentGlyphs, segmentsSvg } from '../hooks/card'
import type { ActiveLine, BlockLines } from '../hooks/card'
import type { Aside } from '../hooks/active'
import { layoutBlocks } from '../hooks/layout'
import type { BlockRows } from '../hooks/layout'
import { parsePlan } from '../hooks/plan'
import { joinCounts } from './helpers/counts'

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

/** The tasks of a plan with those titles. */
const tasks = (plan: Plan, ...titles: string[]): Set<PlanTask> => new Set(plan.tasks.filter(task => titles.includes(task.title)))

const IDLE = new Set<PlanTask>()

/** `[y, height]` of every rect of a class, in order. */
const sizes = (svg: string, name: string): [number, number][] =>
  [...svg.matchAll(new RegExp(`class="${name}" x="[\\d.]+" y="([\\d.]+)" width="[\\d.]+" height="([\\d.]+)"`, 'g'))].map(match => [Number(match[1]), Number(match[2])])

/** `[x, width]` of every rect of a class, in order. */
const rects = (svg: string, name: string): [number, number][] =>
  [...svg.matchAll(new RegExp(`class="${name}" x="([\\d.]+)" y="[\\d.]+" width="([\\d.]+)"`, 'g'))].map(match => [Number(match[1]), Number(match[2])])

test('percentOf weighs every task the same, adds a started share and keeps 100 for a finished plan', () => {
  // (1 + 1/2 + 1 + 1/2 + 1/3 + 0) / 6
  expect(percentOf(CAMP)).toBe(56)
  expect(headline(CAMP)).toBe('56% · 2/6')
  expect(headline(LIST)).toBe('50% · 1/3')
  // Every subtask ticked but the task itself not: still not finished.
  expect(percentOf(parsePlan(PATH, '- [ ] one\n  - [x] a\n'))).toBe(99)
  expect(percentOf(headed(['1', 'x'], ['2', 'x']))).toBe(100)
})

test('segmentGlyphs draws one glyph per task, and one bar at the percent over 20 tasks', () => {
  expect(segmentGlyphs(CAMP, IDLE)).toBe('▰◐▰◐◐▱')
  // In progress wins over the count: started, not started or with every step ticked.
  expect(segmentGlyphs(CAMP, tasks(CAMP, 'Task 3', 'Task 6a', 'Task 6c'))).toBe('▰◐▶◐▶▶')
  expect(percentOf(MANY)).toBe(33)
  expect(segmentGlyphs(MANY, tasks(MANY, 'Task 8'))).toBe(glyphBar(33, 100, 10))
})

test('segmentsSvg draws one segment of equal width per task, filled by its own progress', () => {
  // 1200 - 5 gaps of 24 = 1080 units: 180 per task.
  const svg = segmentsSvg(CAMP, 1200, '#d97757', IDLE)
  expect(rects(svg, 'track')).toEqual([[0, 180], [204, 180], [408, 180], [612, 180], [816, 180], [1020, 180]])
  expect(rects(svg, 'done')).toEqual([[0, 180], [204, 90], [408, 180], [612, 90], [816, 60]])
  expect(rects(segmentsSvg(LIST, 1248, '#d97757', IDLE), 'track')).toEqual([[0, 400], [424, 400], [848, 400]])
  expect(segmentsSvg(MANY, 4000, '#d97757', tasks(MANY, 'Task 8'))).toBe(progressSvg(33, 100, 4000, '#d97757'))
})

test('segmentsSvg draws the segments in progress 4 high, the others as a 2px fill over a 1px track, centred', () => {
  const svg = segmentsSvg(CAMP, 1200, '#d97757', tasks(CAMP, 'Task 3a', 'Task 6c'))
  expect(svg).toContain('height="4" viewBox="0 0 1200 4"')
  const thin: [number, number] = [1.5, 1]
  const thick: [number, number] = [0, 4]
  expect(sizes(svg, 'track')).toEqual([thin, thick, thin, thin, thin, thick])
  expect(sizes(svg, 'done')).toEqual([[1, 2], thick, [1, 2], [1, 2], [1, 2]])
  expect(svg).toContain('height="4" fill="#d97757" fill-opacity="0.45"')
})

test('glyphBar and progressSvg: 1px faded track, 2px fill by done/total, centred in the height of the bar', () => {
  expect(glyphBar(5, 10, 10)).toBe('▰▰▰▰▰▱▱▱▱▱')
  const svg = progressSvg(3, 6, 160, '#d97757')
  expect(svg).toContain('class="track" x="0" y="1.5" width="160" height="1"')
  expect(svg).toContain('class="done" x="0" y="1" width="80.00" height="2"')
  expect(svg).toContain('height="1" fill="#d97757" fill-opacity="0.45"')
  expect(svg).not.toContain('#3fb950')
  expect(svg).toContain('viewBox="0 0 160 4"')
  expect(progressSvg(0, 6, 160, '#d97757')).not.toContain('class="done"')
  expect(progressSvg(4, 4, 160, '#3fb950')).toContain('width="160.00" height="2" rx="1" fill="#3fb950"')
})

const task = (title: string, done: number, total: number, solo?: boolean) => ({ title, steps: [], done, total, ...(solo === true ? { solo } : {}) })

/** A task in progress with that many agents on it. */
const on_ = (title: string, agents = 0, done = 1, total = 3) => ({
  task: task(title, done, total),
  step: `${title} step`,
  agents,
  crew: Array.from({ length: agents }, () => ({ kind: 'implementer', isLive: true })),
})

/** The rows of one plan's tasks in progress. */
/** The lines of a card with one plan. */
function activeLines(rows: BlockRows, phraseFor: BlockLines['phraseFor'], isUnderWay: boolean, aside?: Aside): ActiveLine[] {
  const active = [...rows.own.map(row => row.entry), ...rows.rest]
  return cardLines([{ rows, active, phraseFor, isUnderWay, isUnplaced: false }], aside)[0] ?? []
}

const rowsOf = (active: Parameters<typeof layoutBlocks>[0][number]) => layoutBlocks([active])[0]!

/** Each line as its kind and its text, dimmed spans in brackets, then its count. */
const drawn = (lines: ReturnType<typeof activeLines>) =>
  lines.map(line => `${line.kind} ${line.spans.map(span => (span.isDim === true && span.text !== '' ? `[${span.text}]` : span.text)).join('')}${line.count === undefined ? '' : ` | ${line.count}`}`)

test('activeLines gives each task in progress its name, its phrase dimmed, and its count apart', () => {
  const tents = on_('Task 6a: Tents')
  expect(drawn(activeLines(rowsOf([tents]), () => 'steady income', true))).toEqual(['active 6a Tents[ › steady income] | 1/3'])
  expect(drawn(activeLines(rowsOf([tents]), () => undefined, true))).toEqual(['active 6a Tents | 1/3'])
  expect(drawn(activeLines(rowsOf([{ task: task('solo', 0, 1, true), agents: 0, crew: [] }]), () => undefined, true))).toEqual(['active solo'])
  expect(activeLines(rowsOf([]), () => undefined, true)).toEqual([])
  const four = ['Task 1: A', 'Task 2: B', 'Task 3: C', 'Task 4: D'].map(title => on_(title))
  expect(drawn(activeLines(rowsOf(four), () => undefined, true))).toEqual(['active 1 A | 1/3', 'active 2 B | 1/3', 'active 3 C | 1/3', 'active 4 D | 1/3'])
})

test('activeLines, nobody at work: the task that comes next', () => {
  expect(drawn(activeLines(rowsOf([on_('Task 6a: Tents')]), () => 'steady income', false))).toEqual(['next next: 6a Tents › steady income | 1/3'])
  expect(activeLines(rowsOf([]), () => undefined, false)).toEqual([])
})

test('activeLines, five or more: the three with most agents, ties to the earlier, then the rest by phrase or name', () => {
  const six = [on_('Task 6a: Tents', 1), on_('Task 6b: Texts', 1), on_('Task 6c: Workshop', 2), on_('Task 6d: Patrol', 1), on_('Task 6e: Kitchen', 3), on_('Task 7: Play', 1)]
  const phrases: Record<string, string> = { 'Task 6b: Texts': 'mood shapes work pace', 'Task 7: Play': 'guard the camp' }
  expect(drawn(activeLines(rowsOf(six), entry => phrases[entry.task.title], true))).toEqual([
    'active 6a Tents | 1/3',
    'active 6c Workshop | 1/3',
    'branch   ├ ✎ implementer',
    'branch   └ ✎ implementer',
    'active 6e Kitchen[ ×3] | 1/3',
    'rest +3: [mood shapes work pace][ · ]6d Patrol[ · ][guard the camp]',
  ])
})

test('activeLines draws the agents of a task as its branches, an ended one marked and dimmed', () => {
  const tents = {
    task: task('Task 6a: Tents', 1, 3),
    agents: 2,
    crew: [
      { kind: 'agent-skills:implementer', work: 'Task 6a: fishing hut', isLive: true },
      { kind: 'skeptical-reviewer', isLive: true },
      { kind: 'implementer', work: 'first pass', isLive: false },
    ],
  }
  expect(drawn(activeLines(rowsOf([tents]), () => 'steady income', true))).toEqual([
    'active 6a Tents | 1/3',
    'branch [  ├ ✓ implementer › first pass]',
    'branch   ├ ✎ implementer › fishing hut',
    'branch   └ ⌕ skeptical-reviewer',
  ])
})

test('activeLines, no room for a tree: the task counts its agents, also in the line of the rest', () => {
  const three = on_('Task 6a: Tents', 3)
  const others = ['Task 1: A', 'Task 2: B', 'Task 3: C'].map(title => on_(title, 1))
  expect(drawn(activeLines(rowsOf([three, ...others]), () => 'steady income', true))[0]).toBe('active 6a Tents[ ×3 › steady income] | 1/3')
  // Two plans of five tasks: three lines each, the last for the rest.
  const five = [on_('Task 1: A', 3), on_('Task 2: B', 3), on_('Task 3: C', 2), on_('Task 4: D', 2), on_('Task 5: E', 1)]
  const rows = layoutBlocks([five, five])[0]!
  expect(drawn(activeLines(rows, entry => (entry.task.title === 'Task 3: C' ? 'guard' : undefined), true)).at(-1)).toBe('rest +3: [guard ×2][ · ]4 D ×2[ · ]5 E')
})

test('playSvg: a triangle that pulses inside its own drawing when moving, unless motion is reduced', () => {
  const moving = playSvg('#d97757', true)
  expect(moving).toContain('viewBox="0 0 10 10"')
  expect(moving).toContain('fill="#d97757"')
  expect(moving).toContain('<style>')
  expect(moving).toContain('animation:pulse 1.6s ease-in-out infinite')
  expect(moving).toContain('@keyframes pulse{50%{opacity:0.35}}')
  expect(moving).toContain('@media (prefers-reduced-motion: reduce){.play{animation:none}}')
  expect(moving).toBe(playSvg('#d97757', true))
  const still = playSvg('#d97757', false)
  expect(still).toContain('<path')
  expect(still).not.toContain('animation')
  expect(still).not.toContain('<style>')
})

const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

// The band above the prompt as a surface would mount it.
const BAND = {
  plugin: 'plan-progress',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
} as const

test('the mounted card shows title, headline, bar and the next task or the one in progress, and follows a tick', async ($, on) => {
  let files = 1
  let text = markdown(...CAMP_TASKS)
  let calls = 0
  const statuses: unknown[] = []
  const toasts: string[] = []
  // These hooks stand for the engine: one plan folder with one file.
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans') && files > 0
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', (_, e) => { statuses.push(e.text); return { value: undefined } })
  on('ui.toast', (_, e) => { toasts.push(e.text); return { value: undefined } })
  on('model.complete', () => { calls += 1; return { value: { isAnswered: false, reason: 'aborted' } } as never })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const mount = (surface: 'terminal' | 'desktop' | 'vscode', props: { hasSurvey?: boolean; isWorking?: boolean } = {}) =>
    $.ui.mount({ ...BAND, props: { ...BAND.props, ...props }, surface })
  type Card = Awaited<ReturnType<typeof mount>>
  const texts = async (card: Card) => (await card.findAll({ type: 'Text' })).map(found => found.text)
  const rows = async (card: Card) => joinCounts(await texts(card)).filter(text => /^[▶▷] /.test(text))

  await start()
  const terminal = await mount('terminal')
  expect(await rows(terminal)).toEqual(['▷ next: 6a 1/3'])
  expect(await texts(terminal)).toContain('Camp')
  expect(await texts(terminal)).toContain('▰◐▰◐◐▱')
  expect(await texts(terminal)).toContain('56% · 2/6')
  for (const surface of ['desktop', 'vscode'] as const) {
    const card = await mount(surface)
    expect(await rows(card), surface).toEqual(['▷ next: 6a 1/3'])
    expect(await texts(card), surface).toContain('Camp')
    expect(await texts(card), surface).toContain('56% · 2/6')
    const svg = await card.find({ type: 'Svg' })
    expect(svg?.props.alt, surface).toBe('2 of 6 tasks done')
    expect(svg?.props.source, surface).toBe(segmentsSvg(CAMP, 4000, '#d97757', IDLE))
    expect(svg?.props.height, surface).toBe(4)
    await card.unmount()
  }

  // A box of 3a ticked between two refreshes, on the same mount: 3a is now the task in progress.
  text = markdown(['Task 1', 'xx'], ['Task 3a', 'xx-'], ['Task 3', 'x'], ['Task 4', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--'])
  await start()
  expect(await rows(terminal)).toEqual(['▷ next: 3a 2/3'])
  await terminal.unmount()
  // The main conversation at work after that tick: the task is in progress.
  const working = await mount('terminal', { isWorking: true })
  expect(await rows(working)).toEqual(['▶ 3a 2/3'])
  expect(await texts(working)).toContain('▰▶▰◐◐▱')
  await working.unmount()

  // A finished plan has neither line, and asks nothing.
  text = markdown(['Task 1', 'xx'], ['Task 3a', 'xxx'], ['Task 3', 'x'], ['Task 4', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--'])
  await start()
  expect(toasts).toEqual(['✓ Task 3a (3/6)'])
  const answer = await $.command.run({ command: 'plan-progress', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(answer).toEqual({ text: 'Plan: docs/plans/camp.md (3/6 tasks).' })
  // One call for 6a's step, one for 3a's next one; 6a again is not asked twice.
  expect(calls).toBe(2)
  text = markdown(['Task 1', 'x'], ['Task 2', 'x'])
  await start()
  const finished = await mount('desktop')
  expect(await rows(finished)).toEqual([])
  expect(await texts(finished)).toContain('✓ 100% · 2/2')
  await finished.unmount()
  expect(calls).toBe(2)

  // The chain passes when a survey is up, or there is no plan.
  const survey = await mount('terminal', { hasSurvey: true })
  expect(await texts(survey)).toEqual(['engine band'])
  await survey.unmount()
  files = 0
  await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer', usage: { model: 'm', ...usage } })
  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const card = await mount(surface)
    expect(await texts(card), surface).toEqual(['engine band'])
    await card.unmount()
  }
  expect(statuses.length > 0 && statuses.every(status => status === undefined)).toBe(true)
})

test('a refresh that starts while the one that saw the tick still writes keeps the tick', async ($, on) => {
  let text = markdown(...CAMP_TASKS)
  let release: (() => void) | undefined
  let hold = false
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'aborted' } }) as never)
  on('state.set', async (_, e, next) => {
    const written = await next(e)
    if (hold && e.key === 'plans') {
      hold = false
      await new Promise<void>(resolve => { release = resolve })
    }
    return written
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await start()
  text = markdown(['Task 1', 'xx'], ['Task 3a', 'xx-'], ['Task 3', 'x'], ['Task 4', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--'])
  hold = true
  const older = start()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(release).toBeDefined()
  await start()
  release?.()
  await older
  const card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(joinCounts((await card.findAll({ type: 'Text' })).map(found => found.text))).toContain('▷ next: 3a 2/3')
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
  expect((await card.find({ type: 'Text', text: /^▷/ }))?.text).toBe('▷ next: Latest task')
  await card.unmount()
})

test('on every surface a live link draws the task in progress, and without one the next task, dimmed', async ($, on) => {
  let links: AgentLink[] = [{ agentId: 'a', path: PATH, isLive: true, task: 'Task 6c' }]
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: markdown(...CAMP_TASKS) }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'aborted' } }) as never)
  on('agent.list', () => ({ value: [{ id: 'a', status: 'running' }] }) as never)
  on('state.get', async (_, e, next) => {
    const read = await next(e)
    return e.key === 'links' ? { value: { value: { shape: 'links-4', value: links }, version: 1 } } as never : read
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const look = async (surface: 'terminal' | 'desktop' | 'vscode') => {
    const card = await $.ui.mount({ ...BAND, surface })
    const texts = await card.findAll({ type: 'Text' })
    const svgs = await card.findAll({ type: 'Svg' })
    const marks = svgs.filter(svg => svg.props.alt === 'in progress')
    const rows = texts.filter(found => /^([▶▷] |\d[a-z]?$)/.test(found.text))
    // The count drawn right after its row's text.
    const counts = rows.map(row => texts.slice(texts.indexOf(row)).find(found => found.text !== row.text && found.text !== '▶' && found.text !== '')).filter(found => found !== undefined)
    const glyph = texts.find(found => found.text === '▶')
    await card.unmount()
    return { rows: rows.map(row => row.text), dim: rows.map(row => row.props.dimColor === true), counts: counts.map(count => [count.text, count.props.dimColor]), marks, glyph, bar: svgs.find(svg => svg.props.alt !== 'in progress') }
  }

  const terminal = await look('terminal')
  expect(terminal.rows).toEqual(['▶ 6c'])
  expect(terminal.counts).toEqual([['0/2', true]])
  expect(terminal.glyph?.props.color).toBe('claude')
  expect(terminal.marks).toEqual([])
  for (const surface of ['desktop', 'vscode'] as const) {
    const card = await look(surface)
    expect(card.rows, surface).toEqual(['6c'])
    expect(card.counts, surface).toEqual([['0/2', true]])
    expect(card.marks.map(mark => [mark.props.source, mark.props.height]), surface).toEqual([[playSvg('#d97757', true), 10]])
    expect(card.bar?.props.source, surface).toBe(segmentsSvg(CAMP, 4000, '#d97757', tasks(CAMP, 'Task 6c')))
  }

  links = []
  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const card = await look(surface)
    expect(card.rows, surface).toEqual(['▷ next: 6a'])
    expect(card.counts, surface).toEqual([['1/3', true]])
    expect(card.dim, surface).toEqual([true])
    expect(card.marks, surface).toEqual([])
    expect(card.glyph, surface).toBeUndefined()
  }
})
