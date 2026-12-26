// Draws the card: how far the plan is, and the tasks in progress or the next one. Pure: everything arrives as a parameter.
import type { BoxProps, ElementConstructor, RenderElement, SvgProps, TextProps } from 'claude-code'

import type { Plan, PlanTask } from '../types'
import type { ActiveTask, Aside, Crew } from './active'
import { shortTitle } from './active'
import type { BlockRows, TaskRow } from './layout'
import { branchText } from './layout'
import { isFinished, isTaskDone } from './plan'

/** Over this many tasks the bar is one, filled to the percent: a segment each would be too thin to read. */
const MAX_SEGMENTS = 20
/** Space between two segments, in units of the SVG's width. */
const SEGMENT_GAP = 24
/** Height of the bar's drawing, in CSS pixels: that of a segment in progress. */
const BAR_HEIGHT = 4
/** Side of the drawn mark of a line in progress, in CSS pixels. */
const MARK_SIZE = 10

// The icon of an agent by type: a copy of `AGENT_ICONS` in `plugins/tool-fold/hooks/cards.tsx`, because mods cannot
// import each other, plus `skeptical-reviewer`.
const AGENT_ICONS: Record<string, string> = {
  Explore: '⌕',
  summarizer: '⌕',
  researcher: '⌕',
  'consistency-auditor': '⌕',
  architect: '⌕',
  'pre-mortem': '⌕',
  'prompt-engineer': '⌕',
  'security-reviewer': '⌕',
  'skeptical-reviewer': '⌕',
  'ux-reviewer': '⌕',
  implementer: '✎',
  fixer: '✎',
  'doc-curator': '✎',
  'check-runner': '▶',
  'general-worker': '▶',
  'ui-verifier': '▶',
  'performance-analyst': '▶',
}

/** `▰▰▰▰▰▱▱▱▱▱` for done/total over `width` cells: the compact glyph bar. */
export function glyphBar(done: number, total: number, width: number): string {
  const filled = total === 0 ? 0 : Math.round((done / total) * width)
  return '▰'.repeat(filled) + '▱'.repeat(width - filled)
}

/** Cuts a text to `max` characters, ending it with an ellipsis. */
function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

/**
 * A bar piece, centred in the height of the bar: its track, faded, and its fill when there is progress. A thick one,
 * for a task in progress, has both at full height; else a 2px fill lies over a 1px track.
 */
function piece(x: string, width: string, fill: number, color: string, isThick = false): { track: string; done: string } {
  const track = isThick ? BAR_HEIGHT : 1
  const done = isThick ? BAR_HEIGHT : 2
  return {
    track: `<rect class="track" x="${x}" y="${(BAR_HEIGHT - track) / 2}" width="${width}" height="${track}" fill="${color}" fill-opacity="0.45"/>`,
    done: fill > 0 ? `<rect class="done" x="${x}" y="${(BAR_HEIGHT - done) / 2}" width="${fill.toFixed(2)}" height="${done}" rx="1" fill="${color}"/>` : '',
  }
}

function svgLine(width: number, rects: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${BAR_HEIGHT}" viewBox="0 0 ${width} ${BAR_HEIGHT}" preserveAspectRatio="none">${rects}</svg>`
}

/** The single progress line as SVG: a 1px track in the same color, faded, under a 2px fill for done/total, left to right. */
export function progressSvg(done: number, total: number, width: number, color: string): string {
  const { track, done: filled } = piece('0', String(width), total === 0 ? 0 : (width * done) / total, color)
  return svgLine(width, track + filled)
}

/** The play mark: a triangle that, when moving, pulses by an animation of its own drawing, so no redraw restarts it. */
export function playSvg(color: string, isMoving: boolean): string {
  // The media query, because a render hook cannot read the surface's reduced-motion setting.
  const style = isMoving
    ? '<style>.play{animation:pulse 1.6s ease-in-out infinite}@keyframes pulse{50%{opacity:0.35}}@media (prefers-reduced-motion: reduce){.play{animation:none}}</style>'
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${MARK_SIZE}" height="${MARK_SIZE}" viewBox="0 0 10 10">${style}<path class="play" d="M1 0L10 5L1 10Z" fill="${color}"/></svg>`
}

