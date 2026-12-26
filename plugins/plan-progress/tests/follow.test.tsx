import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { joinCounts } from './helpers/counts'

declare const setTimeout: (handler: (value: unknown) => void, ms: number) => unknown

const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

/** A headed plan from its title and `[task, ticks]` pairs: `x` is a ticked step, `-` an unticked one. */
function plan(title: string, ...tasks: [string, string][]): string {
  const body = tasks.map(([task, ticks]) =>
    `### ${task}\n${[...ticks].map((tick, index) => `- [${tick === 'x' ? 'x' : ' '}] ${task} s${index + 1}`).join('\n')}\n`)
  return `# ${title}\n${body.join('')}`
}

const CAMP = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'x--'], ['Task 6c', '--'])
const SMOOTH = plan('Smooth', ['Task 8', '--'], ['Task 9', '--'])
const BRIEF = '/w/x/.superpowers/sdd/task-6g/brief.md'

/**
 * A session in `/s`, its plans in memory by absolute path; `smooth.md` is the newest file of the session's folder.
 * `edit` is what the next tool call does to the files, once `gate` resolves; Haiku answers `none` unless `reply` picks
 * a line. `folders` gives the folder of an agent with its own worktree: while its call runs, `session.cwd` and relative
 * paths answer that folder.
 */
