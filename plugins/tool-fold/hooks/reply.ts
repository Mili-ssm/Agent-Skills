// Helpers for reading a Haiku reply, shared by the cards, the cycle and the command descriptions.

/**
 * Haiku's reply cut to one usable phrase: its first non-empty line without quotes or a final period, or '' when it
 * thinks aloud or runs past 24 words (the same filter as usage-band's and plan-progress's, copied: mods cannot import each other).
 */
export function cleanPhrase(reply: string): string {
  const line = reply.split('\n').map(part => part.trim()).find(part => part !== '') ?? ''
  const phrase = line.replace(/^["'«“]+|["'»”.]+$/g, '')
  const isMeta =
    /^(let me|let's|wait[,.!]|i (will|need|should|think)|okay|ok,|hmm|actually|word count|counting (the )?(words?|characters?)\b|the user (message|asks|wants)\b)/i.test(phrase) ||
    /\b(the instruction|the request says|reply with the phrase)\b/i.test(phrase)
  return isMeta || phrase.split(/\s+/).length > 24 ? '' : phrase
}

/** The last line of every phrase prompt: it keeps Haiku from answering the owner's sample or the language of the described text. */
export const phraseEnd = (name: string): string => `Your whole reply is that phrase, in ${name}.`

/** Tokens a phrase reply may use; a reply that used them all was probably cut and is dropped. */
export const PHRASE_TOKENS = 80

/** A `$.model.complete` result: the unanswered variant has no `text`, so it reads as an empty reply. */
export type Reply = { isAnswered: boolean; text?: string; usage?: { output_tokens?: number } }

/**
 * Tokens the host adds to `maxTokens` for a model that keeps thinking on (current Haiku), read from the host's
 * `$.model.complete` (2026-11): `output_tokens` then counts the thinking too, so it alone says nothing about the text.
 */
const THINKING_BUDGET = 2048

/**
 * True when the reply was probably cut mid-word: it reached its real cap (`maxTokens` plus the thinking budget), or its
 * own text is long enough to have used `maxTokens` (2.5 characters a token: code-dense text runs below 3; a
 * valid phrase, at most 24 words, stays well under it). Comparing `output_tokens` with
 * `maxTokens` alone dropped whole one-line answers whenever Haiku thought (14 of 22 translations, 2026-11-06).
 */
export const isCut = (reply: Reply, maxTokens: number): boolean => {
  const used = reply.usage?.output_tokens ?? 0
  return used >= maxTokens + THINKING_BUDGET || (used >= maxTokens && (reply.text ?? '').length >= maxTokens * 2.5)
}

/**
 * The usable phrase of a Haiku reply: '' when it is unanswered or thinking aloud. A reply cut by `maxTokens` still
 * gives its first line when that line ended before the cut: Haiku often writes the phrase, then explains the command
 * below it, which once dropped every translation of a long script.
 */
export function phraseOf(reply: Reply, maxTokens = PHRASE_TOKENS): string {
  if (!reply.isAnswered) {
    return ''
  }
  const text = reply.text ?? ''
  const isWholeFirstLine = /\S[^\n]*\n/.test(text.trimStart())
  return isCut(reply, maxTokens) && !isWholeFirstLine ? '' : cleanPhrase(text)
}
