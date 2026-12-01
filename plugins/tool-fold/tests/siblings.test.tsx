import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { rescaleSteps } from '../hooks/sibling-plans'

// Real timers only to yield the event loop: the kit's clock (`mock.clock`) moves when told to; the host declares no timers for a mod.
declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

const MIN = 60_000
const USAGE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const BRIEF = 'Review GitHub issue about the pagination bug in the viewer module and report whether it is valid, with the files involved'
const PLAN_A = '1. Leer el issue — 1 min\n2. Revisar el código — 4 min\n3. Probar — 3 min\n4. Informar — 2 min'
const PLAN_B = '1. Leer — 2 min\n2. Revisar — 5 min\n3. Informar — 3 min'

const spawn = (n: number, subagentType: string, prompt: string) =>
  ({
    tool_use_id: `tu${n}`,
    prompt,
    description: 'Review issue',
    subagentType,
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  }) as never

type Gate = { open: () => void; wait: Promise<void> }
const gate = (): Gate => {
  let open = () => {}
  const wait = new Promise<void>(resolve => {
    open = resolve
  })
  return { open, wait }
}
/** Waits for `condition` by yielding to the event loop; no fixed sleep, the deadline only turns a hang into a failure. */
async function until(condition: () => boolean | Promise<boolean>) {
  for (let turn = 0; turn < 2000; turn++) {
    if (await condition()) {
      return
    }
    await new Promise(resolve => setTimeout(resolve, 1))
  }
  throw new Error('condition not reached')
}
/** Event-loop turns for work that has no observable end (a run reaching its plan ask) once what it waits on is done. */
const flush = async () => {
  for (let turn = 0; turn < 20; turn++) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}

type Holds = { plan?: Gate; secondEstimate?: Gate }

/** Haiku answers the estimate with 10 min (a plan is then asked) and each plan ask with the next of `plans` (a non-string fails the call); `holds.plan` keeps the plan answers pending until the test opens its gate, `holds.secondEstimate` the second run's estimate. */
function engine(on: Parameters<TestBody>[1], plans: unknown[], minutes: string[] = ['minutos: 10'], holds: Holds = {}) {
  let spawned = 0
  const counts = { estimates: 0 }
  const asks: string[] = []
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `s${++spawned}` }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', async (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    if (prompt.includes('<duracion_total>')) {
      asks.push(prompt)
      const next = plans[asks.length - 1]
      await holds.plan?.wait
      return typeof next === 'string' ? { value: { isAnswered: true, text: next, usage: USAGE } } : { value: { isAnswered: false, reason: 'api-error', status: 529, error: 'x', usage: USAGE } } as never
    }
    if (prompt.includes('<tareas_parecidas>')) {
      const index = counts.estimates++
      if (index === 1) {
        await holds.secondEstimate?.wait
      }
      return { value: { isAnswered: true, text: minutes[index] ?? minutes[0], usage: USAGE } } as never
    }
    return { value: { isAnswered: true, text: '?', usage: USAGE } } as never
  })
  return { clock: mock.clock(on), asks, counts }
}

/** Spawns two runs `gapMs` apart and waits until the pane draws `headers` plan headers; returns them. */
async function pair($: Parameters<TestBody>[0], clock: ReturnType<typeof mock.clock>, gapMs: number, headers = 2, typeB = 'Explore', briefB = BRIEF) {
  await $.agent.spawn(spawn(1, 'Explore', BRIEF))
  await clock.advance(gapMs)
  await $.agent.spawn(spawn(2, typeB, briefB))
  await until(async () => (await titles($)).length >= headers)
  return titles($)
}

const PANE = { plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: { title: 'Agentes', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 12 }, view: {} } } as never

/** The plan headers of the pane, one per run with a plan, as `<step title> · ~N min`. */
async function titles($: Parameters<TestBody>[0]): Promise<string[]> {
  const pane = await $.ui.mount(PANE)
  const texts = (await pane.findAll({ type: 'Text' })).map(item => String(item.text))
  await pane.unmount()
  // The card header of a run with a plan: its step title, percent and estimate.
  return texts.filter(text => /^.+ \d+% · ~\d+ min$/.test(text)).map(text => text.replace(/ \d+% · /, ' · '))
}

test('a sibling spawned 10 s later reuses the plan, rescaled to its own estimate', async ($, on) => {
  const { clock, asks } = engine(on, [PLAN_A, PLAN_B], ['minutos: 10', 'minutos: 20'])
  const heads = await pair($, clock, 10_000)
  expect(asks).toHaveLength(1)
  // Same steps, the second run's own 20 min instead of the sibling's 10.
  expect(heads).toEqual(['Leer el issue · ~10 min', 'Leer el issue · ~20 min'])
  expect(((await $.command.run({ command: 'agents-debug' } as never)).text as string).match(/^ +s2 plan reused from s1$/m)).not.toBeNull()
})

