import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { stepTitleChars } from '../hooks/cards'
import { forgetRequest, rememberRequest } from '../hooks/language'
import {
  applyCount,
  applyReplan,
  askReplan,
  parseReplan,
  planBar,
  restMs,
  shouldReplan,
} from '../hooks/plan'
import type { PlanState } from '../hooks/plan'
import {
  MIN,
  fresh,
  PANE_PROPS,
  YES,
  NO,
  checkReply,
  settle,
  start,
  readCall,
  paneOf,
  askerOf,
  replanReply,
  planReply,
  replanEngine,
  resetReplies,
  headerOf,
  run,
  logSince,
  logOf,
  said,
} from './helpers/plan'

const FIVE = '1. Leer el código — 120 min\n2. Escribir el cambio — 15 min\n3. Probar — 10 min\n4. Corregir — 5 min\n5. Informar — 5 min'

/** A 5-step run whose Haiku answers plan checks with `answer(prompt)`; `prompts` collects the check prompts. */
function replayEngine(on: Parameters<TestBody>[1], answer: (prompt: string) => string, prompts: string[]) {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    if (prompt.includes('<next_step>')) {
      prompts.push(prompt)
    }
    const text = prompt.includes('<total_duration>')
      ? FIVE
      : prompt.includes('<similar_tasks>')
        ? 'minutes: 155'
        : prompt.includes('<next_step>')
          ? answer(prompt)
          : '?'
    return { value: { isAnswered: true, text, usage } }
  })
  return mock.clock(on)
}

const FIVE_TITLES = ['Leer el código', 'Escribir el cambio', 'Probar', 'Corregir', 'Informar']

/** Steps done as the card shows them: the index of the shown step title (5 when every step is done), or undefined. */
async function shownCount($: Parameters<TestBody>[0]): Promise<number | undefined> {
  const pane = await paneOf($)
  const head = await pane.find({ type: 'Text', text: new RegExp(`^(${FIVE_TITLES.join('|')}) \\d+% · `) })
  const wrapping = await pane.find({ type: 'Text', text: /^\d+% · finishing$/ })
  await pane.unmount()
  if (wrapping !== undefined) {
    return FIVE_TITLES.length
  }
  const index = FIVE_TITLES.findIndex(title => (head?.text ?? '').startsWith(`${title} `))
  return index < 0 ? undefined : index
}

// ~970 simulated 1 s ticks: 3.2 s alone at 0.1.2, ~4 s after 2026-12-01 (cause open, see the plan's Follow-ups), and
// past the kit's 5 s default when all test files run at once. Its own budget, assertions unchanged.
test('replay: a truthful Haiku follows the work to step 3 of 5 or later, one step per check', { timeoutMs: 15_000 }, async ($, on) => {
  const prompts: string[] = []
  let calls = 0
  let said = 0
  // The agent changes phase every 10 calls (~3 min): a truthful reader says yes once per phase.
  const clock = replayEngine(on, () => (Math.floor(calls / 10) > said ? ((said += 1), YES) : NO), prompts)
  await start($, clock)
  for (let i = 0; i < 48; i += 1) {
    calls += 1
    await $.tool.call(readCall(`r${i}`))
    await settle()
    await clock.advance(20_000)
    await settle()
  }
  expect(prompts.length).toBeGreaterThan(3)
  const count = (await shownCount($)) ?? 0
  expect(count).toBeGreaterThanOrEqual(3)
  expect(count).toBeLessThanOrEqual(prompts.length)
  // One step per yes, never a jump.
  expect(count).toBe(said)
})

test('replay: frozen activity (no new calls, clock +10 min) never moves the step, whatever Haiku says; a yes then moves exactly one step', async ($, on) => {
  const prompts: string[] = []
  const clock = replayEngine(on, () => YES, prompts)
  await start($, clock)
  for (let i = 0; i < 6; i += 1) {
    await clock.advance(MIN + 5000)
    await settle()
  }
  expect(prompts.length).toBeGreaterThan(0)
  expect(await shownCount($)).toBe(0)
  // One call arrives: the next check advances one step (v2 jumped to Haiku's number), then it freezes again.
  await $.tool.call(readCall('f1'))
  await settle()
  await clock.advance(MIN + 5000)
  await settle()
  expect(await shownCount($)).toBe(1)
  for (let i = 0; i < 6; i += 1) {
    await clock.advance(MIN + 5000)
    await settle()
  }
  expect(await shownCount($)).toBe(1)
})

