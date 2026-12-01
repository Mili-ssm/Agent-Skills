import { expect, test } from 'claude-code/testing'
import { loadSamples, recordSample } from '../hooks/estimates'
import {
  applyDone,
  growOverdue,
  nextPlanCheck,
  planView,
  shouldReplan,
} from '../hooks/plan'
import type { PlanState } from '../hooks/plan'
import {
  MIN,
  fresh,
  LONG,
  settle,
  plannedEngine,
  countChecks,
  start,
  readCall,
  replanReply,
  replanEngine,
  resetReplies,
  headerOf,
  run,
  logSince,
  logOf,
  said,
} from './helpers/plan'

test('narration: a tracked agent\'s text reaches the next check prompt (last 3, 300 chars) and the log carries said=N; main-loop and unknown-agent text never does (M6)', async ($, on) => {
  resetReplies()
  const prompts: string[] = []
  const clock = replanEngine(on, prompts, [])
  await start($, clock)
  const before = await logOf($)
  await $.session.append(said('Texto del bucle principal sobre probar el módulo'))
  await $.session.append(said('Texto de otro agente sobre probar el módulo', 'zz9'))
  await $.session.append(said('uno', 'a1'))
  await $.session.append(said('dos', 'a1'))
  await $.session.append(said('tres', 'a1'))
  await $.session.append(said(`cuatro ${'x'.repeat(400)}`, 'a1'))
  await settle()
  await $.tool.call(readCall('n1'))
  await settle()
  await clock.advance(61_000)
  await settle()
  const check = prompts.find(prompt => prompt.includes('<paso_siguiente>')) ?? ''
  const block = /<dice_el_agente>\n([^]*?)\n<\/dice_el_agente>/.exec(check)?.[1] ?? ''
  const lines = block.split('\n')
  expect(lines).toHaveLength(3)
  expect(lines.slice(0, 2)).toEqual(['dos', 'tres'])
  expect(lines[2]).toHaveLength('cuatro '.length + 293)
  expect(block).not.toContain('principal')
  expect(block).not.toContain('otro agente')
  expect((await logSince($, before)).some(line => /plan check .* said=3 /.test(line))).toBe(true)
})

test('narration: no text, no <dice_el_agente> block and said=0', async ($, on) => {
  resetReplies()
  const prompts: string[] = []
  const clock = replanEngine(on, prompts, [])
  await start($, clock)
  const before = await logOf($)
  await $.session.append(said('Solo el bucle principal habla de probar', undefined))
  await $.tool.call(readCall('n2'))
  await settle()
  await clock.advance(61_000)
  await settle()
  expect(prompts.find(prompt => prompt.includes('<paso_siguiente>'))).not.toContain('<dice_el_agente>\n')
  expect((await logSince($, before)).some(line => /plan check .* said=0 /.test(line))).toBe(true)
})

test('narration: a text pointing at a later step triggers a check without any call, an unrelated one does not', async ($, on) => {
  const prompts: string[] = []
  const clock = plannedEngine(on, [], prompts)
  await start($, clock)
  await $.session.append(said('Voy revisando con calma lo que hay', 'a1'))
  await settle()
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBe(0)
  // The LONG plan's step 2 is "Escribir los scripts de migración".
  await $.session.append(said('Ahora escribo los scripts de migración de usuarios', 'a1'))
  await settle()
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBe(1)
})

test('M4: a planned run that reached its last step stores its steps (planned and real)', async ($, on) => {
  resetReplies()
  replanReply.text = 'ninguno'
  const saved: Record<string, unknown> = {}
  const clock = replanEngine(on, [], [], saved)
  await start($, clock)
  for (const id of ['s1', 's2', 's3']) {
    await $.tool.call(readCall(id))
    await settle()
    await clock.advance(61_000)
    await settle()
  }
  expect(await headerOf($)).toMatch(/^Documentar /)
  await $.turn.complete({ agentId: 'a1', answer: 'ok', durationMs: 4 * MIN, isAborted: false, turnId: 't1', reason: 'answer' })
  await settle()
  const stored = (saved['agent-samples'] as { steps?: { title: string; estMs: number; ms: number }[] }[])[0]
  expect(stored?.steps?.map(step => step.title)).toEqual(['Leer el código', 'Escribir el cambio', 'Probarlo', 'Documentar'])
  expect(stored?.steps?.every(step => step.estMs > 0 && step.ms > 0)).toBe(true)
})

