import { expect, test } from 'claude-code/testing'
import { activitySummary, estimateOf, recentCalls } from '../hooks/format'
import { forgetRequest, rememberRequest } from '../hooks/language'
import {
  PLAN_ENABLED,
  PLAN_MIN_MS,
  applyCount,
  applyDone,
  askDone,
  askPlan,
  callPointsAhead,
  growOverdue,
  isGrounded,
  newPlan,
  nextPlanCheck,
  overdueGapMs,
  parsePlan,
  parseReplan,
  parseVerdict,
  planBar,
  planLeftMs,
  restMs,
  planView,
  shouldPlan,
  stepTimes,
} from '../hooks/plan'
import type { PlanState } from '../hooks/plan'
import {
  MIN,
  GOOD,
  fresh,
  start,
  askerOf,
  run,
  said,
} from './helpers/plan'

test('parsePlan accepts 3 to 6 numbered lines with minutes and nothing else', () => {
  expect(parsePlan(GOOD)?.map(step => step.minutes)).toEqual([2, 5, 2, 1])
  expect(parsePlan('1. A — 2 min\n2. B — 3,5 min\n3. C - 1 min')).toHaveLength(3)
  // Too few, too many, a cut last line, prose, a wrong number.
  expect(parsePlan('1. A — 2 min\n2. B — 3 min')).toBeUndefined()
  // Review 2026-11-06: the Spanish word for minutes must not void the plan.
  expect(parsePlan('1. A — 2 minutos\n2. B — 3 minuto.\n3. C — 1 min.')?.map(step => step.minutes)).toEqual([2, 3, 1])
  expect(parsePlan('1. A — 2 minutos.\n2. B — 3 min\n3. C — 1 min')).toHaveLength(3)
  expect(parsePlan(Array.from({ length: 7 }, (_, i) => `${i + 1}. P — 1 min`).join('\n'))).toBeUndefined()
  expect(parsePlan('1. A — 2 min\n2. B — 3 min\n3. C — 1 min\n4. Docu')).toBeUndefined()
  expect(parsePlan(`Aquí va:\n${GOOD}`)).toBeUndefined()
  expect(parsePlan('1. A — 2 min\n3. B — 3 min\n4. C — 1 min')).toBeUndefined()
  expect(parsePlan('1. A — 0 min\n2. B — 3 min\n3. C — 1 min')).toBeUndefined()
  expect(parsePlan('**1. A — 2 min**\n\n2. **B** — 3 min\n\n3. C — 1 min')?.map(step => step.title)).toEqual(['A', 'B', 'C'])
})

test('a new plan adds up to the estimate', () => {
  const plan = fresh()
  expect(plan.steps.reduce((sum, step) => sum + step.estMs, 0)).toBe(10 * MIN)
  expect(plan.stepEndAt).toBe(2 * MIN)
})

test('activitySummary counts since the start and since the step began; recentCalls keeps 8, newest last', () => {
  const run = { counts: { read: 5, list: 1, search: 2, edit: 4, run: 3 }, created: 1, testRuns: 2 }
  const plan = { ...fresh(), countsAtStep: { reads: 6, edits: 1, created: 0, commands: 1, tests: 0, calls: 8 } }
  expect(activitySummary(run, fresh())).toBe(
    'since the start: 8 reads, 3 edits, 1 created, 3 commands, 2 tests\nsince the current step: 8 reads, 3 edits, 1 created, 3 commands, 2 tests',
  )
  expect(activitySummary(run, plan)).toBe(
    'since the start: 8 reads, 3 edits, 1 created, 3 commands, 2 tests\nsince the current step: 2 reads, 2 edits, 1 created, 2 commands, 2 tests',
  )
  const history = Array.from({ length: 10 }, (_, i) => ({ what: `llamada ${i}`, ms: 2000, ok: i !== 9 }))
  const lines = recentCalls({ history }, 0).split('\n')
  expect(lines).toHaveLength(8)
  expect(lines[0]).toContain('llamada 2')
  expect(lines[7]).toMatch(/✗ llamada 9$/)
})

