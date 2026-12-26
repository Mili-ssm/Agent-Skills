import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { estimateInput } from '../hooks/agent-progress'
import { AGENT_ICONS, STATE_COLOR, iconOf, progressSvg, stateOf } from '../hooks/cards'
import { FAMILY_COLOR, commandOf, countsLine, describeStep, dotColor, estimateOf, formatDuration } from '../hooks/format'
import { median } from '../hooks/estimates'

// Real time: the kit's own clock (`mock.clock`) only moves when told to; the host declares no timers for a mod.
declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

// The Agent call's row as a surface would mount it.
const ROW = {
  plugin: 'tool-fold',
  component: 'ToolUse',
  requestId: 'tu1',
  props: {
    tool_use_id: 'tu1',
    tool: 'Agent',
    input: { description: 'Find session creation' },
    isRunning: true,
    isErrored: false,
    isInterrupted: false,
  },
} as const

// A spawn as the engine raises it for a model's Agent call.
const SPAWN = {
  tool_use_id: 'tu1',
  prompt: 'Find where sessions are created',
  description: 'Find session creation',
  subagentType: 'Explore',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-opus-5-5',
  background: false,
  fork: false,
} as const

const PANE_PROPS = { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 12 }, view: {} }

test('icons follow the agent type, with or without the plugin prefix', () => {
  expect(iconOf('Explore')).toBe('⌕')
  expect(iconOf('agent-skills:researcher')).toBe('⌕')
  expect(iconOf('agent-skills:implementer')).toBe('✎')
  expect(iconOf('doc-curator')).toBe('✎')
  expect(iconOf('agent-skills:check-runner')).toBe('▶')
  expect(iconOf('performance-analyst')).toBe('▶')
  expect(iconOf('agent-skills:general-worker')).toBe('▶')
  expect(iconOf('general-purpose')).toBe('◇')
  expect(Object.keys(AGENT_ICONS)).toContain('summarizer')
})

test('state colors: running orange, waiting blue, completed green, failed and stopped red', () => {
  expect(STATE_COLOR.running).toEqual({ hex: '#c76f52', theme: '#d8836a' })
  expect(STATE_COLOR.waiting.hex).toBe('#4f8fd8')
  expect(STATE_COLOR.completed).toEqual({ hex: '#3fb950', theme: 'success' })
  expect(STATE_COLOR.failed.theme).toBe('error')
  expect(stateOf({ id: 'a1', status: 'running' })).toBe('running')
  expect(stateOf({ id: 'wait-b1', status: 'running' })).toBe('waiting')
  expect(stateOf({ id: 'a1', status: 'done' })).toBe('completed')
  expect(stateOf({ id: 'a1', status: 'failed' })).toBe('failed')
  expect(stateOf({ id: 'a1', status: 'aborted' })).toBe('failed')
  expect(progressSvg(1, 4, 100, '#fff')).toContain('width="25.00"')
})

test('steps are named and grouped as Codex does', () => {
  expect(describeStep('Read', { file_path: 'src/app/session.py' }).label).toBe('Read session.py')
  expect(describeStep('Grep', { pattern: 'Session(', path: 'src' }).label).toBe('Search "Session(" in src/')
  expect(describeStep('Bash', { command: 'npm test\nnpm run lint' }).label).toBe('Run npm test')
  expect(commandOf('cd /home/mili/Documentos/WORK/app && S=/tmp/x; sed -n 1p /tmp/claude-1000/-home-mili/scratch/out.json')).toBe(
    'sed -n 1p …/scratch/out.json',
  )
  expect(commandOf('cd /home/mili/Rust/octree_viewer_v3\ncargo test -p viewer')).toBe('cargo test -p viewer')
  expect(commandOf('S=/tmp/claude-1000/x/scratchpad python3 merge.py')).toBe('python3 merge.py')
  // Distinct files rather than edits; skills by name.
  expect(
    countsLine({ counts: { read: 6, search: 3, edit: 6, run: 20 }, files: ['a', 'b', 'c', 'd'], skills: ['qa-review'], failures: 1 }),
  ).toBe('35 calls · 9 searches · 4 edits · 20 commands · qa-review · 1 failed')
  expect(formatDuration(75000)).toBe('1m 15s')
})

