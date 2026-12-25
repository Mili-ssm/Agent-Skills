// Draws the card: how far the plan is, the tasks in progress and the ones left open. Pure: everything arrives as a parameter.
import type { BoxProps, ElementConstructor, RenderElement, SvgProps, TextProps } from 'claude-code'

import type { Plan, PlanTask } from '../types'
import type { ActiveTask } from './active'
import { shortTitle, taskId } from './active'
import { isFinished, isTaskDone } from './plan'

/** Over this many tasks the bar is one, of steps: a segment each would be too thin to read. */
const MAX_SEGMENTS = 20
/** Space between two segments, in units of the SVG's width. */
const SEGMENT_GAP = 24
const MAX_ACTIVE = 3
const MAX_OPEN = 4
/** Below this many body columns the headline drops the step count. */
const NARROW_COLUMNS = 70

/** `▰▰▰▰▰▱▱▱▱▱` for done/total over `width` cells: the compact glyph bar. */
export function glyphBar(done: number, total: number, width: number): string {
  const filled = total === 0 ? 0 : Math.round((done / total) * width)
  return '▰'.repeat(filled) + '▱'.repeat(width - filled)
}

/** Cuts a text to `max` characters, ending it with an ellipsis. */
function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

/** The track of a bar piece, faded, and its 2px fill when there is progress. */
function piece(x: string, width: string, fill: number, color: string): { track: string; done: string } {
  return {
    track: `<rect class="track" x="${x}" y="0.5" width="${width}" height="1" fill="${color}" fill-opacity="0.45"/>`,
    done: fill > 0 ? `<rect class="done" x="${x}" y="0" width="${fill.toFixed(2)}" height="2" rx="1" fill="${color}"/>` : '',
  }
}

function svgLine(width: number, rects: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="2" viewBox="0 0 ${width} 2" preserveAspectRatio="none">${rects}</svg>`
}

/** The progress line as SVG, 2px high: a 1px track in the same color, faded, centred under a 2px fill for done/total, left to right. */
export function progressSvg(done: number, total: number, width: number, color: string): string {
  const { track, done: filled } = piece('0', String(width), total === 0 ? 0 : (width * done) / total, color)
  return svgLine(width, track + filled)
}

/** The progress line cut into one segment per task, as wide as its steps (equal in a task list), each filled by its own progress. */
export function segmentsSvg(plan: Plan, width: number, color: string): string {
  if (plan.tasks.length > MAX_SEGMENTS) return progressSvg(plan.done, plan.total, width, color)
  const weights = plan.tasks.map(task => (plan.unit === 'tasks' ? 1 : task.total))
  const sum = weights.reduce((total, weight) => total + weight, 0)
  const room = width - SEGMENT_GAP * (plan.tasks.length - 1)
  let before = 0
  const rects = plan.tasks.map((task, index) => {
    const start = (room * before) / sum + SEGMENT_GAP * index
    before += weights[index] ?? 0
    const length = (room * before) / sum + SEGMENT_GAP * index - start
    const { track, done } = piece(start.toFixed(2), length.toFixed(2), (length * task.done) / task.total, color)
    return track + done
  })
  return svgLine(width, rects.join(''))
}

/** One glyph per task for the terminal: done, started or not started. */
export function segmentGlyphs(plan: Plan): string {
  if (plan.tasks.length > MAX_SEGMENTS) return glyphBar(plan.done, plan.total, 10)
  return plan.tasks.map(task => (isTaskDone(task) ? '▰' : task.done > 0 ? '◐' : '▱')).join('')
}

/** Tasks done, steps done and percent of steps; a task list, and a narrow card, show no step count. */
export function headline(plan: Plan, isNarrow: boolean): string {
  const tasks = `${plan.tasks.filter(isTaskDone).length}/${plan.tasks.length} tasks`
  const steps = plan.unit === 'steps' && !isNarrow ? ` · ${plan.done}/${plan.total} steps` : ''
  return `${tasks}${steps} · ${Math.round((plan.done / plan.total) * 100)}%`
}

/** How many tasks in progress get no line of their own. */
function hiddenSuffix(count: number): string {
  return count > MAX_ACTIVE ? ` +${count - MAX_ACTIVE}` : ''
}

/** One `▶` line per task in progress, at most three; the third counts the rest. */
export function activeLines(active: ActiveTask[]): string[] {
  return active.slice(0, MAX_ACTIVE).map(({ task, step }, index) => {
    const count = task.solo === true ? '' : ` ${task.done}/${task.total}`
    const suffix = index === MAX_ACTIVE - 1 ? hiddenSuffix(active.length) : ''
    return `▶ ${shortTitle(task.title)}${count}${step === undefined ? '' : ` › ${step}`}${suffix}`
  })
}

/** The `◌` line naming the tasks started that nobody is working on, or undefined when there are none. */
export function openLine(tasks: PlanTask[]): string | undefined {
  if (tasks.length === 0) return undefined
  const named = tasks.slice(0, MAX_OPEN).map(task => `${taskId(task.title) ?? truncate(task.title, 24)} ${task.done}/${task.total}`)
  const hidden = tasks.length > MAX_OPEN ? ` +${tasks.length - MAX_OPEN}` : ''
  return `◌ left open: ${named.join(' · ')}${hidden}`
}

export type Elements = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  /** Absent on the terminal, which draws the bar with glyphs. */
  Svg: ElementConstructor<SvgProps> | undefined
}

/** The card: title and headline, bar, `▶` lines, `◌` line. */
export function planCard(ui: Elements, plan: Plan, active: ActiveTask[], open: PlanTask[], bodyColumns: number): RenderElement {
  const { Box, Text, Svg } = ui
  const finished = isFinished(plan)
  const color = finished ? 'success' : 'claude'
  const counts = `${finished ? '✓ ' : ''}${headline(plan, bodyColumns < NARROW_COLUMNS)}`
  const lines = activeLines(active)
  const left = openLine(open)
  // The terminal cuts each line itself, the step before the `+N`; other surfaces wrap with an ellipsis.
  const fitted = Svg !== undefined ? lines : lines.map((line, index) => {
    const suffix = index === MAX_ACTIVE - 1 ? hiddenSuffix(active.length) : ''
    return truncate(line.slice(0, line.length - suffix.length), bodyColumns - suffix.length) + suffix
  })
  const rows = [...fitted, ...(left === undefined ? [] : [Svg === undefined ? truncate(left, bodyColumns) : left])].map(line => (
    <Text dimColor wrap="truncate-end">
      {line}
    </Text>
  ))

  if (Svg === undefined) {
    const glyphs = segmentGlyphs(plan)
    // The two gaps of the title row.
    const room = Math.max(8, bodyColumns - glyphs.length - counts.length - 2)
    return (
      <Box flexDirection="column">
        <Box gap={1}>
          <Text color={color}>{glyphs}</Text>
          <Text weight="bold">{truncate(plan.title, room)}</Text>
          <Text color={color}>{counts}</Text>
        </Box>
        {rows}
      </Box>
    )
  }

  // A wider markup than any slot, stretched (preserveAspectRatio none) with no width prop: the line fills the card.
  return (
    <Box flexDirection="column">
      <Box gap={1}>
        <Text weight="bold" wrap="truncate-end">
          {plan.title}
        </Text>
        <Text color={color}>{counts}</Text>
      </Box>
      <Svg
        source={segmentsSvg(plan, 4000, finished ? '#3fb950' : '#d97757')}
        alt={`${plan.done} of ${plan.total} ${plan.unit} done`}
        height={2}
      />
      {rows}
    </Box>
  )
}
