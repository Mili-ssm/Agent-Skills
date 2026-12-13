import type { BoxProps, ElementConstructor, EngineInterface, RenderElement, RenderSurface, SvgProps, TextProps } from 'claude-code'
import type { AgentRun, AgentRunStatus, MainInfo, Step } from '../types'
import { shortModel, dotColor, formatDuration, formatRemaining, remainingOf, isMainCard, isWaitCard, clip, plural, progressBar, thinkingSince, agentName, summaryOf, countsLine, estimateOf } from './format'
import { readCall } from './runs'
import { OVERDUE_GRACE_MS } from './estimates'
import type { ReaskFields } from './estimates'
import { STEP_TITLE_CHARS, STEP_TITLE_MAX_CHARS, clipTitle, planView } from './plan'

const ETA_ICON = { stated: '✦', message: '✦', similar: '⟲', guess: '?' } as const

// A subagent parked on its background process: a clock in the slot of its type icon.
const WAITING_ICON = '◷'

/** Spinner frames; the frame follows the clock tick. A glyph on every surface: an animated Svg
 * needs a sandboxed frame per running header, too heavy for a row redrawn every second. */
export const FRAMES = ['◐', '◓', '◑', '◒']

/** Status word and bullet color of a finished or running card. */
const OUTCOME: Record<AgentRunStatus, { word: string; color: string }> = {
  running: { word: 'Working', color: 'claude' },
  done: { word: 'Done', color: 'success' },
  failed: { word: 'Failed', color: 'error' },
  aborted: { word: 'Stopped', color: 'warning' },
}

// Characters of a proportional font (VS Code, Desktop) per cell `bodyColumns` counts, measured on the owner's panel.
const PROPORTIONAL_CHARS_PER_CELL = 1.5

/**
 * Characters a card line may hold: the body's cells less the card's border and padding. VS Code and Desktop draw
 * text in a proportional font that fits about 1.5 characters per cell; the card clips the rare wider line.
 */
export function charsFor(surface: RenderSurface, bodyColumns: number): number {
  const cells = Math.max(24, bodyColumns - 4)
  return surface === 'terminal' ? cells : Math.floor(cells * PROPORTIONAL_CHARS_PER_CELL)
}

/** The elements a card is drawn with. */
export type Elements = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  /** Absent on the terminal, which draws a glyph line instead. */
  Svg?: ElementConstructor<SvgProps>
}

/** What an agent card shows by state: running, waiting (the main agent's wait), completed, failed or killed. */
export type CardState = 'running' | 'waiting' | 'completed' | 'idle' | 'failed'

/** Color per state: `hex` for the Svg line, `theme` for text and the terminal. */
export const STATE_COLOR: Record<CardState, { hex: string; theme: string }> = {
  // Text a shade lighter than the line so percent and time stand out; explicit hex because theme keys (`claude`, `suggestion`) change color with the owner's theme.
  running: { hex: '#c76f52', theme: '#d8836a' },
  waiting: { hex: '#4f8fd8', theme: '#6ba3e6' },
  completed: { hex: '#3fb950', theme: 'success' },
  // Claude's 'done' card stays until the next prompt: grey, so a finished request does not draw the eye.
  // The line in a dark, muted green (green, not grey), quieter than the context's (#5f9e6e); the diamond and ✓ keep the success green.
  idle: { hex: '#2f6b3f', theme: 'success' },
  failed: { hex: '#f85149', theme: 'error' },
}

/** The state a card is drawn in: the main agent's wait is `waiting`; a stopped agent reads as failed. */
export function stateOf(run: Pick<AgentRun, 'id' | 'status'> & { isLingering?: boolean; isWorking?: boolean }): CardState {
  if (run.isLingering === true) {
    return isMainCard(run) && run.isWorking === true ? 'idle' : 'completed'
  }
  if (run.isWorking === true) {
    return 'running'
  }
  if (isWaitCard(run)) {
    return 'waiting'
  }
  return run.status === 'running' ? 'running' : run.status === 'done' ? 'completed' : 'failed'
}