test('a running agent shows its live tool, then folds into one summary line', async ($, on) => {
  // These hooks stand for the engine beneath the mod.
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  // Haiku's answer for the mission line.
  on('model.complete', () => ({
    value: {
      isAnswered: true,
      text: '«Busca dónde se crean las sesiones.»',
      usage: { input_tokens: 80, output_tokens: 12, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
  }))
  mock.clock(on)
  const statuses: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    statuses.push(e.text)
    return { value: undefined }
  })
  on('ui.log', (_, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  const logs: string[] = []

  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Read', file_path: 'src/session.py', agentId: 'a1' })
  await $.tool.call({ tool: 'Grep', pattern: 'Session(', path: 'src', agentId: 'a1' })

  expect(logs).toEqual([])
  // Running agents live in their cards only: nothing on the status line.
  expect(statuses.filter(text => text !== undefined)).toEqual([])
  // While it runs, its chat row draws nothing: the Agents pane holds its card.
  const row = await $.ui.mount({ ...ROW, surface: 'vscode' })
  expect(await row.find({ type: 'Text' })).toBeUndefined()
  await row.unmount()
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({
      plugin: 'tool-fold',
      component: 'Pane',
      requestId: 'agents',
      surface,
      props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 12 }, view: {} },
    } as never)
    expect((await ui.find({ type: 'Text', text: /^Explore$/ }))?.text).toBe('Explore')
    expect((await ui.find({ type: 'Text', text: /haiku/ }))?.text).toMatch(/^haiku-5-5 · \d+s$/)
    // One detail line: the latest call (the mission shows while it has none).
    expect(await ui.find({ type: 'Text', text: /Read session/ })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /Search/ }))?.text).toBe('✓ Search "Session(" in src/')
    await ui.unmount()
  }

  await $.turn.complete({
    agentId: 'a1',
    answer: 'src/session.py:12',
    durationMs: 75000,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
  })

  const ui = await $.ui.mount({ ...ROW, surface: 'vscode', props: { ...ROW.props, isRunning: false } })
  expect((await ui.find({ type: 'Text', text: /1m 15s/ }))?.text).toBe('haiku-5-5 · 1m 15s')
  expect((await ui.find({ type: 'Text', text: /calls · / }))?.text).toBe('  2 calls · 2 searches')
  expect(await ui.find({ type: 'Text', text: /Search "/ })).toBeUndefined()
  await ui.unmount()
})

test('the main loop and other tools keep the engine row', async ($, on) => {
  on('agent.spawn', () => ({ deny: 'not allowed' }))
  // The engine's own row.
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'Agent(Find session creation)' }))

  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Explore/ })).toBeUndefined()
  await ui.unmount()
})

for (const [list, opens] of [
  [['vscode'], 0],
  [['vscode', 'mobile'], 0],
  [['desktop', 'mobile'], 0],
  [[], 0],
  [['terminal'], 1],
  [['terminal', 'vscode'], 1],
] as const) {
  test(`the pane opens on its own only where a terminal draws: ${JSON.stringify(list)}`, async ($, on) => {
    on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
    const opened: string[] = []
    on('ui.open', (_, e) => {
      opened.push(e.id)
      return { value: { isPlaced: true } }
    })
    on('session.surfaces', () => ({ value: list }) as never)
    on('ui.log', () => ({ value: undefined }))
    mock.clock(on)
    await $.agent.spawn(SPAWN)
    expect(opened.length).toBe(opens)
  })
}

