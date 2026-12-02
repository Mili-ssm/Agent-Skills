import { mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { newPlan, parsePlan } from '../../hooks/plan'
import type { PlanState } from '../../hooks/plan'

// Real time: the kit's own clock (`mock.clock`) only moves when told to; the host declares no timers for a mod.
declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

export const MIN = 60_000

export const GOOD = '1. Leer el código — 2 min\n2. Escribir el cambio — 5 min\n3. Probarlo — 2 min\n4. Documentar — 1 min'

/** A 4-step, 10 min plan started at 0. */
export const fresh = (): PlanState => newPlan(parsePlan(GOOD) ?? [], 10 * MIN, 0, 0)

export const PANE_PROPS = { title: 'Agentes', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 12 }, view: {} }

export const SPAWN = {
  tool_use_id: 'tu1',
  prompt: 'Migrate every service',
  description: 'Migrate services',
  subagentType: 'general-purpose',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
} as const

/** What the mock Haiku answers to a plan check; a test sets it. */
// A grounded yes (the evidence names a Read call) and a no.
export const YES = 'evidencia: ✓ Read\nterminado: sí'

export const NO = 'evidencia: ninguna\nterminado: no'

export const checkReply: { text: string; fails?: boolean } = { text: YES }

export function engine(on: Parameters<TestBody>[1], planReply: string, prompts: string[]) {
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
    prompts.push(prompt)
    const text = prompt.includes('<duracion_total>') ? planReply : prompt.includes('<tareas_parecidas>') ? 'minutos: 10' : prompt.includes('<paso_siguiente>') ? checkReply.text : '?'
    return { value: { isAnswered: true, text, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  return mock.clock(on)
}

// A 42 min plan whose first step is 30 min long: only a hint can make a count check in the first minutes.
export const LONG = '1. Leer el esquema actual — 30 min\n2. Escribir los scripts de migración — 10 min\n3. Informar — 2 min'

export const settle = () => new Promise(resolve => setTimeout(resolve, 20))

/** A planned run whose Haiku answers command prompts with `phrases` in turn ('' = unanswered); `prompts` collects every prompt. */
export function plannedEngine(on: Parameters<TestBody>[1], phrases: string[], prompts: string[], gate?: Promise<void>, multipleAgents = false) {
  on('agent.spawn', (_, e) => ({ model: 'claude-sonnet-5-5', agentId: multipleAgents && e.tool_use_id === 'tu2' ? 'a2' : 'a1' }))
  on('tool.call', () => ({ result: 'ok' }))
  on('turn.complete', () => ({ text: '' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', async (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    prompts.push(prompt)
    if (prompt.includes('<command>')) await gate
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    if (/<command>/.test(prompt)) {
      const text = phrases.shift() ?? ''
      return { value: text === '' ? { isAnswered: false, reason: 'empty-reply', usage } : { isAnswered: true, text, usage } }
    }
    const text = prompt.includes('<duracion_total>') ? LONG : prompt.includes('<tareas_parecidas>') ? 'minutos: 42' : prompt.includes('<paso_siguiente>') ? checkReply.text : '?'
    return { value: { isAnswered: true, text, usage } }
  })
  return mock.clock(on)
}

export const countChecks = (prompts: string[]) => prompts.filter(prompt => prompt.includes('<paso_siguiente>')).length

export async function start($: Parameters<TestBody>[0], clock: { advance(ms: number): Promise<void> }) {
  await $.agent.spawn(SPAWN)
  await settle()
  await clock.advance(10_000)
  await settle()
}

export const readCall = (id: string) => ({ tool: 'Read', file_path: `/tmp/${id}.md`, agentId: 'a1', tool_use_id: id }) as never

export const paneOf = ($: Parameters<TestBody>[0]) =>
  $.ui.mount({ plugin: 'tool-fold', component: 'Pane', requestId: 'agents', surface: 'vscode', props: PANE_PROPS } as never)

export const USAGE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** A bare engine whose only call is `model.complete`, answered by `reply`. */
export const askerOf = (reply: (ask: { prompt: string; maxTokens: number }) => string) =>
  ({ model: { complete: async (ask: { prompt: string; maxTokens: number }) => ({ isAnswered: true, text: reply(ask), usage: USAGE }) } }) as never

export const REPLAN_OK = '3. Probar y corregir — 4 min\n4. Informar — 1 min'

export const replanReply: { text: string; gate?: Promise<void> } = { text: REPLAN_OK }

export const planReply = { text: GOOD }

/** A GOOD-plan run (10 min, 4 steps): plan checks answer `checkReply`, replan prompts (`<historial>`) answer `replanReply`; `kinds` logs C (check) and H (replan) in order. */
export function replanEngine(on: Parameters<TestBody>[1], prompts: string[], kinds: string[] = [], saved: Record<string, unknown> = {}) {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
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
  on('model.complete', async (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    if (prompt.includes('<historial>')) {
      prompts.push(prompt)
      kinds.push('H')
      await replanReply.gate
      return { value: { isAnswered: true, text: replanReply.text, usage } }
    }
    if (prompt.includes('<duracion_total>')) {
      prompts.push(prompt)
    }
    if (prompt.includes('<paso_siguiente>')) {
      prompts.push(prompt)
      kinds.push('C')
      if (checkReply.fails) {
        throw new Error('check failed')
      }
    }
    const text = prompt.includes('<duracion_total>') ? planReply.text : prompt.includes('<tareas_parecidas>') ? 'minutos: 10' : prompt.includes('<paso_siguiente>') ? checkReply.text : '?'
    return { value: { isAnswered: true, text, usage } }
  })
  return mock.clock(on)
}

/** Resets the shared replies; a test sets what it needs. */
export function resetReplies() {
  checkReply.text = YES
  checkReply.fails = false
  replanReply.text = REPLAN_OK
  replanReply.gate = undefined
  planReply.text = GOOD
}

/** The plan header text of the first running card (`<step> N% · ~T`), or undefined. */
export async function headerOf($: Parameters<TestBody>[0]): Promise<string | undefined> {
  const pane = await paneOf($)
  const head = await pane.find({ type: 'Text', text: /\d+% · (~\d+ min|<1 min|finalizando)$/ })
  await pane.unmount()
  return head?.text
}

/** Advances in 30 s hops (a check per hop at most), settling after each. */
export async function run(clock: { advance(ms: number): Promise<void> }, ms: number) {
  for (let spent = 0; spent < ms; spent += 30_000) {
    await clock.advance(30_000)
    await settle()
  }
}

/** The `/agents-debug` text: the mod's own module instance keeps the log, so a test reads it through the command. */
export const debugOf = async ($: Parameters<TestBody>[0]): Promise<string> => ($.command.run({ command: 'agents-debug' } as never) as Promise<{ text: string }>).then(out => out.text)

/** The log keeps only the last 10 lines across tests: the lines a test added are what follows the longest tail of `before` that `after` starts with. */
export const logSince = async ($: Parameters<TestBody>[0], before: string[]): Promise<string[]> => {
  const after = await logOf($)
  for (let k = Math.min(before.length, after.length); k > 0; k -= 1) {
    if (before.slice(-k).join('\n') === after.slice(0, k).join('\n')) {
      return after.slice(k)
    }
  }
  return after
}

/** The plan log lines of the run `a1`, oldest first. */
export const logOf = async ($: Parameters<TestBody>[0]): Promise<string[]> => (await debugOf($)).split('\n').map(line => line.trim()).filter(line => line.startsWith('a1 plan'))

/** A subagent's (or the main loop's) reply row as `session.append` delivers it. */
export const said = (text: string, agentId?: string) => ({ ...(agentId === undefined ? {} : { agentId }), door: 'response', message: { role: 'assistant', content: [{ type: 'text', text }] } }) as never
