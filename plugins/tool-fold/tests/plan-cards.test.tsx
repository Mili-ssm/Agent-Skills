import { expect, test } from 'claude-code/testing'
import { scriptOf } from '../hooks/format'
import { phraseOf } from '../hooks/reply'
import {
  callPointsAhead,
  newPlan,
  nextPlanCheck,
  planView,
} from '../hooks/plan'
import {
  MIN,
  GOOD,
  PANE_PROPS,
  SPAWN,
  YES,
  checkReply,
  engine,
  settle,
  plannedEngine,
  countChecks,
  start,
  readCall,
  paneOf,
  run,
} from './helpers/plan'

// Real time: the kit's own clock (`mock.clock`) only moves when told to; the host declares no timers for a mod.
declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

test('a long agent card shows the step, the whole-run percent and the time left, and a step check moves it', async ($, on) => {
  const prompts: string[] = []
  const clock = engine(on, GOOD, prompts)
  await $.agent.spawn(SPAWN)
  await new Promise(resolve => setTimeout(resolve, 20))
  await clock.advance(10_000)
  const pane = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)
  // `<step> N% · ~10 min`: the step title small, cut with … past STEP_TITLE_CHARS, no X/Y count.
  // One Text with nested spans (sibling Texts wrap on vscode): percent and time bold, the step title dim.
  const head = await pane.find({ type: 'Text', text: /^Leer el código \d+% · ~10 min$/ })
  expect(head?.props.bold).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /^\d\/\d/ })).toBeUndefined()
  expect((await pane.find({ type: 'Text', text: /^\d+% · ~10 min$/ }))?.props.bold).toBe(true)
  expect((await pane.find({ type: 'Text', text: /^Leer el código$/ }))?.props).toMatchObject({ dimColor: true, size: 'footnote' })
  await pane.unmount()
  // Step 1 lasts 2 min: the check at 1 min asks; a call came in, Haiku says step 2: one step done.
  checkReply.text = YES
  await $.tool.call(readCall('c1'))
  await settle()
  await clock.advance(60_000)
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(prompts.some(prompt => prompt.includes('<next_step>'))).toBe(true)
  const later = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)
  expect(await later.find({ type: 'Text', text: /^Escribir el cambio \d+% · / })).toBeDefined()
  expect(await later.find({ type: 'Text', text: /≈/ })).toBeUndefined()
  await later.unmount()
})

test('an invalid plan reply falls back silently to the plain percent', async ($, on) => {
  const clock = engine(on, 'no sé', [])
  await $.agent.spawn(SPAWN)
  await new Promise(resolve => setTimeout(resolve, 20))
  await clock.advance(30_000)
  const pane = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)
  // The plain card: `≈N%`, and no step title (or plan percent) in front of the datum.
  expect(await pane.find({ type: 'Text', text: /≈\d+%/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^(?!≈).*\d+% · / })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /Leer el código|Escribir el cambio/ })).toBeUndefined()
  await pane.unmount()
})

test('a long step title is cut with … in the header, at 26 characters', () => {
  const plan = newPlan([{ title: 'Leer la conversión v7.4-pre completa con calma', minutes: 4 }, { title: 'Informar', minutes: 1 }, { title: 'Fin', minutes: 1 }], 6 * 60_000, 0, 0)
  const view = planView({ plan, startedAt: 0 }, 60_000, true)
  expect(view?.step).toBe('Leer la conversión v7.4-p…')
  expect(view?.step?.length).toBeLessThanOrEqual(26)
  expect(view).not.toHaveProperty('stepPct')
  expect(view).not.toHaveProperty('count')
})

