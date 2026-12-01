import type { EngineInterface } from 'claude-code'
import type { AgentRun, WaitSample } from '../types'
import { formatDuration, thinkingSince, agentSummary, realPercent, progressText, activityCounts, activitySummary, callLines, recentCalls, saidText, countsLine, estimateOf } from './format'
import { patch, readRuns } from './runs'
import { AGENT_SAMPLES_KEY, nextReask, reanchor, settleEstimate, stepFor, askMinutes, loadSamples, similarMedian, similarRuns, sourceOfAsk, statedDuration, MAX_PERCENT, logReestimate } from './estimates'
import type { ReaskFields } from './estimates'
import { callPointsAhead, PLAN_ENABLED, REPLAN_ENABLED, REPLAN_MIN_GAP_MS, applyDone, applyReplan, askDone, askReplan, growOverdue, isGrounded, logPlanCheck, newPlan, nextPlanCheck, planEndAt, shouldPlan, shouldReplan } from './plan'
import type { PlanState } from './plan'
import { planStepsFor } from './sibling-plans'

// Asks Haiku how far an agent with no task list is, from its mission and what it did so far.
// How Haiku estimates an agent's progress: the fixed rules as the system prompt, the agent's data as
// the message. No phase scale: agents differ too much (a watcher has no phases); the rules cover the
// readings that mislead, and an open-ended mission gets no number at all.
const ESTIMATE_SYSTEM = [
  'Estimas cuánto lleva hecho un agente de programación de su misión, a partir de lo que ya hizo.',
  'Reglas:',
  '- La misión dice qué cuenta como terminado; juzga cuánto de eso muestran ya sus acciones.',
  '- Una espera larga o repetida (compilar, medir, sondear un log) no es avance por sí misma.',
  '- Si la misma acción falla varias veces, está atascado: no subas.',
  '- Mantente cerca de tu estimación anterior salvo un avance claro.',
  '- Si la misión no tiene un final medible (vigilar un proceso o un PR, esperar un evento), responde ?.',
  'Responde solo con un número entero entre 0 y 99, o con ?, sin texto.',
  '<example>35</example>',
].join('\n')

// How far one estimate may fall below the last: a new reading, not a jump back.
const MAX_DROP = 10

// An estimate follows each call of an agent, at most this often per agent; one asked sooner waits.
const ESTIMATE_GAP_MS = 30_000

/**
 * Gives a new agent its estimate: the best deterministic value at once (a stated duration, else the median of similar
 * past agents), then Haiku's minutes, from the text and the similar runs together. Never throws.
 */
export async function lookUpSimilar($: EngineInterface, id: string, type: string, description: string, brief?: string): Promise<void> {
  try {
    const summary = agentSummary(type, description)
    // A duration the description or brief states.
    const stated = statedDuration(description) ?? (brief === undefined ? undefined : statedDuration(brief))
    const samples = await loadSamples($, AGENT_SAMPLES_KEY)
    const found = stated ?? similarMedian(samples, summary)
    const similar = similarRuns(samples, summary)
    const now = await $.clock.now()
    await patch($, id, run => ({
      ...run,
      ...(found === undefined ? {} : { etaMs: found, etaSource: stated === undefined ? ('similar' as const) : ('stated' as const) }),
      ...(brief === undefined ? {} : { etaAskedAt: now, askSeq: 1, reaskStep: 0 }),
    }))
    // After the card is up; the spawn does not wait for Haiku. A workflow's agents pass no brief: no call.
    if (brief !== undefined) {
      void askMinutes($, { text: `${summary}\n${brief}`, ...(stated === undefined ? {} : { statedMs: stated }), similar, onKeywords: keywords => void patch($, id, run => ({ ...run, keywords })) })
        // A re-estimate asked since (askSeq moved on) is newer than this answer: drop it.
        .then(async etaMs => {
          const at = await $.clock.now()
          if (etaMs === undefined) {
            return undefined
          }
          let askSeq: number | undefined
          await patch($, id, run => {
            askSeq = run.askSeq
            return run.askSeq === 1 ? withEta(run, etaMs, sourceOfAsk(stated, similar), at) : run
          })
          // A long first answer gets a step plan.
          return shouldPlan(askSeq, etaMs) ? startPlan($, id, etaMs, `${summary}\n${brief}`, similar) : undefined
        })
        .catch(error => $.ui.log(`tool-fold: agent estimate: ${String(error)}`, { to: 'debug' }))
    }
  } catch (error) {
    $.ui.log(`tool-fold: agent memory: ${String(error)}`, { to: 'debug' })
  }
}