test('the bar never goes back when the factor changes or a step runs overdue', () => {
  const plan = fresh()
  // Step 1 took 4 min instead of 2: the rest is scaled up, the bar holds.
  const next = applyCount(plan, 1, 4 * MIN, 4 * MIN) as PlanState
  expect(next.factor).toBe(2)
  expect(planBar(next, 4 * MIN)).toBeGreaterThanOrEqual(planBar(plan, 4 * MIN))
  // Overdue: the step grows in code, the bar holds.
  const grown = growOverdue(next, 4 * MIN + 2 * MIN + 30_000)
  expect(planBar(grown, 6.5 * MIN)).toBeGreaterThanOrEqual(planBar(next, 6.5 * MIN))
  expect(grown.anchor).toBe(planBar(next, 6.5 * MIN))
})

test('a count that jumps splits the time evenly and the factor stays in 1 to 3 (v3: it never shortens the rest)', () => {
  const plan = fresh()
  // Steps 1-2 (7 min estimated) done in 7 min at once: 3.5 min each, factor 1.
  const jump = applyCount(plan, 2, 7 * MIN, 0)
  expect(jump?.steps.map(step => step.realMs)).toEqual([3.5 * MIN, 3.5 * MIN, undefined, undefined])
  expect(jump?.factor).toBe(1)
  expect(applyCount(plan, 2, 60 * MIN, 0)?.factor).toBe(3)
  // v2 floored at 0.5; a fast step now leaves the rest as planned.
  expect(applyCount(plan, 1, 10_000, 0)?.factor).toBe(1)
  expect(restMs(applyCount(plan, 1, 10_000, 0) as PlanState)).toBe(plan.steps.slice(2).reduce((sum, step) => sum + step.estMs, 0))
  // The count only grows.
  expect(applyCount(jump as PlanState, 2, 8 * MIN, 0)).toBeUndefined()
  expect(applyCount(jump as PlanState, 1, 8 * MIN, 0)).toBeUndefined()
})

test('done may reach y/y while running: "finishing", never 0 min, bar under 100%, no more checks', () => {
  const plan = applyCount(fresh(), 9, 8 * MIN, 0) as PlanState
  expect(plan.done).toBe(4)
  const view = planView({ plan, startedAt: 0 }, 9 * MIN)
  expect(view).toMatchObject({ isWrappingUp: true, leftMs: 0 })
  expect(view?.percent).toBe(99)
  expect(nextPlanCheck(plan, 60 * MIN, 60 * MIN)).toBeUndefined()
})

test('a plan only switches on from the first answer and when it is longer than the threshold', () => {
  expect(shouldPlan(1, PLAN_MIN_MS + 1)).toBe(true)
  expect(shouldPlan(1, PLAN_MIN_MS)).toBe(false)
  expect(shouldPlan(2, 20 * MIN)).toBe(false)
  expect(shouldPlan(undefined, 20 * MIN)).toBe(false)
})

test('PLAN_ENABLED false leaves today\'s behaviour: no plan view, no plan switch, the plain percent', () => {
  expect(PLAN_ENABLED).toBe(true)
  const run = { plan: fresh(), startedAt: 0, etaMs: 10 * MIN }
  expect(planView(run, 3 * MIN, false)).toBeUndefined()
  expect(shouldPlan(1, 20 * MIN, false)).toBe(false)
  expect(planView(run, 3 * MIN)).toBeDefined()
  // With the plan on, estimateOf reads the plan's bar.
  expect(estimateOf(run, 3 * MIN)).toBe(planView(run, 3 * MIN)?.percent)
})

// --- v3 pure logic: Haiku judges "done?", code owns the time. ---

const CRIT = '1. Leer el código — 2 min — listo cuando: se leyeron los archivos\n2. Escribir el cambio — 5 min — listo cuando: se editó el módulo\n3. Probarlo — 2 min — listo cuando: las pruebas pasaron\n4. Documentar — 1 min'

const critPlan = (): PlanState => newPlan(parsePlan(CRIT) ?? [], 10 * MIN, 0, 0)