async function session([$, on]: Parameters<TestBody>, isWorking = false) {
  const engine = {
    docs: {
      '/s/docs/plans/camp.md': CAMP,
      '/s/docs/plans/smooth.md': SMOOTH,
    } as Record<string, string | undefined>,
    mtimes: { 'camp.md': 1, 'smooth.md': 2 } as Record<string, number>,
    edit: undefined as (() => void) | undefined,
    reply: undefined as string | undefined,
    prompts: [] as string[],
    wordings: [] as string[],
    toasts: [] as string[],
    agents: [] as { id: string; status: string }[],
    folders: {} as Record<string, string | undefined>,
    cwd: '/s',
    gate: undefined as Promise<unknown> | undefined,
  }
  const folderOf = (agentId: unknown) => engine.folders[String(agentId)] ?? '/s'
  // A relative path arrives resolved against the test's own folder: it is one of the session's.
  const at = (path: string) => (/^\/[sw]\//.test(path) ? path : path.replace(/^.*?(?=docs\/)/, `${engine.cwd}/`))
  const clock = mock.clock(on)
  on('session.cwd', () => ({ value: engine.cwd }))
  on('fs.list', (_, e) => at(e.path) === '/s/docs/plans'
    ? { value: Object.entries(engine.mtimes).map(([name, mtimeMs]) => ({ name, mtimeMs, kind: 'file' as const, size: 1, isLink: false })) }
    : { value: [] })
  on('fs.read', (_, e) => {
    // A missing file answers no text.
    return { value: engine.docs[at(e.path)] } as never
  })
  on('command.register', () => ({ value: { command: 'plan-progress' } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    engine.toasts.push(String(e.text))
    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    const asked = String(e.prompt)
    if (!asked.startsWith("This is a plan's unfinished work")) {
      engine.wordings.push(asked)
      return { value: { isAnswered: false, reason: 'aborted' } } as never
    }
    engine.prompts.push(asked)
    const number = engine.reply === undefined ? undefined : new RegExp(`^\\s*(\\d+)\\. ${engine.reply}$`, 'm').exec(asked)?.[1]
    return { value: { isAnswered: true, text: number ?? 'none', usage } } as never
  })
  on('agent.spawn', (_, e) => ({ model: 'm', agentId: e.tool_use_id }))
  on('agent.list', () => ({ value: engine.agents }) as never)
  on('tool.call', async (_, e) => {
    const { edit, gate } = engine
    engine.edit = undefined
    engine.gate = undefined
    await gate
    engine.cwd = folderOf(e.agentId)
    edit?.()
    return { result: 'ok' }
  })
  on('turn.complete', () => ({ text: '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine band</Text> })

  await $.session.start({ cwd: '/s', surface: 'terminal', isInteractive: true })
  const card = await $.ui.mount({
    plugin: 'plan-progress',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
  })
  const settle = async () => {
    for (let index = 0; index < 5; index += 1) await flush()
  }
  const spawn = async (id: string, prompt: string, description = 'work', subagentType = 'implementer') => {
    await $.agent.spawn({
      tool_use_id: id, prompt, description, subagentType, provider: { plugin: 'engine', tier: 'core' },
      parentModel: 'm', background: true, fork: false,
    })
    await settle()
  }
  const call = async (input: Record<string, unknown>, edit?: () => void) => {
    engine.edit = edit
    engine.cwd = folderOf(input['agentId'])
    await $.tool.call(input as never)
    engine.cwd = '/s'
    await settle()
  }
  const turn = async (agentId?: string) => {
    await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', usage: { model: 'm', ...usage }, ...(agentId === undefined ? {} : { agentId }) })
    await settle()
  }
  const texts = async () => joinCounts((await card.findAll({ type: 'Text' })).map(found => found.text))
  const title = async () => (await texts()).find(text => text === 'Camp' || text === 'Smooth')
  const rows = async () => (await texts()).filter(text => /^([▶▷] |\+)/.test(text))
  // The titles of the blocks, in card order.
  const titles = async () => (await texts()).filter(text => ['Camp', 'Smooth', 'River', 'Hills'].includes(text))
  // The task lines with their branches.
  const tree = async () => (await texts()).filter(text => /^([▶▷] |\+|  [├└] )/.test(text))
  const wait = async (ms: number) => {
    await clock.advance(ms)
    await settle()
  }
  return { engine, spawn, call, turn, settle, wait, title, titles, rows, tree }
}

test('a brief names the plan and the task: the card shows that plan, not the newest', async ($, on) => {
  const at = await session([$, on])
  expect(await at.title()).toBe('Smooth')
  at.engine.docs[BRIEF] = 'Task 6a, second half of `docs/plans/camp.md`.\n'
  await at.spawn('a1', `Your brief is ${BRIEF}`)
  expect(await at.title()).toBe('Camp')
  expect(await at.rows()).toEqual(['▶ 6a 1/3'])
  expect(at.engine.prompts[0]).toContain('second half')
})

// In prompt order, the first candidate that exists: not a report still to be written, nor a guide named later.
for (const [name, brief, prompt] of [
  ['a briefs folder', '/w/work/briefs/task-6a.md', 'Your brief is /w/work/briefs/task-6a.md. Report to /w/x/.superpowers/sdd/6a/report.md'],
  ['a report named first', '/w/work/briefs/task-6a.md', 'Report to /w/x/.superpowers/sdd/6a/report.md. Read /w/work/briefs/task-6a.md'],
  ['a guide named later', '/w/x/.superpowers/sdd/6a/spec.md', 'Read /w/x/.superpowers/sdd/6a/spec.md and follow /w/briefs/guide.md'],
] as const) {
  test(`the brief is found beside other files: ${name}`, async ($, on) => {
    const at = await session([$, on])
    at.engine.docs['/w/briefs/guide.md'] = 'How we write.'
    at.engine.docs[brief] = 'Task 6a: a store. Plan: docs/plans/camp.md.'
    await at.spawn('a1', prompt)
    expect(await at.title()).toBe('Camp')
    expect(await at.rows()).toEqual(['▶ 6a 1/3'])
  })
}

test('a task named without its plan is found in the plan shown, also when that is finished', async ($, on) => {
  const at = await session([$, on])
  at.engine.docs['/s/docs/plans/smooth.md'] = plan('Smooth', ['Task 8', 'xx'], ['Task 9', 'xx'])
  await at.turn()
  await at.spawn('a1', 'Review Task 8')
  expect(await at.rows()).toEqual(['▶ 8 2/2'])
  expect(at.engine.prompts).toEqual([])
})

test('a plan of another worktree is read where the brief lies', async ($, on) => {
  const at = await session([$, on])
  at.engine.docs[BRIEF] = 'Task 1 of docs/plans/branch.md'
  at.engine.docs['/w/x/docs/plans/branch.md'] = plan('Camp', ['Task 1', '-'], ['Task 2', '-'])
  await at.spawn('a1', `Your brief is ${BRIEF}`)
  expect(await at.rows()).toEqual(['▶ 1 0/1'])
})

test('a plan named late is a candidate beside the shown one, which Haiku can still choose', async ($, on) => {
  const at = await session([$, on])
  at.engine.reply = 'Task 9 s2'
  await at.spawn('a1', `Do the work. ${'x '.repeat(200)}Context: docs/plans/camp.md`)
  expect(at.engine.prompts[0]).toContain('Plan: Camp')
  expect(at.engine.prompts[0]).toContain('Plan: Smooth')
  expect(await at.title()).toBe('Smooth')
  expect(await at.rows()).toEqual(['▶ 9 0/2'])
})

test('a main conversation Bash edit moves the card and marks the ticked task; a read does not', async ($, on) => {
  const at = await session([$, on])
  const tree = '/w/tree/docs/plans/camp.md'
  at.engine.docs[tree] = CAMP
  await at.call({ tool: 'Bash', command: 'cd /w/tree && cat docs/plans/camp.md' })
  expect(await at.title()).toBe('Smooth')
  await at.call({ tool: 'Bash', command: 'cd /w/tree && sed -i s/x/x/ docs/plans/camp.md' }, () => {
    at.engine.docs[tree] = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'x--'], ['Task 6c', 'x-'])
  })
  expect(await at.title()).toBe('Camp')
  expect(await at.rows()).toEqual(['▷ next: 6c 1/2'])
  // The edited copy is gone: the session folder's is shown.
  at.engine.docs[tree] = undefined
  await at.turn()
  expect(await at.title()).toBe('Camp')
  // Its tick is remembered for the plan, whichever copy is read.
  expect(await at.rows()).toEqual(['▷ next: 6c 0/2'])
})

test('unidentified agents and agents on other plans give their lines and go when they end', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a2', 'Task 9 of docs/plans/smooth.md')
  await at.spawn('a3', 'tidy up')
  expect(await at.rows()).toEqual(['▶ 8 0/2', '▶ 9 0/2', '+1 other agent: ✎ implementer › work'])
  await at.turn('a1')
  await at.turn('a2')
  expect(await at.rows()).toEqual(['▷ 1 agent at work: ✎ implementer › work'])
  await at.spawn('a4', 'something else')
  expect(await at.rows()).toEqual(['▷ 2 agents at work: ✎ implementer › work · ✎ implementer › work'])
  await at.spawn('a7', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a5', 'Task 6a of docs/plans/camp.md')
  await at.spawn('a6', 'Task 6c of docs/plans/camp.md')
  // The latest link moves the focus, and it stays while an agent is on it.
  expect(await at.title()).toBe('Camp')
  expect(await at.rows()).toEqual(['▶ 6a 1/3', '▶ 6c 0/2', '▶ 8 0/2', '+2 other agents: ✎ implementer › work · ✎ implementer › work'])
  await at.turn('a5')
  expect(await at.title()).toBe('Camp')
  await at.turn('a6')
  expect(await at.title()).toBe('Smooth')
  await at.spawn('a8', 'Task 6a of docs/plans/camp.md')
  await at.spawn('a9', 'Task 6c of docs/plans/camp.md')
  await at.spawn('a10', 'Task 9 of docs/plans/smooth.md')
  await at.spawn('a11', 'Task 9 of docs/plans/smooth.md')
  await at.spawn('a12', 'Task 6a of docs/plans/camp.md')
  expect(await at.rows()).toEqual(['▶ 6a 1/3', '▶ 6c 0/2', '▶ 8 0/2', '▶ 9 ×2 0/2', '+2 other agents: ✎ implementer › work · ✎ implementer › work'])
  await at.turn('a10')
  await at.turn('a11')
  await at.turn('a12')
  await at.turn('a8')
  await at.turn('a9')
  await at.turn('a7')
  await at.turn('a3')
  await at.turn('a4')
  expect(await at.rows()).toEqual(['▷ next: 6a 1/3'])
})

for (const [isWorking, main] of [[false, []], [true, ['▶ 9 0/2']]] as const) {
  test(`an agent still running after its task was ticked off is counted (main conversation working: ${isWorking})`, async ($, on) => {
    const at = await session([$, on], isWorking)
    await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
    expect(await at.rows()).toEqual(['▶ 8 0/2'])
    at.engine.agents = [{ id: 'a1', status: 'running' }]
    await at.call({ tool: 'Edit', file_path: '/s/docs/plans/smooth.md' }, () => {
      at.engine.docs['/s/docs/plans/smooth.md'] = plan('Smooth', ['Task 8', 'xx'], ['Task 9', '--'])
    })
    expect(await at.rows()).toEqual(['▶ 8 2/2'])
  })
}

const DONE_8 = plan('Smooth', ['Task 8', 'xx'], ['Task 9', '--'])

for (const [name, smooth, prompt] of [
  ['its task ticked off', DONE_8, 'Task 8'],
  ['its plan finished', plan('Smooth', ['Task 8', 'xx'], ['Task 9', 'xx']), 'Task 8 of docs/plans/smooth.md'],
] as const) {
  test(`an agent launched with ${name} is on that task`, async ($, on) => {
    const at = await session([$, on])
    at.engine.docs['/s/docs/plans/smooth.md'] = smooth
    await at.turn()
    await at.spawn('a1', prompt)
    expect(await at.rows()).toEqual(['▶ 8 2/2'])
    expect(at.engine.prompts).toEqual([])
  })
}

test('the toast of a finished task waits until no live agent is on it, and is given once', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = [{ id: 'a1', status: 'running' }]
  const edit = { tool: 'Edit', file_path: '/s/docs/plans/smooth.md' }
  await at.call(edit, () => { at.engine.docs['/s/docs/plans/smooth.md'] = DONE_8 })
  await at.turn()
  expect(at.engine.toasts).toEqual([])
  at.engine.agents = []
  await at.turn('a1')
  expect(at.engine.toasts).toEqual(['✓ Task 8 (1/2)'])
  await at.turn()
  expect(at.engine.toasts).toEqual(['✓ Task 8 (1/2)'])
})

test('of two tasks with one title, only the one just finished gives a toast', async ($, on) => {
  const at = await session([$, on])
  const smooth = '/s/docs/plans/smooth.md'
  at.engine.docs[smooth] = plan('Smooth', ['Verify', '--'], ['Verify', 'xx'], ['Task 9', '--'])
  await at.turn()
  await at.call({ tool: 'Edit', file_path: smooth }, () => {
    at.engine.docs[smooth] = plan('Smooth', ['Verify', 'xx'], ['Verify', 'xx'], ['Task 9', '--'])
  })
  expect(at.engine.toasts).toEqual(['✓ Verify (2/3)'])
})

test('a held toast is given up when the task is reopened', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = [{ id: 'a1', status: 'running' }]
  const edit = { tool: 'Edit', file_path: '/s/docs/plans/smooth.md' }
  await at.call(edit, () => { at.engine.docs['/s/docs/plans/smooth.md'] = DONE_8 })
  await at.call(edit, () => { at.engine.docs['/s/docs/plans/smooth.md'] = SMOOTH })
  at.engine.agents = []
  await at.turn('a1')
  expect(at.engine.toasts).toEqual([])
})

for (const [name, camp] of [['a finished shown plan', plan('Camp', ['Task 1', 'x'])], ['no plan at all', undefined]] as const) {
  test(`an agent launched with ${name} is kept, unidentified`, async ($, on) => {
    const at = await session([$, on])
    at.engine.docs = { '/s/docs/plans/camp.md': camp }
    at.engine.mtimes = camp === undefined ? {} : { 'camp.md': 1 }
    await at.turn()
    at.engine.agents = [{ id: 'a1', status: 'running' }]
    await at.spawn('a1', 'tidy up')
    at.engine.docs['/s/docs/plans/camp.md'] = CAMP
    at.engine.mtimes = { 'camp.md': 1 }
    await at.turn()
    expect(await at.rows()).toEqual(['▷ 1 agent at work: ✎ implementer › work'])
    expect(at.engine.prompts).toEqual([])
  })
}

test('an unfinished plan the brief names wins over a finished one with the same task', async ($, on) => {
  const at = await session([$, on])
  at.engine.docs['/s/docs/plans/old.md'] = plan('Old', ['Task 6a', 'x'])
  at.engine.docs[BRIEF] = 'Task 6a. After docs/plans/old.md, follow docs/plans/camp.md.'
  await at.spawn('a1', `Your brief is ${BRIEF}`)
  expect(await at.title()).toBe('Camp')
  expect(await at.rows()).toEqual(['▶ 6a 1/3'])
})

test('a reviewer on a task keeps the implementer that ended as a branch, until the reviewer ends too', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md', 'Task 8: better store')
  expect(await at.tree()).toEqual(['▶ 8 0/2'])
  await at.turn('a1')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md', 'review the store', 'agent-skills:skeptical-reviewer')
  expect(await at.tree()).toEqual(['▶ 8 0/2', '  ├ ✓ implementer › better store', '  └ ⌕ skeptical-reviewer › review the store'])
  await at.turn('a2')
  expect(await at.tree()).toEqual(['▷ next: 8 0/2'])
})

