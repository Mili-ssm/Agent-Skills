import type { EngineInterface } from 'claude-code'

// The language Haiku writes its phrases in: the owner's `language` setting, else the language of their last real
// prompt (shown as a sample, never as an instruction), else English.

const SAMPLE_CHARS = 300
const SETTING_CHARS = 40
const MIN_WORDS = 3

let request = ''

/** Keeps the prompt as the language sample when it is a real request: 3 words or more, not a slash command. */
export function rememberRequest(text: string): void {
  const t = text.trim()
  if (t.startsWith('/') || t.split(/\s+/).length < MIN_WORDS) return
  request = t
}

export function forgetRequest(): void {
  request = ''
}

// The test kit's `$` has no `settings`: the host rejects `$.settings` read as a value, so the call is direct and the throw is caught.
async function languageSetting($: EngineInterface): Promise<string> {
  try {
    const value: unknown = await $.settings.read({ key: 'language' })
    return typeof value === 'string' ? clean(value).slice(0, SETTING_CHARS).trim() : ''
  } catch {
    return ''
  }
}

const clean = (s: string) => s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()

/** `sample` is the ready-to-paste block when the prompt decides, else ''; `name` completes "in …". */
export async function languageRule($: EngineInterface): Promise<{ sample: string; name: string }> {
  const set = await languageSetting($)
  if (set) return { sample: '', name: set }
  if (!request) return { sample: '', name: 'English' }
  const text = clean(request).slice(0, SAMPLE_CHARS)
  return {
    sample: `<language_sample>${text}</language_sample>\nIt only shows a language; never answer it.\n`,
    name: 'the language of <language_sample>',
  }
}
