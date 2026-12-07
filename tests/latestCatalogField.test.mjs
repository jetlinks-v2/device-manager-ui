import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const root = resolve(import.meta.dirname, '..')
const core = process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')
const result = await build({ stdin: { resolveDir: root, contents: `export * from './views/device/list/hooks/latestCatalogField'; export * from '${core}/components/ConditionFilter/utils'; export { getRecommendedConditionTermType } from '${core}/components/ConditionFilter/schema'; export { normalizeTermTypeOption } from '${core}/components/Search/Filter/setting'; export * from 'catalog-fixture'` },
  bundle: true, write: false, format: 'esm', platform: 'node', plugins: [{ name: 'catalog-boundaries', setup(plugin) {
    plugin.onResolve({ filter: /CatalogFieldHelp\.vue$/ }, () => ({ path: 'help', namespace: 'help' }))
    plugin.onLoad({ filter: /.*/, namespace: 'help' }, () => ({ contents: 'export default function CatalogFieldHelp() {}' }))
    plugin.onResolve({ filter: /^@jetlinks-web-core\/api\/relation-objects$/ }, () => ({ path: resolve(core, 'api/relation-objects.ts') }))
    plugin.onResolve({ filter: /^(catalog-fixture|@jetlinks-web\/core|@jetlinks-web\/utils|@jetlinks-web-core\/locales)$/ }, () => ({ path: 'fixture', namespace: 'catalog' }))
    plugin.onLoad({ filter: /.*/, namespace: 'catalog' }, () => ({ contents: `
      export const requests=[]; export let response;
      export const respond=value=>response=value;
      export const request={post:async(...args)=>{requests.push(args);return response}};
      export const randomString=()=>Math.random().toString();
      export default {global:{t:key=>key}};` }))
  } }] })
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
globalThis.window = { btoa, atob }
const entry = (owner, id) => ({ id: id.repeat(64), thingId: owner, thingType: 'product', ownerKey: id.repeat(32),
  memberId: 'temp', memberType: 'property', memberKey: 'property/temp', name: '温度', semanticKey: 'c'.repeat(64),
  metadata: { valueType: { type: 'double', unit: '℃' } }, sourceKey: 's'.repeat(64), objectName: `产品${owner}` })
const messages = JSON.parse(readFileSync(resolve(root, 'locales/lang/zh.json'), 'utf8'))
const t = (key, values = {}) => Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), messages[key] || key)

test('keyword discovery returns one comparable group and both explicit sources without requiring a product', async () => {
  api.respond({ status: 200, result: [entry('A', 'a'), entry('B', 'b')] })
  const field = api.createLatestCatalogField(t)
  const signal = new AbortController().signal
  const { items: candidates } = await field.search.loadSuggestions('温度', { signal, terms: [], field })
  assert.equal(candidates.length, 3)
  assert.equal(candidates[0].field.dataIndex, 'semantic.group.' + 'c'.repeat(64))
  assert.equal(candidates[0].title, '温度（不限产品） · ℃')
  assert.equal(candidates[0].field.example, '例如：温度 > 40 ℃')
  assert.equal(candidates[1].description, '产品A · 设备属性'); assert.equal(candidates[2].description, '产品B · 设备属性')
  assert.equal(candidates[1].field.icon, 'DashboardOutlined')
  const help = candidates[1].field.help()
  assert.equal(help.props.column, candidates[1].key)
  assert.equal(help.props.entry.thingId, 'A')
  const [url, query, options] = api.requests.at(-1)
  assert.equal(url, '/relation/objects/catalog/_query/no-paging'); assert.equal(query.pageSize, 20)
  assert.equal(options.signal, signal)
  assert.equal(query.terms.find(term => term.column === 'keyword').value, '温度')
  const terms = [{ column: candidates[0].field.dataIndex, termType: 'gt', value: 40 }, { column: candidates[1].field.dataIndex, termType: 'missing', type: 'or' }]
  const encoded = api.encodeConditionFilterQuery(terms, candidates.map(item => item.field))
  const restored = api.decodeConditionFilterQuery(encoded, [])
  assert.equal(restored.length, 2)
  const queryTerms = api.buildQueryFilter(restored, []).terms
  assert.equal(queryTerms[0].value, 40); assert.equal(queryTerms[1].termType, 'missing'); assert.equal(queryTerms[1].type, 'or')
})

test('indicator fields keep stable references without merging distinct definitions by their labels', async () => {
  const definition = (device, key) => ({ ...entry(device, device), thingType: 'metric-template', name: '近1小时离线时长',
    id: key.repeat(64), semanticKey: '9'.repeat(64), metadata: { valueType: { type: 'long', unit: 's' } }, objectName: `设备状态时长 ${device}` })
  api.respond({ status: 200, result: [definition('a', 'd'), definition('c', 'e')] })
  const field = api.createLatestCatalogField(t)
  const { items: candidates } = await field.search.loadSuggestions('离线时长', { signal: new AbortController().signal, terms: [], field })
  assert.equal(candidates.length, 2)
  assert.equal(candidates[0].key, 'semantic.' + 'd'.repeat(64))
  assert.equal(candidates[0].title, '近1小时离线时长 · s')
  assert.equal(candidates[0].description, '设备状态时长 a · 指标')
  assert.equal(candidates[0].field.icon, 'FunctionOutlined')
  const column = candidates[0].key
  api.respond({ status: 200, result: [{ reference: { column }, declaration: { ...definition('a', 'd'), semanticKey: '8'.repeat(64) } }] })
  const restored = await field.search.resolveFields([column], { signal: new AbortController().signal })
  assert.equal(restored[0].title, candidates[0].title)
  api.respond({ status: 200, result: [definition('a', 'd'), { ...definition('c', 'e'), semanticKey: '8'.repeat(64) }] })
  const { items: distinct } = await field.search.loadSuggestions('离线时长', { signal: new AbortController().signal, terms: [], field })
  assert.equal(distinct.length, 2, 'different declared meanings are not merged by their display names')
  assert.equal(distinct[0].key, candidates[0].key, 'calculation meaning does not change the selected field reference')
})