test('a workflow agent gets no Haiku mission call', async ($, on) => {
  on('agent.spawn', (_, e) => ({ model: 'claude-haiku-5-5', agentId: `a-${e.tool_use_id}` }))
  mock.clock(on)
  let missions = 0
  on('model.complete', (_, e) => {
    // The minutes call (it sees the brief) is not a mission call.
    missions += String((e as { prompt?: string }).prompt).includes('<brief>') ? 1 : 0
    return { value: { isAnswered: true, text: 'x', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })

  await $.agent.spawn({ ...SPAWN, workflow: { runId: 'r1', name: 'review' } } as never)
  await $.agent.spawn({ ...SPAWN, tool_use_id: 'tu2' })
  // The mission call runs after the spawn returned.
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(missions).toBe(1)
})

test('while the Agents pane is placed, running agents live there only; the chat shows them once ended', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const panes: string[] = []
  on('ui.open', (_, e) => {
    panes.push(`open ${e.id}`)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    panes.push(`close ${e.id}`)
    return { value: undefined }
  })
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('ui.log', () => ({ value: undefined }))
  const PANE = {
    plugin: 'tool-fold',
    component: 'Pane',
    requestId: 'agents',
    surface: 'vscode',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'inline', scroll: { offset: 0, bodyRows: 12 }, view: {} },
  } as const

  await $.agent.spawn({ ...SPAWN, subagentType: 'performance-analyst' })
  await $.tool.call({ tool: 'Bash', command: 'cargo bench', description: 'Benchmark the codec', agentId: 'a1' })
  expect(panes).toEqual(['open agents'])

  const pane = await $.ui.mount(PANE as never)
  expect((await pane.find({ type: 'Text', text: /^performance-analyst$/ }))?.text).toBe('performance-analyst')
  // A call reads by what it does alone, without the command.
  expect((await pane.find({ type: 'Text', text: /^✓ Benchmark/ }))?.text).toBe('✓ Benchmark the codec')
  expect(await pane.find({ type: 'Text', text: /cargo bench/ })).toBeUndefined()
  await pane.unmount()
  // The chat shows a running agent nothing while the pane holds it.
  const chat = await $.ui.mount({ ...ROW, surface: 'vscode' })
  expect(await chat.find({ type: 'Text' })).toBeUndefined()
  await chat.unmount()

  await $.turn.complete({ agentId: 'a1', answer: 'done', durationMs: 60000, isAborted: false, turnId: 't1', reason: 'answer' })
  // It lingers 5 s, full and green, then the pane closes.
  const lingering = await $.ui.mount(PANE as never)
  expect((await lingering.find({ type: 'Text', text: /^100%$/ }))?.props.color).toBe('success')
  await lingering.unmount()
  expect(panes).not.toContain('close agents')
  await clock.advance(5000)
  // The main card stays (done, until the owner's next prompt), so the pane stays up with it alone.
  expect(panes).not.toContain('close agents')
  const gone = await $.ui.mount(PANE as never)
  expect(await gone.find({ type: 'Text', text: /^100%$/ })).toBeUndefined()
  expect(await gone.find({ type: 'Text', text: /Claude · done/ })).toBeDefined()
  await gone.unmount()
  const ended = await $.ui.mount({ ...ROW, surface: 'vscode', props: { ...ROW.props, isRunning: false } })
  expect((await ended.find({ type: 'Text', text: /1 command/ }))?.text).toBe('  1 call · 1 command')
  await ended.unmount()
})

