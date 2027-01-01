import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const root = resolve(import.meta.dirname, '..')
const core = process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')
const result = await build({ stdin: { resolveDir: root, contents: `export * from './views/device/list/hooks/latestCatalogField'; export * from './views/device/list/hooks/latestStateDuration'; export * from '${core}/components/ConditionFilter/utils'; export { getRecommendedConditionTermType } from '${core}/components/ConditionFilter/schema'; export { normalizeTermTypeOption } from '${core}/components/Search/Filter/setting'; export * from 'catalog-fixture'` },
  bundle: true, write: false, format: 'esm', platform: 'node', plugins: [{ name: 'catalog-boundaries', setup(plugin) {
    plugin.onResolve({ filter: /CatalogFieldHelp\.vue$/ }, () => ({ path: 'help', namespace: 'help' }))
    plugin.onLoad({ filter: /.*/, namespace: 'help' }, () => ({ contents: 'export default function CatalogFieldHelp() {}' }))
    plugin.onResolve({ filter: /^@jetlinks-web-core\/api\/relation-objects$/ }, () => ({ path: resolve(core, 'api/relation-objects.ts') }))
    plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/I18n$/ }, () => ({ path: resolve(core, 'components/I18n/text.ts') }))
    plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/ConditionFilter$/ }, () => ({ path: resolve(core, 'components/ConditionFilter/querySpec.ts') }))
    plugin.onResolve({ filter: /^(catalog-fixture|@jetlinks-web\/core|@jetlinks-web\/utils|@jetlinks-web-core\/locales)$/ }, () => ({ path: 'fixture', namespace: 'catalog' }))
    plugin.onLoad({ filter: /.*/, namespace: 'catalog' }, () => ({ contents: `
      export const requests=[]; export let response;
      export const respond=value=>response=value;
      export const request={post:async(...args)=>{requests.push(args);return typeof response==='function'?response(...args):response}};
      export const randomString=()=>Math.random().toString();
      export const locale={value:'zh'};
      export default {global:{t:key=>key,locale}};` }))
  } }] })
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
globalThis.window = { btoa, atob }
const entry = (owner, id) => ({ id: id.repeat(64), thingId: owner, thingType: 'product', ownerKey: id.repeat(32),
  memberId: 'temp', memberType: 'property', memberKey: 'property/temp', name: '温度', semanticKey: 'c'.repeat(64),
  metadata: { valueType: { type: 'double', unit: '℃' } }, sourceKey: 's'.repeat(64), objectName: `产品${owner}` })
const translator = locale => {
  const messages = JSON.parse(readFileSync(resolve(root, `locales/lang/${locale.split('-')[0]}.json`), 'utf8'))
  return (key, values = {}) => Object.entries(values).reduce((text, [name, value]) =>
    text.replaceAll(`{${name}}`, String(value)), messages[key] || key)
}
const t = translator('zh')
const flattenTerms = terms => terms.flatMap(term => [term, ...flattenTerms(term.terms || [])])
const typeMetadataQuery = query => {
  const terms = flattenTerms(query.terms)
  return !terms.some(term => term.column === 'keyword')
}
const fixedTypeQuery = query => query.terms.some(term => term.column === 'definitionScope' && term.value === 'type')
const respondCandidates = entries => api.respond((_url, query) => ({ status: 200,
  result: fixedTypeQuery(query) ? entries.filter(entry => entry.definitionScope === 'type' && entry.thingType === 'device') : entries }))
const stateEntry = () => ({ ...entry('unused', 'e'), definitionScope: 'type', thingType: 'device', thingId: null,
  objectName: '设备', name: '设备状态', memberId: 'state', memberKey: 'property/state',
  metadata: { expands: { valueSemantics: 'state', latestData: { namespace: 'platform' } },
    valueType: { type: 'enum', elements: [{ value: 'offline', text: '离线' }, { value: 'online', text: '在线' }] } } })

