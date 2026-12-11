import { expect, test } from 'claude-code/testing'
import type { ElementQuery, TestBody } from 'claude-code/testing'
import { agentDots, formatContext } from '../hooks/cycle'
import { formatAge } from '../hooks/format'
import {
  BAND,
  notice,
  PANE,
  SPAWN_FG,
  done,
  engine,
  BENCH,
  haiku,
  SPAWN,
  waitsOf,
} from './helpers/waiting'

test('the main card is drawn first in its own group, then a divider, then the agents, in the pane and the band', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'none')
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn(SPAWN_FG)
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(5000)
  for (const surface of ['pane', 'desktop'] as const) {
    const ui = surface === 'pane' ? await $.ui.mount(PANE as never) : await $.ui.mount({ ...BAND, surface: 'desktop' })
    const texts = (await ui.findAll({ type: 'Text' })).map(item => item.text)
    const main = texts.findIndex(text => /Claude · waiting/.test(text))
    const divider = texts.findIndex(text => /^── Agents \d+ ─+$/.test(text))
    const agent = texts.findIndex(text => /^Explore$/.test(text))
    expect(main).toBeGreaterThanOrEqual(0)
    expect(divider).toBeGreaterThan(main)
    expect(agent).toBeGreaterThan(divider)
    await ui.unmount()
  }
  // The work ends: only the agent shows, under the Agents line with its count.
  await $.prompt.submit(notice('b1', 'completed') as never)
  const alone = await $.ui.mount(PANE as never)
  expect((await alone.find({ type: 'Text', text: /── Agents/ }))?.text).toMatch(/^── Agents 1 ─+$/)
  expect(await alone.find({ type: 'Text', text: /^Explore$/ })).toBeDefined()
  await alone.unmount()
})

test('the main card persists across a main turn start: only the label switches', async ($, on) => {
  const clock = engine(on)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(5000)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · waiting/ })).toBeDefined()
  await ui.unmount()
  await $.turn.start({ text: 'wake', turnId: 't2' })
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · waiting/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Claude · in background/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Run the bench/ })).toBeDefined()
  await ui.unmount()
  // The clock keeps running through the turn.
  await clock.advance(3000)
  await $.turn.complete({ ...done, turnId: 't2' })
  await $.prompt.submit(notice('b1', 'completed') as never)
  await clock.advance(5000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · (waiting|in background)/ })).toBeUndefined()
  await ui.unmount()
})

/** A background agent a1 (check-runner) spawned by the main loop; the engine lists it with `status`. */
async function backgroundAgent($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], status: () => string, bashExtra: Record<string, unknown> = {}) {
  const clock = engine(on, {}, bashExtra)
  haiku(on, 'none')
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('agent.list', () => ({ value: [{ id: 'a1', description: 'Run checks', type: 'agent-skills:check-runner', status: status() }] }) as never)
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Agent', description: 'Run checks', run_in_background: true } as never)
  await $.turn.complete(done)
  return clock
}

const runsLine = async ($: Parameters<TestBody>[0]) => ((await $.command.run({ command: 'agents-debug' } as never)) as { text: string }).text.split('\n').filter(line => /^runs:|^  run /.test(line))

test('a background agent stays running after its Agent call returns and while parked; it ends at its last turn', async ($, on) => {
  let status = 'waiting'
  const clock = await backgroundAgent($, on, () => status, { backgroundWakesOwner: true, backgroundEndsWithFinalResponse: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 150', description: 'sleep 150', run_in_background: true, agentId: 'a1' } as never)
  // Its Bash answered "ends with final response", yet it is the background agent's own wait.
  expect(await waitsOf($)).toBe('waits: agent a1; shell b1')
  expect(await runsLine($)).toEqual(['runs: 1 running of 1', '  run a1 running background=true agent-skills:check-runner'])
  // Its turn ends while it is parked on its command: still running, its waits kept.
  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's1' })
  expect(await runsLine($)).toEqual(['runs: 1 running of 1', '  run a1 running background=true agent-skills:check-runner'])
  expect(await waitsOf($)).toBe('waits: agent a1; shell b1')
  // The main card counts the agent and the agent's card shows its process estimate.
  await clock.advance(30_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /waiting for check-runner/ })).toBeDefined()
  await ui.unmount()
  // Woken by the command's end, then its last turn completes.
  await $.turn.start({ text: notice('b1', 'completed').text, turnId: 's2', agentId: 'a1' })
  status = 'completed'
  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's2' })
  expect(await runsLine($)).toEqual(['runs: 0 running of 1', '  run a1 done background=true agent-skills:check-runner'])
  expect(await waitsOf($)).toBe('waits: none')
})