/** Icon per agent type (name without the plugin prefix): read/explore, write, run; `◇` for any other. */
export const AGENT_ICONS: Record<string, string> = {
  Explore: '⌕',
  summarizer: '⌕',
  researcher: '⌕',
  'consistency-auditor': '⌕',
  architect: '⌕',
  'pre-mortem': '⌕',
  'prompt-engineer': '⌕',
  'security-reviewer': '⌕',
  'ux-reviewer': '⌕',
  implementer: '✎',
  fixer: '✎',
  'doc-curator': '✎',
  'check-runner': '▶',
  'general-worker': '▶',
  'ui-verifier': '▶',
  'performance-analyst': '▶',
}

/** The icon before an agent's name by type, with or without `agent-skills:`; `◆` (the main agent) is the wait card's own. */
export function iconOf(type: string): string {
  return AGENT_ICONS[type.replace(/^[\w-]+:/, '')] ?? '◇'
}

/** The thin progress line as SVG (plan-progress's): a 1px track in the fill color at 0.45 opacity under a 2px fill. */
export function progressSvg(done: number, total: number, width: number, color: string): string {
  const fill = total === 0 ? 0 : (width * done) / total
  const bar = fill > 0 ? `<rect class="done" x="0" y="0" width="${fill.toFixed(2)}" height="2" rx="1" fill="${color}"/>` : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="2" viewBox="0 0 ${width} 2" preserveAspectRatio="none">` +
    `<rect class="track" x="0" y="0.5" width="${width}" height="1" fill="${color}" fill-opacity="0.45"/>${bar}</svg>`
  )
}

/** Fraction of the progress line (done over total), from the agent's task list or its estimate; undefined with neither. */
export function progressOfRun(run: AgentRun, now: number): { done: number; total: number } | undefined {
  if (run.isLingering === true) {
    return { done: 100, total: 100 }
  }
  if (run.isTrackOnly === true) {
    return { done: 0, total: 100 }
  }
  if (run.todo !== undefined && run.todo.total > 0) {
    return { done: run.todo.done, total: run.todo.total }
  }
  const estimate = run.status === 'running' ? estimateOf(run, now) : undefined
  return estimate === undefined ? undefined : { done: Math.max(0, Math.min(100, estimate)), total: 100 }
}

/** The progress line: an Svg where the surface has one, else a short glyph line; null with no estimate. */
function progressLine(ui: Elements, run: AgentRun, now: number) {
  const progress = progressOfRun(run, now)
  if (progress === undefined) {
    return null
  }
  const { Text, Svg } = ui
  const color = STATE_COLOR[stateOf(run)]
  if (Svg === undefined) {
    return (
      <Text key={`${run.id}-line`} color={color.theme}>
        {progressBar(progress.done, progress.total, 12)}
      </Text>
    )
  }
  // A wider markup than any slot, stretched (preserveAspectRatio none) with no width prop: the line fills the card.
  return (
    <Svg
      key={`${run.id}-line`}
      source={progressSvg(progress.done, progress.total, 4000, color.hex)}
      alt={`${progress.done} of ${progress.total}`}
      height={2}
    />
  )
}

/** `⌕ ux-reviewer ● sonnet-5-5 ... ≈60% · ~3 min`, then the thin progress line: the rows every card opens with. */
/**
 * Room for the step title in a header line of `maxChars`: what the other parts leave, less a margin (proportional fonts
 * and the title's smaller size make `maxChars` approximate; the owner asked for a little more room, not all of it), between the default and `STEP_TITLE_MAX_CHARS`.
 */
export function stepTitleChars(maxChars: number | undefined, fixed: string): number {
  if (maxChars === undefined) {
    return STEP_TITLE_CHARS
  }
  return Math.min(STEP_TITLE_MAX_CHARS, Math.max(STEP_TITLE_CHARS, maxChars - fixed.length - 10))
}

function runHeader(ui: Elements, run: AgentRun & ReaskFields, now: number, label?: string, mark?: string, maxChars?: number) {
  const { Box, Text } = ui
  const isRunning = run.status === 'running'
  const isLingering = run.isLingering === true
  const color = STATE_COLOR[stateOf(run)].theme
  const elapsed = formatDuration(run.elapsedMs ?? run.durationMs ?? now - run.startedAt)
  const estimate = estimateOf(run, now)
  const etaLeft = run.etaLeftMs ?? (run.etaMs !== undefined && run.etaMs > 0 ? Math.max(0, run.etaMs - (now - run.startedAt)) : undefined)
  const left = remainingOf(now - run.startedAt, estimate, etaLeft)
  const plan = isRunning ? planView(run, now) : undefined
  // The right datum: its task list when it keeps one, else the estimate; empty with neither (the elapsed time sits by the model).
  const datum =
    isLingering
      ? run.isWorking === true
        ? '✓'
        : '100%'
      : run.todo !== undefined && run.todo.total > 0
      ? `${run.todo.done}/${run.todo.total}`
      : plan !== undefined
        ? // A plan never says "over estimate": an overdue step is re-estimated instead, and the longer label broke the header line.
          `${plan.percent}% · ${plan.isWrappingUp ? 'finishing' : formatRemaining(plan.leftMs)}`
        : isRunning && estimate !== undefined
        ? `≈${estimate}%${run.isOverdue === true || (run.etaMs !== undefined && now - run.startedAt > run.etaMs + OVERDUE_GRACE_MS) ? ' · over estimate' : left === undefined ? '' : ` · ${left}`}`
        : ''
  return (
    <Box key={`${run.id}-head`} flexDirection="column">
      <Box flexDirection="row" gap={1} minWidth={0} overflow="hidden">
        {mark === undefined ? null : <Text dimColor>{mark}</Text>}
        <Text color={color}>{isMainCard(run) ? '◆' : stateOf(run) === 'waiting' ? WAITING_ICON : iconOf(run.type)}</Text>
        <Text weight="bold" dimColor={run.status === 'done'}>
          {agentName(run)}
        </Text>
        {/* The dot outside the dim text: the same color as the stats line's dots. */}
        <Text color={dotColor(run.model)}>●</Text>
        <Text dimColor>
          {shortModel(run.model)} · {elapsed}
        </Text>
        <Box flexGrow={1} />
        {datum !== '' && run.etaSource !== undefined && run.todo === undefined ? <Text dimColor>{ETA_ICON[run.etaSource]}</Text> : null}
        {plan?.step === undefined || run.todo !== undefined || isLingering ? (
          <Text color={color} bold tabular>
            {datum}
          </Text>
        ) : (
          // `Medir memoria 40% · ~43 min` as ONE Text with nested spans: sibling Texts wrap onto their own lines on
          // vscode (docs/mods-surfaces.md). vscode ignores a nested bold={false} and `size`, so the outer span is plain:
          // the step title dim and small where supported, the whole-run percent and the time bold.
          <Text color={color} tabular wrap="truncate">
            <Text dimColor size="footnote">
              {plan.title === undefined ? plan.step : clipTitle(plan.title, stepTitleChars(maxChars, `${mark ?? ''} ◆ ${agentName(run)} ● ${shortModel(run.model)} · ${elapsed} ? ${datum}`))}
            </Text>{' '}
            <Text bold>{datum}</Text>
          </Text>
        )}
      </Box>
      {progressLine(ui, run, now)}
      {label === undefined ? null : (
        <Text dimColor wrap="truncate">
          {mark === undefined ? '  ' : '    '}
          {label}
        </Text>
      )}
    </Box>
  )
}

/** The cards to draw in two groups: the main agent's wait apart, and the subagents (running, then waiting ones). */
export type Cards = { main: AgentRun[]; agents: AgentRun[] }

/** Main card first, then a dim "Agents" line across the width with the subagent count right after the word, then their cards. */
export function cardGroups(ui: Elements, cards: Cards, now: number, frame: string, maxChars: number) {
  const { Text } = ui
  const draw = (run: AgentRun) => liveCard(ui, run, now, frame, maxChars)
  return [
    ...cards.main.map(draw),
    cards.agents.length > 0 ? (
      <Text key="agents-divider" dimColor wrap="truncate">
        {`── Agents ${cards.agents.length} ${'─'.repeat(Math.max(1, maxChars - 13 - String(cards.agents.length).length))}`}
      </Text>
    ) : null,
    ...cards.agents.map(draw),
  ]
}

/** The call's glyph and a space: the spinner while it runs, else `✓` or `✗`. */
function glyph(ui: Elements, step: Step, frame: string) {
  const { Text } = ui
  const color = step.status === 'running' ? 'claude' : step.status === 'failed' ? 'error' : 'success'
  return <Text color={color}>{step.status === 'running' ? frame : step.status === 'failed' ? '✗' : '✓'} </Text>
}

/**
 * The main card's stats line: context share (icon and %, one color by use), the session's compactions dim (`↻2 14m`),
 * a gap, the request's counts dim (calls, skills, agents with one dot per model family), then the session busy time
 * (`Σ time`) at the far right. Svg surfaces space the Σ with `space-between`; the terminal (no Svg) gets the same
 * order on one line, separated by spaces.
 */
function statsRow(ui: Elements, info: MainInfo) {
  const { Box, Text } = ui
  const text = (key: string, value: string) => <Text key={key} dimColor>{value}</Text>
  const counts = [info.calls > 0 ? plural(info.calls, 'call') : '', info.skills > 0 ? plural(info.skills, 'skill') : ''].filter(Boolean)
  const agentText = info.agents > 0 ? plural(info.agents, 'agent') : ''
  const dotted = info.agents > 0 && info.dots.length > 0
  const agentParts = dotted
    ? [
        ...info.dots.map((color, i) => (color === undefined ? <Text key={`d${i}`} dimColor>●</Text> : <Text key={`d${i}`} color={color}>●</Text>)),
        text('agents', ` ${agentText}`),
      ]
    : agentText === '' ? [] : [text('agents', agentText)]
  const left = [
    counts.length === 0 ? null : text('counts', counts.join(' · ')),
    ...(agentParts.length === 0 ? [] : [counts.length === 0 ? null : text('sep', ' · '), ...agentParts]),
  ]
  const hasCounts = counts.length > 0 || agentParts.length > 0
  const session = info.session ?? ''
  const compactions = info.compactions ?? ''
  const hasContext = info.ctx !== null || compactions !== ''
  const terminal = ui.Svg === undefined
  const leftGroup = (
    <Box key="left" flexDirection="row">
      <Text dimColor>{'  '}</Text>
      {info.ctx === null ? null : <Text key="ctx" color={info.ctx.color}>{info.ctx.text}</Text>}
      {compactions === '' ? null : text('compactions', `${info.ctx === null ? '' : ' '}${compactions}`)}
      {hasContext && hasCounts ? text('gap', '    ') : null}
      {left}
    </Box>
  )
  if (terminal) {
    return (
      <Box key="stats" flexDirection="row" minWidth={0} overflow="hidden">
        {leftGroup}
        {session === '' ? null : text('session', `${!hasContext && !hasCounts ? '' : '   '}${session}`)}
      </Box>
    )
  }
  // Σ at the far right: space-between, as the usage-band card drew it on the owner's vscode surface (a flexGrow
  // spacer was followed by Σ missing on Desktop, docs/mods-surfaces.md).
  return (
    <Box key="stats" flexDirection="row" justifyContent="space-between" minWidth={0} overflow="hidden">
      {leftGroup}
      {session === '' ? null : text('session', session)}
    </Box>
  )
}

/** The wait card's line 3: the mission and what it waits on, once when one repeats the other. */
function waitLine(mission: string | undefined, call: string | undefined): string {
  if (mission === undefined || mission === '' || call === undefined) {
    return mission ?? call ?? ''
  }
  const [m, c] = [mission.toLowerCase(), call.toLowerCase()]
  return c.includes(m) ? call : m.includes(c) ? mission : `${mission} · ${call}`
}

/** A running agent's live card: header, progress line, then its live call or mission. The chat and the pane draw the same one. */
function liveCard(ui: Elements, run: AgentRun, now: number, frame: string, maxChars: number) {
  const { Box, Text } = ui
  // Texts are cut to the pane's width by hand: a text's natural width otherwise widens the whole pane
  // past a narrow VS Code panel, whatever the card's own sizing says.
  const running = [...run.recent, ...run.current].slice(-1)[0]
  // Line 3: the live call (a few words on what it does), else the mission; the wait card adds what it waits on.
  const call = running === undefined ? undefined : clip(running.detail ?? running.label, maxChars - 6)
  const since = isWaitCard(run) || isMainCard(run) ? undefined : thinkingSince(run, now)
  const detail = isWaitCard(run)
    ? clip(waitLine(run.mission, call), maxChars - 2)
    : since !== undefined
      ? `◐ thinking… ${formatDuration(now - since)}`
      : (call ?? clip(run.mission ?? run.description, maxChars - 2))
  return (
    // One borderless card per agent. Stretched by the pane, not sized: minWidth 0 lets it shrink below a long
    // header, and what does not fit is clipped inside.
    <Box key={run.id} flexDirection="column" minWidth={0} overflow="hidden">
      {runHeader(ui, run, now, undefined, undefined, maxChars)}
      <Text dimColor wrap="truncate">
        {running === undefined || isWaitCard(run) || since !== undefined ? '  ' : glyph(ui, running, frame)}
        {run.main?.activity === undefined ? detail : clip(run.main.activity, maxChars - 2)}
      </Text>
      {run.main === undefined ? null : statsRow(ui, run.main)}
    </Box>
  )
}

/**
 * The card an Agent call's row draws: nothing while its agent runs (the pane shows it), the folded
 * card once a foreground agent ended. Null when no run of this session belongs to the call (one
 * spawned before the mod loaded).
 */
export async function agentCard(
  $: EngineInterface,
  toolUseId: string,
  surface: RenderSurface,
  ui: Elements,
  mark?: string,
): Promise<RenderElement | null> {
  const cards = await readCall($, toolUseId)
  if (cards.length === 0) {
    return null
  }
  const { Box } = ui
  const now = await $.clock.now()

  // Running agents live in the "Agents" pane only; once stopped, the folded card stays on its own row,
  // and a line at the bottom of the chat says it ended (VS Code does not let a mod redraw its notices).
  const card = (run: AgentRun) => (run.status === 'running' ? <Box key={run.id} /> : finishedCard(ui, run, now, mark))

  return (
    <Box flexDirection="column" paddingLeft={mark === undefined ? 0 : 4}>
      {cards.map(card)}
    </Box>
  )
}

/** `✓ implementer · sonnet-5-5 · 8m 51s · Añadir fuzzing… · 26 calls · 26 commands · 3 failed`. */
export function finishedLine(run: AgentRun): string {
  const glyph = run.status === 'done' ? '✓' : run.status === 'aborted' ? '■' : '✗'
  return [
    `${glyph} ${agentName(run)}`,
    shortModel(run.model),
    formatDuration(run.durationMs ?? 0),
    clip(run.mission ?? run.description, 100),
    countsLine(run),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A finished agent's card: the header plus what it did (Codex's collapsed group). */
function finishedCard(ui: Elements, run: AgentRun, now: number, mark?: string) {
  const { Box, Text } = ui
  const summary = summaryOf(run)
  return (
    <Box key={run.id} flexDirection="column">
      {runHeader(ui, run, now, run.mission ?? run.description, mark)}
      {summary === '' ? null : (
        <Text dimColor wrap="truncate">
          {mark === undefined ? '  ' : '    '}
          {run.status === 'done' ? summary : `${OUTCOME[run.status].word} · ${summary}`}
        </Text>
      )}
    </Box>
  )
}