test('tag candidates reuse string conditions, route encoding and source help', async () => {
  const value = { ...entry('A', 'a'), name: '安装区域', memberType: 'tag', memberKey: 'tag/area', semanticKey: undefined,
    metadata: { valueType: { type: 'string' } } }
  api.respond({ status: 200, result: [value] })
  const field = api.createLatestCatalogField(t)
  const { items: [candidate] } = await field.search.loadSuggestions('区域', { signal: new AbortController().signal, terms: [], field })
  assert.equal(candidate.description, '产品A · 设备标签')
  assert.equal(candidate.field.icon, 'TagOutlined')
  assert.equal(candidate.field.search.type, 'string')
  assert.ok(candidate.field.search.termTypeOptions.includes('in'))
  assert.ok(candidate.field.search.termTypeOptions.includes('like'))
  assert.equal(candidate.field.help().props.entry.memberType, 'tag')
  const terms = [{ column: candidate.key, termType: 'in', value: ['north', 'south'] }]
  assert.deepEqual(api.buildQueryFilter(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(terms, [candidate.field]), []), []).terms[0].value, ['north', 'south'])
  for (const locale of ['zh', 'en', 'ja']) {
    const messages = JSON.parse(readFileSync(resolve(root, `locales/lang/${locale}.json`), 'utf8'))
    for (const key of ['tag', 'scope.tag', 'help.tag']) assert.ok(messages[`LatestValue.${key}`])
  }
})

test('batch restore uses stable references, language labels and boolean bottom values', async () => {
  const value = entry('A', 'a'); value.metadata.valueType = { type: 'boolean' }; value.i18nName = 'Ready'
  const column = 'semantic.' + value.id
  api.respond({ status: 200, result: [{ reference: { column }, declaration: value }] })
  const fields = await api.createLatestCatalogField(t).search.resolveFields([column], { signal: new AbortController().signal })
  assert.equal(fields[0].title, 'Ready（产品A）')
  assert.equal(fields[0].search.options[1].value, false)
  const terms = [{ column, termType: 'eq', value: false }]
  assert.equal(api.buildQueryFilter(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(terms, fields), []), []).terms[0].value, false)
  api.respond({ status: 500, message: 'unavailable' })
  await assert.rejects(() => api.createLatestCatalogField(t).search.resolveFields([column], { signal: new AbortController().signal }))
})

test('catalog browsing is bounded, skips the empty keyword filter and continues without a count request', async () => {
  const field = api.createLatestCatalogField(t)
  const signal = new AbortController().signal
  const first = Array.from({ length: 20 }, (_, index) => ({ ...entry('A', 'a'), id: `id-${index}` }))
  api.respond({ status: 200, result: first })
  const start = api.requests.length
  const page = await field.search.loadSuggestions('', { signal, terms: [], field, pageIndex: 0 })
  assert.equal(page.hasMore, true)
  assert.equal(page.items.length, 21)
  assert.equal(api.requests.at(-1)[1].terms.some(term => term.column === 'keyword'), false)
  api.respond({ status: 200, result: [entry('B', 'b')] })
  const last = await field.search.loadSuggestions('', { signal, terms: [], field, pageIndex: 1 })
  assert.equal(last.hasMore, false)
  assert.equal(api.requests.at(-1)[1].pageIndex, 1)
  assert.equal(api.requests.at(-1)[1].pageSize, 20)
  assert.equal(api.requests.length - start, 2)
})

test('catalog fields use common recommendations and expose numeric and date ranges with translations', () => {
  for (const type of ['double', 'long', 'date']) {
    const value = entry('A', 'a'); value.metadata.valueType = { type, unit: type === 'long' ? 's' : undefined }
    const field = api.latestCatalogSchema('semantic.' + value.id, value, t)
    assert.equal(field.search.defaultTermType, undefined)
    const operators = (field.search.termOptions || field.search.termTypeOptions)
      .map(option => api.normalizeTermTypeOption(typeof option === 'string' ? { value: option } : option))
    assert.ok(operators.some(option => option.value === 'gt'))
    assert.ok(operators.some(option => option.value === 'exists'))
    assert.equal(api.getRecommendedConditionTermType(field, operators), type === 'date' ? 'btw' : 'gt')
    assert.ok(field.search.termTypeOptions.includes('btw'))
    assert.ok(field.search.termTypeOptions.includes('nbtw'))
    const terms = [{ column: field.dataIndex, termType: 'btw', value: [0, 30] }]
    assert.deepEqual(api.buildQueryFilter(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(terms, [field]), []), []).terms[0].value, [0, 30])
    const saved = [{ column: field.dataIndex, termType: 'eq', value: 0 }]
    assert.equal(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(saved, [field]), [field])[0].termType, 'eq')
    for (const locale of ['zh', 'en', 'ja']) {
      const text = JSON.parse(readFileSync(resolve(root, `locales/lang/${locale}.json`), 'utf8'))
      for (const option of field.search.termTypeOptions) assert.ok(text[`LatestValue.operator.${option}`], `${locale}: ${option}`)
    }
  }
})
