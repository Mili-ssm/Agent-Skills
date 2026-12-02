import { expect, test } from 'claude-code/testing'
import { formatRemaining, remainingOf } from '../hooks/format'
import { cleanPhrase } from '../hooks/reply'
import {
  estimateKey,
  minutesOf,
  progressOf,
  waitLabel,
} from '../hooks/waiting'
import {
  BAND,
  notice,
  PANE,
  done,
  engine,
  BENCH,
  haiku,
  sample,
} from './helpers/waiting'

test('a phrase is dropped for talking about the request only when it starts so', () => {
  expect(cleanPhrase('Parses the user message format')).toBe('Parses the user message format')
  expect(cleanPhrase('Checks what the user wants to see')).toBe('Checks what the user wants to see')
  expect(cleanPhrase('The user asks for tests')).toBe('')
})

test('keys, labels and progress', () => {
  expect(estimateKey('shell', { command: 'cd /x && cargo bench --release -p core' })).toBe('bash:cargo bench --release -p core')
  expect(estimateKey('shell', { command: "cat > $S <<'EOF'\nbody", description: 'Write the script' })).toBe('bash:write the script')
  expect(estimateKey('shell', { command: "cat  > $S <<'EOF'\nbody" })).toBe("bash:cat > $s <<'eof'")
  expect(minutesOf('3,5')).toBe(210_000)
  expect(minutesOf('muchos')).toBeUndefined()
  expect(cleanPhrase('"Ejecuta los tests."\nextra')).toBe('Ejecuta los tests')
  expect(estimateKey('monitor', { description: ' Watch CI ' })).toBe('monitor:watch ci')
  expect(waitLabel('shell', { command: 'cargo bench\nmore' })).toBe('cargo bench')
  expect(waitLabel('shell', { command: 'x', description: 'Run the bench' })).toBe('Run the bench')
  expect(progressOf(90_000, 180_000)).toBe(0.5)
  expect(progressOf(400_000, 180_000)).toBe(0.99)
  expect(progressOf(5000, undefined)).toBeUndefined()
})

test('the main agent card shows once the turn ends, counts up, and goes with the work', async ($, on) => {
  const clock = engine(on)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  // The turn still runs, but the wait is open: the card shows, labelled as background work.
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · en segundo plano/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Claude · esperando/ })).toBeUndefined()
  await ui.unmount()

  await $.turn.complete(done)
  await clock.advance(72_000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · esperando/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /opus-5-5/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Run the bench/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /bash · en segundo plano/ })).toBeDefined()
  expect(await ui.findAll({ type: 'Text', text: /Run the bench/ })).toHaveLength(1)
  // No sample yet: the elapsed time sits by the model, no percentage on the right.
  expect((await ui.find({ type: 'Text', text: /opus-5-5/ }))?.text).toBe('opus-5-5 · 1m 12s')
  expect(await ui.find({ type: 'Text', text: /≈/ })).toBeUndefined()
  await ui.unmount()
  // VS Code (the surface some app panels report) carries the main agent's card in its band too.
  const vscodeUi = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await vscodeUi.find({ type: 'Text', text: /Claude · esperando/ })).toBeDefined()
  // The clock moves the card.
  await clock.advance(3000)
  expect((await vscodeUi.find({ type: 'Text', text: /opus-5-5/ }))?.text).toBe('opus-5-5 · 1m 15s')
  await vscodeUi.unmount()

  // The pane lists it as it lists any running agent.
  const pane = await $.ui.mount(PANE as never)
  expect(await pane.find({ type: 'Text', text: /Claude · esperando/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /Run the bench/ })).toBeDefined()
  await pane.unmount()

  // The work ends: the notification clears the card.
  await $.prompt.submit(notice('b1', 'completed') as never)
  // The wait is gone and the cycle is idle: the card stays as the done one, green, until the next prompt.
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · listo/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^◆$/ }))?.props.color).toBe('success')
  await ui.unmount()
  await clock.advance(60_000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · listo/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /esperando/ })).toBeUndefined()
  await ui.unmount()
})