test('a woken background agent keeps its spawn time: the orange card counts the whole task, not the wake turn', async ($, on) => {
  const status = 'completed'
  const clock = engine(on, {}, { backgroundWakesOwner: true, backgroundEndsWithFinalResponse: true })
  haiku(on, 'none')
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('agent.list', () => ({ value: [{ id: 'a1', description: 'Run checks', type: 'agent-skills:check-runner', status }] }) as never)
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({ description: 'Run checks', prompt: 'sleep 3 minutes then report', subagentType: 'agent-skills:check-runner', background: true } as never)
  await $.tool.call({ tool: 'Agent', description: 'Run checks', run_in_background: true } as never)
  await $.turn.complete(done)
  await $.tool.call({ tool: 'Bash', command: 'sleep 180', description: 'sleep 180', run_in_background: true, agentId: 'a1' } as never)
  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's1' })
  await clock.advance(180_000)
  await $.turn.start({ text: notice('b1', 'completed').text, turnId: 's2', agentId: 'a1' })
  await clock.advance(4_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(item => item.text)
  await ui.unmount()
  expect(texts.some(text => /\b3m/.test(text) || /3 min/.test(text))).toBe(true)
  const percent = texts.map(text => /≈(\d+)%/.exec(text)?.[1]).find(value => value !== undefined)
  expect(Number(percent)).toBeGreaterThanOrEqual(90)
})

test('the main card while a turn runs: orange with no estimate, blue with background work; done it stays grey until the next prompt', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = engine(on, saved)
  const prompts: string[] = []
  haiku(on, 'minutes: 2', prompts)
  await $.turn.start({ text: 'Refactor the parser module', turnId: 't1' })
  expect(prompts).toHaveLength(0)
  await clock.advance(60_000)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const name = await ui.find({ type: 'Text', text: /Claude · working/ })
  expect(name).toBeDefined()
  // No time inference: no percentage, orange, with the prompt as detail until a call arrives.
  expect(await ui.find({ type: 'Text', text: /≈/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^◆$/ }))?.props.color).toBe('#d8836a')
  expect(await ui.find({ type: 'Text', text: /Refactor the parser module/ })).toBeDefined()
  await ui.unmount()
  // The latest call becomes the detail until Haiku says something.
  await $.tool.call({ tool: 'Read', file_path: '/src/lexer.ts' } as never)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /lexer\.ts/ })).toBeDefined()
  await ui.unmount()
  // The turn ends with nothing in the background: once Claude is idle the card turns green and stays.
  await clock.advance(30_000)
  await $.turn.complete({ ...done, turnId: 't1' })
  await clock.advance(2000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · done/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^✓$/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^◆$/ }))?.props.color).toBe('success')
  await ui.unmount()
  expect(saved['turn-samples']).toBeUndefined()
  await clock.advance(600_000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · done/ })).toBeDefined()
  // The header time stopped when Claude went idle.
  expect((await ui.find({ type: 'Text', text: /opus-5-5/ }))?.text).toBe('opus-5-5 · 1m 30s')
  await ui.unmount()
  // The owner's next prompt starts a new cycle: working again, from zero.
  await $.prompt.submit({ text: 'Now the lexer', wait: false, origin: { kind: 'composer' } } as never)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · done/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Claude · working/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /opus-5-5/ }))?.text).toBe('opus-5-5 · 0s')
  await ui.unmount()
})

const USAGE = (model: string, input: number) => ({ model, input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

test('the header time spans the whole request: across the turn and the wait', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'minutes: 10')
  await $.prompt.submit({ text: 'Run the benchmarks', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'Run the benchmarks', turnId: 't1' })
  await clock.advance(60_000)
  await $.tool.call(BENCH)
  await $.turn.complete(done)
  await clock.advance(192_000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · waiting/ })).toBeDefined()
  // 60 s working + 192 s waiting since the prompt, not the wait's own 192 s.
  expect((await ui.find({ type: 'Text', text: /opus-5-5/ }))?.text).toBe('opus-5-5 · 4m 12s')
  await ui.unmount()
})