test('the branch of an ended agent goes a minute after it ended, and comes back live if it works again', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md', 'Task 8: better store')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md', 'review the store', 'agent-skills:skeptical-reviewer')
  await at.spawn('a3', 'Task 8 of docs/plans/smooth.md', 'look twice', 'agent-skills:skeptical-reviewer')
  at.engine.agents = ['a1', 'a2', 'a3'].map(id => ({ id, status: 'running' }))
  await at.turn('a2')
  await at.wait(40_000)
  await at.turn('a3')
  await at.wait(19_000)
  expect((await at.tree()).length).toBe(4)
  await at.wait(1_000)
  expect(await at.tree()).toEqual(['▶ 8 0/2', '  ├ ✓ skeptical-reviewer › look twice', '  └ ✎ implementer › better store'])
  await at.wait(40_000)
  expect(await at.tree()).toEqual(['▶ 8 0/2'])
  await at.call({ tool: 'Read', file_path: '/s/a.ts', agentId: 'a2' })
  expect(await at.tree()).toEqual(['▶ 8 0/2', '  ├ ✎ implementer › better store', '  └ ⌕ skeptical-reviewer › review the store'])
})

const SMOOTH_PATH = '/s/docs/plans/smooth.md'
const CAMP_PATH = '/s/docs/plans/camp.md'

