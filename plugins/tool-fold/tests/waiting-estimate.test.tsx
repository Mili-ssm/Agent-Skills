import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { SIMILARITY_MIN, similarity, statedDuration } from '../hooks/estimates'
import { cleanPhrase } from '../hooks/reply'
import { minutesOf } from '../hooks/waiting'
import {
  BAND,
  notice,
  done,
  engine,
  BENCH,
  haiku,
  sample,
  SPAWN,
  waitsOf,
} from './helpers/waiting'

const withAnswer = (answer: string) => ({ ...done, answer })

test('similarity is word overlap', () => {
  expect(SIMILARITY_MIN).toBe(0.5)
  expect(similarity('Run the cargo bench release', 'Run cargo bench release now')).toBeGreaterThanOrEqual(SIMILARITY_MIN)
  expect(similarity('Run the bench', 'Fetch the logs from CI')).toBeLessThan(SIMILARITY_MIN)
})

test('similar past runs give the estimate and the ⟲ icon; unrelated ones are ignored', async ($, on) => {
  const clock = engine(on, {
    'wait-samples': [sample('Compile the viewer crate in release', 600_000), sample('Run the cargo bench release', 180_000), sample('Run the cargo bench release core', 120_000)],
  })
  const prompts: string[] = []
  haiku(on, 'none', prompts)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call({ ...BENCH, description: 'Run cargo bench release' })
  await $.turn.complete(done)
  await clock.advance(75_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // Median of 180 s and 120 s is 150 s: 75 s is 50%.
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^⟲$/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^⟲$/ }))?.props.dimColor).toBe(true)
  // The first Haiku call is the minutes ask that lists the similar runs (no separate pick call); the second is the 50% re-ask.
  expect(prompts).toHaveLength(2)
  expect(prompts[0]).toContain('<similar_tasks>')
  expect(prompts[0]).toContain('1. Run the cargo bench release — 3 min')
  expect(prompts[0]).not.toContain('Compile the viewer')
  expect(prompts[1]).toContain('Estimate how many minutes REMAIN')
  await ui.unmount()
})

test('Haiku gets the text and the similar runs (top five, most similar first) in one call, and its minutes win', async ($, on) => {
  const clock = engine(on, {
    'wait-samples': [
      sample('Deploy the docs site', 900_000),
      sample('Run the bench', 180_000),
      sample('Run the bench on core', 120_000),
      sample('Run the bench on core again', 100_000),
      sample('Bench run one', 100_000),
      sample('Bench run two', 100_000),
      sample('Bench run three', 100_000),
    ],
  })
  const prompts: string[] = []
  haiku(on, 'minutes: 2', prompts)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  // Just before the 50% re-ask of Haiku's 2 minutes.
  await clock.advance(59_000)
  console.log(JSON.stringify(prompts.map(p => p.slice(0, 300))))
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('Run the bench')
  expect(prompts[0]).toContain('cargo bench --release')
  const listed = prompts[0]?.split('\n').filter(line => /^\d\. /.test(line)) ?? []
  expect(listed).toHaveLength(5)
  expect(listed[0]).toBe('1. Run the bench — 3 min')
  expect(prompts[0]).not.toContain('Deploy the docs site')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // Haiku's 2 minutes replace the 3 of the similar run: 59 s is 49%.
  expect(await ui.find({ type: 'Text', text: /≈49%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^⟲$/ })).toBeDefined()
  await ui.unmount()
})

test('with a stated duration Haiku sees it and its answer shows ✦; without similar runs the prompt says none', async ($, on) => {
  const clock = engine(on)
  const prompts: string[] = []
  haiku(on, 'minutes: 6', prompts)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 300', description: 'Wait for the deploy', run_in_background: true } as never)
  await $.turn.complete(done)
  await clock.advance(1000)
  expect(prompts[0]).toContain('<stated_duration>5 min</stated_duration>')
  expect(prompts[0]).toContain('<similar_tasks>none</similar_tasks>')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^✦$/ })).toBeDefined()
  await ui.unmount()
})

