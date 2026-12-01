import { mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

// The band above the prompt as a surface mounts it.
export const BAND = { plugin: 'tool-fold', component: 'AbovePrompt', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 12 }, view: {} } } as const

// A notification as the engine queues it.
export const notice = (taskId: string, status?: string) => ({
  text: `<task-notification><task-id>${taskId}</task-id>${status === undefined ? '' : `<status>${status}</status>`}</task-notification>`,
  origin: { kind: 'task-notification' },
})

// The "Agentes" pane as VS Code mounts it.
export const PANE = {
  plugin: 'tool-fold',
  component: 'Pane',
  requestId: 'agents',
  surface: 'vscode',
  props: { title: 'Agentes', isFocused: false, bodyColumns: 60, placement: 'inline', scroll: { offset: 0, bodyRows: 12 }, view: {} },
} as const

export const SPAWN_FG = {
  tool_use_id: 'tu1',
  prompt: 'Find where sessions are created',
  description: 'Find session creation',
  subagentType: 'Explore',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-opus-5-5',
  background: false,
  fork: false,
} as never

export const done = { reason: 'answer', answer: '', durationMs: 1000, isAborted: false, turnId: 't1' } as const

/** The engine beneath the mod: a background Bash answers a task id, the store is a map. */
export function engine(on: Parameters<TestBody>[1], saved: Record<string, unknown> = {}, bashExtra: Record<string, unknown> = {}) {
  on('store.get', (_, e) => ({ value: saved[e.key] }))
  on('store.set', (_, e) => {
    saved[e.key] = e.value
    return { value: undefined }
  })
  on('tool.call', (_, e) => ({
    result: e.tool === 'Bash' ? { stdout: '', stderr: '', interrupted: false, backgroundTaskId: String((e as { command?: unknown }).command).includes('sleep 600') ? 'b2' : 'b1', ...bashExtra } : { taskId: 'm1', timeoutMs: 0 },
  }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  // The band beneath the mod: empty.
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'band' }))
  on('prompt.submit', (_, e) => ({ ...e }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  return mock.clock(on)
}

export const BENCH = { tool: 'Bash', command: 'cargo bench --release', description: 'Run the bench', run_in_background: true } as const

/** A model.complete stub answering `text`, recording the prompts. */
export const haiku = (on: Parameters<TestBody>[1], text: string, prompts: string[] = [], reestimates = true) =>
  on('model.complete', (_, e) => {
    const prompt = String((e as { prompt?: string }).prompt)
    // The cycle's own phrase calls (what Claude does now, the conclusion) are not the estimate calls these tests answer and count.
    if (prompt.includes('<latest_actions>') || prompt.includes('<answer>')) {
      return { value: { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
    }
    prompts.push(prompt)
    if (!reestimates && prompt.includes('<estimacion_anterior>')) {
      return { value: { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
    }
    return { value: { isAnswered: true, text, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })

export const sample = (summary: string, durationMs: number) => ({ summary, durationMs, at: 1 })

export const SPAWN = { description: 'Run checks', prompt: 'p', subagentType: 'agent-skills:check-runner', background: true } as never

export const waitsOf = async ($: Parameters<TestBody>[0]) => (((await $.command.run({ command: 'agents-debug' } as never)) as { text: string }).text.split('\n').find(line => line.startsWith('waits:')) ?? '')