test('every plan with a running agent has a block, which goes when its agents end', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a2', 'Task 6a of docs/plans/camp.md')
  expect(await at.titles()).toEqual(['Camp', 'Smooth'])
  expect(await at.rows()).toEqual(['▶ 6a 1/3', '▶ 8 0/2'])
  await at.turn('a1')
  expect(await at.titles()).toEqual(['Camp'])
  expect(await at.rows()).toEqual(['▶ 6a 1/3'])
})

test('at most three blocks: the agents of a fourth plan are counted as on other plans', async ($, on) => {
  const at = await session([$, on])
  at.engine.docs['/s/docs/plans/river.md'] = plan('River', ['Task 1', '-'], ['Task 4', '-'])
  at.engine.docs['/s/docs/plans/hills.md'] = plan('Hills', ['Task 2', '-'], ['Task 5', '-'])
  await at.spawn('a1', 'Task 6a of docs/plans/camp.md')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a3', 'Task 1 of docs/plans/river.md')
  await at.spawn('a4', 'Task 2 of docs/plans/hills.md')
  expect(await at.titles()).toEqual(['Hills', 'River', 'Smooth'])
  expect(await at.rows()).toEqual(['▶ 2 0/1', '▶ 1 0/1', '▶ 8 0/2', '+1 agent on other plans: Camp'])
})

