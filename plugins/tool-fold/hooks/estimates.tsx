import type { EngineInterface } from 'claude-code'

import type { WaitSample } from '../types'
import type { PlanState } from './plan'
import { isCut } from './reply'
import { termsOf } from './terms'

// Finished work remembered across sessions ($.store, a local file), newest last. Each kind of work has its own key
// (processes `wait-samples`, subagents `agent-samples`), so their summaries never mix.
export const WAIT_SAMPLES_KEY = 'wait-samples'
export const AGENT_SAMPLES_KEY = 'agent-samples'
const REMEMBERED = 50
// Term overlap (Jaccard) from which a stored summary counts as the same kind of work.
export const SIMILARITY_MIN = 0.5
// Progress held under 100% while the work runs, in percent.
export const MAX_PERCENT = 99
// A run counts as past its estimate only this long after the estimate.
export const OVERDUE_GRACE_MS = 15_000
// A card of work that ended well stays in view, full and green, this long.
export const LINGER_MS = 5000
// A run shorter than this teaches nothing (a command that failed at once).
// Runs shorter than this teach nothing: earlier versions recorded ~5 s agents that only launched background work.
export const MIN_SAMPLE_MS = 20_000

/** Jaccard overlap of two term sets: 0 (nothing shared) to 1 (same terms). */
const overlap = (left: ReadonlySet<string>, right: ReadonlySet<string>): number => {
  const shared = [...left].filter(term => right.has(term)).length
  const total = left.size + right.size - shared
  return total === 0 ? 0 : shared / total
}

/** A summary and, when Haiku gave them, its canonical English keywords. */
type Described = { summary: string; keywords?: readonly string[] | undefined }

/**
 * Overlap of two summaries' terms (accents folded, stemmed, es/en synonyms merged): 0 (nothing shared) to 1 (same terms).
 * When both sides have keywords, the keyword terms are compared too and the higher score wins, so keywords only raise it.
 */
export function similarity(a: string | Described, b: string | Described): number {
  const describe = (item: string | Described): Described => (typeof item === 'string' ? { summary: item } : item)
  const [left, right] = [describe(a), describe(b)]
  const bySummary = overlap(termsOf(left.summary), termsOf(right.summary))
  if (left.keywords === undefined || left.keywords.length === 0 || right.keywords === undefined || right.keywords.length === 0) {
    return bySummary
  }
  return Math.max(bySummary, overlap(termsOf(left.keywords.join(' ')), termsOf(right.keywords.join(' '))))
}

/** Middle of a list of durations: the typical one, robust to an odd outlier. */
export const median = (values: readonly number[]): number | undefined => {
  if (values.length === 0) {
    return undefined
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2)
}

// A stored `steps` list is believed only in this shape; anything else is dropped and the entry kept (M8).
const MAX_STORED_STEPS = 12
const isStepTimes = (value: unknown): value is NonNullable<WaitSample['steps']> =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= MAX_STORED_STEPS &&
  value.every(
    step =>
      typeof step === 'object' &&
      step !== null &&
      typeof step.title === 'string' &&
      Number.isFinite(step.estMs) &&
      Number.isFinite(step.ms) &&
      step.ms >= 0,
  )

// Stored keywords are believed only as a short list of strings; older samples have none.
const MAX_KEYWORDS = 8
const isKeywords = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.length <= MAX_KEYWORDS && value.every(word => typeof word === 'string')

/** The samples under a store key (anything of another shape is dropped; each entry is a clean copy, an invalid `steps` field removed). */
export async function loadSamples($: EngineInterface, key: string): Promise<WaitSample[]> {
  const value = await $.store.get(key).catch(() => undefined)
  return Array.isArray(value)
    ? value
        .filter(
          (item): item is WaitSample =>
            typeof item === 'object' &&
            item !== null &&
            typeof item.summary === 'string' &&
            typeof item.durationMs === 'number' &&
            item.durationMs >= MIN_SAMPLE_MS,
        )
        .map(item => ({
          summary: item.summary,
          durationMs: item.durationMs,
          at: item.at,
          ...(isKeywords(item.keywords) ? { keywords: [...item.keywords] } : {}),
          ...(isStepTimes(item.steps) ? { steps: item.steps.map(step => ({ title: step.title, estMs: step.estMs, ms: step.ms })) } : {}),
        }))
    : []
}