test('parsePlan and parseReplan read an optional "listo cuando" criterion, cut at 100 characters', () => {
  const steps = parsePlan(CRIT)
  expect(steps?.map(step => step.criterion)).toEqual(['se leyeron los archivos', 'se editó el módulo', 'las pruebas pasaron', undefined])
  expect(steps?.map(step => step.minutes)).toEqual([2, 5, 2, 1])
  // Without criteria the format of v2 still reads.
  expect(parsePlan(GOOD)?.every(step => step.criterion === undefined)).toBe(true)
  const long = parsePlan(`1. A — 1 min — listo cuando: ${'x'.repeat(150)}\n2. B — 1 min\n3. C — 1 min`)
  expect(long?.[0]?.criterion).toHaveLength(100)
  expect(parsePlan('1. A — 1 min — listo cuando:\n2. B — 1 min\n3. C — 1 min')).toBeUndefined()
  expect(parseReplan('3. Probar — 4 min — listo cuando: pasaron las pruebas\n4. Informar — 1 min', 3, 6)).toEqual([
    { title: 'Probar', minutes: 4, criterion: 'pasaron las pruebas' },
    { title: 'Informar', minutes: 1 },
  ])
  expect(parseReplan('ninguno', 3, 6)).toEqual([])
  // The criterion reaches the plan's steps.
  expect(critPlan().steps.map(step => step.criterion)).toEqual(['se leyeron los archivos', 'se editó el módulo', 'las pruebas pasaron', undefined])
})

test('parsePlan reads English and translated markers and minute words (Task 4)', () => {
  const tail = '\n2. B — 1 min\n3. C — 1 min'
  for (const unit of ['2 min', '2 minutes', '2 minutos', '2 min.']) {
    expect(parsePlan(`1. A — ${unit}${tail}`)?.[0]).toEqual({ title: 'A', minutes: 2 })
  }
  expect(parsePlan(`1. A — 1 minute${tail}`)?.[0]?.minutes).toBe(1)
  for (const marker of ['done when', 'listo cuando', 'fertig wenn']) {
    expect(parsePlan(`1. A — 2 min — ${marker}: x was read${tail}`)?.[0]).toEqual({ title: 'A', minutes: 2, criterion: 'x was read' })
  }
  // The marker is short: a long clause before a colon is not one, and the title never swallows a dash segment.
  expect(parsePlan(`1. A — 2 min — ${'w'.repeat(30)}: x${tail}`)).toBeUndefined()
  expect(parsePlan(`1. A — 2 min — done when: x — 3 min${tail}`)?.[0]?.title).toBe('A')
  expect(parseReplan('3. Test — 4 minutes — done when: tests pass\n4. Report — 1 minute', 3, 6)).toEqual([
    { title: 'Test', minutes: 4, criterion: 'tests pass' },
    { title: 'Report', minutes: 1 },
  ])
})

test('parseVerdict and isGrounded read both spellings (Task 4)', () => {
  expect(parseVerdict('evidence: ✓ Runs the tests\ndone: yes')).toEqual({ done: true, evidence: '✓ Runs the tests' })
  expect(parseVerdict('**Done:** No\nevidence: none')).toEqual({ done: false, evidence: 'none' })
  expect(parseVerdict('done: sí\nevidencia: Edita a.ts')).toEqual({ done: true, evidence: 'Edita a.ts' })
  expect(parseVerdict('terminado: si\nevidence: Edita a.ts')).toEqual({ done: true, evidence: 'Edita a.ts' })
  expect(parseVerdict('done: maybe')).toEqual({})
  // The words also appear in the calls, so only the whole-word rule makes them ungrounded.
  const calls = '- 2s ✓ Greps for none, ninguno and ninguna'
  for (const none of ['none', 'None.', 'ninguno', 'ninguna', '']) {
    expect(isGrounded(none, calls)).toBe(false)
  }
  // Only the whole evidence being the word counts as none.
  expect(isGrounded('none of the tests', 'none of the tests passed')).toBe(true)
})