test('a pinned plan without agents comes first with its next task, then the plan at work', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = [{ id: 'a1', status: 'running' }]
  await $.command.run({ command: 'plan-progress', args: 'docs/plans/camp.md', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  await flush()
  expect(await at.titles()).toEqual(['Camp', 'Smooth'])
  expect(await at.rows()).toEqual(['▷ next: 6a 1/3', '▶ 8 0/2'])
})

test('briefs that name their plan: every running agent is in exactly one place', async ($, on) => {
  const at = await session([$, on])
  for (const [name, text] of [
    ['camp-6a', 'Task 6a: a store. Plan: docs/plans/camp.md.'],
    ['camp-6c', 'Task 6c: a hut. Plan: docs/plans/camp.md.'],
    ['smooth-8', 'Task 8: paths. Plan: docs/plans/smooth.md.'],
  ] as const) {
    at.engine.docs[`/w/work/briefs/${name}.md`] = text
  }
  await at.spawn('a1', 'Your brief is /w/work/briefs/camp-6a.md')
  await at.spawn('a2', 'Your brief is /w/work/briefs/camp-6c.md')
  await at.spawn('a3', 'Your brief is /w/work/briefs/smooth-8.md')
  await at.spawn('a4', 'Look around')
  expect(await at.titles()).toEqual(['Smooth', 'Camp'])
  expect(await at.rows()).toEqual(['▶ 8 0/2', '▶ 6a 1/3', '▶ 6c 0/2', '+1 other agent: ✎ implementer › work'])
})

test('an edit of the second plan updates its block', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 6a of docs/plans/camp.md')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = [{ id: 'a1', status: 'running' }, { id: 'a2', status: 'running' }]
  await at.call({ tool: 'Edit', file_path: CAMP_PATH, agentId: 'a1' }, () => {
    at.engine.docs[CAMP_PATH] = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'xx-'], ['Task 6c', '--'])
  })
  expect(await at.titles()).toEqual(['Smooth', 'Camp'])
  expect(await at.rows()).toEqual(['▶ 8 0/2', '▶ 6a 2/3'])
})