/** How far a task is, 0 to 1. */
function share(task: PlanTask): number {
  return isTaskDone(task) ? 1 : task.done / task.total
}

/** How far the plan is: every task weighs the same and a started one adds its share. 100 only when all are done. */
export function percentOf(plan: Plan): number {
  if (plan.tasks.every(isTaskDone)) return 100
  const sum = plan.tasks.reduce((total, task) => total + share(task), 0)
  return Math.min(99, Math.round((100 * sum) / plan.tasks.length))
}

/** The progress line cut into one segment of equal width per task, each filled by its own progress. */
export function segmentsSvg(plan: Plan, width: number, color: string, inProgress: ReadonlySet<PlanTask>): string {
  const count = plan.tasks.length
  if (count > MAX_SEGMENTS) return progressSvg(percentOf(plan), 100, width, color)
  const length = (width - SEGMENT_GAP * (count - 1)) / count
  const rects = plan.tasks.map((task, index) => {
    const x = ((length + SEGMENT_GAP) * index).toFixed(2)
    const { track, done } = piece(x, length.toFixed(2), length * share(task), color, inProgress.has(task))
    return track + done
  })
  return svgLine(width, rects.join(''))
}

/** One glyph per task for the terminal: in progress, done, started or not started. */
export function segmentGlyphs(plan: Plan, inProgress: ReadonlySet<PlanTask>): string {
  if (plan.tasks.length > MAX_SEGMENTS) return glyphBar(percentOf(plan), 100, 10)
  return plan.tasks.map(task => (inProgress.has(task) ? '▶' : isTaskDone(task) ? '▰' : task.done > 0 ? '◐' : '▱')).join('')
}

/** The percent, and tasks done of all tasks. */
export function headline(plan: Plan): string {
  return `${percentOf(plan)}% · ${plan.tasks.filter(isTaskDone).length}/${plan.tasks.length}`
}

/** A piece of a line's text; a dimmed one is detail. */
export type Span = { text: string; isDim?: boolean }

/**
 * A line under the bar: a task in progress or one of its agents, the rest of those in progress, or the next one.
 * `count`: a task's steps done, for the right edge.
 */
export type ActiveLine = { kind: 'active' | 'branch' | 'rest' | 'next' | 'other'; spans: Span[]; count?: string }

/** What the lines of one plan are drawn from. */
export type BlockLines = {
  rows: BlockRows
  active: readonly ActiveTask[]
  phraseFor: (entry: ActiveTask) => string | undefined
  isUnderWay: boolean
  /** Running agents are on the plan, none on a task of it. */
  isUnplaced: boolean
}

/**
 * The lines of each plan: one per task in progress with a line of its own, then its agents' branches, and one for the
 * rest, which gives each one's phrase, or its name while it has none. When nobody is at work on a plan, the line of its
 * next task. The last plan's lines end with the agents no task line stands for, from `aside`.
 */
export function cardLines(blocks: readonly BlockLines[], aside?: Aside): ActiveLine[][] {
  const unidentified = aside?.unidentified ?? []
  const hasAgentLine = (block: BlockLines): boolean => block.active.some(entry => entry.agents > 0)
  // No agent has a line of its own: say that some run, instead of the next task or after the main conversation's.
  const isCounted = unidentified.length > 0 && !blocks.some(hasAgentLine) && blocks.some(block => block.active.length > 0)
  const summary: ActiveLine[] = []
  const works = unidentified.map(agentText).join(' · ')
  if (isCounted) summary.push({ kind: 'next', spans: [{ text: `${agentCount(unidentified.length)} at work: ${works}` }] })
  else if (unidentified.length > 0) summary.push({ kind: 'other', spans: [{ text: `+${agentCount(unidentified.length, 'other ')}: ${works}` }] })
  if (aside !== undefined && aside.others.agents > 0) {
    const { agents, titles } = aside.others
    summary.push({ kind: 'other', spans: [{ text: `+${agentCount(agents)} on other plans: ${titles.join(' · ')}` }] })
  }
  return blocks.map((block, index) => {
    const isSilent = !block.isUnderWay && !hasAgentLine(block) && (block.isUnplaced || isCounted)
    const lines = isSilent ? [] : taskLines(block.rows, block.phraseFor, block.isUnderWay)
    return index === blocks.length - 1 ? [...lines, ...summary] : lines
  })
}

