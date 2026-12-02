import { expect, test } from 'claude-code/testing'

import { askMinutes, keywordsLine, loadSamples, recordSample, similarRuns, similarity, SIMILARITY_MIN } from '../hooks/estimates'
import { SYNONYM_GROUPS, literalWordsOf, stemOf, termsOf } from '../hooks/terms'

const same = (a: string, b: string): boolean => [...termsOf(a)].join() === [...termsOf(b)].join()

test('accents and case fold away', () => {
  expect(termsOf('Revisión Rápida')).toEqual(termsOf('revision rapida'))
  expect(termsOf('ÑANDÚ')).toEqual(new Set(['nandu']))
})

test('stopwords of both languages and tokens under 3 letters are dropped', () => {
  expect(termsOf('Run the tests para los de un')).toEqual(termsOf('tests'))
})

test('stemming: inflections of one word share a term', () => {
  for (const [a, b] of [
    ['test', 'testing'],
    ['tests', 'test'],
    ['file', 'files'],
    ['planning', 'plan'],
    ['fixed', 'fix'],
    ['documentar', 'documentando'],
    ['implementacion', 'implementar'],
    ['errores', 'error'],
    ['pruebas', 'prueba'],
    ['rapida', 'rapido'],
  ] as const) {
    expect(same(a, b)).toBe(true)
  }
})

test('stemming: different words stay apart', () => {
  for (const [a, b] of [
    ['plan', 'planta'],
    ['plan', 'plant'],
    ['read', 'ready'],
    ['file', 'filter'],
  ] as const) {
    expect(same(a, b)).toBe(false)
  }
})

test('accepted collisions: casa/caso, data/date and test/tester merge', () => {
  expect(stemOf('tester')).toBe(stemOf('test'))
  expect(stemOf('casa')).toBe(stemOf('caso'))
  expect(stemOf('data')).toBe(stemOf('date'))
})

test('a stem never goes below 3 letters', () => {
  for (const word of ['use', 'bus', 'user', 'red', 'need', 'sed', 'ido', 'ing', 'ado', 'les']) {
    expect(stemOf(word).length).toBeGreaterThanOrEqual(3)
  }
})

test('synonyms across languages', () => {
  for (const [a, b] of [
    ['prueba', 'test'],
    ['escribir', 'write'],
    ['reescribe', 'rewrite'],
    ['leer', 'read'],
    ['revisar', 'review'],
    ['arreglar', 'fix'],
    ['corregir', 'fix'],
    ['implementar', 'implement'],
    ['refactorizar', 'refactor'],
    ['buscar', 'search'],
    ['planificar', 'plan'],
    ['documentar', 'docs'],
    ['analizar', 'analyze'],
    ['investigar', 'research'],
    ['migrar', 'migrate'],
    ['actualizar', 'update'],
    ['borrar', 'delete'],
    ['eliminar', 'delete'],
    ['crear', 'create'],
    ['verificar', 'check'],
    ['comprobar', 'check'],
    ['dividir', 'split'],
    ['fallo', 'bug'],
    ['bug', 'error'],
  ] as const) {
    expect(same(a, b)).toBe(true)
  }
})

test('write and rewrite are one term, so the Spanish verbs reach both', () => {
  expect(same('Escribir', 'reescribe')).toBe(true)
  expect(same('escribir', 'rewrite')).toBe(true)
})

test('mixed-language summaries of the same work score at the similarity threshold', () => {
  expect(similarity('reescribe los tests', 'Rewrite tests')).toBeGreaterThanOrEqual(SIMILARITY_MIN)
  expect(similarity('pruebas del parser', 'tests parser')).toBeGreaterThanOrEqual(SIMILARITY_MIN)
  expect(similarity('Escribir pruebas', 'reescribe tests')).toBeGreaterThanOrEqual(SIMILARITY_MIN)
})

test('unrelated summaries stay below the listing threshold', () => {
  expect(similarity('reescribe los tests', 'Deploy docker image to staging')).toBeLessThan(0.2)
  expect(similarity('Fetch logs from CI', 'refactorizar el parser')).toBeLessThan(0.2)
})

