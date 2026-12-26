import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { GroupCall, ToolRun } from '../types'
import { isPersonPrompt, onCycleCall, onCycleCompact, onCycleTurnEnd, onCycleTurnStart, onPersonPrompt } from './cycle'
import { endAgentCall, endAgentTurn, noteAgentText, registerAgents, retitleDock, startAgentCall, wakeAgentRun } from './agents'
import { agentCard } from './cards'
import { finishedFor, isMerged, mergedLine, onAgentFinished, onHandBack, reportKey } from './notices'
import { isAgentLive } from './runs'
import { PHRASE_TOKENS, phraseEnd, phraseOf } from './reply'
import { languageRule } from './language'
import { onAgentWoken, onNotification, onToolCall, onTurn } from './waiting'

// Calls that end a run and keep their native UI so the person can answer or open a file.
const UNTOUCHED = new Set(['AskUserQuestion', 'SendUserFile'])
// Calls the engine itself folds into a count line (its ToolGroup), where no ToolUse row is drawn:
// they never join a run, or a run's header would sit on a row that never shows.
const ENGINE_FOLDED = new Set(['Read', 'Grep', 'Glob', 'LS'])
// One value per call: a press redraws that row alone, not every row in the chat.
const isOpen = atom({ plugin: 'tool-fold', key: 'isOpen' } as const, false)
// Which group a call is in ('' for none), and each group: read per row, so a change redraws its own rows.
const groupOf = atom({ plugin: 'tool-fold', key: 'groupOf' } as const, '')
const group = atom({ plugin: 'tool-fold', key: 'group' } as const, null)
const current = atom({ plugin: 'tool-fold', key: 'current' } as const, null)
// A run shorter than this stays as single folded rows.
const MIN_GROUP = 2

// Asks Haiku for the line that names a whole run of calls.
const SUMMARY_PROMPT =
  'The tools above are the ones a coding assistant just ran in a row. ' +
  'Say what it was doing with them, in one short phrase that fits on one line, no quotes or final period.\n' +
  '<example>Searches and reads the parser tests</example>\n<example>Builds the project and fixes two type errors</example>\n'

