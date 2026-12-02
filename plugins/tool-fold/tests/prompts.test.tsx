import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { forgetRequest } from '../hooks/language'
import { cleanPhrase } from '../hooks/reply'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown
const flush = () => new Promise(resolve => setTimeout(resolve, 20))

const USAGE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const SAMPLE = 'por favor verifica os testes do analisador e diz por que falham'
const SPAWN = { tool_use_id: 'tu1', prompt: 'Review the parser tests', description: 'Review tests', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: false, fork: false } as never

/** The engine beneath the mod, with a Haiku that answers `text` to every call and records each prompt. */
function boot(on: Parameters<TestBody>[1], prompts: string[], text = 'Revisa algo') {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', (_, e) => ({
    result: (e as { run_in_background?: boolean }).run_in_background ? { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' } : 'ok',
  }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('prompt.submit', (_, e) => ({ ...e }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    prompts.push(String((e as { prompt?: string }).prompt))
    return { value: { isAnswered: true, text, usage: USAGE } }
  })
  return mock.clock(on)
}

const tagged = (prompts: string[], tag: string) => prompts.filter(prompt => prompt.includes(`<${tag}>`))

test('cleanPhrase keeps "Wait for the build to finish" and "Counting bytes per table", drops thinking aloud and the owner echoed', () => {
  expect(cleanPhrase('Wait for the build to finish')).toBe('Wait for the build to finish')
  expect(cleanPhrase('Counting bytes per table')).toBe('Counting bytes per table')
  expect(cleanPhrase('Wait, let me check')).toBe('')
  expect(cleanPhrase('The user asks for tests')).toBe('')
})

test('every phrase prompt is English, puts the owner sample before the data and ends with the language line', async ($, on) => {
  forgetRequest()
  const prompts: string[] = []
  const clock = boot(on, prompts)
  await $.prompt.submit({ text: SAMPLE, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: SAMPLE, turnId: 't1' })
  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Bash', command: 'cat > $S <<EOF\nbody\nEOF', description: 'Run cat > $S', agentId: 'a1', tool_use_id: 'c1' } as never)
  await $.tool.call({ tool: 'Bash', command: "cat > $S <<'EOF'\nbody\nEOF", run_in_background: true, tool_use_id: 'w1' } as never)
  await $.turn.complete({ reason: 'answer', answer: '', durationMs: 1000, isAborted: false, turnId: 't1' } as never)
  await $.session.append({
    door: 'response',
    message: {
      role: 'assistant',
      content: [
        { type: 'tool_use', id: 'g1', name: 'Bash', input: { description: 'Run tests' } },
        { type: 'tool_use', id: 'g2', name: 'Bash', input: { description: 'Lint' } },
        { type: 'text', text: 'done' },
      ],
    },
  } as never)
  await flush()
  await clock.advance(5000)
  await flush()

  const phrases = [
    ...tagged(prompts, 'command'),
    ...tagged(prompts, 'brief'),
    ...tagged(prompts, 'tools'),
    ...tagged(prompts, 'latest_actions'),
  ]
  const labels = tagged(prompts, 'task').filter(prompt => prompt.includes('description:'))
  // One prompt of each kind reached Haiku.
  for (const tag of ['command', 'brief', 'tools', 'latest_actions', 'task']) {
    expect(tagged(prompts, tag).length, tag).toBeGreaterThan(0)
  }
  for (const prompt of [...phrases, ...labels]) {
    expect(prompt).not.toMatch(/español|Responde|llano/)
    const end = labels.includes(prompt) ? 'Your whole reply is one line that starts with description: (exactly as written), its text in the language of <language_sample>.' : 'Your whole reply is that phrase, in the language of <language_sample>.'
    expect(prompt.endsWith(end)).toBe(true)
    // The sample comes first, so the instruction is what Haiku reads last.
    expect(prompt.startsWith(`<language_sample>${SAMPLE}</language_sample>`)).toBe(true)
  }
})

test('a Spanish prompt names the language: no sample reaches the phrase or label prompts', async ($, on) => {
  forgetRequest()
  const prompts: string[] = []
  const clock = boot(on, prompts)
  const text = 'por favor revisa los tests del parser y dime también por qué fallan'
  await $.prompt.submit({ text, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text, turnId: 't1' })
  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Bash', command: "cat > $S <<'EOF'\nbody\nEOF", run_in_background: true, tool_use_id: 'w1' } as never)
  await $.turn.complete({ reason: 'answer', answer: '', durationMs: 1000, isAborted: false, turnId: 't1' } as never)
  await flush()
  await clock.advance(5000)
  await flush()
  const label = tagged(prompts, 'task').find(prompt => prompt.includes('description:')) ?? ''
  expect(label.endsWith('Your whole reply is one line that starts with description: (exactly as written), its text in Spanish.')).toBe(true)
  expect(prompts.some(prompt => prompt.includes('<language_sample>'))).toBe(false)
  expect(tagged(prompts, 'brief').every(prompt => prompt.endsWith('in Spanish.'))).toBe(true)
})

test('a task notification does not replace the owner sample: the next prompt still holds the Spanish one', async ($, on) => {
  forgetRequest()
  const prompts: string[] = []
  boot(on, prompts)
  await $.prompt.submit({ text: SAMPLE, origin: { kind: 'composer' } } as never)
  await $.prompt.submit({ text: '<task-notification><task-id>b9</task-id><status>completed</status></task-notification> Build finished with no errors', origin: { kind: 'task-notification' } } as never)
  await $.turn.start({ text: 'x', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: "cat > $S <<'EOF'\nbody\nEOF", run_in_background: true, tool_use_id: 'w1' } as never)
  await $.turn.complete({ reason: 'answer', answer: '', durationMs: 1000, isAborted: false, turnId: 't1' } as never)
  await flush()
  const label = tagged(prompts, 'task').find(prompt => prompt.includes('description:')) ?? ''
  expect(label).toContain(`<language_sample>${SAMPLE}</language_sample>`)
  expect(label).not.toContain('Build finished')
})

test('the conclusion keeps the answer\'s own language and takes no sample', async ($, on) => {
  forgetRequest()
  const prompts: string[] = []
  const clock = boot(on, prompts)
  await $.prompt.submit({ text: SAMPLE, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: SAMPLE, turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'ls', description: 'List files', tool_use_id: 'c1' } as never)
  await $.session.append({ door: 'response', message: { role: 'assistant', content: [{ type: 'text', text: 'All tests pass.' }] } } as never)
  await $.turn.complete({ reason: 'answer', answer: 'All tests pass.', durationMs: 1000, isAborted: false, turnId: 't1' } as never)
  await clock.advance(5000)
  await flush()
  const conclusion = tagged(prompts, 'answer')
  expect(conclusion.length).toBeGreaterThan(0)
  for (const prompt of conclusion) {
    expect(prompt).toContain('in its language')
    expect(prompt).not.toContain('<language_sample>')
  }
})