test('parseVerdict reads evidencia and terminado by key over the first 4 lines, in any order, bold ignored', () => {
  expect(parseVerdict('evidencia: ✓ Ejecuta las pruebas\nterminado: sí')).toEqual({ done: true, evidence: '✓ Ejecuta las pruebas' })
  expect(parseVerdict('**evidencia:** Edita a.ts\n**terminado:** Sí')).toEqual({ done: true, evidence: 'Edita a.ts' })
  expect(parseVerdict('terminado: no\nevidencia: ninguna')).toEqual({ done: false, evidence: 'ninguna' })
  // Review 2026-11-06: a reason or a mark after the word does not void the verdict; a longer word is not a verdict.
  expect(parseVerdict('evidencia: ✓ Edita parser.ts\nterminado: sí (se editó parser.ts)').done).toBe(true)
  expect(parseVerdict('terminado: no ✓').done).toBe(false)
  expect(parseVerdict('terminado: nosé').done).toBeUndefined()
  expect(parseVerdict('Terminado: SI.')).toEqual({ done: true })
  expect(parseVerdict('terminado: yes')).toEqual({ done: true })
  expect(parseVerdict('evidencia: algo')).toEqual({ evidence: 'algo' })
  // Garbage, an unreadable verdict, or a verdict after the fourth line give no verdict.
  expect(parseVerdict('creo que ya terminó')).toEqual({})
  expect(parseVerdict('terminado: quizá')).toEqual({})
  expect(parseVerdict('a\nb\nc\nd\nterminado: sí')).toEqual({})
  expect(parseVerdict('')).toEqual({})
})

test('isGrounded: evidence needs a word shared with the calls; ninguna or empty never is (M3)', () => {
  const calls = '- 2s ✓ Ejecuta las pruebas del parser\n- 1s ✓ Edita parser.ts'
  expect(isGrounded('✓ Ejecuta las pruebas del parser', calls)).toBe(true)
  expect(isGrounded('Edita parser.ts', calls)).toBe(true)
  expect(isGrounded('ninguna', calls)).toBe(false)
  expect(isGrounded('Ninguna.', calls)).toBe(false)
  expect(isGrounded('', calls)).toBe(false)
  expect(isGrounded(undefined, calls)).toBe(false)
  // The agent's announced plan shares no word with the calls.
  expect(isGrounded('leeré, implementaré y probaré todo', calls)).toBe(false)
})

test('nextPlanCheck: overdue backoff 30/60/120/240 s, event needs a hint and 60 s, ceiling at 5 min, none when all done', () => {
  const plan = { ...fresh(), stepEndAt: 2 * MIN, askedAt: 0 }
  // Not overdue yet, no hint, under the ceiling.
  expect(nextPlanCheck(plan, MIN, MIN)).toBeUndefined()
  expect(nextPlanCheck(plan, 2 * MIN + 14_000, 2 * MIN + 14_000)).toBeUndefined()
  expect(nextPlanCheck(plan, 2 * MIN + 15_000, 2 * MIN + 15_000)).toEqual({ kind: 'overdue' })
  // The gap follows the overdue checks so far: 30 s, 60 s, 120 s, 240 s, then 240 s.
  expect([0, 1, 2, 3, 4, 9].map(overdueGapMs)).toEqual([30_000, 60_000, 120_000, 240_000, 240_000, 240_000])
  const late = 10 * MIN
  for (const [checks, gap] of [[0, 30_000], [1, 60_000], [2, 120_000], [3, 240_000], [6, 240_000]] as const) {
    const asked = { ...plan, overdueChecks: checks, askedAt: late }
    expect(nextPlanCheck({ ...asked, hintAt: undefined }, late + gap - 1000, late + gap - 1000)).toBeUndefined()
    expect(nextPlanCheck(asked, late + gap, late + gap)).toEqual({ kind: 'overdue' })
  }
  // Event: a hint after the last check, and at least 1 min after it.
  const open = { ...plan, stepEndAt: 30 * MIN, askedAt: 0 }
  expect(nextPlanCheck({ ...open, hintAt: 10_000 }, 59_000, 59_000)).toBeUndefined()
  expect(nextPlanCheck({ ...open, hintAt: 10_000 }, MIN, MIN)).toEqual({ kind: 'event' })
  // A hint older than the last check does not count.
  expect(nextPlanCheck({ ...open, askedAt: 20_000, hintAt: 10_000 }, 2 * MIN, 2 * MIN)).toBeUndefined()
  // Ceiling: 5 min without a check.
  expect(nextPlanCheck(open, 4.9 * MIN, 4.9 * MIN)).toBeUndefined()
  expect(nextPlanCheck(open, 5 * MIN, 5 * MIN)).toEqual({ kind: 'ceiling' })
  // Every step done: nothing, whatever the clock says.
  const finished = applyCount(fresh(), 4, 8 * MIN, 8 * MIN) as PlanState
  expect(nextPlanCheck({ ...finished, hintAt: 9 * MIN }, 60 * MIN, 60 * MIN)).toBeUndefined()
})