const CAMP_6C_DONE = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'x--'], ['Task 6c', 'xx'])

for (const [name, isSeen] of [['at the same refresh', false], ['while it still ran', true]] as const) {
  test(`the toast is given though the block goes: the task ticked off ${name}`, async ($, on) => {
    const at = await session([$, on])
    await at.spawn('a1', 'Task 6c of docs/plans/camp.md')
    await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
    at.engine.agents = [{ id: 'a1', status: 'running' }, { id: 'a2', status: 'running' }]
    at.engine.docs[CAMP_PATH] = CAMP_6C_DONE
    if (isSeen) await at.turn()
    expect(at.engine.toasts).toEqual([])
    at.engine.agents = [{ id: 'a2', status: 'running' }]
    await at.turn('a1')
    expect(await at.titles()).toEqual(['Smooth'])
    expect(at.engine.toasts).toEqual(['✓ Task 6c (1/3)'])
    await at.turn()
    expect(at.engine.toasts).toEqual(['✓ Task 6c (1/3)'])
  })
}

test('a plan whose only agent is unidentified shows no next task while another block has lines', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a2', 'Work through docs/plans/camp.md')
  expect(await at.titles()).toEqual(['Camp', 'Smooth'])
  expect(await at.rows()).toEqual(['▶ 8 0/2', '+1 other agent: ✎ implementer › work'])
})

test('the tasks of every block are asked their phrase', async ($, on) => {
  const at = await session([$, on])
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a3', 'Task 6a of docs/plans/camp.md')
  const asked = at.engine.wordings.join('\n')
  expect(asked).toContain('<step>Task 6a s2</step>')
  expect(asked).toContain('<step>Task 8 s1</step>')
})

test('a task whose tree is open asks no phrase until the tree closes: the agent moved away', async ($, on) => {
  const at = await session([$, on])
  const asked = () => at.engine.wordings.join('\n')
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = [{ id: 'a1', status: 'running' }, { id: 'a2', status: 'running' }]
  at.engine.docs[SMOOTH_PATH] = plan('Smooth', ['Task 8', 'x-'], ['Task 9', '--'])
  await at.turn()
  expect(await at.rows()).toEqual(['▶ 8 1/2'])
  expect(asked()).not.toContain('<step>Task 8 s2</step>')
  await at.spawn('a2', 'Task 9 of docs/plans/smooth.md')
  expect(asked()).toContain('<step>Task 8 s2</step>')
})

test('a tree that no longer fits closes, and its task is asked its phrase', async ($, on) => {
  const at = await session([$, on])
  const asked = () => at.engine.wordings.join('\n')
  await at.spawn('a1', 'Task 8 of docs/plans/smooth.md')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = ['a1', 'a2'].map(id => ({ id, status: 'running' }))
  at.engine.docs[SMOOTH_PATH] = plan('Smooth', ['Task 8', 'x-'], ['Task 9', '--'])
  await at.turn()
  expect(asked()).not.toContain('<step>Task 8 s2</step>')
  for (const [id, prompt] of [['b1', 'Task 9 of docs/plans/smooth.md'], ['b2', 'Task 3a of docs/plans/camp.md'], ['b3', 'Task 6a of docs/plans/camp.md'], ['b4', 'Task 6c of docs/plans/camp.md']] as const) {
    await at.spawn(id, prompt)
  }
  expect(await at.rows()).toContain('▶ 8 ×2 1/2')
  expect(asked()).toContain('<step>Task 8 s2</step>')
})

