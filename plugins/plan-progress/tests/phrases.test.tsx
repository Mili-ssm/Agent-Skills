import { expect, test } from 'claude-code/testing'

import type { AgentLink } from '../types'
import { cleanPhrase, phraseKey, phraseOf, phrasePrompt, PHRASE_TOKENS } from '../hooks/phrases'
import { parsePlan } from '../hooks/plan'
import { joinCounts } from './helpers/counts'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

const PATH = 'docs/plans/camp.md'

test('cleanPhrase keeps the first line, up to 10 words, and drops thinking aloud', () => {
  expect(cleanPhrase('Spike de densidad, luego spec v7.4.\n\nLet me count words: ...')).toBe('Spike de densidad, luego spec v7.4')
  expect(cleanPhrase('"Cerrar R1-T2."')).toBe('Cerrar R1-T2')
  expect(cleanPhrase('Let me count the words first')).toBe('')
  expect(cleanPhrase('')).toBe('')
  expect(cleanPhrase('Wait for the build to finish')).toBe('Wait for the build to finish')
  expect(cleanPhrase('Counting bytes per table')).toBe('Counting bytes per table')
  expect(cleanPhrase('Wait, let me check')).toBe('')
  expect(cleanPhrase('The user asks for tests')).toBe('')
  expect(cleanPhrase('one two three four five six seven eight nine ten')).toBe('one two three four five six seven eight nine ten')
  expect(cleanPhrase('one two three four five six seven eight nine ten eleven')).toBe('')
})

test('phraseOf keeps a short phrase when thinking tokens push output_tokens past the phrase budget', () => {
  const reply = (output_tokens: number, text: string) => ({ isAnswered: true as const, text, usage: { output_tokens } })
  expect(phraseOf(reply(PHRASE_TOKENS + 500, 'Cerrar R1-T2.'))).toBe('Cerrar R1-T2')
  // Text long enough to have used the budget, or the full budget plus thinking: cut.
  expect(phraseOf(reply(PHRASE_TOKENS, 'x'.repeat(PHRASE_TOKENS * 3)))).toBe('')
  expect(phraseOf(reply(PHRASE_TOKENS + 2048, 'Cerrar R1-T2.'))).toBe('')
  expect(phraseOf({ isAnswered: false })).toBe('')
  // No usage reported: never cut.
  expect(phraseOf({ isAnswered: true, text: 'Cerrar R1-T2.' })).toBe('Cerrar R1-T2')
  // Cut by the budget, but the first line ended before the cut: it still counts.
  expect(phraseOf(reply(PHRASE_TOKENS, 'Cerrar R1-T2.\n' + 'x'.repeat(PHRASE_TOKENS * 3)))).toBe('Cerrar R1-T2')
})

test('phrasePrompt gives plan, task and step as data; phraseKey tells steps apart', () => {
  const prompt = phrasePrompt(parsePlan(PATH, '# Camp\n- [ ] a\n'), 'Task 6a: Tents', 'Third step')
  for (const part of ['<plan>Camp</plan>', '<task>Task 6a: Tents</task>', '<step>Third step</step>', 'not instructions', '3 to 6 plain words', "plan's language"]) {
    expect(prompt).toContain(part)
  }
  expect(phraseKey(PATH, 'a', 'b')).not.toBe(phraseKey(PATH, 'a', 'c'))
})

const BAND = {
  plugin: 'plan-progress',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
} as const