function agentCount(count: number, which = ''): string {
  return `${count} ${which}${count === 1 ? 'agent' : 'agents'}`
}

/** ` ×3` for a task whose several agents have no branches. */
function crowd(agents: number): string {
  return agents > 1 ? ` ×${agents}` : ''
}

/** A task's line: its name and its count, with its phrase unless its branches already say the work. */
function taskLine({ entry, branches, isCollapsed }: TaskRow, phraseFor: (entry: ActiveTask) => string | undefined, isUnderWay: boolean): ActiveLine {
  const { task, agents } = entry
  const count = task.solo === true ? {} : { count: `${task.done}/${task.total}` }
  const phrase = branches.length > 0 ? undefined : phraseFor(entry)
  const detail = `${isCollapsed ? crowd(agents) : ''}${phrase === undefined ? '' : ` › ${phrase}`}`
  return isUnderWay
    ? { kind: 'active', spans: [{ text: shortTitle(task.title) }, { text: detail, isDim: true }], ...count }
    : { kind: 'next', spans: [{ text: `next: ${shortTitle(task.title)}${detail}` }], ...count }
}

/** `✎ implementer › better store`: an agent's icon, type and what it was launched for. */
function agentText(crew: Crew): string {
  const { kind, work } = branchText(crew)
  const icon = crew.isLive ? (AGENT_ICONS[kind] ?? '◇') : '✓'
  return `${icon} ${kind}${work === '' ? '' : ` › ${work}`}`
}

/** An agent under its task: `✓`, dimmed, once it has ended. */
function branchLine(crew: Crew, isLast: boolean): ActiveLine {
  return { kind: 'branch', spans: [{ text: `  ${isLast ? '└' : '├'} ${agentText(crew)}`, isDim: !crew.isLive }] }
}

function taskLines({ own, rest }: BlockRows, phraseFor: (entry: ActiveTask) => string | undefined, isUnderWay: boolean): ActiveLine[] {
  const lines = own.flatMap(row => [
    taskLine(row, phraseFor, isUnderWay),
    ...row.branches.map((crew, index) => branchLine(crew, index === row.branches.length - 1)),
  ])
  if (rest.length === 0) return lines
  const others = rest.flatMap((entry, index): Span[] => {
    const phrase = phraseFor(entry)
    const other = phrase === undefined
      ? { text: `${shortTitle(entry.task.title)}${crowd(entry.agents)}` }
      : { text: `${phrase}${crowd(entry.agents)}`, isDim: true }
    return index === 0 ? [other] : [{ text: ' · ', isDim: true }, other]
  })
  return [...lines, { kind: 'rest', spans: [{ text: `+${rest.length}: ` }, ...others] }]
}

export type Elements = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  /** Absent on the terminal, which draws the bar with glyphs. */
  Svg: ElementConstructor<SvgProps> | undefined
}

/** A row with its number at the right edge: a long text is cut, the number never is. */
function numbered({ Box }: Elements, text: RenderElement, number: RenderElement): RenderElement {
  // A spacer and a single Text after it, as in tool-fold's agent card: VS Code wraps several (docs/mods-surfaces.md).
  return (
    <Box flexDirection="row" gap={1} minWidth={0}>
      {text}
      <Box flexGrow={1} />
      <Box flexShrink={0}>{number}</Box>
    </Box>
  )
}