/** The run with a new estimate: its anchor keeps the percent from going back (elapsed ms are measured from the spawn). */
function withEta(run: AgentRun & ReaskFields, etaMs: number, etaSource: AgentRun['etaSource'], now: number): AgentRun & ReaskFields {
  const anchor = reanchor(run, etaMs, now - run.startedAt)
  return { ...run, etaMs, ...(etaSource === undefined ? {} : { etaSource }), ...(anchor === undefined ? {} : { anchor }) }
}

// Agents with a re-estimate in flight.
const reasking = new Set<string>()

/**
 * Each clock tick: a running agent is asked for its remaining minutes at 50% and 80% of its estimate, periodically after
 * that, and when overdue (see `nextReask`); the schedule lives on the run, written here and never from a draw.
 * Fire and forget.
 */
export async function reestimateAgents($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  for (const run of (await readRuns($)) as (AgentRun & ReaskFields)[]) {
    const previousMs = run.etaMs
    // A run never asked (a workflow agent with no brief, or one from before this field existed) counts from its start.
    const asked = run.etaAskedAt ?? run.startedAt
    const elapsedMs = now - run.startedAt
    // A run with a step plan has its own schedule (plan.tsx); this one skips it.
    if (PLAN_ENABLED && run.plan !== undefined) {
      if (run.status === 'running' && !reasking.has(run.id)) {
        // Thinking after a run of calls usually means a phase ended: hint once per episode (here, never in a draw).
        const since = thinkingSince(run, now)
        if (since !== undefined && run.thinkHintedFor !== since) {
          await patch($, run.id, item => (item.plan === undefined ? item : { ...item, thinkHintedFor: since, plan: { ...item.plan, hintAt: now } }))
          await checkPlan($, { ...run, thinkHintedFor: since, plan: { ...run.plan, hintAt: now } }, now)
          continue
        }
        await checkPlan($, run, now)
      }
      continue
    }
    if (run.status !== 'running' || previousMs === undefined || reasking.has(run.id)) {
      continue
    }
    const due = nextReask({ elapsedMs, etaMs: previousMs, ...(run.etaSource === undefined ? {} : { source: run.etaSource }), lastAskAt: asked, ...(run.reaskStep === undefined ? {} : { step: run.reaskStep }) }, now)
    if (due === undefined) {
      continue
    }
    reasking.add(run.id)
    const seq = (run.askSeq ?? 1) + 1
    await patch($, run.id, item => ({ ...item, etaAskedAt: now, askSeq: seq, reaskStep: due.step }))
    const summary = agentSummary(run.type, run.description)
    void loadSamples($, AGENT_SAMPLES_KEY)
      .then(samples =>
        askMinutes($, {
          text: `${summary}${run.mission === undefined ? '' : `\n${run.mission.replace(/\s+/g, ' ').trim()}`}`,
          similar: similarRuns(samples, summary, run.keywords),
          again: { elapsedMs, previousMs, kind: due.kind, ...(realPercent(run) === undefined ? {} : { percent: realPercent(run) }) },
          ...(due.kind === 'overdue' ? {} : { progress: progressText(run, now) }),
          id: run.id,
        }),
      )
      .then(total =>
        total === undefined
          ? undefined
          : patch($, run.id, item => {
              const current = item.etaMs
              const isStale = item.askSeq !== seq || current === undefined
              // Stated and message estimates only move when overdue.
              const isFixed = due.kind !== 'overdue' && (item.etaSource === 'stated' || item.etaSource === 'message')
              const etaMs = isStale || isFixed ? undefined : settleEstimate(due.kind, current, total, elapsedMs)
              return etaMs === undefined
                ? item
                : { ...withEta(item, etaMs, item.etaSource ?? 'guess', now), reaskStep: stepFor(elapsedMs, etaMs) }
            }),
      )
      .catch(error => $.ui.log(`tool-fold: agent re-estimate: ${String(error)}`, { to: 'debug' }))
      .finally(() => reasking.delete(run.id))
  }
}

// Runs whose replan call is in flight: at most one each, so a slow answer is never overlapped by a second ask.
const replanning = new Set<string>()
// Runs whose step advanced while their replan was in flight: that answer no longer fits the step (dropped by `done`), so one more replan follows.
const replanAgain = new Set<string>()