test('a call that reads like a later step hints a check; the 5 min ceiling still asks without hints', () => {
  const plan = newPlan([{ title: 'Leer el esquema actual', minutes: 30 }, { title: 'Escribir los scripts de migración', minutes: 10 }, { title: 'Informar', minutes: 2 }], 42 * 60_000, 0, 0)
  expect(callPointsAhead(plan, 'Escribe el script de migración de usuarios')).toBe(true)
  expect(callPointsAhead(plan, 'Lee el esquema actual de la tabla')).toBe(false)
  expect(callPointsAhead(plan, 'Run sed -n 1,6p samples.txt')).toBe(false)
  // 2 min into a 30 min step: no check yet; a hint after the last ask makes one, once the 1 min gap passed.
  expect(nextPlanCheck(plan, 2 * 60_000, 2 * 60_000)).toBeUndefined()
  expect(nextPlanCheck({ ...plan, hintAt: 2 * 60_000 }, 2 * 60_000, 2 * 60_000)).toMatchObject({ kind: 'event' })
  // No hint: 5 min without a check asks anyway.
  expect(nextPlanCheck(plan, 5 * 60_000, 5 * 60_000)).toMatchObject({ kind: 'ceiling' })
})

test('a German title sharing no term with a call leaves the plan unhinted; the 5 min check still runs', () => {
  const plan = newPlan([{ title: 'Das Schema lesen', minutes: 30 }, { title: 'Migrationsskripte schreiben', minutes: 10 }, { title: 'Bericht erstellen', minutes: 2 }], 42 * 60_000, 0, 0)
  // The hook sets hintAt only when a call points ahead; a call sharing a title word does hint, so the check below can fail.
  const hinted = (text: string) => (callPointsAhead(plan, text) ? { ...plan, hintAt: 2 * 60_000 } : plan)
  expect(callPointsAhead(plan, 'Migrationsskripte für users schreiben')).toBe(true)
  expect(nextPlanCheck(hinted('Migrationsskripte für users schreiben'), 2 * 60_000, 2 * 60_000)).toMatchObject({ kind: 'event' })
  expect(callPointsAhead(plan, 'Writes the migration scripts for users')).toBe(false)
  expect(nextPlanCheck(hinted('Writes the migration scripts for users'), 2 * 60_000, 2 * 60_000)).toBeUndefined()
  expect(nextPlanCheck(plan, 5 * 60_000, 5 * 60_000)).toMatchObject({ kind: 'ceiling' })
})

// --- Call hints: word matching runs on the phrase Haiku writes, never on the raw command. ---

const bash = (command: string, id: string) => ({ tool: 'Bash', command, agentId: 'a1', tool_use_id: id }) as never

const commandsOf = (prompts: string[]) => prompts.filter(prompt => prompt.includes('<command>'))

test('concurrent identical commands deliver one shared phrase to both agent cards', async ($, on) => {
  const prompts: string[] = []
  let release = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const clock = plannedEngine(on, ['Lee el esquema actual'], prompts, gate, true)
  await start($, clock)
  await $.agent.spawn({ ...SPAWN, tool_use_id: 'tu2' })
  await settle()
  const command = 'cargo run --bin concurrent-success-q6'
  await $.tool.call(bash(command, 'success1'))
  await $.tool.call({ tool: 'Bash', command, agentId: 'a2', tool_use_id: 'success2' } as never)
  await settle()
  const initialCalls = commandsOf(prompts).length
  release()
  expect(initialCalls).toBe(1)
  await settle()
  const pane = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)
  const phrases = await pane.findAll({ type: 'Text', text: /Lee el esquema actual/ })
  expect(phrases).toHaveLength(2)
  await pane.unmount()
})