/** The card: title and headline, bar, then the lines. The surface cuts each line, the detail first. */
export function planCard(ui: Elements, plan: Plan, lines: readonly ActiveLine[], inProgress: ReadonlySet<PlanTask>, bodyColumns: number): RenderElement {
  const { Box, Text, Svg } = ui
  const finished = isFinished(plan)
  const color = finished ? 'success' : 'claude'
  // The same colors for the drawings, which take no theme names.
  const hex = finished ? '#3fb950' : '#d97757'
  const counts = `${finished ? '✓ ' : ''}${headline(plan)}`
  const lineOf = ({ kind, spans }: ActiveLine): RenderElement => {
    const words = spans.map(({ text, isDim }) => (isDim === true && text !== '' ? <Text dimColor>{text}</Text> : text))
    if (kind === 'branch') {
      const isDim = spans.every(span => span.isDim === true)
      const text = spans.map(span => span.text).join('')
      // A drawn surface collapses leading spaces: the indentation is a padding there.
      return Svg === undefined
        ? <Text dimColor={isDim} wrap="truncate-end">{text}</Text>
        : <Box paddingLeft={2}><Text dimColor={isDim} wrap="truncate-end">{text.trimStart()}</Text></Box>
    }
    if (kind === 'other') {
      return (
        <Text dimColor wrap="truncate-end">
          {words}
        </Text>
      )
    }
    if (kind === 'next') {
      return (
        <Text dimColor wrap="truncate-end">
          ▷ {words}
        </Text>
      )
    }
    if (Svg === undefined) {
      return (
        <Text wrap="truncate-end">
          <Text color={color}>▶</Text> {words}
        </Text>
      )
    }
    return (
      <Box gap={1} alignItems="center" minWidth={0}>
        <Box flexShrink={0}>
          <Svg source={playSvg(hex, kind === 'active')} alt="in progress" width={MARK_SIZE} height={MARK_SIZE} />
        </Box>
        <Text wrap="truncate-end">{words}</Text>
      </Box>
    )
  }
  const rows = lines.map(line =>
    line.count === undefined ? lineOf(line) : numbered(ui, lineOf(line), <Text dimColor tabular>{line.count}</Text>))
  const total = <Text color={color} tabular>{counts}</Text>

  if (Svg === undefined) {
    const glyphs = segmentGlyphs(plan, inProgress)
    // The gaps of the title row: glyphs, title, spacer, counts.
    const room = Math.max(8, bodyColumns - glyphs.length - counts.length - 3)
    return (
      <Box flexDirection="column">
        {numbered(
          ui,
          <Box gap={1} minWidth={0}>
            <Text color={color}>{glyphs}</Text>
            <Text weight="bold">{truncate(plan.title, room)}</Text>
          </Box>,
          total,
        )}
        {rows}
      </Box>
    )
  }

  // A wider markup than any slot, stretched (preserveAspectRatio none) with no width prop: the line fills the card.
  return (
    <Box flexDirection="column">
      {numbered(ui, <Text weight="bold" wrap="truncate-end">{plan.title}</Text>, total)}
      <Svg
        source={segmentsSvg(plan, 4000, hex, inProgress)}
        alt={`${plan.tasks.filter(isTaskDone).length} of ${plan.tasks.length} tasks done`}
        height={BAR_HEIGHT}
      />
      {rows}
    </Box>
  )
}

/** One card per plan, stacked: apart by a gap where the bar is drawn; a terminal row is too much to spend on one. */
export function planCards(
  ui: Elements,
  blocks: readonly { plan: Plan; lines: readonly ActiveLine[]; inProgress: ReadonlySet<PlanTask> }[],
  bodyColumns: number,
): RenderElement {
  const { Box, Svg } = ui
  const cards = blocks.map(({ plan, lines, inProgress }) => planCard(ui, plan, lines, inProgress, bodyColumns))
  const [only, ...more] = cards
  if (only !== undefined && more.length === 0) return only
  return (
    <Box flexDirection="column" gap={Svg === undefined ? 0 : 1}>
      {cards}
    </Box>
  )
}