/** Remembers a finished run's summary and duration under `key` (runs under MIN_SAMPLE_MS teach nothing), with its steps when a planned run reached its last one. */
export async function recordSample(
  $: EngineInterface,
  key: string,
  summary: string,
  durationMs: number,
  at: number,
  steps?: WaitSample['steps'],
  keywords?: readonly string[],
): Promise<void> {
  if (durationMs < MIN_SAMPLE_MS) {
    return
  }
  const list = await loadSamples($, key)
  const sample: WaitSample = { summary, durationMs, at, ...(isKeywords(keywords) ? { keywords: [...keywords] } : {}), ...(steps === undefined || !isStepTimes(steps) ? {} : { steps }) }
  await $.store.set(key, [...list, sample].slice(-REMEMBERED)).catch(() => undefined)
}

/** The median duration of the stored summaries similar enough to `summary`; undefined when none is. */
export function similarMedian(samples: readonly WaitSample[], summary: string, keywords?: readonly string[]): number | undefined {
  return median(samples.filter(sample => similarity(sample, { summary, keywords }) >= SIMILARITY_MIN).map(sample => sample.durationMs))
}

// Past runs listed to Haiku with the text: the most similar ones, never fewer words in common than this.
const SIMILAR_SHOWN = 5
const SIMILAR_LISTED_MIN = 0.2
// A re-estimate of one piece of work waits this long after the last ask of it.
export const REESTIMATE_GAP_MS = 30_000
// An answer outside this range is Haiku misreading the question.
const MAX_ESTIMATE_MIN = 24 * 60

/** The (at most five) stored runs most like `summary`, most similar first; empty when none shares terms with it. */
export function similarRuns(samples: readonly WaitSample[], summary: string, keywords?: readonly string[]): WaitSample[] {
  return samples
    .map(sample => ({ sample, score: similarity(sample, { summary, keywords }) }))
    .filter(item => item.score >= SIMILAR_LISTED_MIN)
    .sort((a, b) => b.score - a.score)
    .slice(0, SIMILAR_SHOWN)
    .map(item => item.sample)
}

/** Milliseconds in a reply that is exactly the line `minutes: N` (or `minutos: N`) (`3`, `0.5`, `3,5`); undefined for anything else, prose included. */
export function minutesLine(reply: string): number | undefined {
  const found = /^\s*(?:minutes|minutos):\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(reply)?.[1]
  const minutes = found === undefined ? Number.NaN : Number.parseFloat(found.replace(',', '.'))
  return Number.isFinite(minutes) && minutes > 0 && minutes <= MAX_ESTIMATE_MIN ? Math.round(minutes * 60000) : undefined
}