for (const [surface, gapped] of [['terminal', 1], ['desktop', 2]] as const) {
  test(`blocks have a gap between them only where the bar is drawn (${surface})`, async ($, on) => {
    const at = await session([$, on])
    await at.spawn('a1', 'Task 6a of docs/plans/camp.md')
    await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
    const card = await $.ui.mount({
      plugin: 'plan-progress',
      component: 'AbovePrompt',
      surface,
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
    })
    // The band itself has one gap; the stack of blocks has another only on a drawn surface.
    const boxes = await card.findAll({ type: 'Box' })
    expect(boxes.filter(box => box.props['flexDirection'] === 'column' && box.props['gap'] === 1).length).toBe(gapped)
  })
}

const TREE = '/w/tree/docs/plans/camp.md'
const TICK_TREE = 'cd /w/tree && sed -i s/x/x/ docs/plans/camp.md'
const CAMP_6C = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'x--'], ['Task 6c', 'x-'])

/** Agent `a1` on task 6c of the camp plan, running, after it ticked its first box in a worktree's copy. */
async function tickedInTree(kit: Parameters<TestBody>) {
  const at = await session(kit)
  at.engine.docs[TREE] = CAMP
  await at.spawn('a1', 'Task 6c of docs/plans/camp.md')
  at.engine.agents = [{ id: 'a1', status: 'running' }]
  await at.call({ tool: 'Bash', command: TICK_TREE, agentId: 'a1' }, () => { at.engine.docs[TREE] = CAMP_6C })
  return at
}

test('a subagent ticking a box in a worktree shows it, without moving the focus', async ($, on) => {
  const at = await session([$, on])
  at.engine.docs[TREE] = CAMP
  await at.call({ tool: 'Bash', command: TICK_TREE, agentId: 'b1' }, () => { at.engine.docs[TREE] = CAMP_6C })
  expect(await at.title()).toBe('Smooth')
  await at.spawn('a1', 'Task 6c of docs/plans/camp.md')
  expect(await at.rows()).toEqual(['▶ 6c 1/2'])
})

test('ticks of two worktrees add up, and go with their copy', async ($, on) => {
  const at = await tickedInTree([$, on])
  const other = '/w/other/docs/plans/camp.md'
  at.engine.docs[other] = CAMP
  await at.spawn('a2', 'Task 6a of docs/plans/camp.md')
  at.engine.agents = ['a1', 'a2'].map(id => ({ id, status: 'running' }))
  await at.call({ tool: 'Edit', file_path: other, agentId: 'a2' }, () => {
    at.engine.docs[other] = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'xx-'], ['Task 6c', '--'])
  })
  expect(await at.rows()).toEqual(['▶ 6a 2/3', '▶ 6c 1/2'])
  at.engine.docs[TREE] = undefined
  await at.turn()
  expect(await at.rows()).toEqual(['▶ 6a 2/3', '▶ 6c 0/2'])
})

for (const [name, path] of [['the session copy', CAMP_PATH], ['the worktree copy', TREE]] as const) {
  test(`the main conversation unticking a box in ${name} forgets the copies, until a subagent changes one`, async ($, on) => {
    const at = await tickedInTree([$, on])
    at.engine.docs[path] = CAMP_6C
    await at.turn()
    await at.call({ tool: 'Edit', file_path: path }, () => { at.engine.docs[path] = CAMP })
    expect(await at.rows()).toEqual(['▶ 6c 0/2'])
    await at.turn()
    expect(await at.rows()).toEqual(['▶ 6c 0/2'])
    await at.call({ tool: 'Bash', command: TICK_TREE, agentId: 'a1' }, () => { at.engine.docs[TREE] = CAMP_6C_DONE })
    expect(await at.rows()).toEqual(['▶ 6c 2/2'])
  })
}