test('growOverdue: the end moves to max(1 min, half the time in the step) from now, the percent never drops, the counter grows', () => {
  const plan = fresh()
  // 2 min step overdue at 2:15: half the 135 s in the step is 67.5 s, over the 1 min floor.
  const first = growOverdue(plan, 2 * MIN + 15_000)
  expect(first.stepEndAt).toBe(2 * MIN + 15_000 + 67_500)
  expect(first.overdueChecks).toBe(1)
  expect(first.stepEstMs).toBe(first.stepEndAt - first.stepAt)
  // Short time in the step: the 1 min floor.
  expect(growOverdue({ ...plan, stepEndAt: 20_000 }, 40_000).stepEndAt).toBe(40_000 + MIN)
  // Long time in the step: half of it.
  const long = growOverdue({ ...plan, stepEndAt: 2 * MIN }, 20 * MIN)
  expect(long.stepEndAt).toBe(30 * MIN)
  expect(growOverdue(long, 30 * MIN + 20_000).overdueChecks).toBe(2)
  // The percent holds across every growth.
  let grown = plan
  let last = planBar(plan, 0)
  for (let elapsed = 2 * MIN + 15_000; elapsed < 40 * MIN; elapsed += 3 * MIN) {
    grown = growOverdue(grown, elapsed)
    expect(planBar(grown, elapsed)).toBeGreaterThanOrEqual(last)
    last = planBar(grown, elapsed)
    // The time left is never the "~1 min" floor of a stalled step once the step has run long.
    if (elapsed > 10 * MIN) {
      expect(planLeftMs(grown, elapsed)).toBeGreaterThan(MIN)
    }
  }
})

test('applyDone advances exactly one step, only with new calls (G1), hints the next check, resets the overdue counter', () => {
  const plan = { ...fresh(), overdueChecks: 3 }
  expect(applyDone(plan, 3 * MIN, 3 * MIN, false)).toBeUndefined()
  const next = applyDone(plan, 3 * MIN, 3 * MIN, true)
  expect(next?.done).toBe(1)
  expect(next?.overdueChecks).toBe(0)
  expect(next?.hintAt).toBe(3 * MIN)
  expect(next?.advancedAt).toBe(3 * MIN)
  expect(next?.steps[0]?.realMs).toBe(3 * MIN)
  expect(next?.stepAt).toBe(3 * MIN)
  // One verdict, one step: the next verdict advances once more.
  expect(applyDone(next as PlanState, 4 * MIN, 4 * MIN, true)?.done).toBe(2)
  // The hint set after an advance makes the next check due once the 1 min gap passes (catch-up of a fast step).
  const hinted = { ...(next as PlanState), askedAt: 3 * MIN - 1000 }
  expect(nextPlanCheck({ ...hinted, stepEndAt: 30 * MIN }, 3 * MIN + 58_000, 3 * MIN + 58_000)).toBeUndefined()
  expect(nextPlanCheck({ ...hinted, stepEndAt: 30 * MIN }, 3 * MIN + 59_000, 3 * MIN + 59_000)).toEqual({ kind: 'event' })
  // Nothing past the last step.
  expect(applyDone(applyCount(fresh(), 4, 8 * MIN, 8 * MIN) as PlanState, 9 * MIN, 9 * MIN, true)).toBeUndefined()
  // Percent never goes back.
  expect(planBar(next as PlanState, 3 * MIN)).toBeGreaterThanOrEqual(planBar(plan, 3 * MIN))
})