test('parseReplan reads the steps after the current one, ninguno, and a list restarted at 1', () => {
  expect(parseReplan('3. Probar — 4 min\n4. Informar — 1 min', 3, 6)).toEqual([
    { title: 'Probar', minutes: 4 },
    { title: 'Informar', minutes: 1 },
  ])
  expect(parseReplan('ninguno', 3, 6)).toEqual([])
  expect(parseReplan('**Ninguno.**', 3, 6)).toEqual([])
  expect(parseReplan('none', 3, 6)).toEqual([])
  expect(parseReplan('**None.**', 3, 6)).toEqual([])
  expect(parseReplan('None\n3. A — 1 min', 3, 6)).toBeUndefined()
  expect(parseReplan(' **Ninguno** \n', 3, 6)).toEqual([])
  // Numbering that is neither `from` nor 1, a gap, too many lines, ninguno with lines, prose.
  expect(parseReplan('3. Probar — 4 min\n4. Informar — 1 min', 2, 6)).toBeUndefined()
  expect(parseReplan('3. Probar — 4 min\n5. Informar — 1 min', 3, 6)).toBeUndefined()
  expect(parseReplan('3. A — 1 min\n4. B — 1 min\n5. C — 1 min', 3, 2)).toBeUndefined()
  expect(parseReplan('ninguno\n3. X — 1 min', 3, 6)).toBeUndefined()
  expect(parseReplan('Quedan estos:\n3. X — 1 min', 3, 6)).toBeUndefined()
  expect(parseReplan('', 3, 6)).toBeUndefined()
  // A6: Haiku numbers from 1.
  expect(parseReplan('1. A — 2 min\n2. B — 1 min', 3, 6)).toHaveLength(2)
  expect(parseReplan('1. A — 2 min\n3. B — 1 min', 3, 6)).toBeUndefined()
})

test('applyReplan keeps done and current steps and preserves the old pending sum: the split changes, the total does not', () => {
  const plan = applyCount(fresh(), 1, 3 * MIN, 3 * MIN) as PlanState
  const oldSum = plan.steps.slice(2).reduce((sum, step) => sum + step.estMs, 0)
  const out = applyReplan(plan, [{ title: 'Probar', minutes: 3, criterion: 'las pruebas pasaron' }, { title: 'Informar', minutes: 1 }], 3 * MIN)
  expect(out.steps.slice(0, 2)).toEqual(plan.steps.slice(0, 2))
  expect(out.steps.map(step => step.title)).toEqual(['Leer el código', 'Escribir el cambio', 'Probar', 'Informar'])
  // The criterion is kept, `fixed` is gone, and 3:1 of the old 3 min sum.
  expect(out.steps[2]).toEqual({ title: 'Probar', estMs: 0.75 * oldSum, criterion: 'las pruebas pasaron' })
  expect(out.steps.map(step => (step as { fixed?: unknown }).fixed)).toEqual([undefined, undefined, undefined, undefined])
  expect(out.steps.slice(2).reduce((sum, step) => sum + step.estMs, 0)).toBe(oldSum)
  // The factor still applies once to what remains.
  expect(restMs(out)).toBe(restMs(plan))
})

test('applyReplan: the percent never goes down, a long or short reply cannot move the total, [] and a last current step return the same object', () => {
  const plan = applyCount(fresh(), 1, 2 * MIN, 2 * MIN) as PlanState
  const before = planBar(plan, 4 * MIN)
  for (const minutes of [0.1, 100]) {
    const out = applyReplan(plan, [{ title: 'Probar', minutes }], 4 * MIN)
    expect(restMs(out)).toBe(restMs(plan))
    expect(planBar(out, 4 * MIN)).toBeGreaterThanOrEqual(before)
  }
  const longer = applyReplan(plan, [{ title: 'Probar', minutes: 9 }, { title: 'Informar', minutes: 3 }], 4 * MIN)
  expect(planBar(longer, 4 * MIN)).toBeGreaterThanOrEqual(before)
  // ninguno keeps the plan; with the last step current there is nothing to rewrite.
  expect(applyReplan(plan, [], 4 * MIN)).toBe(plan)
  const final = applyCount(fresh(), 3, 6 * MIN, 6 * MIN) as PlanState
  expect(applyReplan(final, [{ title: 'Extra', minutes: 30 }], 6 * MIN)).toBe(final)
  // The total never passes 8 steps.
  const many = Array.from({ length: 12 }, (_, i) => ({ title: `P${i}`, minutes: 1 }))
  expect(applyReplan(plan, many, 4 * MIN).steps).toHaveLength(8)
})