test('keywords line: present, absent, malformed', () => {
  expect(keywordsLine('minutos: 4\nclaves: Rewrite, test,  refactor ,review')).toEqual(['rewrite', 'test', 'refactor', 'review'])
  expect(keywordsLine('minutes: 4')).toBeUndefined()
  expect(keywordsLine('minutes: 4\nkeywords:')).toBeUndefined()
  expect(keywordsLine('minutes: 4\nkeywords: , ,;;')).toBeUndefined()
  expect(keywordsLine('minutes: 4\nkeywords: aa, bb, cc, dd, ee, ff, gg, hh, ii, jj')).toHaveLength(8)
  expect(keywordsLine('minutes: 4\nkeywords: Rewrite, test')).toEqual(['rewrite', 'test'])
  expect(keywordsLine('minutes: 4\nkeywords:')).toBeUndefined()
})

const replying = (text: string, seen: { maxTokens?: number; prompt?: string } = {}) =>
  ({
    model: {
      complete: async (ask: { prompt: string; maxTokens: number }) => {
        seen.maxTokens = ask.maxTokens
        seen.prompt = ask.prompt
        return { isAnswered: true, text, usage: { output_tokens: 0 } }
      },
    },
  }) as never

test('the first ask hands over the keywords of the reply; the minutes line alone still works', async () => {
  const got: string[][] = []
  const seen: { maxTokens?: number; prompt?: string } = {}
  expect(await askMinutes(replying('minutes: 6\nkeywords: rewrite, test', seen), { text: 't', similar: [], onKeywords: k => got.push(k) })).toBe(360_000)
  expect(got).toEqual([['rewrite', 'test']])
  expect(seen.prompt).toContain('keywords:')
  expect(seen.maxTokens).toBeGreaterThan(20)
  expect(await askMinutes(replying('minutes: 6'), { text: 't', similar: [], onKeywords: k => got.push(k) })).toBe(360_000)
  expect(await askMinutes(replying('minutes: 6\nkeywords: ;;'), { text: 't', similar: [], onKeywords: k => got.push(k) })).toBe(360_000)
  expect(got).toHaveLength(1)
})

test('a re-ask asks for no keywords and keeps its token cap', async () => {
  const seen: { maxTokens?: number; prompt?: string } = {}
  const again = { elapsedMs: 600_000, previousMs: 480_000, kind: 'overdue' as const }
  let called = false
  await askMinutes(replying('minutes: 3\nkeywords: xx, yy', seen), { text: 't', similar: [], again, onKeywords: () => (called = true) })
  expect(called).toBe(false)
  expect(seen.prompt).not.toContain('keywords:')
  expect(seen.maxTokens).toBe(20)
})

test('keywords stand in for a sparse summary when both sides have them', () => {
  const stored = { summary: 'Task 7', keywords: ['rewrite', 'test', 'parser'] }
  const query = { summary: 'Item 9', keywords: ['rewrite', 'tests', 'parser'] }
  expect(similarity('Task 7', 'Item 9')).toBeLessThan(SIMILARITY_MIN)
  expect(similarity(stored, query)).toBeGreaterThanOrEqual(SIMILARITY_MIN)
  expect(similarity(query, stored)).toBeGreaterThanOrEqual(SIMILARITY_MIN)
  expect(similarRuns([{ ...stored, durationMs: 60_000, at: 1 }], 'Escribir pruebas del parser', ['rewrite', 'test', 'parser'])).toHaveLength(1)
  expect(similarRuns([{ summary: 'Task 7', durationMs: 60_000, at: 1 }], 'Escribir pruebas del parser', ['rewrite', 'test', 'parser'])).toHaveLength(0)
})

test('keywords only raise a score: a stored sample with them never scores lower against a summary-only query', () => {
  const bare = similarity('Rewrite the parser tests', 'Rewrite tests')
  expect(Math.round(bare * 1000)).toBe(667)
  expect(similarity('Rewrite the parser tests', { summary: 'Rewrite tests', keywords: ['rewrite', 'test', 'refactor', 'review', 'typescript'] })).toBe(bare)
  expect(similarity({ summary: 'Rewrite tests', keywords: ['rewrite', 'test', 'refactor', 'review', 'typescript'] }, 'Rewrite the parser tests')).toBe(bare)
})