test('an agent without a task list gets a Haiku estimate in the pane', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.log', () => ({ value: undefined }))
  let estimates = 0
  on('model.complete', (_, e) => {
    // Only the progress estimates count here (they carry the estimate's rules), not the mission line.
    estimates += String(e.system ?? '').includes('You estimate how far a coding agent has got') ? 1 : 0
    return { value: { isAnswered: true, text: '40', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  const clock = mock.clock(on)

  await $.agent.spawn(SPAWN)
  // The first call asks at once; one 30 s apart waits for the gap, then asks once.
  await $.tool.call({ tool: 'Read', file_path: 'a.rs', agentId: 'a1' })
  await $.tool.call({ tool: 'Bash', command: 'cargo bench', description: 'Benchmark', agentId: 'a1' })
  await new Promise(resolve => setTimeout(resolve, 20))
  const pane = await $.ui.mount({
    plugin: 'tool-fold',
    component: 'Pane',
    requestId: 'agents',
    surface: 'vscode',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 12 }, view: {} },
  } as never)
  expect((await pane.find({ type: 'Text', text: /%/ }))?.text).toBe('≈40% · <1 min')
  await pane.unmount()
  expect(estimates).toBe(1)
  // The thin progress line: an Svg on a surface that has one, a glyph line on the terminal; the key datum is orange while running.
  const surfaces = {
    vscode: await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never),
    terminal: await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'terminal', props: PANE_PROPS } as never),
  }
  const svg = await surfaces.vscode.find({ type: 'Svg' })
  expect(String(svg?.props.source)).toContain('fill="#c76f52"')
  expect(String(svg?.props.source)).toContain('fill-opacity="0.45"')
  expect(svg?.props.height).toBe(2)
  expect(svg?.props.width).toBeUndefined()
  expect((await surfaces.vscode.find({ type: 'Text', text: /%/ }))?.props.color).toBe('#d8836a')
  expect(await surfaces.terminal.find({ type: 'Svg' })).toBeUndefined()
  expect((await surfaces.terminal.find({ type: 'Text', text: /^▰/ }))?.props.color).toBe('#d8836a')
  await surfaces.vscode.unmount()
  await surfaces.terminal.unmount()
  await clock.advance(30_000)
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(estimates).toBe(2)
})