test('a recorded sample gives the estimate and the progress', async ($, on) => {
  const saved: Record<string, unknown> = { 'wait-samples': [100_000, 180_000, 240_000].map(durationMs => ({ summary: 'Run the bench', durationMs, at: 1 })) }
  const clock = engine(on, saved)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(90_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /opus-5-5/ }))?.text).toBe('opus-5-5 · 1m 30s')
  await ui.unmount()

  // It finishes after 4 minutes: the duration joins the samples.
  await clock.advance(150_000)
  await $.prompt.submit(notice('b1', 'completed') as never)
  expect((saved['wait-samples'] as { durationMs: number }[]).map(item => item.durationMs)).toEqual([100_000, 180_000, 240_000, 240_000])
})

test('a new turn hides the card, a monitor event keeps its wait, and a killed task teaches nothing', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = engine(on, saved)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Monitor', description: 'Watch CI', timeout_ms: 300000, command: 'gh run watch' })
  await $.turn.complete(done)
  await clock.advance(5000)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Watch CI/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /monitor · en segundo plano/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Claude · esperando/ })).toBeDefined()
  await ui.unmount()

  // An event line wakes the model: new turn, no card; it ends, the card is back.
  await $.prompt.submit(notice('m1') as never)
  await $.turn.start({ text: '', turnId: 't2' })
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /esperando/ })).toBeUndefined()
  await ui.unmount()
  await $.turn.complete({ ...done, turnId: 't2' })
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Watch CI/ })).toBeDefined()
  await ui.unmount()

  await clock.advance(10_000)
  await $.prompt.submit(notice('m1', 'killed') as never)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /esperando/ })).toBeUndefined()
  await ui.unmount()
  expect(saved['wait-durations:monitor:watch ci']).toBeUndefined()
})

test('a background agent is waited on until its turn ends', async ($, on) => {
  const clock = engine(on, { 'wait-durations:agent:Explore': [100_000, 180_000, 240_000] })
  on('agent.spawn', (_, e) => ({ model: 'claude-haiku-5-5', agentId: e.tool_use_id === 'tu2' ? 'a2' : 'a1' }))
  on('model.complete', () => ({
    value: { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({
    tool_use_id: 'tu1',
    prompt: 'Review it',
    description: 'Review the diff',
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  } as never)
  await $.turn.complete(done)
  await clock.advance(2000)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · esperando/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /esperando a Explore/ })).toBeDefined()
  // Even with a history, the wait on an agent has no right datum: the agent's own card carries it.
  expect(await ui.find({ type: 'Text', text: /≈/ })).toBeUndefined()
  await ui.unmount()

  // A second agent: the detail counts them instead of naming one.
  await $.agent.spawn({
    tool_use_id: 'tu2',
    prompt: 'More',
    description: 'Other',
    subagentType: 'Plan',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  } as never)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /esperando a 2 agentes/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /esperando a Explore/ })).toBeUndefined()
  await ui.unmount()
  await $.turn.complete({ ...done, agentId: 'a2', turnId: 's2' })

  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's1' })
  await clock.advance(5000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /esperando/ })).toBeUndefined()
  await ui.unmount()
})

test('formatRemaining and remainingOf', () => {
  expect(formatRemaining(45_000)).toBe('<1 min')
  expect(formatRemaining(180_000)).toBe('~3 min')
  expect(formatRemaining(65 * 60_000)).toBe('~1 h 5 min')
  expect(formatRemaining(120 * 60_000)).toBe('~2 h')
  // elapsed × (1 − p) / p; none without an estimate or at 5% and under.
  expect(remainingOf(120_000, 40)).toBe('~3 min')
  expect(remainingOf(120_000, 5)).toBe('~38 min')
  expect(remainingOf(120_000, 3)).toBe('?1 h 5 min')
  expect(remainingOf(120_000, 0.5)).toBeUndefined()
  expect(remainingOf(120_000, undefined)).toBeUndefined()
})