test('the stats line: context first with icon and color, calls, skills, cycle agents with model dots, session; Haiku\'s phrase is the activity', async ($, on) => {
  const clock = engine(on)
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: [], context: { window: 200000, tokens: 26000, percent: 13 } } }) as never)
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    const text = prompt.includes('<latest_actions>') ? 'Revisa los hooks del plugin' : prompt.includes('<answer>') ? 'Todo listo y probado' : 'none'
    return { value: { isAnswered: true, text, usage: USAGE('claude-haiku-5-5', 10) } } as never
  })
  const models = ['claude-sonnet-5-5', 'claude-haiku-5-5']
  let spawned = 0
  on('agent.spawn', () => ({ model: models[spawned] ?? 'x', agentId: `a${++spawned}` }) as never)
  await $.prompt.submit({ text: 'Review the hooks', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'Review the hooks', turnId: 't1' })
  await $.tool.call({ tool: 'Skill', skill: 'qa-review' } as never)
  for (const id of ['tu1', 'tu2']) {
    await $.tool.call({ tool: 'Agent', description: 'x' } as never)
    await $.agent.spawn({ ...(SPAWN_FG as Record<string, unknown>), tool_use_id: id } as never)
  }
  await clock.advance(12_000)
  const texts = async (): Promise<string[]> => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const all = (await ui.findAll({ type: 'Text' })).map(item => item.text)
    await ui.unmount()
    return all
  }
  // Working: Haiku's phrase replaces the raw call label, stats as above.
  let all = await texts()
  expect(all).toContain('  ▸ Revisa los hooks del plugin')
  expect(all.some(text => /Agent x|qa-review/.test(text))).toBe(false)
  expect(all.join('')).toContain('◔ 13%    3 calls · 1 skill · ●● 2 agents')
  for (const id of ['a1', 'a2']) {
    await $.turn.complete({ ...done, agentId: id, turnId: `s-${id}` })
  }
  // Done: the conclusion, the session total with its tokens, and the dots stay (agents used in the whole request).
  await $.turn.complete({ ...done, turnId: 't1', answer: 'All reviewed', usage: USAGE('claude-opus-5-5', 7_000_000) } as never)
  await clock.advance(2000)
  all = await texts()
  expect(all).toContain('  ✓ Todo listo y probado')
  expect(all.join('')).toContain('◔ 13%    3 calls · 1 skill · ●● 2 agents')
  // The context icon is its own text, colored by use.
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Σ 12s' })).toBeDefined()
  expect(all.join('')).not.toContain('7.0M')
  expect(await ui.find({ type: 'Box', props: { justifyContent: 'space-between' } } as ElementQuery)).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^◔ 13%$/ }))?.props.color).toBe('#5f9e6e')
  // (the main card's own model dot comes first, then the stats line's, then the agent cards')
  expect((await ui.findAll({ type: 'Text', text: /^●$/ })).map(dot => dot.props.color).slice(1, 3)).toEqual(['#d97aaa', '#46b0b8'])
  // The only agent count outside the stats line is the divider's (cards shown).
  expect(all.filter(text => /agent/i.test(text) && !text.includes('Σ') && !/^── Agents/.test(text) && !/^\s*agents?$|^ \d+ agents?$/.test(text))).toEqual([])
  await ui.unmount()
})

/** A working main card with the context at `percent`, a Read call and compactions answered by `compact`. */
async function compactionCard($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], percent: number, saved: Record<string, unknown> = {}) {
  const clock = engine(on, saved)
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: [], context: { window: 200000, tokens: 26000, percent } } }) as never)
  on('model.complete', () => ({ value: { isAnswered: true, text: 'none', usage: USAGE('claude-haiku-5-5', 10) } }) as never)
  let skipped = false
  const messages = [{ role: 'user', text: 'summary', toolUses: [] }]
  on('session.compact', () => (skipped ? { skip: 'off' } : { messages }) as never)
  await $.prompt.submit({ text: 'Review the hooks', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'Review the hooks', turnId: 't1' })
  await $.tool.call({ tool: 'Read', file_path: 'a.ts' } as never)
  await clock.advance(2000)
  return {
    clock,
    line: async (): Promise<string> => {
      const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
      const all = (await ui.findAll({ type: 'Text' })).map(item => item.text).join('')
      await ui.unmount()
      return all
    },
    compact: (input: object) => $.session.compact({ messages, ...input } as never),
    skip: (value: boolean) => void (skipped = value),
  }
}