test('a subagent call that began before the untick does not mark its copy again', async ($, on) => {
  const at = await tickedInTree([$, on])
  let release: (value: unknown) => void = () => {}
  at.engine.gate = new Promise(resolve => { release = resolve })
  const running = at.call({ tool: 'Bash', command: TICK_TREE, agentId: 'a1' }, () => { at.engine.docs[TREE] = CAMP_6C_DONE })
  await at.settle()
  at.engine.docs[CAMP_PATH] = CAMP_6C
  await at.call({ tool: 'Edit', file_path: CAMP_PATH }, () => { at.engine.docs[CAMP_PATH] = CAMP })
  release(undefined)
  await running
  expect(await at.rows()).toEqual(['▶ 6c 0/2'])
})

for (const [name, path] of [['a worktree copy', TREE], ['the session copy', CAMP_PATH]] as const) {
  test(`a subagent's tick in ${name} leaves the task the main conversation ticked last`, async ($, on) => {
    const at = await session([$, on], true)
    at.engine.docs[TREE] = CAMP
    const ticked = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'xx-'], ['Task 6c', '--'])
    await at.call({ tool: 'Edit', file_path: CAMP_PATH }, () => { at.engine.docs[CAMP_PATH] = ticked })
    expect(await at.rows()).toEqual(['▶ 6a 2/3'])
    await at.call({ tool: 'Edit', file_path: path, agentId: 'b1' }, () => {
      at.engine.docs[path] = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'xx-'], ['Task 6c', 'x-'])
    })
    expect(await at.rows()).toEqual(['▶ 6a 2/3'])
  })
}

for (const [tool, input] of [
  ['Bash', { command: 'sed -i s/x/x/ docs/plans/camp.md' }],
  ['Edit', { file_path: 'docs/plans/camp.md' }],
] as const) {
  test(`an isolated agent's tick by relative path shows, on the session's plan (${tool})`, async ($, on) => {
    const at = await session([$, on])
    const copy = '/w/iso/docs/plans/camp.md'
    at.engine.docs[copy] = CAMP.replace('# Camp', '# Hills')
    at.engine.folders['a1'] = '/w/iso'
    await at.spawn('a1', 'Task 6c of docs/plans/camp.md')
    at.engine.agents = [{ id: 'a1', status: 'running' }]
    await at.call({ tool, ...input, agentId: 'a1' }, () => { at.engine.docs[copy] = CAMP_6C.replace('# Camp', '# Hills') })
    expect(await at.titles()).toEqual(['Camp'])
    expect(await at.rows()).toEqual(['▶ 6c 1/2'])
    // A later refresh from the main conversation still reads the worktree's copy.
    await at.turn()
    expect(await at.rows()).toEqual(['▶ 6c 1/2'])
  })
}

test("the newest plan is the session's also when an isolated agent's call refreshes the card", async ($, on) => {
  const at = await session([$, on])
  at.engine.docs['/w/iso/docs/plans/camp.md'] = CAMP
  at.engine.folders['b1'] = '/w/iso'
  await at.call({ tool: 'Edit', file_path: 'docs/plans/camp.md', agentId: 'b1' }, () => { at.engine.docs['/w/iso/docs/plans/camp.md'] = CAMP_6C })
  expect(await at.title()).toBe('Smooth')
})

test('a task finished by ticks in a worktree gives its toast', async ($, on) => {
  const at = await tickedInTree([$, on])
  await at.call({ tool: 'Bash', command: TICK_TREE, agentId: 'a1' }, () => { at.engine.docs[TREE] = CAMP_6C_DONE })
  at.engine.agents = []
  await at.turn('a1')
  expect(at.engine.toasts).toEqual(['✓ Task 6c (1/3)'])
})

test('a tick seen as its plan loses the block is still the last one', async ($, on) => {
  const at = await session([$, on], true)
  at.engine.docs[CAMP_PATH] = CAMP_6C
  await at.spawn('a1', 'Task 3a of docs/plans/camp.md')
  await at.spawn('a2', 'Task 8 of docs/plans/smooth.md')
  at.engine.agents = [{ id: 'a2', status: 'running' }]
  at.engine.docs[CAMP_PATH] = plan('Camp', ['Task 3a', 'x-'], ['Task 6a', 'xx-'], ['Task 6c', 'x-'])
  await at.turn('a1')
  expect(await at.titles()).toEqual(['Smooth'])
  await $.command.run({ command: 'plan-progress', args: 'docs/plans/camp.md', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  await at.settle()
  expect(await at.rows()).toContain('▶ 6a 2/3')
})
