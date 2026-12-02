import type { EngineInterface } from 'claude-code'
import type { Step } from '../types'
import { clip, scriptOf } from './format'
import { patch } from './runs'
import { hintPlan, hintPlanNow } from './agent-progress'
import { PHRASE_TOKENS, isCut, phraseEnd, phraseOf } from './reply'
import { languageRule } from './language'

// Asks Haiku what a shell command does, for a call that came without the model's own description.
const COMMAND_PROMPT =
  'Say in plain words, in a single line of 3 to 10 words, what the terminal command above does: the observable effect on files, data or the project, never the intent or the reason. ' +
  'Start with the verb of the effect (reads, edits, rewrites, tests, measures, builds, waits, searches), not "runs". ' +
  'Ignore wrappers: python or bash heredocs, `cd x &&`, `time`, `sleep`, `2>&1`, pipes; describe what they achieve. ' +
  'Describe only what the command shows; if the code is cut, describe the visible part. Examples, in English whatever the language you answer in:\n' +
  '`cargo test -p viewer_format` → Tests viewer_format\n' +
  '`until grep -q complete run.log; do sleep 30; done` → Waits for run.log to say complete\n' +
  '`sed -n 1,80p src/main.rs` → Reads lines 1-80 of main.rs\n' +
  '`git diff --stat HEAD~3` → Summarizes the changes of 3 commits\n' +
  '`cd crates/bench && time cargo bench | tail -20` → Measures the bench time\n' +
  "`python3 - <<'E'` with a script that rewrites node_job.rs to add a threshold → Rewrites node_job.rs to add a threshold\n" +
  "`python3 - <<'E'` with a script that counts the bytes of each table → Measures the raw size of each table\n" +
  'No quotes, explanations or final period.\n'

// Calls Haiku was already asked about, by tool_use_id: one call per call.
export const asked = new Set<string>()

// Translations by exact command text (bounded, reset on reload), and how they went, for `/agents-debug`.
const TRANSLATION_CACHE_MAX = 200
const TRANSLATION_RETRY_MS = 5000
const translations = new Map<string, string>()
const pendingTranslations = new Map<string, Promise<string>>()
export const translationStats = { ok: 0, retried: 0, failed: 0, cached: 0 }
// Why tries failed (`unanswered:<reason>`, `cut`, `filtered`, `error`), for `/agents-debug`: the next fix starts from evidence.
export const translationFails = new Map<string, number>()
const countFail = (why: string): void => {
  translationFails.set(why, (translationFails.get(why) ?? 0) + 1)
}

/** Over 1500 chars: the first 1000 and the last 450, so the end of a long script is not lost. */
function clipCommand(command: string): string {
  return command.length > 1500 ? `${command.slice(0, 1000)}\n…\n${command.slice(-450)}` : command
}

/** One Haiku try at a command's phrase: '' when unanswered, cut, empty or failed. */
async function askCommand($: EngineInterface, command: string): Promise<string> {
  const { sample, name } = await languageRule($)
  const reply = await $.model
    .complete({
      model: 'haiku',
      prompt: `${sample}<command>${clipCommand(command)}</command>\n\n${COMMAND_PROMPT}${phraseEnd(name)}`,
      maxTokens: PHRASE_TOKENS,
      timeoutMs: 15000,
    })
    .catch(() => undefined)
  if (reply === undefined) {
    countFail('error')
    return ''
  }
  const text = phraseOf(reply)
  if (text === '') {
    countFail(!reply.isAnswered ? `unanswered:${String((reply as { reason?: unknown }).reason ?? '?')}` : isCut(reply, PHRASE_TOKENS) ? 'cut' : 'filtered')
  }
  return text
}

/**
 * Asks Haiku what a command without the model's description does, and shows it under the call. One retry ~5 s
 * later; a command already translated gets its phrase at once. When both tries fail the plan is hinted directly:
 * words are only ever matched on natural text, never on the raw command.
 */
export async function describeCommand($: EngineInterface, agentId: string, stepId: string, command: string): Promise<void> {
  const script = scriptOf(command)
  if (script !== undefined && 'file' in script) {
    const detail = clip(`Runs ${script.file}`, 120)
    await showDetail($, agentId, stepId, detail)
    await hintPlan($, agentId, detail, await $.clock.now())
    return
  }
  let text = translations.get(command) ?? ''
  if (text !== '') {
    translationStats.cached += 1
  } else {
    let pending = pendingTranslations.get(command)
    if (pending === undefined) {
      pending = translateCommand($, command)
      pendingTranslations.set(command, pending)
    }
    text = await pending
    if (text === '') {
      await hintPlanNow($, agentId, await $.clock.now())
      return
    }
  }
  // The phrase is what the plan matches on; the "Script:" tag is only for display.
  await showDetail($, agentId, stepId, script === undefined ? clip(text, 120) : clip(`Script: ${text.charAt(0).toLowerCase()}${text.slice(1)}`, 120))
  await hintPlan($, agentId, clip(text, 120), await $.clock.now())
}

async function translateCommand($: EngineInterface, command: string): Promise<string> {
  try {
    let text = await askCommand($, command)
    if (text === '') {
      translationStats.retried += 1
      await new Promise<void>(resolve => $.clock.after(TRANSLATION_RETRY_MS, resolve))
      text = await askCommand($, command)
    }
    if (text === '') {
      translationStats.failed += 1
      return ''
    }
    translationStats.ok += 1
    if (translations.size >= TRANSLATION_CACHE_MAX) {
      translations.delete(translations.keys().next().value as string)
    }
    translations.set(command, text)
    return text
  } finally {
    pendingTranslations.delete(command)
  }
}

async function showDetail($: EngineInterface, agentId: string, stepId: string, detail: string): Promise<void> {
  const withDetail = (steps: Step[]) => steps.map(item => (item.id === stepId ? { ...item, detail } : item))
  await patch($, agentId, run => ({ ...run, current: withDetail(run.current), recent: withDetail(run.recent) }))
}