test('a step finished in half its estimate leaves the rest as planned (factor 1), a slow one lengthens it', () => {
  const plan = fresh()
  const fast = applyDone(plan, MIN, MIN, true) as PlanState
  expect(fast.factor).toBe(1)
  expect(restMs(fast)).toBe(restMs(plan) - plan.steps[1]!.estMs)
  const slow = applyDone(plan, 4 * MIN, 4 * MIN, true) as PlanState
  expect(slow.factor).toBe(2)
  expect(slow.stepEstMs).toBe(plan.steps[1]!.estMs * 2)
})

test('stepTimes lists finished steps with real ms, the current one up to the end, and leaves unstarted ones out', () => {
  const plan = applyDone(fresh(), 3 * MIN, 3 * MIN, true) as PlanState
  expect(stepTimes(plan, 9 * MIN)).toEqual([
    { title: 'Leer el código', estMs: 2 * MIN, ms: 3 * MIN },
    { title: 'Escribir el cambio', estMs: 5 * MIN, ms: 6 * MIN },
  ])
  const all = applyCount(fresh(), 4, 8 * MIN, 8 * MIN) as PlanState
  expect(stepTimes(all, 9 * MIN)).toHaveLength(4)
})

test('callPointsAhead matches a later step by its criterion words too', () => {
  const plan = critPlan()
  expect(callPointsAhead(plan, 'Ejecuta las pruebas del parser')).toBe(true)
  expect(callPointsAhead(plan, 'Lee los archivos del módulo')).toBe(false)
})

test('askDone: evidence-first prompt without minutes or elapsed time, said only when given, 120 tokens', async () => {
  let seen: { prompt: string; maxTokens: number; timeoutMs?: number } = { prompt: '', maxTokens: 0 }
  const $ = askerOf(ask => {
    seen = ask as typeof seen
    return 'evidence: ✓ Read a.md\ndone: yes'
  })
  const plan = critPlan()
  const out = await askDone($, { mission: 'Migrar', plan, elapsedMs: 3 * MIN, activity: 'A', calls: '- 1s ✓ Read a.md', id: 'a1' })
  expect(out).toEqual({ done: true, evidence: '✓ Read a.md' })
  expect(seen.maxTokens).toBe(120)
  expect(seen.timeoutMs).toBe(15000)
  expect(seen.prompt.startsWith('A coding agent')).toBe(true)
  // No minutes or elapsed time reach the judge (they anchored it in v2): the 3 min elapsed and the steps' estimates stay out.
  expect(seen.prompt).not.toMatch(/\d+ min|elapsed|planned/)
  expect(seen.prompt).not.toContain('<agent_says>\n')
  expect(seen.prompt).toContain('<current_step>1. Leer el código · done when: se leyeron los archivos</current_step>')
  expect(seen.prompt).toContain('<next_step>2. Escribir el cambio · done when: se editó el módulo</next_step>')
  expect(seen.prompt).toContain('done: yes</example>')
  expect(seen.prompt).toContain('done: no</example>')
  expect(seen.prompt).not.toContain('<thinking>')
  await askDone($, { mission: 'Migrar', plan, elapsedMs: 3 * MIN, activity: 'A', calls: '- B', said: 'Voy a editar', thinking: 'thinking for 20s (no tools)', id: 'a1' })
  expect(seen.prompt).toContain('<agent_says>\nVoy a editar\n</agent_says>')
  expect(seen.prompt).toContain('<thinking>thinking for 20s (no tools)</thinking>')
  // Unreadable and unanswered replies give undefined.
  expect(await askDone(askerOf(() => 'no sé'), { mission: 'M', plan, elapsedMs: 0, activity: 'A', calls: '-', id: 'a1' })).toBeUndefined()
})