/** The English keywords of a reply's `keywords: a, b, c` (or `claves:`) line (5–8 asked, at most 8 kept; punctuation stripped; the last one dropped when the reply `isCut`); undefined when the line is absent or has none. */
export function keywordsLine(reply: string, isCut = false): string[] | undefined {
  const line = /^\s*(?:keywords|claves):[ \t]*(.+)$/im.exec(reply)?.[1]
  const listed = (line ?? '').split(',')
  // A reply that used all its tokens may end mid-word: its last keyword is not trusted.
  const words = (isCut ? listed.slice(0, -1) : listed)
    .map(word => word.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(word => /^[\p{L}\p{N}][\p{L}\p{N} -]{1,29}$/u.test(word))
  return words.length === 0 ? undefined : words.slice(0, MAX_KEYWORDS)
}

/** The icon source of an estimate Haiku gave: a stated duration, else similar runs it was shown, else its own guess. */
export const sourceOfAsk = (statedMs: number | undefined, similar: readonly WaitSample[]): 'stated' | 'similar' | 'guess' =>
  statedMs !== undefined ? 'stated' : similar.length > 0 ? 'similar' : 'guess'

/** Why a running item is asked again: progress (50% / 80% of the estimate), periodic (long runs), overdue (past the estimate). */
export type ReaskKind = 'progress' | 'periodic' | 'overdue'

export type MinutesAsk = {
  /** The description, command or brief of the work. */
  text: string
  /** A duration the text states, when it parses one. */
  statedMs?: number
  /** Similar finished runs (top five), or none. */
  similar: readonly WaitSample[]
  /** A re-estimate: how long the work already took, what was said it would take, which variant and, only when it comes from real progress (a task list, the %-estimator; never elapsed / estimate), the percent. */
  again?: { elapsedMs: number; previousMs: number; kind: ReaskKind; percent?: number }
  /** What the work did so far (an agent's task list and recent calls); never a wait's output. Cut to PROGRESS_CHARS. */
  progress?: string
  /** The item's id, for the re-estimate log. */
  id?: string
  /** A first ask also gets canonical English keywords of the work (one `keywords:` line); called with them when the reply has them. */
  onKeywords?: (keywords: string[]) => void
}

// Characters of `<progress>`, apart from the 1500 of `<task>`.
export const PROGRESS_CHARS = 600

/**
 * Fields a re-estimated item carries besides the types' (`types/index.d.ts` is not extended here): the ask counter that
 * drops stale answers, how many of the 50% / 80% re-asks were done, and the percent anchor (`at` is elapsed ms).
 */
export type ReaskFields = { /** The step plan of a long agent (see plan.tsx). */ plan?: PlanState; askSeq?: number; reaskStep?: number; anchor?: Anchor; /** Drawn only: ms to the estimated end, so the card's time left agrees with its bar. */ etaLeftMs?: number; /** Clock time its last call ended (the thinking indicator counts from it). */ lastCallEndedAt?: number; /** The `lastCallEndedAt` whose thinking episode already hinted the plan. */ thinkHintedFor?: number; /** Finished `Write` calls (files created) and test-command runs, for the plan check's activity summary. */ created?: number; testRuns?: number }

/** Where the percent stood (`pct`) when the estimate last changed, `at` ms into the run: it never goes back from there. */
export type Anchor = { at: number; pct: number }

/**
 * The percent a running item shows, 0 to 99: elapsed over the estimate, or, after the estimate changed, a line from the
 * anchor's percent to 99 at the new end, so a longer estimate never lowers it.
 */
export function percentAt(elapsedMs: number, etaMs: number, anchor?: Anchor): number {
  if (anchor === undefined) {
    return Math.min(MAX_PERCENT, Math.max(0, Math.round((Math.max(0, elapsedMs) / etaMs) * 100)))
  }
  const span = etaMs - anchor.at
  const fraction = span <= 0 ? 1 : Math.min(1, Math.max(0, (elapsedMs - anchor.at) / span))
  return Math.min(MAX_PERCENT, Math.max(0, Math.round(anchor.pct + (MAX_PERCENT - anchor.pct) * fraction)))
}

/** The anchor to store when an item's estimate becomes `nextMs` at `elapsedMs`: the percent shown now, or the old anchor if unchanged. */
export function reanchor(prev: { etaMs?: number; anchor?: Anchor }, nextMs: number, elapsedMs: number): Anchor | undefined {
  if (prev.etaMs === undefined || prev.etaMs <= 0 || nextMs === prev.etaMs) {
    return prev.anchor
  }
  return { at: elapsedMs, pct: percentAt(elapsedMs, prev.etaMs, prev.anchor) }
}

// Re-ask schedule: fractions of the current estimate (by elapsed time, never by percent), then every tenth of it within bounds.
const REASK_FRACTIONS = [0.5, 0.8] as const
const PERIODIC_MIN_MS = 5 * 60_000
const PERIODIC_MAX_MS = 20 * 60_000
// A progress or periodic answer within this share of the current total is noise.
const DAMPING_MIN = 0.2

/** Elapsed ms between periodic re-asks: a tenth of the estimate, 5 to 20 minutes. */
export const periodicGapMs = (etaMs: number): number => Math.min(PERIODIC_MAX_MS, Math.max(PERIODIC_MIN_MS, etaMs / 10))

/** How many of the 50% / 80% re-asks an estimate of `etaMs` has already passed at `elapsedMs` (0, 1 or 2). */
export const stepFor = (elapsedMs: number, etaMs: number): number => REASK_FRACTIONS.filter(fraction => elapsedMs >= etaMs * fraction).length

/**
 * Whether a running item is asked again now, and how. Called from the tick, never from a draw. `lastAskAt` is the clock
 * time of its latest ask (the first one counts); `step` how many 50% / 80% re-asks went out. Stated and message
 * estimates are only re-asked once overdue.
 */
export function nextReask(
  item: { elapsedMs: number; etaMs: number; source?: string; lastAskAt: number; step?: number },
  now: number,
): { kind: ReaskKind; step: number } | undefined {
  const step = item.step ?? 0
  // The first overdue ask (the first tick past the grace) is never held by the throttle; later ones are, every 30 s.
  const isOverdue = item.elapsedMs >= item.etaMs + OVERDUE_GRACE_MS
  const isFirstOverdue = isOverdue && item.lastAskAt < now - (item.elapsedMs - item.etaMs - OVERDUE_GRACE_MS)
  if (now - item.lastAskAt < REESTIMATE_GAP_MS && !isFirstOverdue) {
    return undefined
  }
  if (isOverdue) {
    return { kind: 'overdue', step }
  }
  if (item.source === 'stated' || item.source === 'message') {
    return undefined
  }
  const [half, late] = REASK_FRACTIONS
  if (step < 2 && item.elapsedMs >= item.etaMs * late) {
    return { kind: 'progress', step: 2 }
  }
  if (step < 1 && item.elapsedMs >= item.etaMs * half) {
    return { kind: 'progress', step: 1 }
  }
  return now - item.lastAskAt >= periodicGapMs(item.etaMs) ? { kind: 'periodic', step } : undefined
}

/**
 * The estimate to store after a re-ask answered `totalMs` (elapsed + Haiku's remaining) for an item now at `currentMs`:
 * an overdue answer only lengthens; a progress or periodic one counts if it differs 20% or more, blended 50/50 with
 * the current total (it may go down). Undefined when the answer is ignored.
 */
export function settleEstimate(kind: ReaskKind, currentMs: number, totalMs: number, elapsedMs: number): number | undefined {
  if (kind === 'overdue') {
    return totalMs > currentMs ? totalMs : undefined
  }
  if (Math.abs(totalMs - currentMs) / currentMs < DAMPING_MIN) {
    return undefined
  }
  const blended = Math.round((currentMs + totalMs) / 2)
  return blended > elapsedMs ? blended : undefined
}

// The latest re-estimates (item, variant, old, Haiku's remaining, proposed total, elapsed), newest last, for `/agents-debug`.
export const reestimateLog: string[] = []
const LOG_KEPT = 10
export const logReestimate = (line: string): void => {
  reestimateLog.push(line)
  reestimateLog.splice(0, Math.max(0, reestimateLog.length - LOG_KEPT))
}

// Closes every re-ask prompt, after the data.
const TRAILER = '\n\nReply only with the line minutes: N (remaining minutes, a whole number), the marker exactly as written.'

const fmtMin = (ms: number): string => `${Math.round((ms / 60000) * 10) / 10} min`

const HEAD_OVERDUE = (previous: string, elapsed: string): string =>
  `A background task of a coding agent has already passed its previous estimate (${previous}) and has been running ${elapsed}. ` +
  'The previous estimate was too low: do not repeat it. Estimate how many minutes REMAIN from now on, not counting the time already elapsed. ' +
  'Use <similar_tasks>. Reply only with this line, the marker exactly as written:\nminutes: N\n' +
  '<example>With 12 min elapsed and a previous estimate of 8 min, the reply is:\nminutes: 5</example>'

// A black box (a background shell, or an agent with no real percent): no percent, only the clock and the references.
const HEAD_BLIND = (elapsed: string): string =>
  `A background task (no progress information) has been running ${elapsed}. ` +
  'Estimate how many minutes REMAIN until it finishes, not counting the time already elapsed. ' +
  'Your best reference is <similar_tasks> and, if present, <stated_duration> and <progress>; with no <similar_tasks>, start from the previous estimate. Reply only with this line, the marker exactly as written:\nminutes: N\n' +
  '<example>With 6 min elapsed, the reply is:\nminutes: 7</example>'

const HEAD_PROGRESS = (elapsed: string, percent: number): string =>
  `A background task of a coding agent has been running ${elapsed} and is at ${percent}%. ` +
  'Estimate how many minutes REMAIN until it finishes, not counting the time already elapsed. ' +
  'If the percent is above 0, REMAINING ≈ elapsed × (100 − percent) / percent; correct it with <similar_tasks> and <progress> (recent tasks and calls). With 0%, use <similar_tasks>. ' +
  'The previous estimate is only a hint. Reply only with this line, the marker exactly as written:\nminutes: N\n' +
  '<example>With 6 min elapsed and 40%, the reply is:\nminutes: 9</example>'

/**
 * Asks Haiku (one call) for the minutes a piece of work takes: it sees the text and the similar past runs together.
 * Reads `minutes: N` strictly. A first ask answers the total; a re-ask (`again`) answers the minutes that REMAIN, in the
 * progress / periodic or the overdue wording, and the total returned is elapsed + remaining (capped). Undefined when it does not answer well.
 */
export async function askMinutes($: EngineInterface, ask: MinutesAsk): Promise<number | undefined> {
  const runs = ask.similar.length === 0 ? 'none' : `\n${ask.similar.map((run, index) => `${index + 1}. ${run.summary} — ${fmtMin(run.durationMs)}`).join('\n')}`
  const { again } = ask
  const data =
    `<task>${ask.text.slice(0, 1500)}</task>\n` +
    (ask.statedMs === undefined ? '' : `<stated_duration>${fmtMin(ask.statedMs)}</stated_duration>\n`) +
    `<similar_tasks>${runs}</similar_tasks>\n` +
    (again === undefined ? '' : `<elapsed>${fmtMin(again.elapsedMs)}</elapsed>\n`) +
    (again?.kind === 'overdue' || again?.percent === undefined ? '' : `<percent>${again.percent}%</percent>\n`) +
    (ask.progress === undefined || ask.progress === '' ? '' : `<progress>${ask.progress.slice(0, PROGRESS_CHARS)}</progress>\n`)
  let prompt: string
  if (again === undefined) {
    const intro = `${data}\nA background task of a coding agent runs what is above. Estimate how many minutes it will take in total.`
    prompt =
      ask.onKeywords === undefined
        ? `${intro} Reply only with this line, the marker exactly as written:\nminutes: N\n<example>minutes: 4</example>`
        : `${intro} Reply only with two lines, the markers exactly as written:\nminutes: N\nkeywords: 5 to 8 keywords in English (lowercase, comma-separated) that name the kind of work\n<example>minutes: 4\nkeywords: rewrite, test, refactor, review, typescript</example>`
  } else if (again.kind === 'overdue') {
    prompt = `${HEAD_OVERDUE(fmtMin(again.previousMs), fmtMin(again.elapsedMs))}\n\n${data}<previous_estimate>${fmtMin(again.previousMs)}</previous_estimate>${TRAILER}`
  } else {
    const head = again.percent === undefined ? HEAD_BLIND(fmtMin(again.elapsedMs)) : HEAD_PROGRESS(fmtMin(again.elapsedMs), again.percent)
    prompt = `${head}\n\n${data}<previous_estimate>${fmtMin(again.previousMs)}</previous_estimate>${TRAILER}`
  }
  const maxTokens = again === undefined && ask.onKeywords !== undefined ? 60 : 20
  const reply = await $.model.complete({ model: 'haiku', prompt, maxTokens, timeoutMs: 15000 })
  // Only the first line counts: Haiku often keeps writing after `minutes: N` (and hits maxTokens), which once dropped
  // every re-ask and froze cards at 99%. A complete first line is a complete answer.
  const firstLine = (reply.isAnswered ? reply.text : '').trim().split('\n')[0] ?? ''
  const ms = reply.isAnswered ? minutesLine(firstLine) : undefined
  if (again === undefined) {
    const keywords = ms === undefined || !reply.isAnswered || ask.onKeywords === undefined ? undefined : keywordsLine(reply.text, isCut(reply, maxTokens))
    if (keywords !== undefined) {
      ask.onKeywords?.(keywords)
    }
    return ms
  }
  if (ms === undefined) {
    // A failed re-ask is logged too, so a card stuck at 99% shows why in `/agents-debug`.
    logReestimate(`${ask.id ?? '?'} ${again.kind} failed: ${reply.isAnswered ? `reply ${JSON.stringify(reply.text.slice(0, 60))}` : 'no answer'} elapsed=${fmtMin(again.elapsedMs)}`)
    return undefined
  }
  const total = Math.min(again.elapsedMs + ms, MAX_ESTIMATE_MIN * 60000)
  logReestimate(`${ask.id ?? '?'} ${again.kind} old=${fmtMin(again.previousMs)} haiku-remaining=${fmtMin(ms)} total=${fmtMin(total)} elapsed=${fmtMin(again.elapsedMs)}`)
  return total
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`
const SLEEP = new RegExp(String.raw`\bsleep\s+${NUM}\s*([smhd])?(?![\p{L}\d])`, 'giu')
const STATED = new RegExp(
  String.raw`(?<![\p{L}\d.,])${NUM}(?:\s*(?:[–—-]|\s(?:a|to)\s)\s*${NUM})?\s*(horas?|hours?|hrs?|h|minutos?|minutes?|mins?|segundos?|seconds?|secs?|s)(?![\p{L}\d])`,
  'iu',
)
const UNIT_MS = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000 } as const
const toNumber = (text: string): number => Number.parseFloat(text.replace(',', '.'))

/**
 * A duration written in a command or description, in ms: `sleep 290` (also `sleep 5m`; several add up),
 * `espera 180 segundos`, `Wait 5 minutes`, `unas 2–3 horas` (a range is its midpoint); undefined when none.
 */
export function statedDuration(text: string): number | undefined {
  let slept = 0
  for (const match of text.matchAll(SLEEP)) {
    slept += toNumber(match[1] ?? '0') * UNIT_MS[(match[2]?.toLowerCase() ?? 's') as keyof typeof UNIT_MS]
  }
  if (slept > 0) {
    return Math.round(slept)
  }
  const found = STATED.exec(text)
  if (found === null) {
    return undefined
  }
  const low = toNumber(found[1] ?? '0')
  const value = found[2] === undefined ? low : (low + toNumber(found[2])) / 2
  const unit = (found[3] ?? 's').toLowerCase()
  const ms = Math.round(value * (unit.startsWith('h') ? UNIT_MS.h : unit.startsWith('m') ? UNIT_MS.m : UNIT_MS.s))
  return ms > 0 ? ms : undefined
}