test('past the estimate Haiku is asked again for the minutes that remain, throttled to 30 s; the total is elapsed + remaining', async ($, on) => {
  const clock = engine(on)
  const prompts: string[] = []
  let answer = 'minutes: 1'
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    // The cycle's own phrase calls (what Claude does now, the conclusion) are not the estimate calls these tests count.
    if (!prompt.includes('<latest_actions>') && !prompt.includes('<answer>')) {
      prompts.push(prompt)
    }
    // The 50% / 80% re-asks (a wait has no progress) get no answer here: this test follows the overdue ones.
    const isProgress = prompt.includes('no progress information')
    return { value: (isProgress ? { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } : { isAnswered: true, text: answer, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }) }
  })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  const reasks = () => prompts.filter(prompt => prompt.includes('has already passed its previous estimate'))
  await clock.advance(70_000)
  expect(reasks()).toHaveLength(0)
  // Overdue at 60 s plus the 15 s grace: the first overdue ask is not held by the throttle; the 1 min Haiku answers remains, so the total is 75 s + 60 s.
  await clock.advance(6000)
  expect(reasks()).toHaveLength(1)
  expect(reasks()[0]).toContain('has been running 1.3 min')
  expect(reasks()[0]).toContain('(1 min)')
  expect(reasks()[0]).toContain('<previous_estimate>1 min</previous_estimate>')
  expect(reasks()[0]).not.toContain('<percent>')
  await clock.advance(1000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /más de lo previsto/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /≈\d+%/ })).toBeDefined()
  await ui.unmount()
  // No more overdue asks while it is within the new estimate (135 s + 15 s).
  await clock.advance(60_000)
  expect(reasks()).toHaveLength(1)
  // Overdue again: asked again, at most every 30 s.
  answer = 'minutes: 10'
  await clock.advance(40_000)
  expect(reasks()).toHaveLength(2)
  const { text } = await $.command.run({ command: 'agents-debug' } as never)
  expect(text).toContain('re-estimates')
  expect(text).toContain('overdue old=1 min haiku-remaining=1 min total=2.3 min')
})

test('waiting card: icon, datum and line share the blue hex; two owned processes: the latest-ending one gives the estimate; an overdue owned wait is re-estimated past the grace', async ($, on) => {
  const clock = engine(on)
  const prompts: string[] = []
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    if (prompt.includes('<latest_actions>') || prompt.includes('<answer>')) {
      return { value: { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
    }
    prompts.push(prompt)
    return { value: { isAnswered: true, text: prompt.includes('sleep 600') ? 'minutes: 10' : 'minutes: 1', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({ description: 'Run checks', prompt: 'p', subagentType: 'agent-skills:check-runner', background: false } as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 60', description: 'short', run_in_background: true, agentId: 'a1' } as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'long', run_in_background: true, agentId: 'a1' } as never)
  await $.turn.complete({ ...done, agentId: 'a1' })
  await clock.advance(30_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /esperando · 2 procesos/ })).toBeDefined()
  // The 600 s process ends last: 30 s of 600 s is 5%, not the short one's 50%.
  const datum = await ui.find({ type: 'Text', text: /≈5%/ })
  expect(datum).toBeDefined()
  expect(datum?.props.color).toBe('#6ba3e6')
  expect((await ui.find({ type: 'Text', text: /^◷$/ }))?.props.color).toBe('#6ba3e6')
  expect((await ui.findAll({ type: 'Svg' })).some(svg => String(svg.props.source).includes('#4f8fd8'))).toBe(true)
  await ui.unmount()
  // The short wait is overdue at 60 s; the first ask comes at the first tick past the 15 s grace.
  const reasks = () => prompts.filter(prompt => prompt.includes('<previous_estimate>'))
  await clock.advance(44_000)
  expect(reasks()).toHaveLength(0)
  await clock.advance(2000)
  expect(reasks().length).toBeGreaterThan(0)
})

test('a Haiku guess shows the ? icon', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'minutes: 4')
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(120_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^\?$/ })).toBeDefined()
  await ui.unmount()
})

test("Claude's own estimate from its message overrides similar runs and shows ✦", async ($, on) => {
  const clock = engine(on, { 'wait-samples': [sample('Run the bench', 180_000)] })
  const prompts: string[] = []
  haiku(on, '150', prompts)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(withAnswer('Lanzado. Calculo unas 2–3 horas.'))
  await clock.advance(75 * 60_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(prompts.some(prompt => prompt.includes('Calculo unas 2–3 horas'))).toBe(true)
  const message = prompts.find(prompt => prompt.includes('<message>')) ?? ''
  expect(message).toContain('<message>Lanzado. Calculo unas 2–3 horas.</message>')
  expect(message).toContain('reply none')
  expect(message).not.toMatch(/mensaje|responde|Tu respuesta/)
  // 75 of 150 minutes.
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^✦$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^⟲$/ })).toBeUndefined()
  await ui.unmount()
})

