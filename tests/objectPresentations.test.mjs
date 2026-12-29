import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { resolve } from 'node:path'
import { createI18n } from 'vue-i18n'
const root = resolve(import.meta.dirname, '..'), require = createRequire(import.meta.url)
const { transformSync } = require('esbuild')
function loadPresentations(i18n, getRegionTree) {
  const dependencies = { '@jetlinks-web-core/locales': { default: i18n, __esModule: true },
    vue: { defineAsyncComponent: () => ({}) }, '@jetlinks-web-core/components/RuntimeDiagnostics': {},
    '@device-manager-ui/api/geo/region': { getRegionTree } }
  const module = { exports: {} }, { code } = transformSync(readFileSync(resolve(root, 'objectPresentations.ts'), 'utf8'), { loader: 'ts', format: 'cjs' })
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  return module.exports.default
}

test('device writes declare a localized sentence with all editable bindings', () => {
  const messages = Object.fromEntries(['zh', 'en', 'ja'].map(lang =>
    [lang, JSON.parse(readFileSync(resolve(root, 'locales/lang', lang + '.json'), 'utf8'))]))
  const i18n = createI18n({ legacy: false, locale: 'zh', messages })
  const member = loadPresentations(i18n).device.members.find(({ ref }) =>
    ref.providerId === 'device-data' && ref.kind === 'action' && ref.id === 'writeProperties')
  assert.equal(member.label, undefined)
  for (const [lang, expected] of [
    ['zh', '将{target}的{field:properties}设置为{value:properties}'],
    ['en', 'Set {field:properties} on {target} to {value:properties}'],
    ['ja', '{target}の{field:properties}を{value:properties}に設定'],
  ]) {
    i18n.global.locale.value = lang
    const phrase = member.sentence()
    assert.deepEqual(phrase.match(/\{[^}]+\}/g).sort(), ['{action}', '{field:properties}', '{target}', '{value:properties}'])
    assert.equal(phrase.replace('{action}', member.verb()), expected)
  }
})

test('the owning region directory performs one authorized tree read using only basic columns', async () => {
  const calls = [], rows = [{ id: 'root', name: 'Region', children: [{ id: 'child', name: 'Child' }] }]
  const { area } = loadPresentations({ global: { t: value => value } }, async query => {
    calls.push(query)
    return { success: true, result: rows }
  })
  const result = await area.directory.load()
  assert.equal(result, rows); assert.equal(calls.length, 1); assert.equal(calls[0].paging, false)
  assert.ok(calls[0].includes.includes('parentId')); assert.ok(calls[0].includes.includes('i18nMessages'))
  assert.ok(!calls[0].includes.includes('geoJson')); assert.ok(!calls[0].includes.includes('properties'))
  const subtitle = area.directorySubtitle
  assert.equal(subtitle({ id: 'private-id', name: '鼓楼区', fullName: '中国江苏省南京市鼓楼区', code: '320106' }), '中国江苏省南京市鼓楼区')
  assert.equal(subtitle({ id: 'private-id', name: '中国', fullName: '中国', code: '100000' }), '100000')
  assert.equal(subtitle({ id: 'private-id', name: 'Custom' }), undefined)
})