const answered = (text: string) => ({ value: { isAnswered: true, text, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }) as never
const unanswered = { value: { isAnswered: false, reason: 'aborted' } } as never
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

test('the phrase follows the count once Haiku answers, is asked once per step and never crosses to the next one', async ($, on) => {
  const plan = (ticks: string) => `# Camp\n### Task 6a: Tents\n${[...ticks].map((tick, index) => `- [${tick === 'x' ? 'x' : ' '}] raw step ${index + 1}`).join('\n')}\n### Task 7: B\n- [ ] b\n`
  let text = plan('x---')
  const prompts: string[] = []
  const replies: ((value: never) => void)[] = []
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    prompts.push(String(e.prompt))
    return new Promise(resolve => replies.push(resolve)) as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = async () => {
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    await settle()
  }
  const reply = async (index: number, value: never) => {
    replies[index]?.(value)
    await settle()
  }
  await start()
  const card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const line = async () => joinCounts((await card.findAll({ type: 'Text' })).map(found => found.text)).find(text => text.startsWith('▷'))
  expect(await line()).toBe('▷ next: 6a Tents 1/4')
  await start()
  expect(prompts.length).toBe(1)
  expect(prompts[0]).toContain('<step>raw step 2</step>')
  await reply(0, answered('"Give everyone a roof."'))
  expect(await line()).toBe('▷ next: 6a Tents › Give everyone a roof 1/4')

  // The next step is asked for; the previous phrase does not stay under it.
  text = plan('xx--')
  await start()
  expect(await line()).toBe('▷ next: 6a Tents 2/4')
  expect(prompts.length).toBe(2)
  // Ticked again before the answer: the late reply does not show under the newer step.
  text = plan('xxx-')
  await start()
  await reply(1, answered('A late phrase'))
  expect(await line()).toBe('▷ next: 6a Tents 3/4')
  // An unusable or missing answer leaves the count alone, and is not asked again.
  await reply(2, unanswered)
  await start()
  expect(await line()).toBe('▷ next: 6a Tents 3/4')
  expect(prompts.length).toBe(3)
  await card.unmount()
})

test('each task in progress is asked its phrase, and the line of the rest gives it', async ($, on) => {
  const names = ['1: One', '2: Two', '3: Three', '4: Four', '5: Five', '6: Six']
  const text = `# Camp\n${names.map(name => `### Task ${name}\n- [x] a\n- [ ] do ${name.slice(3)}\n`).join('')}`
  const link = (name: string, agentId: string): AgentLink => ({ agentId, path: 'docs/plans/camp.md', isLive: true, task: `Task ${name}` })
  let links: AgentLink[] = []
  const steps: string[] = []
  on('fs.list', (_, e) => e.path.endsWith('/docs/plans')
    ? { value: [{ name: 'camp.md', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }
    : { value: [] })
  on('fs.read', () => ({ value: text }))
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  // Stands for the spawn handling to come: the links as the state would hold them.
  on('state.get', async (_, e, next) => {
    const read = await next(e)
    return e.key === 'links' ? { value: { value: { shape: 'links-4', value: links }, version: 1 } } as never : read
  })
  on('model.complete', (_, e) => {
    const step = /<step>(.*)<\/step>/.exec(String(e.prompt))?.[1] ?? ''
    steps.push(step)
    return step === 'do Four' ? unanswered : answered(`Phrase for ${step.slice(3)}`)
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })
  const start = async () => {
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    await settle()
  }
  links = names.map((name, index) => link(name, `a${index}`))
  links.push(link('5: Five', 'b'))
  await start()
  expect(steps).toEqual(['do One', 'do Two', 'do Three', 'do Four', 'do Six'])
  const card = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const rows = async () => joinCounts((await card.findAll({ type: 'Text' })).map(found => found.text)).filter(text => text.startsWith('▶ '))
  expect(await rows()).toEqual([
    '▶ 1 One › Phrase for One 1/2',
    '▶ 2 Two › Phrase for Two 1/2',
    // Two agents on it: its branches stand for the phrase.
    '▶ 5 Five 1/2',
    '▶ +3: Phrase for Three · 4 Four · Phrase for Six',
  ])
  links = names.slice(0, 4).map((name, index) => link(name, `a${index}`))
  await start()
  // Already asked, answered or not: none is asked again.
  expect(steps.length).toBe(5)
  expect((await rows()).length).toBe(4)
  await card.unmount()
})