test('concurrent identical commands share translation, retry and recovery across tool IDs', async ($, on) => {
  const prompts: string[] = []
  let release = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const clock = plannedEngine(on, ['', '', 'Lee el esquema actual'], prompts, gate)
  await start($, clock)
  const command = 'cargo run --bin concurrent-failure-q6'
  await $.tool.call(bash(command, 'q6a'))
  await $.tool.call(bash(command, 'q6b'))
  await settle()
  const initialCalls = commandsOf(prompts).length
  release()
  expect(initialCalls).toBe(1)
  await settle()
  await clock.advance(5000)
  await settle()
  expect(commandsOf(prompts)).toHaveLength(2)
  await $.tool.call(bash(command, 'q6c'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(3)
  await $.tool.call(bash(command, 'q6d'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(3)
})

test('a failed translation is retried once ~5 s later and its phrase then hints by words', async ($, on) => {
  const prompts: string[] = []
  const clock = plannedEngine(on, ['', 'Escribe los scripts de migración'], prompts)
  await start($, clock)
  await $.tool.call(bash('cargo run --bin retry-me', 'r1'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(1)
  await clock.advance(5000)
  await settle()
  expect(commandsOf(prompts)).toHaveLength(2)
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBeGreaterThan(0)
  const debug = (await $.command.run({ command: 'agents-debug' } as never)).text
  expect(debug).toMatch(/translations: ok=[1-9]\d* retried=[1-9]\d* failed=\d+ cached=\d+/)
  // The failed first try says why, so the next fix starts from evidence.
  expect(debug).toMatch(/tries failed: (filtered|unanswered:[^ =]+)=1/)
})

test('two failed tries hint the plan directly; a cached command asks Haiku no second time', async ($, on) => {
  const prompts: string[] = []
  const clock = plannedEngine(on, ['', '', 'Lee el esquema actual'], prompts)
  await start($, clock)
  await $.tool.call(bash('cargo run --bin fail-me', 'f1'))
  await settle()
  await clock.advance(5000)
  await settle()
  expect(commandsOf(prompts)).toHaveLength(2)
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBeGreaterThan(0)
  await $.tool.call(bash('cargo run --bin cache-me', 'c1'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(3)
  await $.tool.call(bash('cargo run --bin cache-me', 'c2'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(3)
  expect((await $.command.run({ command: 'agents-debug' } as never)).text).toMatch(/failed=[1-9]\d* cached=[1-9]/)
})

test('a Read call and a raw Bash label never hint a count check', async ($, on) => {
  const prompts: string[] = []
  // The raw command and file name share words with step 2, but only a translation may be matched; this one matches step 1.
  const clock = plannedEngine(on, ['Lee el esquema actual'], prompts)
  await start($, clock)
  await $.tool.call({ tool: 'Read', file_path: 'Escribir_los_scripts_de_migración.md', agentId: 'a1', tool_use_id: 'x1' } as never)
  await settle()
  await $.tool.call(bash('echo Escribir los scripts de migración', 'x2'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(1)
  // A call every 5 s for over a minute: never thinking, so nothing hints either.
  for (let i = 0; i < 13; i += 1) {
    await clock.advance(5000)
    await $.tool.call({ tool: 'Read', file_path: `otra${i}.md`, agentId: 'a1', tool_use_id: `y${i}` } as never)
    await settle()
  }
  expect(countChecks(prompts)).toBe(0)
})

test('a phrase reply cut by maxTokens still gives its first line when that line ended', () => {
  // A cut is the reply reaching its real cap: maxTokens plus the 2048 thinking tokens the host adds for thinking models.
  const cut = { output_tokens: 80 + 2048 }
  expect(phraseOf({ isAnswered: true, text: 'Ejecuta un script de Python que mide memoria\nEl script importa tracemalloc y…', usage: cut })).toBe('Ejecuta un script de Python que mide memoria')
  expect(phraseOf({ isAnswered: true, text: 'Ejecuta un script de Python que mide la memoria de cada conv', usage: cut })).toBe('')
  expect(phraseOf({ isAnswered: false, text: 'x\ny', usage: cut })).toBe('')
  // Without thinking, a text that itself used the 80 tokens (about 3 chars each) is cut too.
  expect(phraseOf({ isAnswered: true, text: `Reescribe ${'el módulo de pruebas '.repeat(13)}y`, usage: { output_tokens: 80 } })).toBe('')
})

test('a one-line phrase is kept when output_tokens counts the thinking (2026-11-06: 14 of 22 translations lost)', () => {
  // The host keeps thinking on for current Haiku and output_tokens includes it: 412 tokens used, a whole 8-word answer.
  const thought = { output_tokens: 412 }
  expect(phraseOf({ isAnswered: true, text: 'Reescribe browser_focus_mode.js para comprobar el segmento activo', usage: thought })).toBe('Reescribe browser_focus_mode.js para comprobar el segmento activo')
  expect(phraseOf({ isAnswered: true, text: 'Prueba el contraste del modo foco', usage: { output_tokens: 80 } })).toBe('Prueba el contraste del modo foco')
})

test('a heredoc script hints the plan with the untagged phrase', async ($, on) => {
  const prompts: string[] = []
  const clock = plannedEngine(on, ['Escribe los scripts de migración'], prompts)
  await start($, clock)
  await $.tool.call(bash("python3 - <<'E'\nprint(1)\nE", 'h1'))
  await settle()
  expect(commandsOf(prompts)).toHaveLength(1)
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBeGreaterThan(0)
})

test('scriptOf tells inline bodies, script files and plain commands apart', () => {
  expect(scriptOf("python3 - <<'E'\nx\nE")).toEqual({ inline: true })
  expect(scriptOf('cd a && node -e "1"')).toEqual({ inline: true })
  expect(scriptOf('python3 fix.py args')).toEqual({ file: 'fix.py' })
  expect(scriptOf('bash scripts/run.sh')).toEqual({ file: 'run.sh' })
  expect(scriptOf('cargo test')).toBeUndefined()
})

test('a plan card never says "más de lo previsto", even past the run estimate', async ($, on) => {
  const clock = engine(on, GOOD, [])
  await $.agent.spawn(SPAWN)
  await new Promise(resolve => setTimeout(resolve, 20))
  // The 10 min plan is long overdue.
  await clock.advance(15 * MIN)
  await new Promise(resolve => setTimeout(resolve, 20))
  const pane = await $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)
  expect(await pane.find({ type: 'Text', text: /\d+% · (~\d+ min|finalizando)$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /más de lo previsto/ })).toBeUndefined()
  await pane.unmount()
})

test('thinking: the card says pensando… after 10 s with no call, a new call replaces it, no calls yet shows none', async ($, on) => {
  const clock = plannedEngine(on, [], [])
  await start($, clock)
  // Never made a call: the usual detail, however long it waits.
  await clock.advance(30_000)
  const idle = await paneOf($)
  expect(await idle.find({ type: 'Text', text: /pensando/ })).toBeUndefined()
  await idle.unmount()
  await $.tool.call(readCall('t1'))
  await settle()
  await clock.advance(9000)
  const soon = await paneOf($)
  expect(await soon.find({ type: 'Text', text: /pensando/ })).toBeUndefined()
  await soon.unmount()
  await clock.advance(3000)
  await settle()
  const thinking = await paneOf($)
  expect((await thinking.find({ type: 'Text', text: /pensando/ }))?.text).toMatch(/^ *◐ pensando… 1\ds$/)
  await thinking.unmount()
  await $.tool.call(readCall('t2'))
  await settle()
  const after = await paneOf($)
  expect(await after.find({ type: 'Text', text: /pensando/ })).toBeUndefined()
  await after.unmount()
})

test('thinking: a planned run hints one count check per thinking episode and tells Haiku it is thinking', async ($, on) => {
  const prompts: string[] = []
  const clock = plannedEngine(on, [], prompts)
  await start($, clock)
  await $.tool.call(readCall('t1'))
  await settle()
  // Past 10 s of thinking the tick hints; the 1 min gap since the plan's start already passed.
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBe(1)
  expect(prompts.filter(prompt => prompt.includes('<next_step>')).pop()).toMatch(/<thinking>thinking for \d+s \(no tools\)<\/thinking>/)
  // Same episode: no second check 1 min later, a new episode (a call, then thinking) asks again.
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBe(1)
  await $.tool.call(readCall('t2'))
  await settle()
  await clock.advance(61_000)
  await settle()
  expect(countChecks(prompts)).toBe(2)
})

// --- Replays (diagnosis 2026-11-02, 2026-11-06): a 5-step plan of 120/15/10/5/5 min, a call every 20 s with a thinking gap each. ---