test('the stats line counts the main conversation\'s compactions: none shows nothing below 80%, not a skip, a precompute or a subagent\'s', async ($, on) => {
  const { line, compact, skip, clock } = await compactionCard($, on, 13)
  expect(await line()).toContain('◔ 13%    1 call')
  await compact({ trigger: 'precompute' })
  await compact({ trigger: 'auto', agentId: 'a1' })
  skip(true)
  await compact({ trigger: 'manual' })
  skip(false)
  expect(await line()).not.toContain('↻')
  await compact({ trigger: 'auto' })
  await clock.advance(60_000)
  await compact({ trigger: 'manual' })
  await clock.advance(14 * 60_000)
  // Two real compactions; the age is the last one's, in whole minutes.
  expect(await line()).toContain('◔ 13% ↻2 14m    1 call')
})

test('above 80% context the compaction mark shows at 0, dim', async ($, on) => {
  const { line } = await compactionCard($, on, 86)
  expect(await line()).toContain('◕ 86% ↻0    1 call')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: ' ↻0' }))?.props.dimColor).toBe(true)
  await ui.unmount()
})

test('formatAge: minute granularity', () => {
  expect([0, 59_999, 60_000, 14 * 60_000 + 59_000, 3_725_000, 7_200_000].map(formatAge)).toEqual(['<1m', '<1m', '1m', '14m', '1h 02m', '2h 00m'])
})

test('/agents-debug reports compactions with their age and the session tokens', async ($, on) => {
  const { compact, clock } = await compactionCard($, on, 13)
  const debug = async () => (await $.command.run({ command: 'agents-debug', args: '', origin: { kind: 'composer' } } as never)).text as string
  expect(await debug()).toContain('compactions: 0\n')
  await compact({ trigger: 'auto' })
  await clock.advance(3 * 60_000)
  await $.turn.complete({ ...done, turnId: 't1', answer: 'ok', usage: USAGE('claude-opus-5-5', 7_000_000) } as never)
  const out = await debug()
  expect(out).toContain('compactions: 1 · last 3m ago')
  expect(out).toContain('session tokens: 7.0M')
})

test('a session stored before the compaction fields, with the removed `turns`, renders on the card and /agents-debug, and a write drops `turns`', async ($, on) => {
  const old = { durationMs: 90_000, turns: 5, byModel: { opus: { total: 7_000_000, output: 10 } } }
  const writes: Record<string, unknown>[] = []
  on('state.get', (_, e, next) => (e.key === 'session' ? { value: { value: { shape: 'usage-1', value: old }, version: 1 } } : next(e)))
  on('state.set', (_, e, next) => {
    if (e.key === 'session') {
      writes.push((e as { value: { value: Record<string, unknown> } }).value.value)
    }
    return next(e)
  })
  const { line } = await compactionCard($, on, 13)
  expect(await line()).toMatch(/Σ 1m 3\ds/)
  expect(await line()).not.toContain('↻')
  const out = (await $.command.run({ command: 'agents-debug', args: '', origin: { kind: 'composer' } } as never)).text as string
  expect(out).toContain('compactions: 0')
  expect(out).toContain('session tokens: 7.0M')
  await $.turn.complete({ ...done, turnId: 't1', answer: 'ok' } as never)
  expect(writes.length).toBeGreaterThan(0)
  expect(writes.every(value => !('turns' in value) && value.durationMs !== undefined)).toBe(true)
})