test('an agent that ends keeps its folded card on its row and adds one line at the bottom', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  const logs: string[] = []
  on('ui.log', (_, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  mock.clock(on)

  await $.agent.spawn({ ...SPAWN, background: true })
  await $.tool.call({ tool: 'Bash', command: 'cargo test', description: 'Run tests', agentId: 'a1' })
  await $.turn.complete({ agentId: 'a1', answer: 'ok', durationMs: 90000, isAborted: false, turnId: 't1', reason: 'answer' })

  // The bottom of the chat gets one line: what ended and what it did.
  expect(logs.filter(line => line.startsWith('✓'))).toEqual(['✓ Explore · sonnet-5-5 · 1m 30s · Find session creation · 1 call · 1 command'])
  // Its own row keeps the folded card.
  const row = await $.ui.mount({ ...ROW, surface: 'vscode', props: { ...ROW.props, isRunning: false } })
  expect((await row.find({ type: 'Text', text: /^Explore$/ }))?.text).toBe('Explore')
  expect((await row.find({ type: 'Text', text: /1 command/ }))?.text).toBe('  1 call · 1 command')
  await row.unmount()
})

test('a resumed run keeps its spawn start and the done card counts the whole task', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const logs: string[] = []
  on('ui.log', (_, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  const clock = mock.clock(on)

  await $.agent.spawn({ ...SPAWN, background: true })
  await clock.advance(120_000)
  await $.turn.complete({ agentId: 'a1', answer: 'ok', durationMs: 30_000, isAborted: false, turnId: 't1', reason: 'answer' })
  await clock.advance(60_000)
  // A message resumes the ended agent: same run, original start.
  await $.agent.spawn({ ...SPAWN, background: true })
  await clock.advance(30_000)
  await $.turn.complete({ agentId: 'a1', answer: 'ok', durationMs: 30_000, isAborted: false, turnId: 't2', reason: 'answer' })

  expect(logs.filter(line => line.startsWith('✓')).at(-1)).toContain('3m 30s')
})

test('pane texts are cut to the room the surface really has, so a narrow panel is not widened', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.log', () => ({ value: undefined }))
  mock.clock(on)
  await $.agent.spawn({ ...SPAWN, description: 'Añadir fuzzing acotado y opcional con dos objetivos (lector de formato y preflight de LAS)' })
  await $.tool.call({ tool: 'Bash', command: 'cargo fuzz run', description: 'Escribe la documentación de fuzzing en fuzz/README.md con ejemplos', agentId: 'a1' })
  const mount = (surface: string) =>
    $.ui.mount({
      plugin: 'tool-fold',
      component: 'Pane',
      requestId: 'agents',
      surface,
      props: { title: 'Agents', isFocused: false, bodyColumns: 40, placement: 'inline', scroll: { offset: 0, bodyRows: 12 }, view: {} },
    } as never)
  // A terminal draws one character per cell: no line is longer than the pane.
  const terminal = await mount('terminal')
  for (const text of await terminal.findAll({ type: 'Text' })) {
    expect(text.text.length).toBeLessThanOrEqual(40)
  }
  await terminal.unmount()
  // VS Code's proportional font fits about 1.5 characters per cell: lines use that room, and stay one line.
  const vscode = await mount('vscode')
  const lines = await vscode.findAll({ type: 'Text' })
  for (const text of lines) {
    expect(text.text.length).toBeLessThanOrEqual(Math.floor((40 - 4) * 1.5))
  }
  expect(lines.some(text => text.text.length > 40)).toBe(true)
  await vscode.unmount()
})

test('the estimate reads the mission, elapsed time and each call with its duration', () => {
  const text = estimateInput(
    {
      id: 'a1',
      toolUseId: 'tu1',
      type: 'performance-analyst',
      description: 'Measure V5 vs V7',
      mission: 'Medir conversión de V5 frente a V7',
      model: 'claude-sonnet-5-5',
      status: 'running',
      startedAt: 0,
      current: [{ id: 's3', kind: 'run', label: 'Run cargo bench', detail: 'Mide la lectura de V7', status: 'running', startedAt: 590_000 }],
      recent: [],
      counts: { run: 2 },
      history: [
        { what: 'Compila el workspace en release', ms: 95_000, ok: true },
        { what: 'Convierte la muestra a V7', ms: 420_000, ok: true },
      ],
      estimate: 40,
      typical: { ms: 480_000, of: 6 },
    },
    600_000,
  )
  expect(text).toContain('Reference: agents of this type usually take ~8m 00s (median of 6)')
  expect(text).toContain('Mission: Medir conversión de V5 frente a V7')
  expect(text).toContain('Elapsed time: 10m 00s')
  expect(text).toContain('- 1m 35s ✓ Compila el workspace en release')
  expect(text).toContain('- 7m 00s ✓ Convierte la muestra a V7')
  expect(text).toContain('- running for 10s: Mide la lectura de V7')
  expect(text).toContain('Your previous estimate: 40%')
})

test('a mission with no measurable end (a watcher) shows no percentage', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'w1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', (_, e) => ({
    value: {
      isAnswered: true,
      text: String(e.system ?? '').includes('You estimate how far a coding agent has got') ? '?' : 'Vigila el PR 42',
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
  }))
  mock.clock(on)

  await $.agent.spawn({ ...SPAWN, subagentType: 'pr-watcher', description: 'Watch PR 42' })
  await $.tool.call({ tool: 'Bash', command: 'gh pr checks 42', description: 'Check PR status', agentId: 'w1' })
  await new Promise(resolve => setTimeout(resolve, 20))
  const pane = await $.ui.mount({
    plugin: 'tool-fold',
    component: 'Pane',
    requestId: 'agents',
    surface: 'vscode',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 12 }, view: {} },
  } as never)
  expect((await pane.find({ type: 'Text', text: /^pr-watcher$/ }))?.text).toBe('pr-watcher')
  expect(await pane.find({ type: 'Text', text: /%/ })).toBeUndefined()
  await pane.unmount()
})

test('remembered durations: a reference line for Haiku, and time-based progress for an open-ended mission', () => {
  expect(median([480_000, 300_000, 600_000])).toBe(480_000)
  expect(median([])).toBeUndefined()
  const watcher = { startedAt: 0, isOpenEnded: true, typical: { ms: 600_000, of: 4 } }
  // 6 of a usual 10 minutes; never past 99 while it runs.
  expect(estimateOf(watcher, 360_000)).toBe(60)
  expect(estimateOf(watcher, 900_000)).toBe(99)
  // Without a reference an open-ended mission shows nothing; Haiku's reading wins when there is one.
  expect(estimateOf({ startedAt: 0, isOpenEnded: true }, 360_000)).toBeUndefined()
  expect(estimateOf({ startedAt: 0, estimate: 40, typical: { ms: 600_000, of: 4 } }, 360_000)).toBe(40)
})