test('askPlan asks for criteria a call can show, 400 tokens, and shows the real steps of similar runs', async () => {
  let seen: { prompt: string; maxTokens: number } = { prompt: '', maxTokens: 0 }
  const $ = askerOf(ask => {
    seen = ask
    return CRIT
  })
  const similar = [
    { summary: 'implementer: Migrar servicios', durationMs: 14 * MIN, at: 1, steps: [{ title: 'Leer', estMs: MIN, ms: 2 * MIN }, { title: 'Implementar', estMs: 5 * MIN, ms: 6 * MIN }, { title: 'Probar', estMs: 3 * MIN, ms: 5 * MIN }, { title: 'Informar', estMs: MIN, ms: MIN }] },
    { summary: 'implementer: Otra cosa', durationMs: 5 * MIN, at: 2 },
  ]
  const out = await askPlan($, { text: 'Migrar', totalMs: 12 * MIN, id: 'a1', similar })
  expect(out?.map(step => step.criterion)).toEqual(['se leyeron los archivos', 'se editó el módulo', 'las pruebas pasaron', undefined])
  expect(seen.maxTokens).toBe(400)
  expect(seen.prompt).toContain('done when')
  expect(seen.prompt).toContain('1. implementer: Migrar servicios — 14 min (real steps: Leer 2 · Implementar 6 · Probar 5 · Informar 1)')
  expect(seen.prompt).toContain('2. implementer: Otra cosa — 5 min</similar_tasks>')
  expect(seen.prompt).toMatch(/<example>[^]*done when[^]*<\/example>/)
})

test('askPlan prompt: English markers kept as written, titles and criteria in the language rule, sample before the task', async () => {
  const prompts: string[] = []
  const $ = askerOf(ask => {
    prompts.push(ask.prompt)
    return CRIT
  })
  forgetRequest()
  await askPlan($, { text: 'Migrar', totalMs: 12 * MIN, id: 'a1', similar: [] })
  const plain = prompts[0] ?? ''
  expect(plain).toContain('N. <title of up to 6 words> — M min — done when: <criterion of up to 12 words>')
  expect(plain).toContain('stay exactly as written')
  expect(plain).toContain('titles and criteria are in English')
  expect(plain).not.toMatch(/listo cuando|Divide en|<tarea>|duracion_total/)
  // The examples say nothing about the language of the titles.
  expect(plain).not.toMatch(/<example>[^]*language[^]*<\/example>/)
  // The rule comes again as the very last line, after the data.
  expect(plain.endsWith('Write every title and every criterion in English; keep the numbers, "min" and "done when:" exactly as written.')).toBe(true)
  rememberRequest('Migra los servicios al nuevo esquema')
  await askPlan($, { text: 'Migrar', totalMs: 12 * MIN, id: 'a1', similar: [] })
  forgetRequest()
  const sampled = prompts[1] ?? ''
  expect(sampled.startsWith('<language_sample>Migra los servicios al nuevo esquema</language_sample>')).toBe(true)
  expect(sampled).toContain('titles and criteria are in the language of <language_sample>')
  expect(sampled.indexOf('<language_sample>')).toBeLessThan(sampled.indexOf('<task>'))
})

test('askDone prompt: the evidence is quoted verbatim and never translated; markers stay as written', async () => {
  let seen = ''
  const $ = askerOf(ask => {
    seen = ask.prompt
    return 'evidence: none\ndone: no'
  })
  await askDone($, { mission: 'Migrar', plan: critPlan(), elapsedMs: MIN, activity: 'A', calls: '- 1s ✓ Read a.md', id: 'a1' })
  expect(seen).toMatch(/Quote a call verbatim[^\n]*never translate it/)
  expect(seen).toContain('evidence: <short quote')
  expect(seen).toContain('done: yes|no')
  expect(seen).toContain('stay exactly as written')
  expect(seen).toContain('<next_step>')
  expect(seen).not.toMatch(/terminado|evidencia|ninguna|Un agente/)
})

// --- Integration: a long agent's card says `<step> N% · ~time`. ---
