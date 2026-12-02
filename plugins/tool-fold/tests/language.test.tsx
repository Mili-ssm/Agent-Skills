import { expect, test } from 'claude-code/testing'

import { forgetRequest, languageRule, rememberRequest } from '../hooks/language'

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

test('no setting: the remembered prompt is the sample', async () => {
  forgetRequest()
  rememberRequest('por favor revisa los tests')
  const { sample, name } = await languageRule(NONE)
  expect(name).toBe('the language of <language_sample>')
  expect(sample).toContain('<language_sample>por favor revisa los tests</language_sample>')
  expect(sample).toContain('never answer it')
})

test('a later short reply or a slash command does not replace the sample', async () => {
  forgetRequest()
  rememberRequest('por favor revisa los tests')
  rememberRequest('ok')
  rememberRequest('/compact x y z')
  expect((await languageRule(NONE)).sample).toContain('por favor revisa los tests')
})

test('no setting and no prompt: English', async () => {
  forgetRequest()
  expect(await languageRule(NONE)).toEqual({ sample: '', name: 'English' })
})

test('a rejecting or empty setting reads as not set', async () => {
  forgetRequest()
  rememberRequest('please check the tests')
  expect((await languageRule(withSetting(async () => Promise.reject(new Error('x'))))).sample).toContain('please check')
  expect((await languageRule(withSetting(async () => '  '))).sample).toContain('please check')
})

test('the 3-word minimum: 3 words replace the sample, 2 do not', async () => {
  forgetRequest()
  rememberRequest('revisa los tests')
  rememberRequest('dos palabras')
  expect((await languageRule(NONE)).sample).toContain('revisa los tests')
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
  rememberRequest(`<b>hola</b> ${'palabra '.repeat(300)}`)
  const { sample } = await languageRule(NONE)
  const inner = sample.match(/<language_sample>(.*)<\/language_sample>/)?.[1]
  expect(inner).toHaveLength(300)
  expect(sample).not.toContain('<b>')
  expect(sample).toContain('bhola/b')
})