test('shouldReplan: only after an advance and only when a step follows the new current one', () => {
  const plan = fresh()
  expect(shouldReplan(plan, true)).toBe(true)
  expect(shouldReplan(plan, false)).toBe(false)
  expect(shouldReplan(applyCount(plan, 2, 5 * MIN, 0) as PlanState, true)).toBe(true)
  // Current step is the last one (done + 1 === length): nothing follows.
  expect(shouldReplan(applyCount(plan, 3, 6 * MIN, 0) as PlanState, true)).toBe(false)
  expect(shouldReplan(applyCount(plan, 4, 8 * MIN, 0) as PlanState, true)).toBe(false)
})

test('askReplan sends the history, the steps done and the criteria, says minutes are a split, with 400 tokens', async () => {
  let seen: { prompt: string; maxTokens: number; timeoutMs?: number } = { prompt: '', maxTokens: 0 }
  const $ = askerOf(ask => {
    seen = ask as typeof seen
    return '3. Probar — 4 min\n4. Informar — 1 min'
  })
  const plan = applyCount(fresh(), 1, 3 * MIN, 3 * MIN) as PlanState
  const out = await askReplan($, { mission: 'Migrar', plan, elapsedMs: 4 * MIN, history: '- 2s ✓ Read a.md', id: 'a1' })
  expect(out).toHaveLength(2)
  expect(seen.maxTokens).toBe(400)
  expect(seen.prompt).toContain('split')
  expect(seen.prompt).toContain('<history>\n- 2s ✓ Read a.md\n</history>')
  expect(seen.prompt).toMatch(/<done_steps>\n1\. Leer el código · planned 2 min · actual 3 min\n<\/done_steps>/)
  expect(seen.prompt).toContain('<current_step>2. Escribir el cambio')
  expect(seen.prompt).toMatch(/<pending_steps>\n3\. Probarlo · split .* min\n4\. Documentar/)
  expect(seen.prompt.startsWith('A coding agent')).toBe(true)
  expect(seen.prompt).toContain('<example>')
  expect(seen.prompt).toContain('none</example>')
  const bad = await askReplan(askerOf(() => 'no sé') , { mission: 'Migrar', plan, elapsedMs: 4 * MIN, history: '', id: 'a1' })
  expect(bad).toBeUndefined()
})

// --- Replan wiring: a separate Haiku call after an applied check. ---

test('askReplan prompt: English markers kept as written, titles and criteria in the language rule, sample before the data', async () => {
  const prompts: string[] = []
  const $ = askerOf(ask => {
    prompts.push(ask.prompt)
    return 'none'
  })
  const plan = applyCount(fresh(), 1, 3 * MIN, 3 * MIN) as PlanState
  forgetRequest()
  try {
    await askReplan($, { mission: 'Migrar', plan, elapsedMs: 4 * MIN, history: '', id: 'a1' })
    const plain = prompts[0] ?? ''
    expect(plain).toContain('N. <title of up to 6 words> — M min — done when: <criterion visible in tool calls>, numbered from 3')
    expect(plain).toContain('stay exactly as written')
    expect(plain).toContain('titles and criteria are in English')
    expect(plain.endsWith('Write every title and every criterion in English; keep the numbers, "min", "done when:" and none exactly as written.')).toBe(true)
    expect(plain).not.toMatch(/listo cuando|ninguno|Reescribe|<mision>/)
    rememberRequest('Migra los servicios al nuevo esquema')
    await askReplan($, { mission: 'Migrar', plan, elapsedMs: 4 * MIN, history: '', id: 'a1' })
    const sampled = prompts[1] ?? ''
    expect(sampled.startsWith('<language_sample>')).toBe(true)
    expect(sampled).toContain('titles and criteria are in the language of <language_sample>')
    expect(sampled.indexOf('<language_sample>')).toBeLessThan(sampled.indexOf('<mission>'))
  } finally {
    forgetRequest()
  }
})

