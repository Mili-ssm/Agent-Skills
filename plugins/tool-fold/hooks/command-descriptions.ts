import type { EngineInterface } from 'claude-code'
import type { Step } from '../types'
import { clip, scriptOf } from './format'
import { patch } from './runs'
import { hintPlan, hintPlanNow } from './agent-progress'
import { PHRASE_TOKENS, isCut, phraseOf } from './reply'

// Asks Haiku what a shell command does, for a call that came without the model's own description.
const COMMAND_PROMPT =
  'Di en español llano, en una sola línea de 3 a 10 palabras, qué hace el comando de terminal de abajo: el efecto observable sobre archivos, datos o el proyecto, nunca la intención ni el porqué. ' +
  'Empieza por el verbo del efecto (lee, edita, reescribe, prueba, mide, compila, espera, busca), no por "ejecuta". ' +
  'Ignora los envoltorios: heredocs de python o bash, `cd x &&`, `time`, `sleep`, `2>&1`, tuberías; describe lo que consiguen. ' +
  'Describe solo lo que se ve en el comando; si el código está cortado, describe la parte visible. Ejemplos:\n' +
  '`cargo test -p viewer_format` → Prueba viewer_format\n' +
  '`until grep -q complete run.log; do sleep 30; done` → Espera a que run.log diga complete\n' +
  '`sed -n 1,80p src/main.rs` → Lee las líneas 1-80 de main.rs\n' +
  '`git diff --stat HEAD~3` → Resume los cambios de 3 commits\n' +
  '`cd crates/bench && time cargo bench | tail -20` → Mide el tiempo del bench\n' +
  "`python3 - <<'E'` con un script que reescribe node_job.rs para añadir un umbral → Reescribe node_job.rs para añadir un umbral\n" +
  "`python3 - <<'E'` con un script que cuenta bytes de cada tabla → Mide el tamaño bruto de cada tabla\n" +
  'Responde solo con esa línea, sin comillas, explicaciones ni punto final.\n\n'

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
  const reply = await $.model
    .complete({
      model: 'haiku',
      prompt: `${COMMAND_PROMPT}<comando>${clipCommand(command)}</comando>`,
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
 * words are only ever matched on Spanish natural text, never on the raw command.
 */
export async function describeCommand($: EngineInterface, agentId: string, stepId: string, command: string): Promise<void> {
  const script = scriptOf(command)
  if (script !== undefined && 'file' in script) {
    const detail = clip(`Ejecuta ${script.file}`, 120)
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