test('M4: a run that ended on step 2 of 4 stores a sample without steps', async ($, on) => {
  resetReplies()
  const saved: Record<string, unknown> = {}
  const clock = replanEngine(on, [], [], saved)
  await start($, clock)
  await $.tool.call(readCall('e1'))
  await settle()
  await clock.advance(61_000)
  await settle()
  expect(await headerOf($)).toMatch(/^Escribir el cambio /)
  await $.turn.complete({ agentId: 'a1', answer: 'ok', durationMs: 4 * MIN, isAborted: false, turnId: 't1', reason: 'answer' })
  await settle()
  const samples = saved['agent-samples'] as { durationMs: number; steps?: unknown }[]
  expect(samples).toHaveLength(1)
  expect(samples[0]?.durationMs).toBe(4 * MIN)
  expect(samples[0]).not.toHaveProperty('steps')
})

test('the plan build prompt shows the real steps of a similar run', async ($, on) => {
  resetReplies()
  const prompts: string[] = []
  const saved: Record<string, unknown> = {
    'agent-samples': [{ summary: 'general-purpose: Migrate services', durationMs: 14 * MIN, at: 1, steps: [{ title: 'Leer', estMs: MIN, ms: 2 * MIN }, { title: 'Probar', estMs: 3 * MIN, ms: 5 * MIN }] }],
  }
  const clock = replanEngine(on, prompts, [], saved)
  await start($, clock)
  const build = prompts.find(prompt => prompt.includes('<duracion_total>')) ?? ''
  expect(build).toContain('1. general-purpose: Migrate services — 14 min (pasos reales: Leer 2 · Probar 5)')
})

test('old samples without steps and samples with malformed steps still load; the bad field is gone, the entry kept (M8)', async () => {
  const good = [{ title: 'Leer', estMs: MIN, ms: 2 * MIN }]
  const stored = [
    { summary: 'a', durationMs: 60_000, at: 1 },
    { summary: 'b', durationMs: 60_000, at: 2, steps: good },
    { summary: 'c', durationMs: 60_000, at: 3, steps: 'nope' },
    { summary: 'd', durationMs: 60_000, at: 4, steps: [{ title: 'x', estMs: 'y', ms: 1 }] },
    { summary: 'e', durationMs: 60_000, at: 5, steps: [] },
    { summary: 'f', durationMs: 1000, at: 6 },
    { summary: 'g', durationMs: 60_000, at: 7, steps: [{ title: 'ok', estMs: 1, ms: 1 }, null] },
  ]
  const $ = { store: { get: async () => stored } } as never
  const loaded = await loadSamples($, 'k')
  expect(loaded.map(item => item.summary)).toEqual(['a', 'b', 'c', 'd', 'e', 'g'])
  expect(loaded[1]?.steps).toEqual(good)
  for (const index of [0, 2, 3, 4, 5]) {
    expect(loaded[index]).not.toHaveProperty('steps')
  }
  // A copy: the stored object is not the loaded one.
  expect(loaded[1]).not.toBe(stored[1])
})

test('recordSample stores steps only when valid, keeps 50 entries', async () => {
  const saved: Record<string, unknown> = {}
  const $ = { store: { get: async (key: string) => saved[key], set: async (key: string, value: unknown) => void (saved[key] = value) } } as never
  await recordSample($, 'k', 'a', 60_000, 1, [{ title: 'Leer', estMs: MIN, ms: MIN }])
  await recordSample($, 'k', 'b', 60_000, 2)
  await recordSample($, 'k', 'c', 60_000, 3, [])
  const list = saved.k as { summary: string; steps?: unknown }[]
  expect(list.map(item => item.summary)).toEqual(['a', 'b', 'c'])
  expect(list[0]?.steps).toEqual([{ title: 'Leer', estMs: MIN, ms: MIN }])
  expect(list[1]).not.toHaveProperty('steps')
  expect(list[2]).not.toHaveProperty('steps')
  for (let i = 0; i < 60; i += 1) {
    await recordSample($, 'k', `n${i}`, 60_000, 10 + i)
  }
  expect((saved.k as unknown[]).length).toBe(50)
})

test('a plan stored by v2 (fired, fixed, replannedDone, countAt, no overdueChecks) keeps working: checks resume, growth and advance apply', () => {
  const v2 = { ...fresh(), fired: 3, countAt: 0, replannedDone: 0, steps: fresh().steps.map(step => ({ ...step, fixed: true })) } as PlanState
  expect(nextPlanCheck(v2, 3 * MIN, 3 * MIN)).toEqual({ kind: 'overdue' })
  expect(growOverdue(v2, 3 * MIN).overdueChecks).toBe(1)
  expect(applyDone(v2, 3 * MIN, 3 * MIN, true)?.done).toBe(1)
  expect(planView({ plan: v2, startedAt: 0 }, 3 * MIN)?.step).toBe('Leer el código')
  expect(shouldReplan(v2, true)).toBe(true)
})