/**
 * One tick of a run with a step plan: when `nextPlanCheck` says so (overdue with backoff, an event hint, or the 5 min
 * ceiling), asks Haiku only whether the current step is done. A grounded `sí` with calls added since the last check
 * (G1) advances exactly one step; an overdue check that did not advance grows the step in code, whatever the answer
 * (also when the call failed or timed out, M1). An advance may then replan the pending steps (`replanPending`). Fire and forget.
 */
async function checkPlan($: EngineInterface, run: AgentRun & ReaskFields, now: number): Promise<void> {
  const { plan } = run
  const elapsedMs = now - run.startedAt
  const due = plan === undefined ? undefined : nextPlanCheck(plan, elapsedMs, now)
  if (plan === undefined || due === undefined) {
    return
  }
  reasking.add(run.id)
  const seq = plan.seq + 1
  const calls = activityCounts(run).calls ?? 0
  const historyGrew = calls > (plan.callsAtCheck ?? 0)
  await patch($, run.id, item => (item.plan === undefined ? item : { ...item, plan: { ...item.plan, askedAt: now, seq, callsAtCheck: calls } }))
  const mission = `${agentSummary(run.type, run.description)}${run.mission === undefined ? '' : `\n${run.mission.replace(/\s+/g, ' ').trim()}`}`
  const since = thinkingSince(run, now)
  const callsText = recentCalls(run, now)
  const said = saidText(run)
  const saidCount = run.said?.length ?? 0
  // What the applied check produced (A3): the replan starts from this plan, not from the pre-check `plan` above.
  const outcome: { plan?: PlanState; advanced: boolean; previousAdvanceAt?: number; at: number; isApplied: boolean } = { advanced: false, at: now, isApplied: false }
  const apply = async (verdict: { done?: boolean; evidence?: string } | undefined): Promise<void> => {
    const at = await $.clock.now()
    outcome.isApplied = true
    await patch($, run.id, item => {
      const current = item.plan
      if (current === undefined || current.seq !== seq || item.status !== 'running') {
        return item
      }
      const elapsedAt = at - item.startedAt
      // M3: a `sí` whose evidence is `ninguna` or shares no word with the calls is the agent's announced plan, not work done.
      const isProven = verdict?.done === true && isGrounded(verdict.evidence, callsText)
      const done = isProven ? applyDone(current, elapsedAt, at, historyGrew) : undefined
      let next: PlanState | undefined
      let result: 'advanced' | 'kept' | 'grown' = 'kept'
      let extra = ''
      if (done !== undefined) {
        next = { ...done, countsAtStep: activityCounts(item) }
        result = 'advanced'
        const finished = current.steps[current.done]
        extra = ` dwell="${finished?.title ?? ''}" real=${formatDuration(elapsedAt - current.stepAt)} planned=${formatDuration(current.stepEstMs)}`
        outcome.previousAdvanceAt = current.advancedAt
      } else {
        if (verdict?.done === true) {
          extra = ` plan step ${current.done + 1} kept: ${!historyGrew ? 'no new calls' : 'evidence not in the calls'}`
        }
        // Time is the code's: an overdue step that was not found done grows, whatever Haiku answered (or failed to).
        if (due.kind === 'overdue') {
          next = growOverdue(current, elapsedAt)
          result = 'grown'
        }
      }
      logPlanCheck(run.id, due.kind, verdict, result, next ?? current, saidCount, extra)
      outcome.plan = next
      outcome.advanced = result === 'advanced'
      outcome.at = at
      return next === undefined ? item : { ...item, plan: next, etaMs: Math.round(planEndAt(next)) }
    })
  }
  void askDone($, {
    mission,
    plan,
    elapsedMs,
    activity: activitySummary(run, plan),
    calls: callsText,
    ...(said === '' ? {} : { said }),
    ...(since === undefined ? {} : { thinking: `pensando desde hace ${formatDuration(now - since)} (sin herramientas)` }),
    id: run.id,
  })
    .then(apply)
    .catch(async error => {
      $.ui.log(`tool-fold: plan check: ${String(error)}`, { to: 'debug' })
      // M1: a thrown or timed-out call on an overdue step still grows it; a failure of `apply` itself is not retried.
      if (due.kind === 'overdue' && !outcome.isApplied) {
        await apply(undefined).catch(() => undefined)
      }
    })
    .finally(() => {
      reasking.delete(run.id)
      const { plan: applied, advanced } = outcome
      if (!REPLAN_ENABLED || !advanced || applied === undefined || !shouldReplan(applied, advanced)) {
        return
      }
      // M7: an advance right after another skips the replan (fast steps would replan every minute), unless one is in flight:
      // that answer is dropped by `done`, so the retry (`replanAgain`) must still be queued.
      const isTooSoon = outcome.previousAdvanceAt !== undefined && outcome.at - outcome.previousAdvanceAt < REPLAN_MIN_GAP_MS
      if (isTooSoon && !replanning.has(run.id)) {
        logReestimate(`${run.id} plan replan skipped: previous advance ${formatDuration(outcome.at - (outcome.previousAdvanceAt ?? 0))} ago`)
        return
      }
      void replanPending($, run.id, mission, applied)
    })
}