test('metadata translations drive enum choices, duration intent and examples across languages', () => {
  const value = stateEntry()
  value.metadata.expands.i18nMessages = { name: { en: 'Device state', ja: 'デバイス状態' } }
  value.metadata.valueType.elements[0].textI18n = { en: 'Offline', ja: 'オフライン' }
  value.metadata.valueType.elements[1].textI18n = { en: 'Online', ja: 'オンライン' }
  const original = structuredClone(value)
  try {
    for (const [language, label] of [['zh', '离线'], ['en-US', 'Offline'], ['ja', 'オフライン']]) {
      api.locale.value = language
      const translate = translator(language)
      const schema = api.latestCatalogSchema('semantic.' + value.id, value, translate)
      assert.equal(schema.description, translate('LatestValue.currentState'))
      assert.equal(schema.help().props.stateful, true)
      assert.equal(schema.search.options[0].label, label)
      assert.match(schema.example, new RegExp(label))
      const duration = api.latestCatalogDurationFields('semantic.' + value.id, value, translate)[0]
      assert.match(duration.title, new RegExp(label))
      assert.equal(duration.description, translate('LatestValue.stateDurationDescription', { state: label }))
      assert.ok(duration.description.includes(label))
      const term = api.buildQueryFilter([{ column: duration.dataIndex, termType: 'gt', value: 86400000 }], [duration]).terms[0]
      assert.equal(term.value.find(term => term.column === 'value').value, 'offline')
      assert.equal(term.value.find(term => term.column === 'duration').value, 86400000)
    }
    api.locale.value = 'fr'
    assert.equal(api.latestCatalogSchema('semantic.' + value.id, value, t).search.options[0].label, '离线')
    assert.deepEqual(value, original)
  } finally { api.locale.value = 'zh' }
})

test('boolean metadata option labels are translated while query values remain boolean', () => {
  const value = entry('A', 'a')
  value.metadata.valueType = { type: 'boolean', trueText: '正常', falseText: '禁用',
    expands: { i18nMessages: { trueText: { en: 'Active' }, falseText: { en: 'Disabled' } } } }
  try {
    api.locale.value = 'en'
    assert.deepEqual(api.latestCatalogSchema('semantic.' + value.id, value, t).search.options,
      [{ value: true, label: 'Active' }, { value: false, label: 'Disabled' }])
    api.locale.value = 'ja'
    assert.deepEqual(api.latestCatalogSchema('semantic.' + value.id, value, t).search.options,
      [{ value: true, label: '正常' }, { value: false, label: '禁用' }])
  } finally { api.locale.value = 'zh' }
})

test('keyword discovery returns one comparable group and both explicit sources without requiring a product', async () => {
  respondCandidates([entry('A', 'a'), entry('B', 'b')])
  const field = api.createLatestCatalogField(t)
  const signal = new AbortController().signal
  const before = api.requests.length
  const { items: candidates } = await field.search.loadSuggestions('温度', { signal, terms: [], field })
  assert.equal(candidates.length, 3)
  assert.equal(candidates[0].field.dataIndex, 'semantic.group.' + 'c'.repeat(64))
  assert.equal(candidates[0].title, '温度（不限产品） · ℃')
  assert.equal(candidates[0].description, '设备属性 · 最新值')
  assert.equal(candidates[0].field.example, '例如：温度 > 40 ℃')
  assert.equal(candidates[1].description, '产品A · 设备属性 · 最新值')
  assert.equal(candidates[2].description, '产品B · 设备属性 · 最新值')
  assert.equal(candidates[1].field.icon, 'DashboardOutlined')
  const help = candidates[1].field.help()
  assert.equal(help.props.column, candidates[1].key)
  assert.equal(help.props.entry.thingId, 'A')
  const [url, query, options] = api.requests.slice(before).find(([, query]) => !typeMetadataQuery(query))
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
  respondCandidates([definition('a', 'd'), definition('c', 'e')])
  const field = api.createLatestCatalogField(t)
  const { items: candidates } = await field.search.loadSuggestions('离线时长', { signal: new AbortController().signal, terms: [], field })
  assert.equal(candidates.length, 2)
  assert.equal(candidates[0].key, 'semantic.' + 'd'.repeat(64))
  assert.equal(candidates[0].title, '近1小时离线时长 · s')
  assert.equal(candidates[0].description, '设备状态时长 a · 最新计算结果')
  assert.deepEqual(candidates.map(item => item.field.title), ['近1小时离线时长（设备状态时长 a）', '近1小时离线时长（设备状态时长 c）'])
  assert.equal(candidates[0].field.description, '最新计算结果 · s')
  assert.equal(candidates[0].field.search.componentProps.addonAfter, 's')
  assert.equal(candidates[0].field.help().props.metric, true)
  assert.equal(candidates[0].field.icon, 'FunctionOutlined')
  const column = candidates[0].key
  api.respond({ status: 200, result: [{ reference: { column }, declaration: { ...definition('a', 'd'), semanticKey: '8'.repeat(64) } }] })
  const restored = await field.search.resolveFields([column], { signal: new AbortController().signal })
  assert.equal(restored[0].title, candidates[0].field.title)
  assert.equal(restored[0].search.componentProps.addonAfter, 's')
  respondCandidates([definition('a', 'd'), { ...definition('c', 'e'), semanticKey: '8'.repeat(64) }])
  const { items: distinct } = await field.search.loadSuggestions('离线时长', { signal: new AbortController().signal, terms: [], field })
  assert.equal(distinct.length, 2, 'different declared meanings are not merged by their display names')
  assert.equal(distinct[0].key, candidates[0].key, 'calculation meaning does not change the selected field reference')
})