test('the main agent card comes first, stands out, and shows the time left', async ($, on) => {
  const saved: Record<string, unknown> = { 'wait-samples': [{ summary: 'Run the bench', durationMs: 180_000, at: 1 }] }
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  const clock = engine(on, saved)
  await $.agent.spawn({
    tool_use_id: 'tu1',
    prompt: 'Find where sessions are created',
    description: 'Find session creation',
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: false,
    fork: false,
  } as never)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(90_000)

  for (const surface of ['desktop', 'pane'] as const) {
    const ui = surface === 'pane' ? await $.ui.mount(PANE as never) : await $.ui.mount({ ...BAND, surface: 'desktop' })
    const texts = (await ui.findAll({ type: 'Text' })).map(item => item.text)
    const main = texts.findIndex(text => /Claude · esperando/.test(text))
    const other = texts.findIndex(text => /Explore/.test(text))
    expect(main).toBeGreaterThanOrEqual(0)
    expect(other).toBeGreaterThan(main)
    const name = await ui.find({ type: 'Text', text: /Claude · esperando/ })
    expect(name?.props.weight).toBe('bold')
    expect(name?.text).toBe('Claude · esperando')
    expect((await ui.find({ type: 'Text', text: /^◆$/ }))?.props.color).toBe('#6ba3e6')
    // 50% at 90 s: 90 s left.
    expect(await ui.find({ type: 'Text', text: /≈50% · ~2 min/ })).toBeDefined()
    // The wait is blue, its thin line too.
    expect(String((await ui.find({ type: 'Svg' }))?.props.source)).toContain('#4f8fd8')
    await ui.unmount()
  }
})

const RAW = { tool: 'Bash', command: "cat > $S <<'EOF'\nbody\nEOF", run_in_background: true } as const

test('with a description Haiku writes no label; a guessed estimate draws the line and time left', async ($, on) => {
  const clock = engine(on)
  const prompts: string[] = []
  haiku(on, 'minutos: 4', prompts)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  // Just before the 50% re-ask (2 of 4 minutes) so the first estimate alone is asked.
  await clock.advance(119_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).not.toContain('description:')
  expect(await ui.find({ type: 'Text', text: /Run the bench/ })).toBeDefined()
  // 119 s of 4 minutes: 50%, 2 min left.
  expect(await ui.find({ type: 'Text', text: /≈50% · ~2 min/ })).toBeDefined()
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})

// Both spellings of the label marker are read: the prompt asks for `description:`, Haiku may answer `descripcion:`.
for (const [marker, phrase] of [['descripcion', 'Escribe el script de prueba'], ['description', 'Writes the test script']] as const) {
test(`without a description Haiku names the wait (${marker}: marker) and, in its own call, estimates its duration`, async ($, on) => {
  const clock = engine(on)
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    const text = prompt.includes('<tareas_parecidas>') ? 'minutos: 10' : `${marker}: ${phrase}`
    return { value: { isAnswered: true, text, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(RAW)
  await $.turn.complete(done)
  await clock.advance(300_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: new RegExp(phrase) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  await ui.unmount()
})
}

test('a long thinking reply still names the wait from its whole descripcion line (2026-11-06)', async ($, on) => {
  const clock = engine(on)
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    // output_tokens counts the thinking and reached the real cap, but the descripcion line ended before the cut.
    const text = prompt.includes('<tareas_parecidas>') ? 'minutos: 10' : `descripcion: Escribe el script de prueba\n${'El script prepara los datos y '.repeat(12)}y`
    return { value: { isAnswered: true, text, usage: { input_tokens: 0, output_tokens: 80 + 2048, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(RAW)
  await $.turn.complete(done)
  await clock.advance(300_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Escribe el script de prueba/ })).toBeDefined()
  await ui.unmount()
})

test('a recorded median wins over the guess', async ($, on) => {
  const clock = engine(on, { 'wait-samples': [{ summary: 'Run the bench', durationMs: 180_000, at: 1 }] })
  haiku(on, '60')
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(90_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈50% · ~2 min/ })).toBeDefined()
  await ui.unmount()
})

test('past the estimate the card says so', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'minutos: 1', [], false)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(150_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈99% · más de lo previsto/ })).toBeDefined()
  await ui.unmount()
})

test('within 15 s of the estimate the card is not overdue; past it is', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'minutos: 1', [], false)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(70_000)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈99% · <1 min/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /más de lo previsto/ })).toBeUndefined()
  await ui.unmount()
  await clock.advance(6_000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈99% · más de lo previsto/ })).toBeDefined()
  await ui.unmount()
})

test('with no estimate at all only the empty track is drawn', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'no idea')
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(5000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈/ })).toBeUndefined()
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})