test('the sibling plan is shared while the first ask is still in flight, not only once answered', async ($, on) => {
  const plan = gate()
  const { asks, counts } = engine(on, [PLAN_A, PLAN_B], ['minutos: 10'], { plan })
  await $.agent.spawn(spawn(1, 'Explore', BRIEF))
  await $.agent.spawn(spawn(2, 'Explore', BRIEF))
  // Both estimates are in and the first ask is pending: the second run must find it, not ask.
  await until(() => counts.estimates === 2 && asks.length === 1)
  await flush()
  expect(asks).toHaveLength(1)
  plan.open()
  await until(async () => (await titles($)).length === 2)
  expect(asks).toHaveLength(1)
  expect(await titles($)).toEqual(['Leer el issue · ~10 min', 'Leer el issue · ~10 min'])
})

test('a sibling spawned in the window asks for its own plan once the first plan is past the prune horizon', { timeoutMs: 30_000 }, async ($, on) => {
  const secondEstimate = gate()
  const { clock, asks, counts } = engine(on, [PLAN_A, PLAN_B], ['minutos: 10'], { secondEstimate })
  await $.agent.spawn(spawn(1, 'Explore', BRIEF))
  await until(async () => (await titles($)).length === 1)
  await clock.advance(10_000)
  await $.agent.spawn(spawn(2, 'Explore', BRIEF))
  await until(() => counts.estimates === 2)
  // Advancing 11 min resolves every poll wait on the way (about 8 s of real time, hence the longer timeout; per-tick cost, plan task 4). The line-107 test is the positive control: same setup without the advance reuses the plan. The second run's estimate is pending while the clock passes the horizon (10 windows) after the first plan was registered.
  await clock.advance(11 * MIN)
  secondEstimate.open()
  await until(async () => (await titles($)).length === 2)
  // Within the window by spawn time, the first plan would have been reused had it not been pruned.
  expect(asks).toHaveLength(2)
})

// Estimates of the two runs, their gap and whether the second reuses the first plan (ratio limit 2).
const RATIOS: [string, string, string, boolean][] = [
  ['1.5x', 'minutos: 10', 'minutos: 15', true],
  ['~10x', 'minutos: 6', 'minutos: 59', false],
]
for (const [name, first, second, reuses] of RATIOS) {
  test(`a sibling estimate ${name} the first ${reuses ? 'reuses' : 'does not reuse'} its plan`, async ($, on) => {
    const { clock, asks } = engine(on, [PLAN_A, PLAN_B], [first, second])
    const heads = await pair($, clock, 10_000)
    expect(asks).toHaveLength(reuses ? 1 : 2)
    const minutes = (text: string) => text.slice(9)
    expect(heads).toEqual([`Leer el issue · ~${minutes(first)} min`, `${reuses ? 'Leer el issue' : 'Leer'} · ~${minutes(second)} min`])
  })
}

const SEPARATE: [string, number, string, string][] = [
  ['a different type', 10_000, 'general-purpose', BRIEF],
  ['spawned 90 s apart', 90_000, 'Explore', BRIEF],
  ['dissimilar briefs', 10_000, 'Explore', 'Rename every css class in the stylesheet bundle and compile the landing page translations'],
]
for (const [name, gap, type, brief] of SEPARATE) {
  test(`${name}: each run asks for its own plan`, async ($, on) => {
    const { clock, asks } = engine(on, [PLAN_A, PLAN_B])
    expect(await pair($, clock, gap, 2, type, brief)).toEqual(['Leer el issue · ~10 min', 'Leer · ~10 min'])
    expect(asks).toHaveLength(2)
  })
}

test('a failed sibling ask makes the waiting run ask on its own', async ($, on) => {
  const { clock, asks } = engine(on, [undefined, PLAN_B])
  // The first run's ask fails (no plan, plain estimate); the second asked for itself.
  expect(await pair($, clock, 0, 1)).toEqual(['Leer · ~10 min'])
  expect(asks).toHaveLength(2)
})

test('rescaleSteps keeps the sum and gives each step at least a minute', () => {
  const steps = [
    { title: 'a', minutes: 1 },
    { title: 'b', minutes: 10 },
    { title: 'c', minutes: 1 },
  ]
  for (const eta of [5 * MIN, 7 * MIN + 333, 20 * MIN]) {
    const ms = rescaleSteps(steps, eta).map(step => step.minutes * MIN)
    expect(Math.round(ms.reduce((sum, value) => sum + value, 0))).toBe(eta)
    expect(ms.every(value => value >= MIN - 1)).toBe(true)
  }
})

test('rescaleSteps with less than a minute per step spreads the estimate proportionally and keeps the sum', () => {
  const steps = [
    { title: 'a', minutes: 1 },
    { title: 'b', minutes: 3 },
    { title: 'c', minutes: 1 },
  ]
  const ms = rescaleSteps(steps, 2 * MIN + 1).map(step => step.minutes * MIN)
  expect(Math.round(ms.reduce((sum, value) => sum + value, 0))).toBe(2 * MIN + 1)
  expect(ms[1]).toBeGreaterThan(ms[0] as number)
  expect(ms.every(value => value >= 0)).toBe(true)
})