/**
 * Rewrites the pending steps of a run after an applied check (own Haiku call, at most one in flight per run). The answer
 * applies only if no later check moved the plan since (`seq`) and the step is still the one asked about (A3); the elapsed
 * time for the anchor is read when it arrives (A5), since the call can take 15 s.
 */
async function replanPending($: EngineInterface, id: string, mission: string, asked: PlanState): Promise<void> {
  if (replanning.has(id)) {
    replanAgain.add(id)
    return
  }
  replanning.add(id)
  try {
    const stamped: { run?: AgentRun & ReaskFields } = {}
    await patch($, id, item => {
      const current = item.plan
      if (current === undefined || current.seq !== asked.seq || item.status !== 'running') {
        return item
      }
      stamped.run = item
      return item
    })
    if (stamped.run === undefined) {
      return
    }
    const startedAt = stamped.run.startedAt
    const steps = await askReplan($, { mission, plan: asked, elapsedMs: (await $.clock.now()) - startedAt, history: callLines(stamped.run, 40), id })
    if (steps === undefined) {
      return
    }
    const nowMs = await $.clock.now()
    await patch($, id, item => {
      const current = item.plan
      if (current === undefined || item.status !== 'running' || current.seq !== asked.seq || current.done !== asked.done) {
        return item
      }
      const next = applyReplan(current, steps, nowMs - item.startedAt)
      return next === current ? item : { ...item, plan: next, etaMs: Math.round(planEndAt(next)) }
    })
  } catch (error) {
    $.ui.log(`tool-fold: plan replan: ${String(error)}`, { to: 'debug' })
  } finally {
    replanning.delete(id)
    // In `finally`: the early returns above (stale or unreadable answer) must not leave a pending retry behind.
    if (replanAgain.delete(id)) {
      const run = ((await readRuns($)) as (AgentRun & ReaskFields)[]).find(item => item.id === id)
      if (REPLAN_ENABLED && run?.status === 'running' && run.plan !== undefined && shouldReplan(run.plan, true)) {
        const fresh = `${agentSummary(run.type, run.description)}${run.mission === undefined ? '' : `\n${run.mission.replace(/\s+/g, ' ').trim()}`}`
        await replanPending($, id, fresh, run.plan)
      }
    }
  }
}

/** Builds the step plan of a long agent (one Haiku call); silent fallback to the plain estimate when the reply is not a valid plan. */
async function startPlan($: EngineInterface, id: string, etaMs: number, text: string, similar: readonly WaitSample[]): Promise<void> {
  const parsed = await planStepsFor($, id, etaMs, text, similar)
  if (parsed === undefined) {
    return
  }
  const now = await $.clock.now()
  await patch($, id, item => {
    // Only a still-running run on its first estimate, with no task list of its own.
    if (item.status !== 'running' || item.todo !== undefined || item.plan !== undefined || item.askSeq !== 1 || item.etaMs === undefined) {
      return item
    }
    const plan = newPlan(parsed, item.etaMs, estimateOf(item, now) ?? 0, now)
    return { ...item, plan, etaMs: Math.round(planEndAt(plan)) }
  })
}

/** A call's words point at a later plan step: mark it, so the next tick may ask Haiku whether the step is done (1 min apart at most). */
export async function hintPlan($: EngineInterface, agentId: string, text: string, at: number): Promise<void> {
  const run = PLAN_ENABLED ? (await readRuns($)).find(item => item.id === agentId) : undefined
  if (run?.plan === undefined || run.status !== 'running' || !callPointsAhead(run.plan, text)) {
    return
  }
  await patch($, agentId, run => (run.plan !== undefined && run.status === 'running' && callPointsAhead(run.plan, text) ? { ...run, plan: { ...run.plan, hintAt: at } } : run))
}