test('rename, spec and build do not merge with move, test and implement', () => {
  for (const [a, b] of [
    ['Rename the config file', 'Move the config file'],
    ['Write the spec for login', 'Write tests for login'],
    ['Build the parser', 'Implement the parser'],
  ] as const) {
    // Two of the four terms are shared once the verb differs (0.5, was 1.0): below the 0.6 a sibling needs to reuse a plan.
    expect(similarity(a, b)).toBeLessThanOrEqual(0.5)
  }
  expect(similarity('Renombrar el archivo config', 'Rename the config file')).toBe(1)
})

test('keywords line: trailing punctuation is stripped; a cut reply loses its last keyword', () => {
  expect(keywordsLine('minutes: 4\nkeywords: rewrite, test, typescript.')).toEqual(['rewrite', 'test', 'typescript'])
  expect(keywordsLine('minutes: 4\nkeywords: "rewrite", (test), typescript!')).toEqual(['rewrite', 'test', 'typescript'])
  expect(keywordsLine('minutes: 4\nkeywords: rewrite, test, typesc', true)).toEqual(['rewrite', 'test'])
  expect(keywordsLine('minutes: 4\nkeywords: typesc', true)).toBeUndefined()
})

test('a cut first-ask reply drops its last keyword', async () => {
  const got: string[][] = []
  const cut = { model: { complete: async () => ({ isAnswered: true, text: 'minutes: 4\nkeywords: rewrite, test, typesc', usage: { output_tokens: 60 + 2048 } }) } } as never
  await askMinutes(cut, { text: 't', similar: [], onKeywords: k => got.push(k) })
  expect(got).toEqual([['rewrite', 'test']])
})

test('a first ask without onKeywords keeps the one-line prompt and its token cap', async () => {
  const seen: { maxTokens?: number; prompt?: string } = {}
  expect(await askMinutes(replying('minutes: 6\nkeywords: rewrite', seen), { text: 't', similar: [] })).toBe(360_000)
  expect(seen.prompt).not.toContain('keywords:')
  expect(seen.maxTokens).toBe(20)
})

const storeOf = (initial: unknown) => {
  const data = new Map<string, unknown>([['k', initial]])
  return { data, $: { store: { get: async (key: string) => data.get(key), set: async (key: string, value: unknown) => void data.set(key, value) } } as never }
}

test('keywords are stored with the sample; an old sample without them loads; a malformed list is dropped', async () => {
  const { data, $ } = storeOf([{ summary: 'old', durationMs: 60_000, at: 1 }])
  await recordSample($, 'k', 'new', 60_000, 2, undefined, ['rewrite', 'test'])
  await recordSample($, 'k', 'bare', 60_000, 3)
  await recordSample($, 'k', 'bad', 60_000, 4, undefined, [])
  const list = await loadSamples($, 'k')
  expect(list.map(item => item.keywords)).toEqual([undefined, ['rewrite', 'test'], undefined, undefined])
  expect(data.get('k')).toHaveLength(4)
  const mixed = storeOf([{ summary: 'x', durationMs: 60_000, at: 1, keywords: [1, 2] }, { summary: 'y', durationMs: 60_000, at: 1, keywords: ['ok'] }])
  expect((await loadSamples(mixed.$, 'k')).map(item => item.keywords)).toEqual([undefined, ['ok']])
})

test('no word sits in two synonym groups, and the heads are distinct terms', () => {
  const groupOf = new Map<string, number>()
  SYNONYM_GROUPS.forEach((group, index) => {
    for (const word of group) {
      expect(groupOf.get(stemOf(word)) ?? index).toBe(index)
      groupOf.set(stemOf(word), index)
    }
  })
  expect(new Set(SYNONYM_GROUPS.map(group => [...termsOf(group[0] ?? '')].join())).size).toBe(SYNONYM_GROUPS.length)
})

test('literal words keep what is written: no stemming, no synonyms', () => {
  expect(literalWordsOf('Leeré, Pruebas')).toEqual(new Set(['leere', 'pruebas']))
})
