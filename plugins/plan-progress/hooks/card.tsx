// Draws the card: how far the plan is, the tasks in progress and the ones left open. Pure: everything arrives as a parameter.
import type { BoxProps, ElementConstructor, RenderElement, SvgProps, TextProps } from 'claude-code'

import type { Plan, PlanTask } from '../types'
import type { ActiveTask } from './active'
import { shortTitle, splitActive, taskId } from './active'
import { isFinished, isTaskDone } from './plan'

/** Over this many tasks the bar is one, filled to the percent: a segment each would be too thin to read. */
const MAX_SEGMENTS = 20
/** Space between two segments, in units of the SVG's width. */
const SEGMENT_GAP = 24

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
export function segmentsSvg(plan: Plan, width: number, color: string): string {
  const count = plan.tasks.length
  if (count > MAX_SEGMENTS) return progressSvg(percentOf(plan), 100, width, color)
  const length = (width - SEGMENT_GAP * (count - 1)) / count
  const rects = plan.tasks.map((task, index) => {
    const { track, done } = piece(((length + SEGMENT_GAP) * index).toFixed(2), length.toFixed(2), length * share(task), color)
    return track + done
  })
  return svgLine(width, rects.join(''))
}

/** One glyph per task for the terminal: done, started or not started. */
export function segmentGlyphs(plan: Plan): string {
  if (plan.tasks.length > MAX_SEGMENTS) return glyphBar(percentOf(plan), 100, 10)
  return plan.tasks.map(task => (isTaskDone(task) ? '▰' : task.done > 0 ? '◐' : '▱')).join('')
}

/** Tasks done of all tasks, and the percent. */
export function headline(plan: Plan): string {
  return `${plan.tasks.filter(isTaskDone).length}/${plan.tasks.length} tasks · ${percentOf(plan)}%`
}

/** A `▶` line: the name, and the detail drawn dimmed after it. */
export type ActiveLine = { name: string; detail: string }

/** One line per task in progress, at most four; with more, the fourth names those without a line of their own. */
export function activeLines(active: readonly ActiveTask[], phraseFor: (entry: ActiveTask) => string | undefined): ActiveLine[] {
  const { own, rest } = splitActive(active)
  const lines = own.map(entry => {
    const { task } = entry
    const count = task.solo === true ? '' : ` ${task.done}/${task.total}`
    const phrase = phraseFor(entry)
    return { name: `▶ ${shortTitle(task.title)}`, detail: `${count}${phrase === undefined ? '' : ` › ${phrase}`}` }
  })
  if (rest.length === 0) return lines
  return [...lines, { name: `▶ +${rest.length}: ${rest.map(entry => shortTitle(entry.task.title)).join(' · ')}`, detail: '' }]
}

/** The `◌` line counting and naming the tasks started that nobody is working on, or undefined when there are none. */
export function openLine(tasks: readonly PlanTask[]): string | undefined {
  if (tasks.length === 0) return undefined
  const named = tasks.map(task => `${taskId(task.title) ?? truncate(task.title, 24)} ${task.done}/${task.total}`)
  return `◌ ${tasks.length} left open: ${named.join(' · ')}`
}

export type Elements = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  /** Absent on the terminal, which draws the bar with glyphs. */
  Svg: ElementConstructor<SvgProps> | undefined
}

/** The card: title and headline, bar, `▶` lines, `◌` line. The surface cuts each line, the detail first. */
export function planCard(ui: Elements, plan: Plan, lines: readonly ActiveLine[], left: string | undefined, bodyColumns: number): RenderElement {
  const { Box, Text, Svg } = ui
  const finished = isFinished(plan)
  const color = finished ? 'success' : 'claude'
  const counts = `${finished ? '✓ ' : ''}${headline(plan)}`
  const rows = lines.map(({ name, detail }) => (
    <Text wrap="truncate-end">
      {name}
      {detail === '' ? undefined : <Text dimColor>{detail}</Text>}
    </Text>
  ))
  if (left !== undefined) {
    rows.push(
      <Text dimColor wrap="truncate-end">
        {left}
      </Text>,
    )
  }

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
        alt={`${plan.tasks.filter(isTaskDone).length} of ${plan.tasks.length} tasks done`}
        height={2}
      />
      {rows}
    </Box>
  )
}