/** An idle main card (turn done, settled) after one compaction, mounted once; counts the redraw writes the clock makes. */
async function idleCompactionCard($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], compactions: number) {
  let redraws = 0
  on('state.set', (_, e, next) => {
    redraws += e.key === 'waitTick' ? 1 : 0
    return next(e)
  })
  const { clock, compact } = await compactionCard($, on, 13)
  for (let at = 0; at < compactions; at += 1) {
    await compact({ trigger: 'auto' })
  }
  await $.turn.complete({ ...done, turnId: 't1', answer: 'ok' } as never)
  await clock.advance(5000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  return { clock, ui, redraws: () => redraws, text: async () => (await ui.findAll({ type: 'Text' })).map(item => item.text).join('') }
}

test('an idle card keeps the compaction age true: it redraws once a minute on a card that stays mounted', async ($, on) => {
  const { clock, ui, redraws, text } = await idleCompactionCard($, on, 1)
  expect(await text()).toContain('↻1 <1m')
  const before = redraws()
  await clock.advance(61_000)
  expect(await text()).toContain('↻1 1m')
  await clock.advance(5 * 60_000)
  expect(await text()).toContain('↻1 6m')
  expect(redraws() - before).toBeGreaterThanOrEqual(6)
  await ui.unmount()
})

test('an idle card with no compaction age draws no minute redraw', async ($, on) => {
  const { clock, ui, redraws } = await idleCompactionCard($, on, 0)
  const before = redraws()
  await clock.advance(5 * 60_000)
  expect(redraws()).toBe(before)
  await ui.unmount()
})

test('context icon by quarters and color by use; agent dots by family', () => {
  const at = (percent: number | undefined) => formatContext(percent)
  expect(at(undefined)).toBeNull()
  expect(at(Number.NaN)).toBeNull()
  expect([0, 12, 12.5, 37, 37.5, 62, 62.5, 87, 87.5, 100].map(p => at(p)?.icon).join('')).toBe('○○◔◔◑◑◕◕●●')
  const GREEN = '#5f9e6e'
  const AMBER = '#c49a3c'
  const RED = '#c0605a'
  expect([0, 49.9].map(p => at(p)?.color)).toEqual([GREEN, GREEN])
  expect([50, 65, 80].map(p => at(p)?.color)).toEqual([AMBER, AMBER, AMBER])
  expect([80.1, 95, 100, 140].map(p => at(p)?.color)).toEqual([RED, RED, RED, RED])
  expect(at(13.4)?.text).toBe('◔ 13%')
  expect(at(140)?.text).toBe('● 100%')
  expect(agentDots({ agentModels: ['claude-haiku-5-5', 'claude-opus-5-5', 'mystery', 'claude-haiku-5-5'] })).toEqual(['#9478d8', '#46b0b8', undefined])
})

test('with background work the blue card replaces the working one in the same place', async ($, on) => {
  const clock = engine(on)
  haiku(on, 'minutes: 2')
  await $.turn.start({ text: 'Run the benchmarks', turnId: 't1' })
  await $.tool.call(BENCH)
  await clock.advance(5000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · in background/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Claude · working/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^◆$/ }))?.props.color).toBe('#6ba3e6')
  await ui.unmount()
  await $.turn.complete(done)
  const after = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await after.find({ type: 'Text', text: /Claude · waiting/ })).toBeDefined()
  expect(await after.find({ type: 'Text', text: /^100%$/ })).toBeUndefined()
  await after.unmount()
})

test('a turn shorter than 20 s is not remembered', async ($, on) => {
  const saved: Record<string, unknown> = {}
  const clock = engine(on, saved)
  haiku(on, 'none')
  await $.turn.start({ text: 'Quick question', turnId: 't1' })
  await clock.advance(5000)
  await $.turn.complete(done)
  expect(saved['turn-samples']).toBeUndefined()
})

test('the main card is done once the main loop is idle, with no settle timer, after a command and a compaction fork', async ($, on) => {
  const clock = engine(on, {}, { backgroundTaskId: undefined })
  haiku(on, 'minutes: 2')
  await $.prompt.submit({ text: 'como va esto?', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'como va esto?', turnId: 't1' })
  await clock.advance(10_000)
  await $.tool.call({ tool: 'Bash', command: 'ls', description: 'List' } as never)
  // The turn ends; the settle timer never gets to fire.
  await $.turn.complete({ ...done, turnId: 't1', answer: 'ok' })
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · done/ })).toBeDefined()
  await ui.unmount()
  // A command and a compaction fork (an agent id no list names) do not reopen the cycle.
  await $.command.run({ command: 'agents-debug', args: '', origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'summarize', turnId: 'c1', agentId: 'fork-1' })
  await $.tool.call({ tool: 'Read', file_path: '/x.ts', agentId: 'fork-1' } as never)
  await clock.advance(5000)
  await clock.advance(60_000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · done/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Claude · working/ })).toBeUndefined()
  await ui.unmount()
  const out = await $.command.run({ command: 'agents-debug', args: '', origin: { kind: 'composer' } } as never)
  expect(JSON.stringify(out)).toContain('cycle: busySince=')
})

test('an engine-listed agent this mod lost is adopted as a main wait (blue); when the engine stops listing it the card is done and the cycle ended', async ($, on) => {
  const clock = engine(on, {}, { backgroundTaskId: undefined })
  haiku(on, 'none')
  let listed = true
  on('agent.list', () => ({ value: listed ? [{ id: 'ghost', description: 'Long bench', type: 'agent-skills:check-runner', status: 'running' }] : [] }) as never)
  on('ui.panes', () => ({ value: [] }) as never)
  await $.prompt.submit({ text: 'hola', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: 'hola', turnId: 't1' })
  await clock.advance(10_000)
  await $.turn.complete({ ...done, turnId: 't1', answer: 'ok' })
  await clock.advance(20_000)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · (waiting|in background)/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Claude · working/ })).toBeUndefined()
  await ui.unmount()
  expect(await waitsOf($)).toBe('waits: agent ghost')
  const out = (await $.command.run({ command: 'agents-debug', args: '', origin: { kind: 'composer' } } as never)).text
  expect(out).toContain('engine agents: ghost running agent-skills:check-runner')
  listed = false
  await clock.advance(3000)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Claude · done/ })).toBeDefined()
  await ui.unmount()
  const after = (await $.command.run({ command: 'agents-debug', args: '', origin: { kind: 'composer' } } as never)).text
  expect(after).toContain('settling=false')
  expect(after).toContain('waits: none')
})

