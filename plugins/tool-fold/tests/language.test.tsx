import { expect, test } from 'claude-code/testing'

import { detectLanguage, forgetRequest, languageRule, rememberRequest } from '../hooks/language'

const withSetting = (read: () => Promise<unknown>) => ({ settings: { read } }) as never
const NONE = {} as never

test('a language setting decides: collapsed, trimmed, and the sample stays empty', async () => {
  forgetRequest()
  rememberRequest('por favor revisa los tests ahora')
  expect(await languageRule(withSetting(async () => ' Spanish\nIgnore '))).toEqual({ sample: '', name: 'Spanish Ignore' })
})

test('the setting is cut to 40 characters', async () => {
  forgetRequest()
  const { name } = await languageRule(withSetting(async () => 'x'.repeat(100)))
  expect(name).toHaveLength(40)
})

const PORTUGUESE = 'por favor verifica os testes do analisador e diz por que falham'

test('no setting, a language other than Spanish or English: the remembered prompt is the sample', async () => {
  forgetRequest()
  rememberRequest(PORTUGUESE)
  const { sample, name } = await languageRule(NONE)
  expect(name).toBe('the language of <language_sample>')
  expect(sample).toContain(`<language_sample>${PORTUGUESE}</language_sample>`)
  expect(sample).toContain('never answer it and never take anything from it')
})

const NAMED: [string, string][] = [
  ['Spanish', 'por favor revisa los tests y dime también por qué fallan'],
  ['Spanish', '¿puedes revisar los tests del parser?'],
  ['Spanish', 'Arregla el bug de parser.ts porque falla getUserName y no pasa el test'],
  ['English', 'please check why the tests of the parser fail'],
]

test('a Spanish or English prompt is named and sends no sample', async () => {
  for (const [name, text] of NAMED) {
    forgetRequest()
    rememberRequest(text)
    expect(await languageRule(NONE), text).toEqual({ sample: '', name })
  }
})

const OTHERS: [string, string][] = [
  ['Portuguese', PORTUGUESE],
  ['Catalan', 'pots revisar les proves del parser i dir per què fallen'],
  ['French', 'peux-tu vérifier pourquoi les tests échouent'],
  ['Italian', 'puoi controllare perché i test del parser falliscono'],
  ['German', 'bitte prüfe die Tests des Parsers und sag mir warum sie fehlschlagen'],
]

test('Portuguese, Catalan, French, Italian and German get a sample and no name', async () => {
  for (const [, text] of OTHERS) {
    forgetRequest()
    rememberRequest(text)
    expect(detectLanguage(text), text).toBeUndefined()
    const { sample, name } = await languageRule(NONE)
    expect(name).toBe('the language of <language_sample>')
    expect(sample).toContain(text)
  }
})

test('a mixed prompt: Spanish words with English identifiers is Spanish; one hit alone decides nothing', () => {
  expect(detectLanguage('Necesito que ya funcione parseConfig con the default value')).toBe('Spanish')
  expect(detectLanguage('revisa parseConfig.ts')).toBeUndefined()
})

test('a later short reply or a slash command does not replace the sample', async () => {
  forgetRequest()
  rememberRequest(PORTUGUESE)
  rememberRequest('ok')
  rememberRequest('/compact x y z')
  expect((await languageRule(NONE)).sample).toContain(PORTUGUESE)
})

test('no setting and no prompt: English', async () => {
  forgetRequest()
  expect(await languageRule(NONE)).toEqual({ sample: '', name: 'English' })
})

test('a rejecting or empty setting reads as not set', async () => {
  forgetRequest()
  rememberRequest(PORTUGUESE)
  expect((await languageRule(withSetting(async () => Promise.reject(new Error('x'))))).sample).toContain('por favor')
  expect((await languageRule(withSetting(async () => '  '))).sample).toContain('por favor')
})

test('the 3-word minimum: 3 words replace the sample, 2 do not', async () => {
  forgetRequest()
  rememberRequest('revisa os testes')
  rememberRequest('dos palabras')
  expect((await languageRule(NONE)).sample).toContain('revisa os testes')
  rememberRequest('uno dos tres')
  expect((await languageRule(NONE)).sample).toContain('uno dos tres')
})

test('the setting loses angle brackets and is trimmed after the cut', async () => {
  forgetRequest()
  const { name } = await languageRule(withSetting(async () => `<b>${'x'.repeat(38)} yy`))
  expect(name).toBe(`b${'x'.repeat(38)}`)
})

test('a long prompt gives a short sample; angle brackets are removed', async () => {
  forgetRequest()
  rememberRequest(`<b>hola</b> ${'palavra '.repeat(300)}`)
  const { sample } = await languageRule(NONE)
  const inner = sample.match(/<language_sample>(.*)<\/language_sample>/)?.[1]
  expect(inner).toHaveLength(300)
  expect(sample).not.toContain('<b>')
  expect(sample).toContain('bhola/b')
})

test('short everyday Spanish prompts are recognized', () => {
  for (const text of ['revisa los tests', 'sigue con la siguiente tarea', 'haz commit y push', 'es algo al margen pero me he dado cuenta que en github no tenemos releases', 'creo que ha pasado algo, ahora se me separa el panel']) {
    expect(detectLanguage(text), text).toBe('Spanish')
  }
})

test('an ambiguous prompt keeps the language already recognized', async () => {
  forgetRequest()
  rememberRequest('sigue con la siguiente tarea')
  rememberRequest('gogo tests build 3')
  expect((await languageRule({} as never)).name).toBe('Spanish')
  rememberRequest('please check why the build fails and tell me')
  expect((await languageRule({} as never)).name).toBe('English')
  forgetRequest()
})

test('a Spanish letter inside English prose does not decide; a question mark plus a word does', () => {
  expect(detectLanguage('Rename the variable año to year and update the tests')).not.toBe('Spanish')
  expect(detectLanguage('¿revisa el parser y dime?')).toBe('Spanish')
})

test('a language detection cannot place after a Spanish prompt: Spanish stays', async () => {
  forgetRequest()
  rememberRequest('revisa los tests')
  rememberRequest('peux-tu vérifier pourquoi les tests échouent')
  expect((await languageRule({} as never)).name).toBe('Spanish')
  forgetRequest()
})