/** Cuts `text` to `max` characters with an ellipsis. */
const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`

/** Last path segment: `src/app/main.py` → `main.py`. */
const base = (path: string): string => path.split('/').filter(Boolean).pop() ?? path

/** What a folded row says a call does: the model's own description where it gave one. */
export function foldLabel(tool: string, input: unknown): string {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const text = (key: string): string => (typeof fields[key] === 'string' ? (fields[key] as string) : '')
  if (text('description') !== '') {
    return clip(text('description'), 120)
  }
  switch (tool) {
    case 'Read':
    case 'Edit':
    case 'Write':
      return base(text('file_path'))
    case 'NotebookEdit':
      return base(text('notebook_path'))
    case 'Grep':
    case 'Glob':
      return clip(text('pattern'), 100)
    case 'Bash':
      return clip(text('command').split('\n')[0] ?? '', 120)
    case 'WebSearch':
      return clip(text('query'), 100)
    case 'WebFetch':
      return clip(text('url').replace(/^https?:\/\//, ''), 100)
    case 'SendMessage':
      // The summary says what was sent; the address alone (an agent id) says nothing.
      return clip(text('summary') || (text('message').split('\n')[0] ?? '') || text('to'), 120)
    case 'Skill':
      // Which skill, and with what it was asked to work.
      return clip([text('skill'), text('args')].filter(Boolean).join(' · '), 120)
    default: {
      // Any other tool: its first short text field says the most.
      const first = Object.values(fields).find(value => typeof value === 'string' && value.trim() !== '')
      return typeof first === 'string' ? clip(first.split('\n')[0] ?? '', 100) : ''
    }
  }
}

/** `mcp__github__get_file` → `github get_file`. */
const toolName = (tool: string): string => tool.replace(/^mcp__/, '').replace(/__/g, ' ')

// Distinct names a group line shows before `…`.
const MAX_TAGS = 5

/** The name a group line lists a call by: the skill's or the agent type's, without its plugin prefix. */
export function tagOf(tool: string, input: unknown): string {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const named = tool === 'Skill' ? fields.skill : tool === 'Agent' ? fields.subagent_type : undefined
  return typeof named === 'string' && named !== '' ? named.replace(/^[\w-]+:/, '') : toolName(tool)
}

/**
 * `qa-review · implementer · Bash · Edit`: each name once, in order of first use, skills first, then
 * agents, then other tools (the first two say the most). Past MAX_TAGS names, `…`.
 */
export function toolTally(calls: readonly Pick<GroupCall, 'tool' | 'tag'>[]): string {
  const rank = (tool: string): number => (tool === 'Skill' ? 0 : tool === 'Agent' ? 1 : 2)
  const names: string[] = []
  for (const call of [...calls].sort((a, b) => rank(a.tool) - rank(b.tool))) {
    // A group stored before calls carried a tag lists the tool's name.
    const name = call.tag ?? toolName(call.tool)
    if (!names.includes(name)) {
      names.push(name)
    }
  }
  return names.length > MAX_TAGS ? `${names.slice(0, MAX_TAGS).join(' · ')} · …` : names.join(' · ')
}

/** `1 agent · 2 skills · 3 commands · 1 edit · 4 searches`: what kinds of call a group held. */
export function groupCounts(calls: readonly Pick<GroupCall, 'tool'>[]): string {
  const count = (tools: readonly string[]): number => calls.filter(call => tools.includes(call.tool)).length
  const plural = (n: number, word: string, many = `${word}s`): string => (n === 0 ? '' : `${n} ${n === 1 ? word : many}`)
  const known = ['Agent', 'Skill', 'Bash', 'Edit', 'Write', 'NotebookEdit', 'Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch']
  return [
    plural(count(['Agent']), 'agent'),
    plural(count(['Skill']), 'skill'),
    plural(count(['Bash']), 'command'),
    plural(count(['Edit', 'Write', 'NotebookEdit']), 'edit'),
    plural(count(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch']), 'search', 'searches'),
    plural(calls.filter(call => !known.includes(call.tool)).length, 'other tool', 'other tools'),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** 1234 → `1s`, 75000 → `1m 15s`: a group's duration. */
const formatTook = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
}

/** The dot of a row or a group: live, failed, interrupted or fine. */
const dotColor = (status: 'running' | 'done' | 'failed' | 'interrupted'): string =>
  status === 'running' ? 'claude' : status === 'failed' ? 'error' : status === 'interrupted' ? 'warning' : 'success'

/** What one reply row does to the runs, block by block: a call joins, reply text or an Agent call closes. */
export function runSteps(content: readonly unknown[]): ({ close: true } | { join: GroupCall })[] {
  const steps: ({ close: true } | { join: GroupCall })[] = []
  for (const item of content) {
    const block = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : {}
    const name = typeof block.name === 'string' ? block.name : ''
    if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
      steps.push({ close: true })
    } else if (block.type === 'tool_use' && typeof block.id === 'string' && !ENGINE_FOLDED.has(name)) {
      steps.push(
        UNTOUCHED.has(name)
          ? { close: true }
          : { join: { id: block.id, tool: name, tag: tagOf(name, block.input), label: foldLabel(name, block.input), status: 'running' } },
      )
    }
  }
  return steps
}

/**
 * Applies a row's steps to the runs. Every read of one dispatch sees one moment, so the open run
 * is read once, changed locally and each value written once. Never throws.
 */
async function applySteps($: EngineInterface, steps: readonly ({ close: true } | { join: GroupCall })[]): Promise<void> {
  if (steps.length === 0) {
    return
  }
  try {
    const openId = await read($, current)
    let open = openId === null ? null : await read($, memberOf(group, { requestId: openId }))
    const now = await $.clock.now()
    const changed: ToolRun[] = []
    const joined: GroupCall[] = []
    for (const step of steps) {
      if ('join' in step) {
        open =
          open === null || open.isClosed
            ? { id: `g-${step.join.id}`, calls: [step.join], isClosed: false, startedAt: now }
            : { ...open, calls: [...open.calls, step.join] }
        joined.push(step.join)
      } else if (open !== null) {
        changed.push({ ...open, isClosed: true, endedAt: now })
        open = null
      }
    }
    if (open !== null) {
      changed.push(open)
    }
    // Several closed runs of one row share no id: the last write per id is the final value.
    for (const run of changed) {
      await update($, memberOf(group, { requestId: run.id }), () => run)
    }
    for (const call of joined) {
      const run = changed.find(item => item.calls.some(member => member.id === call.id))
      if (run !== undefined) {
        await update($, memberOf(groupOf, { requestId: call.id }), () => run.id)
      }
    }
    const nextOpen = open === null ? null : open.id
    if (nextOpen !== openId) {
      await update($, current, () => nextOpen)
    }
    for (const run of changed) {
      if (run.isClosed && run.calls.length >= MIN_GROUP && run.summary === undefined) {
        void writeSummary($, run).catch(error => $.ui.log(`tool-fold: summary: ${String(error)}`, { to: 'debug' }))
      }
    }
  } catch (error) {
    $.ui.log(`tool-fold: ${String(error)}`, { to: 'debug' })
  }
}

/** Sets one call's status inside its group; writes only on a change, as every row of the group reads it. */
async function markCall($: EngineInterface, callId: string, status: GroupCall['status']): Promise<void> {
  const id = await read($, memberOf(groupOf, { requestId: callId }))
  if (id === '') {
    return
  }
  const run = await read($, memberOf(group, { requestId: id }))
  if (run !== null && run.calls.some(call => call.id === callId && call.status !== status)) {
    await update($, memberOf(group, { requestId: id }), value =>
      value === null ? null : { ...value, calls: value.calls.map(call => (call.id === callId ? { ...call, status } : call)) },
    )
  }
}

/** Asks Haiku for one sentence naming what a run of calls did. */
async function writeSummary($: EngineInterface, run: ToolRun): Promise<void> {
  const list = run.calls.map(call => `- ${toolName(call.tool)}: ${call.label}`).join('\n')
  const { sample, name } = await languageRule($)
  const reply = await $.model.complete({
    model: 'haiku',
    prompt: `${sample}<tools>\n${list.slice(0, 4000)}\n</tools>\n\n${SUMMARY_PROMPT}${phraseEnd(name)}`,
    maxTokens: PHRASE_TOKENS,
    timeoutMs: 20000,
  })
  const text = phraseOf(reply)
  if (text !== '') {
    const summary = clip(text, 100)
    await update($, memberOf(group, { requestId: run.id }), value => (value === null ? null : { ...value, summary }))
  }
}

/**
 * `↩ implementer · reported back` / `✓ Implement Task 11 · finished · 3m 02s`: what an agent notice
 * says, without the engine's framing. Pure, so it is unit-tested directly.
 */
export function noticeLine(
  text: string,
  from: string | undefined,
  task: { status?: string; durationMs?: number } | undefined,
): string {
  if (from !== undefined) {
    return `↩ ${from.replace(/^@/, '')} · reported back`
  }
  const head = (text.split('\n')[0] ?? '').replace(/^Agent\s+/, '').replace(/\s+(finished|failed|completed)\.?$/i, '')
  const glyph = task?.status === 'failed' ? '✗' : task?.status === 'killed' || task?.status === 'stopped' ? '■' : '✓'
  const took = task?.durationMs === undefined ? '' : ` · ${Math.round(task.durationMs / 1000)}s`
  return `${glyph} ${clip(head, 80)}${task?.status === undefined ? '' : ` · ${task.status}`}${took}`
}

/** A subagent's hand-back without the engine's framing paragraph: the report itself, as Markdown. */
export function handBackBody(text: string): string {
  if (!/^\s*\[Subagent hand-back\]/.test(text)) {
    return text
  }
  const marker = /The report follows:\s*/i.exec(text)
  const body = marker === null ? text.replace(/^\s*\[Subagent hand-back\][^\n]*\n+/, '') : text.slice(marker.index + marker[0].length)
  return body.trim() === '' ? text : body.trim()
}

export const register: Register = (on, options) => {
  registerAgents(on, options)

  // The model's reply, block by block in order: tool calls join a run, its text or an Agent call ends it.
  on('session.append', async ($, e, next) => {
    const kept = await next(e)
    if (e.agentId === undefined && e.door === 'prompt') {
      await applySteps($, [{ close: true }])
    } else if (e.agentId === undefined && e.door === 'response') {
      await applySteps($, runSteps(e.message.content))
    } else if (e.agentId !== undefined && e.door === 'response') {
      // A subagent's own words: what its step check shows Haiku as a claim (unverified live that they arrive with `agentId`).
      await noteAgentText($, e.agentId, e.message.content).catch(() => undefined)
    }

    return kept
    // A failing hook leaves the row as the engine keeps it.
  }).catch(($, e, next) => next(e))

  // A call's outcome: a main-loop call's for its group's dot, a subagent's for its agent's card.
  on('tool.call', async ($, e, next) => {
    const agentId = e.agentId
    const input = e as Record<string, unknown>
    await onCycleCall($, e).catch(() => undefined)
    const step = agentId === undefined ? undefined : await startAgentCall($, agentId, e.tool, e.tool_use_id, input)
    const result = await next(e)
    await onToolCall($, e, result).catch(() => undefined)
    const status = result.deny !== undefined || result.isError === true ? 'failed' : 'done'
    if (agentId !== undefined && step !== undefined) {
      await endAgentCall($, agentId, step, e.tool, input, status).catch(() => undefined)
    } else if (agentId === undefined && !UNTOUCHED.has(e.tool) && !ENGINE_FOLDED.has(e.tool)) {
      await markCall($, e.tool_use_id, status).catch(() => undefined)
    }

    return result
    // The cards are a view: a failing hook lets the call go on as if the mod were not there.
  }).catch(($, e, next) => next(e))

  // A loop's turn ended: the main loop's last run is complete; a subagent's outcome is stored.
  // The turn's end is not held for it.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await onCycleTurnEnd($, e).catch(() => undefined)
    if (e.agentId === undefined) {
      await applySteps($, [{ close: true }])
    }
    // A background agent parked on its own work has not finished: its run and its wait go on.
    const isEnded = await endAgentTurn($, e.agentId, e.reason, e.durationMs)
    if (isEnded) {
      await onTurn($, e.agentId, 'end', e.reason, e.answer).catch(() => undefined)
    }
    await retitleDock($).catch(() => undefined)

    return result
  })

  // The session's compaction count and time, shown after the context share. The compaction is not held for it.
  on('session.compact', async ($, e, next) => {
    const result = await next(e)
    void onCycleCompact($, e, result).catch(() => undefined)

    return result
  }).catch(($, e, next) => next(e))

  // The main loop works again: nothing is waited on idle any more.
  on('turn.start', async ($, e, next) => {
    await onCycleTurnStart($, e.turnId, e.text, e.agentId === undefined, e.agentId).catch(() => undefined)
    await onTurn($, e.agentId, 'start').catch(() => undefined)
    // A subagent parked on its background command starts a turn when the command ends.
    if (e.agentId !== undefined) {
      await wakeAgentRun($, e.agentId).catch(() => undefined)
      await onAgentWoken($, e.agentId, e.text).catch(() => undefined)
    }
    await retitleDock($).catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  // A background task's notification says which task ended, and how.
  on('prompt.submit', async ($, e, next) => {
    if (isPersonPrompt(e)) {
      await onPersonPrompt($, e.text).catch(() => undefined)
    }
    if (e.origin.kind === 'peer') {
      await onHandBack($, e.text).catch(() => undefined)
    }
    if (e.origin.kind === 'task-notification') {
      await onAgentFinished($, e.text).catch(() => undefined)
      await onNotification($, e.text).catch(() => undefined)
      await retitleDock($).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // A call's row: alone, one folded line; in a group, the first row draws the group and the rest
  // show only while it is unfolded. Each line's arrow unfolds the engine's own row under it.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (UNTOUCHED.has(e.props.tool) || e.props.isExpanded === true) {
      return next(e)
    }
    const { Box, Button, Text } = $.ui.resolve(e)
    const isAgent = e.props.tool === 'Agent'
    const open = memberOf(isOpen, e)
    const [isUnfolded, groupId, isLive] = await Promise.all([
      read($, open),
      read($, memberOf(groupOf, e)),
      isAgent ? isAgentLive($, e.props.tool_use_id) : Promise.resolve(false),
    ])
    const run = groupId === '' ? null : await read($, memberOf(group, { requestId: groupId }))
    const isGrouped = run !== null && run.calls.length >= MIN_GROUP

    const status = e.props.isRunning
      ? 'running'
      : e.props.isErrored
        ? 'failed'
        : e.props.isInterrupted
          ? 'interrupted'
          : 'done'
    // In a group each row sits in a frame of its own (desktop, VS Code): indented to the group's
    // summary, a tree mark on its first line ties it to the group. The mark shares that line's row:
    // beside a whole card, VS Code wrapped the card under the mark.
    const mark = isGrouped ? '└' : undefined
    // A call's own drawing: an agent's card (the engine's row for one spawned before the mod loaded),
    // else one line whose arrow, the only pressable part, unfolds the engine's row under it.
    const own = isAgent
      ? ((await agentCard($, e.props.tool_use_id, e.surface, { Box, Text }, mark)) ?? (await next(e)))
      : (
          <Box key={`own-${e.requestId}`} flexDirection="column" paddingLeft={isGrouped ? 4 : 0}>
            <Box key={`row-${e.requestId}`} flexDirection="row" gap={1} alignItems="center">
              {mark === undefined ? null : <Text dimColor>{mark}</Text>}
              <Button
                key={`fold-${e.requestId}`}
                plain
                dimColor
                label={isUnfolded ? '▾' : '▸'}
                onPress={() => update($, open, value => !value)}
              />
              <Text color={dotColor(status)}>●</Text>
              <Text weight="semibold">{toolName(e.props.tool)}</Text>
              <Text dimColor wrap="truncate">
                {foldLabel(e.props.tool, e.props.input)}
              </Text>
            </Box>
            {isUnfolded ? <Box paddingLeft={isGrouped ? 2 : 0}>{await next(e)}</Box> : null}
          </Box>
        )
    if (!isGrouped || run === null) {
      return own
    }

    const groupOpen = memberOf(isOpen, { requestId: run.id })
    const isGroupOpen = await read($, groupOpen)
    // A running agent lives in the "Agents" pane: its row in the chat stays empty until it ends.
    const isShown = isGroupOpen && !isLive
    if (run.calls[0]?.id !== e.props.tool_use_id) {
      // A later call of the group: shown only while the group is unfolded, under it.
      return isShown ? own : <Box />
    }

    // The group is live while a call or an agent of it still works. A call still marked running in
    // a closed run never reported its end (interrupted, or its hook failed).
    const agentsLive = await Promise.all(
      run.calls.filter(call => call.tool === 'Agent').map(call => isAgentLive($, call.id)),
    )
    const isRunning = run.calls.some(call => call.status === 'running') && !run.isClosed
    const groupStatus = run.calls.some(call => call.status === 'failed')
      ? 'failed'
      : isRunning || agentsLive.some(Boolean)
        ? 'running'
        : run.calls.some(call => call.status === 'running')
          ? 'interrupted'
          : 'done'
    // Like an agent's card, lighter: who took part and what kinds of call it held, then what it did.
    const took =
      run.startedAt === undefined || run.endedAt === undefined ? '' : ` · ${formatTook(run.endedAt - run.startedAt)}`
    const header = (
      <Box key={`group-${run.id}`} flexDirection="column">
        <Box flexDirection="row" gap={1} alignItems="center" minWidth={0} overflow="hidden">
          <Button
            key={`fold-${run.id}`}
            plain
            dimColor
            label={isGroupOpen ? '▾' : '▸'}
            onPress={() => update($, groupOpen, value => !value)}
          />
          <Text color={dotColor(groupStatus)}>●</Text>
          <Text weight="semibold" wrap="truncate">
            {toolTally(run.calls)}
          </Text>
          <Text dimColor wrap="truncate">
            {groupCounts(run.calls)}
            {took}
          </Text>
        </Box>
        <Text dimColor wrap="truncate">
          {'    '}
          {run.summary ?? (run.isClosed ? '' : 'Working…')}
        </Text>
      </Box>
    )
    return (
      <Box flexDirection="column">
        {header}
        {isShown ? own : null}
      </Box>
    )
  })

  // A standalone row's result block follows its call (same requestId): shown only while its line is.
  // An agent's result stays as the engine draws it unless its folded group hides it.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (UNTOUCHED.has(e.props.tool) || e.props.isExpanded === true) {
      return next(e)
    }
    const isAgent = e.props.tool === 'Agent'
    const [isUnfolded, groupId] = await Promise.all([read($, memberOf(isOpen, e)), read($, memberOf(groupOf, e))])
    const run = groupId === '' ? null : await read($, memberOf(group, { requestId: groupId }))
    const isHiddenByGroup =
      run !== null && run.calls.length >= MIN_GROUP && !(await read($, memberOf(isOpen, { requestId: run.id })))
    if ((isUnfolded || isAgent) && !isHiddenByGroup) {
      return next(e)
    }
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  // The engine's notices about agents: "Agent … finished" draws as one short dim line. A hand-back
  // message loses the engine's framing paragraph: the terminal keeps its own row (ctrl+o reads the
  // report); a surface with no ctrl+o reports every row expanded and would draw the whole report as
  // plain text, so there it is one folded line whose arrow unfolds the report as Markdown.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const kind = e.props.origin.kind
    if ((e.surface === 'terminal' && e.props.isExpanded) || kind === 'composer') {
      return next(e)
    }
    if (kind === 'task-notification') {
      const { Box, Text } = $.ui.resolve(e)
      // Off the terminal, the hand-back's row says what this one would: it draws nothing.
      if (e.surface !== 'terminal' && (await isMerged($, e.props.task))) {
        return <Box />
      }
      return <Text dimColor wrap="truncate">{noticeLine(e.props.text, undefined, e.props.task)}</Text>
    }
    const from = e.props.from
    if (from === undefined) {
      return next(e)
    }
    const body = handBackBody(e.props.text)
    const isHandBack = body !== e.props.text
    if (e.surface === 'terminal') {
      return isHandBack ? next({ ...e, props: { ...e.props, text: body } }) : next(e)
    }
    // A hand-back whose agent's notification is recorded is one line with it; else the line says it reported back.
    const key = isHandBack ? reportKey(e.props.text) : undefined
    const finished = key === undefined ? undefined : await finishedFor($, key)
    const label = finished !== undefined ? mergedLine(from.name, finished) : isHandBack ? noticeLine(body, from.name, undefined) : `↩ ${from.name.replace(/^@/, '')} · message`
    const { Box, Button, Markdown, Text } = $.ui.resolve(e)
    const open = memberOf(isOpen, e)
    const isUnfolded = await read($, open)
    return (
      <Box key={`own-${e.requestId}`} flexDirection="column">
        <Box key={`row-${e.requestId}`} flexDirection="row" gap={1} alignItems="center">
          <Button key={`fold-${e.requestId}`} plain dimColor label={isUnfolded ? '▾' : '▸'} onPress={() => update($, open, value => !value)} />
          <Text dimColor wrap="truncate">
            {label}
          </Text>
        </Box>
        {isUnfolded ? <Markdown key={`report-${e.requestId}`} text={body} /> : null}
      </Box>
    )
  })
}