test('the main card waiting on one agent names it once', async ($, on) => {
  const clock = engine(on, {})
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('model.complete', () => ({
    value: { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn({
    tool_use_id: 'tu1',
    prompt: 'Build it',
    description: 'Build it',
    subagentType: 'agent-skills:implementer',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  } as never)
  await $.turn.complete(done)
  await clock.advance(2000)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(item => item.text)
  expect(texts.filter(text => /waiting for implementer/.test(text))).toEqual(['  waiting for implementer'])
  expect(texts.some(text => /implementer · waiting/.test(text))).toBe(false)
  await ui.unmount()
})

test('a background agent that handed back ends as done although the engine lists it waiting and its own shell never reported', async ($, on) => {
  await backgroundAgent($, on, () => 'waiting', { backgroundWakesOwner: true, backgroundEndsWithFinalResponse: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 150', description: 'sleep 150', run_in_background: true, agentId: 'a1' } as never)
  // Parked on its shell: still running (the existing behaviour).
  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's1' })
  expect(await runsLine($)).toEqual(['runs: 1 running of 1', '  run a1 running background=true agent-skills:check-runner'])
  // It hands back; the shell's notice never arrives and the engine keeps listing it as waiting (resumable).
  await $.turn.start({ text: 'continue', turnId: 's2', agentId: 'a1' })
  await $.tool.call({ tool: 'SubagentHandback', agentId: 'a1' } as never)
  await $.turn.complete({ ...done, agentId: 'a1', turnId: 's2' })
  expect(await runsLine($)).toEqual(['runs: 0 running of 1', '  run a1 done background=true agent-skills:check-runner'])
  expect(await waitsOf($)).toBe('waits: none')
})

/** A background agent a1 that ends (turn limit) while its own shell is pending; `listing` is what the engine then lists. */
async function endedOwner($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], listing: () => unknown[], prompts: string[] = []) {
  let isEnded = false
  const clock = engine(on)
  haiku(on, '10 min', prompts)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('agent.list', () => ({ value: isEnded ? listing() : [] }) as never)
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'not placed' } }))
  on('ui.panes', () => ({ value: [] }) as never)
  on('ui.log', () => ({ value: undefined }))
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Agent', description: 'Run checks', run_in_background: true } as never)
  await $.turn.complete(done)
  await $.tool.call({ tool: 'Bash', command: 'sleep 150', description: 'sleep 150', run_in_background: true, agentId: 'a1' } as never)
  await $.turn.complete({ ...done, reason: 'error', agentId: 'a1', turnId: 's1' })
  isEnded = true
  return clock
}

const LISTED = (status: string) => [{ id: 'a1', description: 'Run checks', type: 'agent-skills:check-runner', status }]

test('a finished subagent\'s wait is dropped on the next tick when the engine no longer lists it; the band draws no card for it', async ($, on) => {
  const clock = await endedOwner($, on, () => [])
  expect(await runsLine($)).toEqual(['runs: 0 running of 1', '  run a1 failed background=true agent-skills:check-runner'])
  await clock.advance(5000)
  expect(await waitsOf($)).toBe('waits: none')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /sleep 150/ })).toBeUndefined()
  await ui.unmount()
})

test('a finished subagent\'s wait is kept while the engine lists it waiting', async ($, on) => {
  const clock = await endedOwner($, on, () => LISTED('waiting'))
  await clock.advance(5000)
  expect(await waitsOf($)).toContain('shell b1')
})

test('a finished subagent\'s wait is kept when the engine list throws, until it is stale', async ($, on) => {
  const clock = await endedOwner($, on, () => {
    throw new Error('no list')
  })
  await clock.advance(5000)
  expect(await waitsOf($)).toContain('shell b1')
  await clock.advance(3_600_000)
  expect(await waitsOf($)).toBe('waits: none')
})