test('a message with no duration leaves the other estimates alone', async ($, on) => {
  const clock = engine(on, { 'wait-samples': [sample('Run the bench', 180_000)] })
  haiku(on, 'none')
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(withAnswer('Lanzado, espero.'))
  await clock.advance(90_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^⟲$/ })).toBeDefined()
  await ui.unmount()
})

test('minutesOf reads only a bare number; prose gives none', () => {
  expect(minutesOf('150')).toBe(9_000_000)
  expect(minutesOf('3 of 5 → 40')).toBeUndefined()
  expect(minutesOf('none')).toBeUndefined()
})

test('cleanPhrase drops thinking aloud and long replies', () => {
  expect(cleanPhrase('Wait, the instruction says to reply')).toBe('')
  expect(cleanPhrase('Hmm, let me think')).toBe('')
  expect(cleanPhrase(Array(30).fill('a').join(' '))).toBe('')
  expect(cleanPhrase('"Compila el proyecto."\nextra')).toBe('Compila el proyecto')
})

test('a message ETA "unas 2–3 horas" answered 150 sets 150 minutes; prose sets nothing', async () => {
  expect(minutesOf('150')).toBe(150 * 60000)
  expect(minutesOf('unas 2–3 horas')).toBeUndefined()
})

test('several waits make one main card; the process with the latest end gives the estimate; prefix stripped', async ($, on) => {
  const saved: Record<string, unknown> = { 'wait-samples': [100_000, 180_000, 240_000].map(durationMs => ({ summary: 'Run the bench', durationMs, at: 1 })) }
  const clock = engine(on, saved)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn(SPAWN)
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(90_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Text', text: /Claude · esperando/ })).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: /esperando a check-runner · bash en segundo plano/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /agent-skills:/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  await ui.unmount()
})

test('the band draws no wait card where the Agentes pane is placed; Desktop keeps it', async ($, on) => {
  const clock = engine(on)
  on('ui.panes', () => ({ value: [{ id: 'agents', title: 'Agentes · 1', isShown: true, hasFocus: false, isPlaced: true }] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(1000)
  const vscode = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await vscode.find({ type: 'Text', text: /esperando/ })).toBeUndefined()
  await vscode.unmount()
  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await desktop.find({ type: 'Text', text: /Claude · esperando/ })).toBeDefined()
  await desktop.unmount()
})

test('the pane title is fixed: the count sits on the Agentes line', async ($, on) => {
  const clock = engine(on)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  const titles: string[] = []
  on('ui.open', (_, e) => {
    titles.push(e.title as string)
    return { value: { isPlaced: true } }
  })
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn(SPAWN)
  await $.turn.complete(done)
  await clock.advance(1000)
  // A fixed title never retitles (that blinked); the count is drawn on the divider.
  expect(new Set(titles)).toEqual(new Set(['Agentes']))
})

test('a subagent that ends its turn with a background process keeps its card, waiting, until the process ends', async ($, on) => {
  const clock = engine(on)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({ description: 'Run checks', prompt: 'p', subagentType: 'agent-skills:check-runner', background: false } as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 240', description: 'sleep 240', run_in_background: true, agentId: 'a1' } as never)
  await $.turn.complete({ ...done, agentId: 'a1' })
  await clock.advance(5000)
  // The main turn still runs and the main agent waits on nothing: only the subagent's card shows.
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^check-runner$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /esperando · sleep 240 en segundo plano/ })).toBeDefined()
  // Waiting on its process, the card swaps the runner's icon for the sleep icon.
  expect(await ui.find({ type: 'Text', text: /^◷$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^▶$/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Claude · esperando/ })).toBeUndefined()
  await ui.unmount()
  // The main agent has no wait of its own.
  const { text } = await $.command.run({ command: 'agents-debug' } as never)
  expect(text).toContain('waits: shell b1')
  await $.prompt.submit(notice('b1', 'completed') as never)
  const after = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await after.find({ type: 'Text', text: /esperando/ })).toBeUndefined()
  await after.unmount()
})

test('statedDuration reads durations written in a command or description', () => {
  expect(statedDuration('sleep 290 && echo done-290')).toBe(290_000)
  expect(statedDuration('sleep 5m')).toBe(300_000)
  expect(statedDuration('Pedirle que espera 180 segundos')).toBe(180_000)
  expect(statedDuration('Sleep 290 seconds then echo done-290')).toBe(290_000)
  expect(statedDuration('Wait 5 minutes in background')).toBe(300_000)
  expect(statedDuration('unas 2–3 horas')).toBe(9_000_000)
  expect(statedDuration('Run the bench')).toBeUndefined()
  expect(statedDuration('build v2.5 of the crate')).toBeUndefined()
})