test('metrics without a distinct display source omit raw identifiers and duplicate names', async () => {
  for (const objectName of [undefined, '   ', '  压力  ']) {
    const value = { ...entry('private-key', 'a'), name: '压力', thingType: 'metric-template', objectName,
      metadata: { valueType: { type: 'float', unit: 'kPa' } } }
    respondCandidates([value])
    const field = api.createLatestCatalogField(t)
    const { items: [item] } = await field.search.loadSuggestions('', { signal: new AbortController().signal, terms: [], field })
    assert.equal(item.title, '压力 · kPa')
    assert.equal(item.description, '最新计算结果')
    assert.equal(item.field.title, '压力')
  }
})

test('a stateful metric qualifies its duration with the template only once', () => {
  const value = { ...entry('A', 'a'), thingType: 'metric-template', name: '负载', objectName: '产能分析',
    metadata: { expands: { valueSemantics: 'state' }, valueType: { type: 'boolean', trueText: '超限' } } }
  const [duration] = api.latestCatalogDurationFields('semantic.' + value.id, value, t)
  assert.equal(duration.title, '超限时长 · 负载（产能分析）')
  assert.equal(duration.description, '从本次进入“超限”状态时算起')
})

test('tag candidates reuse string conditions, route encoding and source help', async () => {
  const value = { ...entry('A', 'a'), name: '安装区域', memberType: 'tag', memberKey: 'tag/area', semanticKey: undefined,
    metadata: { valueType: { type: 'string' } } }
  respondCandidates([value])
  const field = api.createLatestCatalogField(t)
  const { items: [candidate] } = await field.search.loadSuggestions('区域', { signal: new AbortController().signal, terms: [], field })
  assert.equal(candidate.description, '产品A · 设备标签 · 最新值')
  assert.equal(candidate.field.icon, 'TagOutlined')
  assert.equal(candidate.field.search.type, 'string')
  assert.ok(candidate.field.search.termTypeOptions.includes('in'))
  assert.ok(candidate.field.search.termTypeOptions.includes('like'))
  assert.equal(candidate.field.help().props.entry.memberType, 'tag')
  const terms = [{ column: candidate.key, termType: 'in', value: ['north', 'south'] }]
  assert.deepEqual(api.buildQueryFilter(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(terms, [candidate.field]), []), []).terms[0].value, ['north', 'south'])
  for (const locale of ['zh', 'en', 'ja']) {
    const messages = JSON.parse(readFileSync(resolve(root, `locales/lang/${locale}.json`), 'utf8'))
    for (const key of ['tag', 'help.tag']) assert.ok(messages[`LatestValue.${key}`])
    const group = api.latestCatalogSchema('semantic.group.area', value, key => messages[key])
    assert.equal(group.description, `${messages['LatestValue.tag']} · ${messages['LatestValue.currentValue']}`)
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
  respondCandidates(first)
  const start = api.requests.length
  const page = await field.search.loadSuggestions('', { signal, terms: [], field, pageIndex: 0 })
  assert.equal(page.hasMore, true)
  assert.equal(page.items.length, 21)
  assert.ok(api.requests.slice(start).every(([, query]) => flattenTerms(query.terms).every(term => term.column !== 'keyword')))
  respondCandidates([entry('B', 'b')])
  const last = await field.search.loadSuggestions('', { signal, terms: [], field, pageIndex: 1 })
  assert.equal(last.hasMore, false)
  const requests = api.requests.slice(start)
  assert.equal(requests.length, 4)
  for (const requestIndex of [0, 1]) {
    const scoped = requests.filter((_, index) => index % 2 === requestIndex)
    assert.equal(scoped.length, 2, 'each page independently reads two authorized declaration scopes')
    assert.deepEqual(scoped.map(([, query]) => query.pageIndex), [0, 1])
    assert.ok(scoped.every(([url, query]) => url === '/relation/objects/catalog/_query/no-paging' && query.pageSize === 20))
    assert.ok(scoped.every(([, query]) => flattenTerms(query.terms).some(term => term.column === 'sourceKey' && term.termType === 'notnull')))
    assert.ok(scoped.every(([, query]) => flattenTerms(query.terms).some(term => term.column === 'definitionScope' && term.value === 'type')))
  }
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

test('type state is discovered once without a product or an instance and keeps its original enum values', async () => {
  const state = stateEntry()
  respondCandidates([state])
  const field = api.createLatestCatalogField(t)
  const before = api.requests.length
  const page = await field.search.loadSuggestions('状态', { signal: new AbortController().signal, terms: [], field })
  assert.equal(page.items.filter(item => item.key === `semantic.${state.id}`).length, 1, 'both catalog scopes must deduplicate the same original type field')
  assert.equal(page.items.filter(item => item.key.startsWith(`semantic.${state.id}.duration.`)).length, 2)
  const candidate = page.items.find(item => item.key === `semantic.${state.id}`)
  assert.equal(candidate.key, `semantic.${state.id}`)
  assert.equal(candidate.field.title, '设备状态')
  assert.equal(candidate.description, '当前状态')
  assert.deepEqual(candidate.field.search.options.map(option => option.value), ['offline', 'online'])
  const latest = candidate.field.search
  assert.equal(latest.nestedTermType, 'latest')
  assert.deepEqual(latest.nestedFields.map(child => child.title), ['最新值', '记录时间', '已持续时长', '状态开始时间'])
  assert.equal(latest.termOptions.find(option => option.value === 'latest').label, '组合筛选')
  assert.deepEqual(latest.nestedFields.map(child => child.dataIndex), ['value', 'timestamp', 'duration', 'valueSince'])
  assert.equal(latest.nestedFields.find(child => child.dataIndex === 'duration').search.type, 'duration')
  const requests = api.requests.slice(before)
  assert.ok(requests.every(([, query]) => !flattenTerms(query.terms).some(term => term.column === 'thingId' || term.column === 'productId')))
  assert.equal(requests.length, 3, 'discovery reads three bounded declaration scopes without fetching instances or products')
})

test('only an explicitly maintained scalar state exposes continuous duration and value-since conditions', () => {
  const sampled = entry('A', 'a')
  const regular = api.latestCatalogSchema(`semantic.${sampled.id}`, sampled, t)
  assert.equal(regular.search.nestedTermType, 'latest')
  assert.deepEqual(regular.search.nestedFields.map(child => child.dataIndex), ['value', 'timestamp'])
  const statusNameOnly = { ...sampled, name: '离线状态', metadata: { valueType: { type: 'boolean' } } }
  assert.deepEqual(api.latestCatalogSchema(`semantic.${sampled.id}`, statusNameOnly, t).search.nestedFields.map(child => child.dataIndex), ['value', 'timestamp'])
  const state = { ...sampled, metadata: { valueType: { type: 'boolean' }, expands: { valueSemantics: 'state' } } }
  const fields = api.latestCatalogSchema(`semantic.${sampled.id}`, state, t).search.nestedFields
  assert.deepEqual(fields.find(child => child.dataIndex === 'value').search.options.map(option => option.value), [true, false])
  assert.equal(fields.find(child => child.dataIndex === 'duration').search.defaultTermType, 'gt')
  assert.ok(fields.some(child => child.dataIndex === 'valueSince'))
})

test('ordinary latest-value and source-time predicates share one wire condition through route restoration', () => {
  const value = entry('A', 'a')
  const field = api.latestCatalogSchema(`semantic.${value.id}`, value, t)
  const input = [{ column: field.dataIndex, termType: 'latest', value: [
    { column: 'value', termType: 'eq', value: 0 },
    { column: 'timestamp', termType: 'btw', value: [0, 1000], type: 'and' },
  ] }]
  const q = api.encodeConditionFilterQuery(input, [field])
  const restored = api.decodeConditionFilterQuery(q, [])
  assert.equal(restored[0].column, field.dataIndex, 'a shared query must retain its semantic reference before the catalog schema is loaded')
  assert.deepEqual(api.buildQueryFilter(restored, [field]).terms, input)
})

test('one state-duration candidate only edits elapsed time and submits the existing fixed-state predicate', () => {
  const source = stateEntry(), column = `semantic.${source.id}`
  const fields = api.latestCatalogDurationFields(column, source, t)
  assert.equal(fields.length, 2)
  const offline = fields.find(field => api.parseStateDurationColumn(field.dataIndex)?.state === 'offline')
  assert.equal(offline.title, '离线时长')
  assert.equal(offline.search.type, 'duration')
  assert.equal(offline.search.defaultTermType, 'gt')
  assert.equal(offline.search.nestedFields, undefined)
  assert.equal(offline.search.termTypeOptions.includes('latest'), false)
  assert.equal(offline.description, '从本次进入“离线”状态时算起')
  const help = offline.help()
  assert.equal(help.props.stateLabel, '离线')
  assert.equal(help.props.column, column, 'source help stays bound to the original declaration, not the editing alias')
  const wire = api.buildQueryFilter([{ column: offline.dataIndex, termType: 'gt', value: 86400000 }], [offline]).terms
  assert.equal(wire[0].column, column)
  assert.equal(wire[0].termType, 'latest')
  assert.deepEqual(wire[0].value.map(({ column, termType, value }) => ({ column, termType, value })), [
    { column: 'value', termType: 'eq', value: 'offline' }, { column: 'duration', termType: 'gt', value: 86400000 },
  ])
  const sampled = { ...source, metadata: { ...source.metadata, expands: {} } }
  assert.deepEqual(api.latestCatalogDurationFields(column, sampled, t), [])
  const numeric = { ...source, metadata: { ...source.metadata, valueType: { type: 'long' } } }
  assert.deepEqual(api.latestCatalogDurationFields(column, numeric, t), [], 'an unbounded scalar must not invent a state menu')
  const boolean = { ...source, metadata: { ...source.metadata, valueType: { type: 'boolean' } } }
  assert.deepEqual(api.latestCatalogDurationFields(column, boolean, t).map(field => api.parseStateDurationColumn(field.dataIndex).state), [true, false])
})

test('direct duration search reads three authorized declaration scopes and locally matches derived labels', async () => {
  const source = stateEntry()
  api.respond((_url, query) => ({ status: 200, result: typeMetadataQuery(query) ? [source] : [] }))
  const field = api.createLatestCatalogField(t), signal = new AbortController().signal, start = api.requests.length
  const { items, hasMore } = await field.search.loadSuggestions('离线时长', { signal, terms: [], field })
  assert.equal(items.length, 1)
  assert.equal(items[0].title, '离线时长')
  assert.equal(api.parseStateDurationColumn(items[0].key).state, 'offline')
  assert.equal(items[0].field.search.type, 'duration')
  assert.equal(hasMore, false)
  const requests = api.requests.slice(start)
  assert.equal(requests.length, 3)
  for (const [url, query, options] of requests) {
    assert.equal(url, '/relation/objects/catalog/_query/no-paging')
    assert.equal(query.pageSize, 20)
    assert.equal(options.signal, signal)
    const keyword = flattenTerms(query.terms).find(term => term.column === 'keyword')
    assert.equal(keyword?.value, typeMetadataQuery(query) ? undefined : '离线时长')
  }
})

test('cold duration fields batch-describe each original source once and never fabricate removed state values', async () => {
  const source = stateEntry(), base = `semantic.${source.id}`
  const offline = api.stateDurationColumn(base, 'offline'), online = api.stateDurationColumn(base, 'online')
  api.respond({ status: 200, result: [{ reference: { column: base }, declaration: source }] })
  const field = api.createLatestCatalogField(t), start = api.requests.length
  const resolved = await field.search.resolveFields([offline, online, base, offline], { signal: new AbortController().signal })
  assert.deepEqual(new Set(resolved.map(item => item.dataIndex)), new Set([offline, online, base]))
  assert.equal(api.requests.length - start, 1)
  assert.deepEqual(api.requests.at(-1)[1], [base])
  assert.equal(api.requests.at(-1)[0], '/relation/objects/catalog/fields/_describe')
  const encoded = api.encodeConditionFilterQuery(api.expandStateDurationTerms([{ column: offline, termType: 'gt', value: 86400000 }]), [])
  const restored = api.collapseStateDurationTerms(api.decodeConditionFilterQuery(encoded, []))
  assert.equal(restored[0].column, offline)
  const removed = { ...source, metadata: { ...source.metadata, valueType: { type: 'enum', elements: [{ value: 'online', text: '在线' }] } } }
  api.respond({ status: 200, result: [{ reference: { column: base }, declaration: removed }] })
  assert.deepEqual(await field.search.resolveFields([offline], { signal: new AbortController().signal }), [])
  api.respond({ status: 200, result: [{ reference: { column: base }, declaration: { ...source, sourceKey: null } }] })
  assert.deepEqual(await field.search.resolveFields([offline], { signal: new AbortController().signal }), [])
  api.respond({ status: 200, result: [] })
  assert.deepEqual(await field.search.resolveFields([offline], { signal: new AbortController().signal }), [])
})

test('former string and numeric state queries restore and resubmit without inventing finite candidates', async () => {
  for (const [type, value, incompatible] of [['string', 'paused', 2], ['long', 2, 'paused']]) {
    const source = { ...stateEntry(), metadata: { expands: { valueSemantics: 'state' }, valueType: { type } } }
    const base = `semantic.${source.id}`
    const canonical = [{ column: 'name', termType: 'eq', value: 'plant' }, { column: base, termType: 'latest', type: 'or', value: [
      { column: 'value', termType: 'eq', value },
      { column: 'duration', termType: 'gt', value: 86400000, type: 'and' },
    ] }]
    const restored = api.collapseStateDurationTerms(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(canonical, []), []))
    api.respond({ status: 200, result: [{ reference: { column: base }, declaration: source }] })
    const field = api.createLatestCatalogField(t)
    const fields = await field.search.resolveFields([restored[1].column], { signal: new AbortController().signal })
    assert.equal(fields.length, 1)
    assert.deepEqual(api.buildQueryFilter(restored, fields).terms, canonical)
    assert.deepEqual(api.latestCatalogDurationFields(base, source, t), [])
    assert.deepEqual(await field.search.resolveFields([api.stateDurationColumn(base, incompatible)], { signal: new AbortController().signal }), [])
    api.respond({ status: 200, result: [{ reference: { column: base }, declaration: { ...source, metadata: { ...source.metadata, expands: {} } } }] })
    assert.deepEqual(await field.search.resolveFields([restored[1].column], { signal: new AbortController().signal }), [])
  }
})

const productState = (owner, id, name, semanticKey) => ({
  ...entry(owner, id), name, semanticKey, memberId: id, memberKey: 'property/' + id, sourceKey: id.repeat(64),
  metadata: { expands: { valueSemantics: 'state' },
    valueType: { type: 'enum', elements: [{ value: 'fault', text: '故障' }] } },
})

test('equal state labels on different product fields keep their own names and query columns', async () => {
  const motor = productState('A', 'a', '电机状态')
  const valve = productState('A', 'b', '阀门状态')
  api.respond((_url, query) => ({ status: 200, result: !fixedTypeQuery(query) && typeMetadataQuery(query) ? [motor, valve] : [] }))
  const field = api.createLatestCatalogField(t)
  const context = { signal: new AbortController().signal, terms: [], field }
  const { items } = await field.search.loadSuggestions('故障时长', context)
  assert.deepEqual(items.map(item => item.title), ['故障时长 · 电机状态（产品A）', '故障时长 · 阀门状态（产品A）'])
  assert.ok(items.every(item => item.description === '从本次进入“故障”状态时算起'))
  const result = await field.search.loadSuggestions('阀门状态', context)
  assert.deepEqual(result.items.map(item => item.key), [items[1].key])
  assert.equal(api.parseStateDurationColumn(items[1].key).column, 'semantic.' + valve.id)
})

test('grouped durations keep their scope when the representative product changes on share restore', async () => {
  const semanticKey = 'c'.repeat(64)
  const a = productState('A', 'a', '电机状态', semanticKey)
  const b = productState('B', 'b', '电机状态', semanticKey)
  api.respond((_url, query) => ({ status: 200, result: !fixedTypeQuery(query) && typeMetadataQuery(query) ? [b, a] : [] }))
  const field = api.createLatestCatalogField(t)
  const context = { signal: new AbortController().signal, terms: [], field }
  const { items } = await field.search.loadSuggestions('故障时长', context)
  assert.deepEqual(items.map(item => item.title), [
    '故障时长 · 电机状态（不限产品）', '故障时长 · 电机状态（产品B）', '故障时长 · 电机状态（产品A）',
  ])
  const grouped = await field.search.loadSuggestions('不限产品', context)
  assert.deepEqual(grouped.items.map(item => item.key), [items[0].key])
  const selected = items.slice(0, 2)
  const query = api.buildQueryFilter(selected.map(item => ({ column: item.key, termType: 'gt', value: 60000 })),
    selected.map(item => item.field)).terms
  assert.deepEqual(query.map(term => term.column), ['semantic.group.' + semanticKey, 'semantic.' + b.id])
  const decoded = api.collapseStateDurationTerms(api.decodeConditionFilterQuery(api.encodeConditionFilterQuery(query, []), []))
  api.respond({ status: 200, result: [
    { reference: { column: query[0].column }, declaration: a },
    { reference: { column: query[1].column }, declaration: b },
  ] })
  const restored = await field.search.resolveFields(decoded.map(term => term.column), context)
  assert.deepEqual(restored.map(item => item.title), selected.map(item => item.title))
  assert.deepEqual(api.buildQueryFilter(decoded, restored).terms, query)
})

test('ordinary suggestions and selected fields share localized metadata names and units', async () => {
  const value = entry('A', 'a')
  value.i18nName = '温度'
  value.metadata.expands = { i18nMessages: { name: { en: 'Temperature', ja: '温度センサー' } } }
  respondCandidates([value])
  try {
    for (const [locale, expected] of [['en-US', 'Temperature'], ['ja', '温度センサー'], ['zh', '温度']]) {
      api.locale.value = locale
      const translate = translator(locale)
      const field = api.createLatestCatalogField(translate)
      const { items: [group, single] } = await field.search.loadSuggestions('', { signal: new AbortController().signal, terms: [], field })
      assert.equal(single.title, `${expected} · ℃`)
      assert.equal(single.field.title, translate('LatestValue.fromSource', { field: expected, source: value.objectName }))
      assert.equal(single.field.search.componentProps.addonAfter, '℃')
      assert.equal(group.title, translate('LatestValue.anyProduct', { field: expected }) + ' · ℃')
      assert.equal(group.field.title, translate('LatestValue.anyProduct', { field: expected }))
      assert.equal(group.field.search.componentProps.addonAfter, '℃')
    }
  } finally { api.locale.value = 'zh' }
})

test('localized boolean durations combine the state label with the field name without changing false', () => {
  const source = productState('A', 'a', '电机开关')
  source.metadata.expands.i18nMessages = { name: { en: 'Motor switch' } }
  source.metadata.valueType = { type: 'boolean', expands: { i18nMessages: { falseText: { en: 'Off' } } } }
  const translate = translator('en')
  try {
    api.locale.value = 'en'
    const fields = api.latestCatalogDurationFields('semantic.' + source.id, source, translate)
    const off = fields.find(item => api.parseStateDurationColumn(item.dataIndex).state === false)
    assert.equal(off.title, 'Off duration · Motor switch (产品A)')
    assert.equal(off.help().props.stateLabel, 'Off')
  } finally { api.locale.value = 'zh' }
})

test('derived product-state names are discoverable without matching the original field name', async () => {
  const source = productState('P', 'e', '运行模式')
  api.respond((_url, query) => ({ status: 200, result: !fixedTypeQuery(query) && typeMetadataQuery(query) ? [source, entry('A', 'a')] : [] }))
  const field = api.createLatestCatalogField(t), start = api.requests.length
  const { items, hasMore } = await field.search.loadSuggestions('故障时长', { signal: new AbortController().signal, terms: [], field })
  assert.equal(items.length, 1)
  assert.equal(api.parseStateDurationColumn(items[0].key).state, 'fault')
  assert.match(items[0].title, /故障时长/)
  assert.equal(hasMore, false)
  const queries = api.requests.slice(start).map(([, query]) => query)
  assert.equal(queries.length, 3)
  assert.deepEqual(queries[0].terms, queries[2].terms.filter(term => term.column !== 'keyword'))
  assert.ok(flattenTerms(queries[0].terms).some(term => term.column === 'thingType' && term.value.includes('product')))
})

test('unmatched declaration pages retain bounded continuation without leaking ordinary candidates', async () => {
  const declarations = Array.from({ length: 20 }, (_, index) => ({ ...entry('P', 'a'), id: index.toString(16).padStart(64, '0') }))
  api.respond((_url, query) => ({ status: 200, result: !fixedTypeQuery(query) && typeMetadataQuery(query) ? declarations : [] }))
  const field = api.createLatestCatalogField(t), start = api.requests.length
  const result = await field.search.loadSuggestions('故障时长', { signal: new AbortController().signal, pageIndex: 3, terms: [], field })
  assert.deepEqual(result.items, [])
  assert.equal(result.hasMore, true)
  assert.equal(api.requests.length - start, 3)
  for (const [, query] of api.requests.slice(start)) {
    assert.equal(query.pageIndex, 3)
    assert.equal(query.pageSize, 20)
  }
})

test('fixed type states remain discoverable before a full ordinary page and matching history metrics', async () => {
  const source = stateEntry()
  const ordinary = Array.from({ length: 20 }, (_, index) => ({ ...entry('P', 'a'), id: index.toString(16).padStart(64, '0') }))
  const historical = { ...entry('M', 'f'), thingType: 'metric-template', name: '近1小时离线时长', semanticKey: undefined,
    metadata: { valueType: { type: 'long' } } }
  api.respond((_url, query) => ({ status: 200, result: fixedTypeQuery(query) ? [source]
    : typeMetadataQuery(query) ? ordinary : [historical] }))
  const field = api.createLatestCatalogField(t), start = api.requests.length
  const { items, hasMore } = await field.search.loadSuggestions('离线时长', { signal: new AbortController().signal, pageIndex: 0, terms: [], field })
  assert.equal(items.length, 2)
  assert.equal(items[0].title, '离线时长')
  assert.equal(api.parseStateDurationColumn(items[0].key).state, 'offline')
  assert.equal(items[1].title, historical.name)
  assert.equal(hasMore, true)
  const requests = api.requests.slice(start)
  assert.equal(requests.length, 3)
  assert.ok(requests.every(([, query]) => query.pageIndex === 0 && query.pageSize === 20))
  assert.ok(requests.every(([, query]) => flattenTerms(query.terms).some(term => term.column === 'sourceKey' && term.termType === 'notnull')))
})
