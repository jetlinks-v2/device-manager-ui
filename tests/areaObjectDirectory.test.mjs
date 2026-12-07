import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { resolve } from 'node:path'
const root = resolve(import.meta.dirname, '..'), require = createRequire(import.meta.url)
const { transformSync } = require('esbuild')
test('the owning region directory performs one authorized tree read using only basic columns', async () => {
  const calls = [], rows = [{ id: 'root', name: 'Region', children: [{ id: 'child', name: 'Child' }] }]
  const dependencies = { '@jetlinks-web-core/locales': { default: { global: { t: value => value } }, __esModule: true },
    vue: { defineAsyncComponent: () => ({}) }, '@jetlinks-web-core/components/RuntimeDiagnostics': {},
    '@device-manager-ui/api/geo/region': { getRegionTree: async query => { calls.push(query); return { success: true, result: rows } } } }
  const module = { exports: {} }, { code } = transformSync(readFileSync(resolve(root, 'objectPresentations.ts'), 'utf8'), { loader: 'ts', format: 'cjs' })
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  const result = await module.exports.default.area.directory.load()
  assert.equal(result, rows); assert.equal(calls.length, 1); assert.equal(calls[0].paging, false)
  assert.ok(calls[0].includes.includes('parentId')); assert.ok(calls[0].includes.includes('i18nMessages'))
  assert.ok(!calls[0].includes.includes('geoJson')); assert.ok(!calls[0].includes.includes('properties'))
  const subtitle = module.exports.default.area.directorySubtitle
  assert.equal(subtitle({ id: 'private-id', name: '鼓楼区', fullName: '中国江苏省南京市鼓楼区', code: '320106' }), '中国江苏省南京市鼓楼区')
  assert.equal(subtitle({ id: 'private-id', name: '中国', fullName: '中国', code: '100000' }), '100000')
  assert.equal(subtitle({ id: 'private-id', name: 'Custom' }), undefined)
})