test('a stated duration beats similar runs and shows ✦', async ($, on) => {
  const clock = engine(on, { 'wait-samples': [sample('Wait 5 minutes in background', 2000)] })
  haiku(on, 'none')
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 300', description: 'Wait 5 minutes in background', run_in_background: true } as never)
  await $.turn.complete(done)
  await clock.advance(150_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈50%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^✦$/ })).toBeDefined()
  // The label stays in the mission; the detail does not repeat it.
  expect(await ui.findAll({ type: 'Text', text: /Wait 5 minutes in background/ })).toHaveLength(1)
  await ui.unmount()
})

test('a subagent waiting on sleep 240 shows elapsed over 240 s with ✦, not overdue at 18 s', async ($, on) => {
  const clock = engine(on, { 'wait-samples': [sample('sleep 240', 2000)], 'agent-samples': [sample('agent-skills:check-runner: Run checks', 3000)] })
  haiku(on, 'none')
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({ description: 'Run checks', prompt: 'p', subagentType: 'agent-skills:check-runner', background: false } as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 240', description: 'sleep 240', run_in_background: true, agentId: 'a1' } as never)
  await $.turn.complete({ ...done, agentId: 'a1' })
  await clock.advance(18_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /≈8%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^✦$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /más de lo previsto/ })).toBeUndefined()
  await ui.unmount()
})

test('an agent that ends its turn with open waits is not recorded as a sample', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = engine(on, saved)
  haiku(on, 'none')
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({ description: 'Run checks', prompt: 'p', subagentType: 'agent-skills:check-runner', background: false } as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 240', run_in_background: true, agentId: 'a1' } as never)
  await clock.advance(18_000)
  await $.turn.complete({ ...done, agentId: 'a1', durationMs: 18_000 })
  expect(saved['agent-samples']).toBeUndefined()
})

/** A subagent a1 that launched `sleep 240` (shell b1) and ended its turn; the main loop runs turn t1. */
async function ownedWait($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], saved: Record<string, unknown>, bashExtra: Record<string, unknown> = {}) {
  const clock = engine(on, saved, bashExtra)
  haiku(on, 'none')
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({ description: 'Run checks', prompt: 'p', subagentType: 'agent-skills:check-runner', background: false } as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 240', description: 'sleep 240', run_in_background: true, agentId: 'a1' } as never)
  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's1' })
  return clock
}

test("a subagent woken by its command's end (backgroundWakesOwner) ends that wait and records the sample", async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = await ownedWait($, on, saved, { backgroundWakesOwner: true })
  await clock.advance(240_000)
  expect(await waitsOf($)).toBe('waits: shell b1')
  // The wake-up turn of the subagent carries the notification.
  await $.turn.start({ text: notice('b1', 'completed').text, turnId: 's2', agentId: 'a1' })
  expect(await waitsOf($)).toBe('waits: none')
  expect((saved['wait-samples'] as { durationMs: number }[]).map(item => item.durationMs)).toEqual([240_000])
})

test('a woken subagent whose message names another task keeps the wait', async ($, on) => {
  const clock = await ownedWait($, on, {}, { backgroundWakesOwner: true })
  await clock.advance(10_000)
  await $.turn.start({ text: notice('zzz', 'completed').text, turnId: 's2', agentId: 'a1' })
  expect(await waitsOf($)).toBe('waits: shell b1')
})

test('a subagent command that ends with its final response makes no wait', async ($, on) => {
  await ownedWait($, on, {}, { backgroundEndsWithFinalResponse: true })
  expect(await waitsOf($)).toBe('waits: none')
})

test('safety net a: the main loop notification naming an ended agent\'s wait drops it with no sample', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = await ownedWait($, on, saved)
  await clock.advance(240_000)
  await $.prompt.submit(notice('b1', 'completed') as never)
  expect(await waitsOf($)).toBe('waits: none')
  expect(saved['wait-samples']).toBeUndefined()
})

test('safety net b: an ended agent\'s wait past max(2 x estimate, estimate + 10 min) is dropped with no sample', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = await ownedWait($, on, saved)
  // sleep 240 states 4 min: the limit is 14 min.
  await clock.advance(13 * 60_000)
  expect(await waitsOf($)).toBe('waits: shell b1')
  await clock.advance(2 * 60_000)
  expect(await waitsOf($)).toBe('waits: none')
  expect(saved['wait-samples']).toBeUndefined()
})