test('overrun replay: a last step 15 min past its estimate with Haiku always saying no grows in code, never replans, the percent never drops', async ($, on) => {
  resetReplies()
  planReply.text = '1. Leer — 1 min\n2. Editar — 1 min\n3. Probar — 1 min'
  const prompts: string[] = []
  const kinds: string[] = []
  const clock = replanEngine(on, prompts, kinds)
  replanReply.text = 'ninguno'
  await start($, clock)
  const before = await logOf($)
  for (const id of ['o1', 'o2']) {
    await $.tool.call(readCall(id))
    await settle()
    await clock.advance(61_000)
    await settle()
  }
  expect(await headerOf($)).toMatch(/^Probar \d+% · /)
  checkReply.text = NO
  const checksBefore = kinds.filter(kind => kind === 'C').length
  const repliesBefore = kinds.filter(kind => kind === 'H').length
  let lastPercent = 0
  const leftMin: number[] = []
  for (let spent = 0; spent < 17 * MIN; spent += 30_000) {
    await clock.advance(30_000)
    await settle()
    const head = (await headerOf($)) ?? ''
    const percent = Number(/(\d+)% · /.exec(head)?.[1])
    expect(percent).toBeGreaterThanOrEqual(lastPercent)
    lastPercent = percent
    leftMin.push(head.includes('<1 min') ? 0 : Number(/~(\d+) min$/.exec(head)?.[1]))
  }
  // The time left grew past the "~1 min" of a stalled step, and checks backed off.
  expect(Math.max(...leftMin)).toBeGreaterThanOrEqual(4)
  expect(leftMin.at(-1)).toBeGreaterThan(1)
  const checks = kinds.filter(kind => kind === 'C').length - checksBefore
  expect(checks).toBeGreaterThan(2)
  expect(checks).toBeLessThanOrEqual(8)
  // Replans follow advances only: a stalled step never replans.
  expect(kinds.filter(kind => kind === 'H').length).toBe(repliesBefore)
  expect((await logSince($, before)).some(line => /plan check overdue done=no .*→ grown/.test(line))).toBe(true)
})

test('M1: an overdue check answered sí without new calls still grows the step, and so does one that throws', async ($, on) => {
  resetReplies()
  const kinds: string[] = []
  const clock = replanEngine(on, [], kinds)
  await start($, clock)
  const before = await logOf($)
  // No call at all: a sí cannot advance (G1), and the overdue step (2 min) grows instead.
  await run(clock, 3 * MIN)
  expect(kinds.join('')).toMatch(/^C/)
  expect((await logSince($, before)).some(line => /plan check overdue done=yes .*→ grown/.test(line))).toBe(true)
  expect((await logSince($, before)).some(line => /plan step 1 kept: no new calls/.test(line))).toBe(true)
  expect(await headerOf($)).toMatch(/^Leer el código \d+% · ~(\d+) min$/)
  // A thrown check on an overdue step grows it as well.
  const mid = await logOf($)
  checkReply.fails = true
  await run(clock, 6 * MIN)
  expect((await logSince($, mid)).some(line => /plan check overdue done=\? .*→ grown/.test(line))).toBe(true)
})

test('M3: a sí whose evidence is ninguna, or shares no word with the calls, does not advance', async ($, on) => {
  resetReplies()
  const clock = replanEngine(on, [], [])
  await start($, clock)
  const before = await logOf($)
  await $.tool.call(readCall('g1'))
  await settle()
  checkReply.text = 'evidence: none\ndone: yes'
  await clock.advance(61_000)
  await settle()
  expect(await headerOf($)).toMatch(/^Leer el código /)
  expect((await logSince($, before)).some(line => /done=yes .*→ kept.*evidence not in the calls/.test(line))).toBe(true)
  await $.tool.call(readCall('g2'))
  await settle()
  checkReply.text = 'evidence: I will plan, edit and verify\ndone: yes'
  await clock.advance(61_000)
  await settle()
  expect(await headerOf($)).toMatch(/^Leer el código /)
})

test('M7: two advances a minute apart replan once', async ($, on) => {
  resetReplies()
  const kinds: string[] = []
  const clock = replanEngine(on, [], kinds)
  await start($, clock)
  const before = await logOf($)
  for (const id of ['m1', 'm2']) {
    await $.tool.call(readCall(id))
    await settle()
    await clock.advance(61_000)
    await settle()
  }
  expect(await headerOf($)).toMatch(/^Probarlo|^Probar y corregir/)
  expect(kinds.join('')).toBe('CHC')
  expect((await logSince($, before)).some(line => /plan replan skipped/.test(line))).toBe(true)
})

test('a step change replans from the plan the check produced: the next pending step follows the current one, no duplicate (A3)', async ($, on) => {
  resetReplies()
  const prompts: string[] = []
  const kinds: string[] = []
  const clock = replanEngine(on, prompts, kinds)
  await start($, clock)
  await $.tool.call(readCall('c1'))
  await settle()
  await clock.advance(60_000)
  await settle()
  expect(kinds.join('')).toBe('CH')
  const replan = prompts.find(prompt => prompt.includes('<history>')) ?? ''
  expect(replan).toContain('<current_step>2. Escribir el cambio')
  expect(replan).toMatch(/<done_steps>\n1\. Leer el código · planned 2 min · actual 1 min\n<\/done_steps>/)
  expect(replan).toMatch(/<pending_steps>\n3\. Probarlo · split \S+ min\n4\. Documentar/)
  expect(await headerOf($)).toMatch(/^Escribir el cambio \d+% · /)
  // The next step shown is the replanned one.
  checkReply.text = YES
  await $.tool.call(readCall('c2'))
  await settle()
  await run(clock, 4 * MIN)
  expect(await headerOf($)).toMatch(/^Probar y corregir \d+% · /)
})