test('on Desktop, running agents draw in the band above the prompt and open no pane', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('session.surfaces', () => ({ value: ['desktop', 'vscode'] }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  // The engine beneath draws an empty band.
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  mock.clock(on)
  const band = (surface: string) =>
    $.ui.mount({
      plugin: 'tool-fold',
      component: 'AbovePrompt',
      requestId: 'band',
      surface,
      props: { hasSurvey: false, isWorking: true, maxRows: 20, bodyColumns: 80, scroll: { offset: 0, bodyRows: 20 } },
    } as never)

  await $.agent.spawn({ ...SPAWN, subagentType: 'performance-analyst' })
  await $.tool.call({ tool: 'Bash', command: 'cargo bench', description: 'Benchmark the codec', agentId: 'a1' })

  // Desktop never says when its pane is closed: the pane is not opened, the band holds the agent.
  expect(opened).toEqual([])
  const desktop = await band('desktop')
  expect((await desktop.find({ type: 'Text', text: /^performance-analyst$/ }))?.text).toBe('performance-analyst')
  expect((await desktop.find({ type: 'Text', text: /^✓ Benchmark/ }))?.text).toBe('✓ Benchmark the codec')
  await desktop.unmount()

  // VS Code draws like Desktop: no pane opens on its own, the band holds the agent.
  const vscode = await band('vscode')
  expect((await vscode.find({ type: 'Text', text: /^performance-analyst$/ }))?.text).toBe('performance-analyst')
  await vscode.unmount()

  // `/agents-debug` reports what each draw saw, for a surface nobody can watch from here.
  const { text } = await $.command.run({ command: 'agents-debug' } as never)
  expect(text).toContain('surfaces: desktop, vscode')
  expect(text).toContain('runs: 1 running of 1')
  expect(text).toMatch(/desktop survey=false running=2 drew 2 cards; beneath /)
  expect(text).toMatch(/vscode survey=false running=2 drew 2 cards/)
})

test('the model dot takes the color of its family, dim for others', () => {
  expect(FAMILY_COLOR).toEqual({ opus: '#9478d8', sonnet: '#d97aaa', haiku: '#46b0b8', fable: '#cba14a' })
  expect(dotColor('claude-opus-5-5')).toBe('#9478d8')
  expect(dotColor('claude-sonnet-5-5')).toBe('#d97aaa')
  expect(dotColor('claude-haiku-5-5')).toBe('#46b0b8')
  expect(dotColor('fable-1')).toBe('#cba14a')
  expect(dotColor('gpt-x')).toBe('subtle')
})

/** The engine beneath the mod for the agent memory tests: a map store, agents a1, a2, ... in order. */
function memoryEngine(on: Parameters<TestBody>[1], saved: Record<string, unknown>, prompts: string[] = [], pick = 'none') {
  let spawned = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `a${++spawned}` }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  on('store.get', (_, e) => ({ value: saved[e.key] }))
  on('store.set', (_, e) => {
    saved[e.key] = e.value
    return { value: undefined }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    prompts.push(prompt)
    const text = prompt.includes('<similar_tasks>') ? pick : '?'
    return { value: { isAnswered: true, text, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  return mock.clock(on)
}

const paneOf = ($: Parameters<TestBody>[0]) =>
  $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)

test('a finished agent is remembered apart from waits and gives a similar one its progress, with the ⟲ icon', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const prompts: string[] = []
  const clock = memoryEngine(on, saved, prompts)

  await $.agent.spawn({ ...SPAWN, background: true })
  await $.turn.complete({ agentId: 'a1', answer: 'ok', durationMs: 90_000, isAborted: false, turnId: 't1', reason: 'answer' })
  // Recorded under its own key, as `type: description`; the wait store stays untouched.
  expect(saved['agent-samples']).toMatchObject([{ summary: 'Explore: Find session creation', durationMs: 90_000 }])
  expect(saved['wait-samples']).toBeUndefined()

  await $.agent.spawn({ ...SPAWN, tool_use_id: 'tu2', description: 'Find session creation code', background: true })
  await clock.advance(45_000)
  const pane = await paneOf($)
  // 45 s of the 90 s similar agents took: 50%.
  expect((await pane.find({ type: 'Text', text: /%/ }))?.text).toBe('≈50% · <1 min')
  expect((await pane.find({ type: 'Text', text: /^⟲$/ }))?.props.dimColor).toBe(true)
  await pane.unmount()
  // Past the typical time it says so, and stays under 100%.
  await clock.advance(71_000)
  const late = await paneOf($)
  expect((await late.find({ type: 'Text', text: /%/ }))?.text).toBe('≈99% · over estimate')
  await late.unmount()
  // Haiku saw the brief and the similar run together (it gave no minutes: the median stands).
  const asked = prompts.filter(prompt => prompt.includes('<similar_tasks>') && !prompt.includes('<elapsed>') && prompt.includes('Find session creation code'))
  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('1. Explore: Find session creation — 1.5 min')
})

test('Haiku gets the brief and the similar runs in one call and its minutes are the estimate; a failed agent is not remembered', async ($, on) => {
  const saved: Record<string, unknown> = {
    'agent-samples': [
      { summary: 'Plan: migrate the database', durationMs: 600_000, at: 1 },
      { summary: 'Explore: Find session creation paths', durationMs: 600_000, at: 1 },
    ],
  }
  const prompts: string[] = []
  const clock = memoryEngine(on, saved, prompts, 'minutes: 1')

  await $.agent.spawn({ ...SPAWN, background: true })
  await new Promise(resolve => setTimeout(resolve, 20))
  // Just before the 50% re-ask.
  await clock.advance(29_000)
  const asks = prompts.filter(prompt => prompt.includes('<similar_tasks>'))
  expect(asks).toHaveLength(1)
  expect(asks[0]).toContain('Find where sessions are created')
  expect(asks[0]).toContain('1. Explore: Find session creation paths — 10 min')
  expect(asks[0]).not.toContain('migrate the database')
  // Haiku's 1 minute replaced the 10 of the similar run: 29 s is 48%.
  const pane = await paneOf($)
  expect((await pane.find({ type: 'Text', text: /%/ }))?.text).toMatch(/^≈48%/)
  expect(await pane.find({ type: 'Text', text: /^⟲$/ })).toBeDefined()
  await pane.unmount()
  await $.turn.complete({ agentId: 'a1', answer: '', durationMs: 5000, isAborted: false, turnId: 't1', reason: 'error' })
  expect(saved['agent-samples']).toHaveLength(2)
})

test('an agent at 50% of its estimate asks Haiku for the minutes that remain; the answer is damped and blended', async ($, on) => {
  const prompts: string[] = []
  const clock = memoryEngine(on, {}, prompts, 'minutes: 1')
  await $.agent.spawn({ ...SPAWN, background: true })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(prompts.filter(prompt => prompt.includes('<similar_tasks>'))).toHaveLength(1)
  const again = () => prompts.filter(prompt => prompt.includes('<elapsed>'))
  await clock.advance(29_000)
  expect(again()).toHaveLength(0)
  await clock.advance(2000)
  expect(again()).toHaveLength(1)
  // No task list nor %-estimate: no real percent, so no <percent>; the answer is the minutes that REMAIN.
  expect(again()[0]).not.toContain('<percent>')
  expect(again()[0]).toContain('<elapsed>0.5 min</elapsed>')
  // 30 s + 1 min = 90 s differs 50% from 60 s: blended 75 s.
  const { text } = await $.command.run({ command: 'agents-debug' } as never)
  expect(text).toContain('a1 progress old=1 min haiku-remaining=1 min total=1.5 min')
})

test('the agent task list still wins over the similar-agent estimate', async ($, on) => {
  const saved: Record<string, unknown> = {
    'agent-samples': [{ summary: 'Explore: Find session creation', durationMs: 90_000, at: 1 }],
  }
  const clock = memoryEngine(on, saved)

  await $.agent.spawn({ ...SPAWN, background: true })
  await $.tool.call({
    tool: 'TodoWrite',
    todos: [
      { content: 'a', status: 'completed', activeForm: 'a' },
      { content: 'b', status: 'pending', activeForm: 'b' },
    ],
    agentId: 'a1',
  })
  await clock.advance(45_000)
  const pane = await paneOf($)
  expect(await pane.find({ type: 'Text', text: /^1\/2$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /%/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /^⟲$/ })).toBeUndefined()
  await pane.unmount()
})

test('a "Run <command>" description asks Haiku for a label; a good description is kept without a call', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  mock.clock(on)
  const commands: string[] = []
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    const command = /<command>(.*)<\/command>/s.exec(prompt)?.[1]
    if (command !== undefined) {
      commands.push(command)
    }
    return {
      value: {
        isAnswered: true,
        text: command === undefined ? 'Busca sesiones' : 'Borra los resultados anteriores',
        usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      },
    }
  })
  const pane = async () => {
    const ui = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'desktop', props: PANE_PROPS } as never)
    return ui
  }

  await $.agent.spawn(SPAWN)
  await new Promise(resolve => setTimeout(resolve, 20))
  await $.tool.call({ tool: 'Bash', command: 'cargo test -p viewer', description: 'Run the viewer tests', agentId: 'a1', tool_use_id: 'c0' } as never)
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(commands).toEqual([])

  await $.tool.call({
    tool: 'Bash',
    command: 'rm -rf target/r4-rss/dbg; target/release/examples/density_spike',
    description: 'Run rm -rf target/r4-rss/dbg; target/release/examples/density_spike',
    agentId: 'a1',
    tool_use_id: 'c1',
  } as never)
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(commands).toHaveLength(1)
  const ui = await pane()
  expect(await ui.find({ type: 'Text', text: /Borra los resultados anteriores/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /rm -rf/ })).toBeUndefined()
  await ui.unmount()
})