/** No words to match (the translation failed): check directly on the next tick, still 1 min apart at most. */
export async function hintPlanNow($: EngineInterface, agentId: string, at: number): Promise<void> {
  if (!PLAN_ENABLED) {
    return
  }
  await patch($, agentId, run => (run.plan !== undefined && run.status === 'running' ? { ...run, plan: { ...run.plan, hintAt: at } } : run))
}

/**
 * Every call asks for a fresh estimate. One asked within ESTIMATE_GAP_MS of the last is dropped and a
 * single one is set for when the gap ends, on what the agent has done by then. Module state: a
 * reload drops a waiting one, and the agent's next call asks again.
 */
const waiting = new Set<string>()

export async function requestEstimate($: EngineInterface, agentId: string): Promise<void> {
  const run = (await readRuns($)).find(item => item.id === agentId)
  if (run === undefined || run.status !== 'running' || run.todo !== undefined || run.etaMs !== undefined || waiting.has(agentId)) {
    return
  }
  const now = await $.clock.now()
  const wait = run.estimatedAt === undefined ? 0 : run.estimatedAt + ESTIMATE_GAP_MS - now
  if (wait > 0) {
    waiting.add(agentId)
    $.clock.after(wait, () => {
      waiting.delete(agentId)
      void requestEstimate($, agentId)
    })
    return
  }
  await patch($, agentId, item => ({ ...item, estimatedAt: now }))
  void estimateProgress($, agentId).catch(error => $.ui.log(`tool-fold: estimate: ${String(error)}`, { to: 'debug' }))
}

/** The estimate's input: the mission, elapsed time, the calls with their durations, the live one, the last reading. */
export function estimateInput(run: AgentRun, now: number): string {
  const history = (run.history ?? [])
    .map(call => `- ${formatDuration(call.ms)} ${call.ok ? '✓' : '✗'} ${call.what}`)
    .join('\n')
  const live = run.current
    .map(step => `- lleva ${formatDuration(now - (step.startedAt ?? now))}: ${step.detail ?? step.label}`)
    .join('\n')
  return [
    `Misión: ${run.mission ?? run.description}`,
    `Tiempo transcurrido: ${formatDuration(now - run.startedAt)}`,
    run.typical === undefined
      ? ''
      : `Referencia: agentes de este tipo suelen tardar ~${formatDuration(run.typical.ms)} (mediana de ${run.typical.of})`,
    `Hecho: ${countsLine(run) || 'nada aún'}`,
    `Historial (de más antigua a más reciente, con duración):\n${history || '- (ninguna terminada)'}`,
    `En curso:\n${live || '- (entre acciones)'}`,
    run.estimate === undefined ? '' : `Tu estimación anterior: ${run.estimate}%`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Asks Haiku how far an agent with no task list is: a rough percentage for the pane, smoothed. */
async function estimateProgress($: EngineInterface, agentId: string): Promise<void> {
  const run = (await readRuns($)).find(item => item.id === agentId)
  if (run === undefined || run.status !== 'running') {
    return
  }
  const reply = await $.model.complete({
    model: 'haiku',
    system: ESTIMATE_SYSTEM,
    prompt: estimateInput(run, await $.clock.now()),
    maxTokens: 10,
    timeoutMs: 15000,
  })
  // `?`: no measurable end (a watcher): the pane shows no percentage rather than an invented one.
  if (reply.isAnswered && /^\s*\?\s*$/.test(reply.text)) {
    await patch($, agentId, item => {
      const { estimate: _dropped, ...rest } = item
      return { ...rest, isOpenEnded: true }
    })
    return
  }
  const found = reply.isAnswered ? /^\s*(\d{1,2})\s*$/.exec(reply.text)?.[1] : undefined
  const value = found === undefined ? Number.NaN : Number.parseInt(found, 10)
  if (Number.isFinite(value)) {
    await patch($, agentId, item => {
      if (item.status !== 'running') {
        return item
      }
      // Never past 99 while it runs, and never more than MAX_DROP below the last reading.
      const floor = item.estimate === undefined ? 0 : item.estimate - MAX_DROP
      return { ...item, estimate: Math.max(floor, Math.min(MAX_PERCENT, value)), ...(item.etaMs === undefined ? { etaSource: 'guess' as const } : {}) }
    })
  }
}