test('a replan answer that arrives after the step moved again is dropped (seq)', async ($, on) => {
  resetReplies()
  const prompts: string[] = []
  const kinds: string[] = []
  const clock = replanEngine(on, prompts, kinds)
  let release: () => void = () => undefined
  replanReply.gate = new Promise<void>(resolve => {
    release = resolve
  })
  await start($, clock)
  await $.tool.call(readCall('d1'))
  await settle()
  await clock.advance(60_000)
  await settle()
  expect(kinds.join('')).toBe('CH')
  // While the replan waits, another check advances the step to 3.
  checkReply.text = YES
  await $.tool.call(readCall('d2'))
  await settle()
  await run(clock, 4 * MIN)
  expect(kinds.filter(kind => kind === 'H')).toHaveLength(1)
  replanReply.text = '3. Zeta — 4 min'
  release()
  await settle()
  await settle()
  // The advance that landed while the replan was in flight gets its own replan once the first one ends.
  expect(kinds.filter(kind => kind === 'H')).toHaveLength(2)
  // The late answer is dropped: the step after "Probarlo" is still the plan's own "Documentar", not "Zeta".
  replanReply.text = 'ninguno'
  checkReply.text = YES
  await $.tool.call(readCall('d3'))
  await settle()
  await run(clock, 4 * MIN)
  expect(await headerOf($)).toMatch(/^Documentar \d+% · /)
})

test('a replan answer 15 s late never lowers the shown percent (A5)', async ($, on) => {
  resetReplies()
  const clock = replanEngine(on, [])
  let release: () => void = () => undefined
  replanReply.gate = new Promise<void>(resolve => {
    release = resolve
  })
  replanReply.text = '3. Probar — 0.2 min'
  await start($, clock)
  await $.tool.call(readCall('l1'))
  await settle()
  await clock.advance(60_000)
  await settle()
  await clock.advance(15_000)
  await settle()
  const before = Number(/(\d+)% /.exec((await headerOf($)) ?? '')?.[1])
  release()
  await settle()
  await settle()
  const after = Number(/(\d+)% /.exec((await headerOf($)) ?? '')?.[1])
  expect(before).toBeGreaterThan(0)
  expect(after).toBeGreaterThanOrEqual(before)
})

test('the header ends in the time left even with a 40-character step title (A7)', async ($, on) => {
  resetReplies()
  const clock = replanEngine(on, [])
  planReply.text = '1. Leer la conversión completa del repositorio entero — 2 min\n2. Escribir — 5 min\n3. Probar — 3 min'
  await start($, clock)
  const head = await headerOf($)
  // A 60-column vscode pane has no spare room: the default 26.
  expect(head).toMatch(/^Leer la conversión comple… \d+% · ~\d+ min$/)
  // An 80-column one gives the title a little more, never all of it, and keeps the time.
  const wide = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: { ...PANE_PROPS, bodyColumns: 80 } } as never)
  const wideHead = (await wide.find({ type: 'Text', text: /\d+% · ~\d+ min$/ }))?.text
  await wide.unmount()
  expect(wideHead).toMatch(/^Leer la conversión completa del repos… \d+% · ~\d+ min$/)
})

test('the step title takes a little of the free room: never under 26, never over 38, 26 without a width', () => {
  expect(stepTitleChars(undefined, 'x'.repeat(40))).toBe(26)
  // Narrow: the default.
  expect(stepTitleChars(50, 'x'.repeat(40))).toBe(26)
  // Some room: what is left less a margin of 10.
  expect(stepTitleChars(80, 'x'.repeat(40))).toBe(30)
  // Wide: capped.
  expect(stepTitleChars(200, 'x'.repeat(40))).toBe(38)
})

test('a replan whose reply does not parse keeps the plan', async ($, on) => {
  resetReplies()
  const kinds: string[] = []
  const clock = replanEngine(on, [], kinds)
  replanReply.text = 'creo que quedan dos pasos'
  await start($, clock)
  await $.tool.call(readCall('k1'))
  await settle()
  await clock.advance(60_000)
  await settle()
  expect(kinds.join('')).toBe('CH')
  checkReply.text = YES
  await $.tool.call(readCall('k2'))
  await settle()
  await run(clock, 4 * MIN)
  expect(await headerOf($)).toMatch(/^Probarlo \d+% · /)
})