test('script commands: tagged phrase, file runs without Haiku, long commands keep head and tail, plain gets no tag', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  mock.clock(on)
  const commands: string[] = []
  on('model.complete', (_, e) => {
    const command = /<command>(.*)<\/command>/s.exec(String((e as { prompt?: string }).prompt))?.[1]
    if (command !== undefined) {
      commands.push(command)
    }
    return {
      value: {
        isAnswered: true,
        text: command?.includes('node_job') ? 'Reescribe node_job.rs' : command?.startsWith('cargo') ? 'Prueba el visor' : 'Lee los datos',
        usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      },
    }
  })
  const call = async (command: string, id: string) => {
    await $.tool.call({ tool: 'Bash', command, agentId: 'a1', tool_use_id: id } as never)
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  await $.agent.spawn(SPAWN)
  await new Promise(resolve => setTimeout(resolve, 20))
  const ui = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'desktop', props: PANE_PROPS } as never)

  await call("python3 - <<'E'\nopen('node_job.rs')\nE", 's1')
  expect(await ui.find({ type: 'Text', text: /Script: reescribe node_job\.rs/ })).toBeDefined()
  await call('cargo test', 's2')
  expect(await ui.find({ type: 'Text', text: /Prueba el visor/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Script: prueba/ })).toBeUndefined()
  expect(commands).toHaveLength(2)
  await call('python3 fix.py --all', 's3')
  expect(commands).toHaveLength(2)
  expect(await ui.find({ type: 'Text', text: /Runs fix\.py/ })).toBeDefined()
  const long = `echo ${'a'.repeat(3000)}`
  await call(long, 's4')
  expect(commands[2]).toBe(`${long.slice(0, 1000)}\n…\n${long.slice(-450)}`)
  await ui.unmount()
})
