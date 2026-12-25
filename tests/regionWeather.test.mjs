import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
function load(filename, dependencies = {}) {
  const regions = dependencies['@device-manager-ui/api/geo/region']
  if (regions?.getRegionList && !regions.streamRegionList) regions.streamRegionList = async (query, batch, signal) => {
    const response = await regions.getRegionList(query)
    signal.throwIfAborted()
    if (!response.success) throw Error('Regions unavailable')
    batch(response.result || [])
  }
  const { code } = transformSync(readFileSync(filename, 'utf8'), { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  return module.exports
}

const renderer = vue.createRenderer({
  createElement: () => ({ children: [] }), createText: text => ({ text }), createComment: () => ({}),
  insert: (child, parent) => { parent.children?.push(child) }, remove: () => {},
  setText: () => {}, setElementText: () => {}, parentNode: () => null, nextSibling: () => null, patchProp: () => {},
})
function mount(setup) {
  let state
  const app = renderer.createApp({ setup() { state = setup(); return () => vue.h('div') } })
  app.mount({ children: [] })
  return { state, unmount: () => app.unmount() }
}
const flush = async () => { await Promise.resolve(); await vue.nextTick(); await Promise.resolve() }

test('GeoJSON loading keeps the latest region, preserves errors, and releases registered geometry', async () => {
  const filename = resolve(root, 'views/resources/Region/MapTool/RegionGeoJsonView.vue')
  const script = compileScript(parse(readFileSync(filename, 'utf8'), { filename }).descriptor, { id: filename }).content
  const { code } = transformSync(script, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }, pending = [], registered = []
  const dependencies = {
    vue, 'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { theme: { useToken: () => ({ token: vue.ref({}) }) } },
    '@ant-design/icons-vue': {}, '@jetlinks-web-core/components/Echarts': {},
    'echarts/core': { use: () => {}, registerMap: (name, data) => registered.push(data) },
    'echarts/charts': {}, 'echarts/components': {},
    '@device-manager-ui/api/geo/region': { getBuiltinGeography: code => new Promise((resolve, reject) => pending.push({ code, resolve, reject })) },
    './regionGeoJson': load(resolve(root, 'views/resources/Region/MapTool/regionGeoJson.ts')),
  }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  const props = vue.reactive({ code: '500000', builtin: true, name: 'Region' })
  const mounted = mount(() => module.exports.default.setup(props, { expose: () => {} }))
  const triangle = { type: 'Polygon', coordinates: [[[106, 29], [107, 29], [107, 30]]] }
  props.code = '510000'; await flush()
  pending[1].resolve({ success: true, result: triangle }); await flush()
  assert.ok(mounted.state.data.value)
  pending[0].reject({ response: { status: 403 } }); await flush()
  assert.equal(mounted.state.failed.value, false)
  let loading = mounted.state.load()
  pending[2].reject({ response: { status: 404 } }); await loading
  assert.equal(mounted.state.data.value, undefined); assert.equal(mounted.state.failed.value, false)
  loading = mounted.state.load()
  pending[3].reject({ response: { status: 403 } }); await loading
  assert.equal(mounted.state.failed.value, true)
  loading = mounted.state.load()
  pending[4].resolve({ success: true, result: {} }); await loading
  assert.equal(mounted.state.failed.value, true)
  loading = mounted.state.load()
  mounted.unmount()
  pending[5].resolve({ success: true, result: triangle }); await loading
  assert.deepEqual(registered.at(-1), { type: 'FeatureCollection', features: [] })
})

test('deleting the selected region ancestor restores a surviving selection', async () => {
  const child = { id: 'child', code: '00101', name: 'Child' }
  const events = []
  const confirmations = []
  const { useRegionTree } = load(resolve(root, 'views/resources/Region/LeftTree/useRegionTree.ts'), {
    vue,
    '@jetlinks-web-core/components': { i18nText: value => value },
    '@device-manager-ui/api/geo/region': {
      getRegionList: async () => ({ success: true, result: [{ id: 'parent', level: 1 }, { ...child, level: 2, parentId: 'parent' }, { id: 'other', code: '002', level: 1 }] }),
      getRegionDetail: async id => ({ success: true, result: { id, code: id === 'other' ? '002' : '001' } }),
      delRegion: async () => ({ success: true }),
    },
    '../hooks': { useArea: () => ({ areaTree: vue.ref([]) }), useRegion: () => ({}) },
    '@jetlinks-web/utils': { onlyMessage: () => {} },
    '@jetlinks-web/hooks': { usePermission: () => ({ hasPerm: vue.ref(true) }) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { Modal: { confirm: options => confirmations.push(options) } },
  })
  const mounted = mount(() => useRegionTree((...args) => events.push(args)))
  await flush()
  await mounted.state.areaSelect(['child'], { node: child })
  mounted.state.onNodeAction({ key: 'delete' }, { id: 'parent' })
  await confirmations[0].onOk()
  assert.deepEqual(mounted.state.selectedKeys.value, ['other'])
  assert.deepEqual(events.findLast(event => event[0] === 'select'), ['select', '002', { id: 'other', code: '002' }])
  mounted.unmount()
})

test('directory API selects basic columns and preserves detail and bounded partial-update endpoints', async () => {
  const calls = []
  const { ConcurrencyControl } = load(resolve(root, '../../jetlinks-web-core/src/utils/concurrency-control.ts'))
  const api = load(resolve(root, 'api/geo/region.ts'), {
    '@jetlinks-web/core': { request: {
      post: async (...args) => { calls.push(['post', ...args]); return { success: true } },
      get: async (...args) => { calls.push(['get', ...args]); return { success: true } },
      put: async (...args) => { calls.push(['put', ...args]); return { success: true } },
    } }, '@jetlinks-web-core/utils/concurrency-control': { ConcurrencyControl },
    '@jetlinks-web-core/utils/ndjson-precision': {},
  })
  await api.getRegionList({ paging: false, terms: [{ column: 'parentId', value: 'root' }] })
  assert.equal(calls[0][1], '/area/_query/no-paging')
  assert.deepEqual(calls[0][2].includes, ['id', 'parentId', 'name', 'state', 'fullName', 'i18nMessages', 'code', 'sortIndex', 'level'])
  assert.equal(calls[0][2].includes.includes('geoJson'), false)
  await api.getRegionDetail('a/b'); assert.equal(calls[1][1], '/area/a%2Fb')
  await api.updateRegionOrder([{ id: 'a', parentId: '', sortIndex: 1 }])
  assert.deepEqual(calls[2], ['put', '/area/a', { id: 'a', parentId: '', sortIndex: 1 }])
})

function regionDirectoryFixture(api, events = []) {
  const { useRegionTree } = load(resolve(root, 'views/resources/Region/LeftTree/useRegionTree.ts'), {
    vue, '@device-manager-ui/api/geo/region': { getRegionList: async () => ({ success: true, result: [] }), ...api },
    '../hooks': { useArea: () => ({ areaTree: vue.ref([]) }), useRegion: () => ({}) },
    '@jetlinks-web/utils': { onlyMessage: () => {} },
    '@jetlinks-web/hooks': { usePermission: () => ({ hasPerm: vue.ref(true) }) },
    '@jetlinks-web-core/components': { i18nText: (name, messages, locale) => messages?.[locale] || name },
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('en') }) },
    'ant-design-vue': { Modal: {} },
  })
  return mount(() => useRegionTree((...args) => events.push(args)))
}

test('disabled regions stay readable and state actions patch only the selected row without cascading', async () => {
  let disabled = true
  const writes = [], events = []
  const row = () => ({ id: 'root', name: 'Old region', level: 1, code: '500105', state: { value: disabled ? 'disabled' : 'enabled', text: disabled ? 'Disabled' : 'Enabled' } })
  const child = { id: 'child', parentId: 'root', name: 'Child', level: 2, state: { value: 'enabled', text: 'Enabled' } }
  const mounted = regionDirectoryFixture({
    getRegionList: async () => ({ success: true, result: [row(), child] }),
    getRegionDetail: async () => ({ success: true, result: row() }),
    updateRegion: async data => { writes.push(data); disabled = data.state === 'disabled'; return { success: true } },
  }, events)
  await flush()
  assert.equal(mounted.state.treeData.value[0].state.value, 'disabled')
  assert.equal(mounted.state.treeData.value[0].children[0].id, 'child')
  assert.ok(events.some(event => event[0] === 'select' && event[2]?.state?.value === 'disabled'))
  await mounted.state.onNodeAction({ key: 'state' }, row()); await flush()
  assert.deepEqual(writes, [{ id: 'root', state: 'enabled' }])
  assert.equal(mounted.state.treeData.value[0].state.value, 'enabled')
  await mounted.state.onNodeAction({ key: 'state' }, row()); await flush()
  assert.deepEqual(writes[1], { id: 'root', state: 'disabled' })
  assert.equal(mounted.state.treeData.value[0].children[0].state.value, 'enabled')
  assert.equal(mounted.state.changingStateId.value, undefined)
  mounted.unmount()
})

test('directory streams all basic rows once, opens two levels and identifies terminal nodes without lazy requests', async () => {
  const queries = [], details = []
  const rows = [
    { id: 'province', name: 'Province', level: 1 },
    { id: 'city', parentId: 'province', name: 'City', level: 2 },
    { id: 'county', parentId: 'city', name: 'County', level: 3 },
  ]
  const mounted = regionDirectoryFixture({
    getRegionList: async query => { queries.push(query); return { success: true, result: rows } },
    getRegionDetail: id => new Promise(resolve => details.push({ id, resolve })),
  })
  await flush()
  assert.equal(mounted.state.treeLoading.value, false)
  assert.equal(queries.length, 1)
  assert.equal(queries[0].terms, undefined)
  assert.deepEqual(mounted.state.expandedKeys.value, ['province', 'city'])
  assert.equal(mounted.state.treeData.value[0].children[0].children[0].id, 'county')
  assert.equal(mounted.state.treeData.value[0].children[0].children[0].children, undefined)
  assert.equal(mounted.state.treeData.value[0].children[0].children[0].isLeaf, true)
  assert.equal(mounted.state.onLoadData, undefined)
  await mounted.state.areaSelect(['province'], { node: rows[0] })
  assert.equal(details.length, 1, 'An already pending selection must not issue another request')
  details[0].resolve({ success: true, result: rows[0] }); await flush()
  await mounted.state.areaSelect(['province'], { node: rows[0] })
  assert.equal(details.length, 1, 'Clicking the current row again must not reload the pane')
  const reloaded = mounted.state.handleSearch(); await reloaded
  assert.equal(details.length, 2, 'An explicit reload must refresh the detail')
  mounted.unmount()
  details[1].resolve({ success: true, result: rows[0] }); await flush()
})

test('directory stages network chunks and commits once while refresh keeps the old tree and expansion stable', async () => {
  const pending = []
  const mounted = regionDirectoryFixture({
    streamRegionList: (_query, batch, signal) => new Promise(resolve => pending.push({ batch, signal, resolve })),
    getRegionDetail: async id => ({ success: true, result: { id, name: id } }),
  })
  const rootRow = { id: 'p', name: 'Province', level: 1 }, leaf = { id: 'c', parentId: 'p', name: 'County', level: 2 }
  pending[0].batch([rootRow]); await flush()
  assert.deepEqual(mounted.state.treeData.value, []); assert.equal(mounted.state.treeLoading.value, true)
  pending[0].batch([leaf]); pending[0].resolve(); await flush()
  assert.equal(mounted.state.treeData.value[0].children[0].isLeaf, true)
  assert.equal(vue.isProxy(mounted.state.treeData.value[0]), false)
  const previous = mounted.state.treeData.value
  mounted.state.expandedKeys.value = []
  const refresh = mounted.state.handleSearch()
  pending[1].batch([rootRow, leaf]); await flush()
  assert.equal(mounted.state.treeData.value, previous); assert.deepEqual(mounted.state.expandedKeys.value, [])
  pending[1].resolve(); await refresh
  assert.notEqual(mounted.state.treeData.value, previous); assert.deepEqual(mounted.state.expandedKeys.value, [])
  mounted.state.handleSearch(); mounted.unmount(); assert.equal(pending[2].signal.aborted, true)
})

test('directory detail requests discard old responses and edit the complete entity', async () => {
  const pending = [], events = []
  const mounted = regionDirectoryFixture({ getRegionDetail: id => new Promise((resolve, reject) => pending.push({ id, resolve, reject })) }, events)
  await flush()
  const rows = [{ id: 'a', name: 'A', code: '01' }, { id: 'b', name: 'B', code: '02' }]
  mounted.state.treeData.value = rows
  const first = mounted.state.areaSelect(['a'], { node: rows[0] })
  const second = mounted.state.areaSelect(['b'], { node: rows[1] })
  const detail = { ...rows[1], geoJson: { features: [] }, properties: { custom: 'retained' } }
  pending[1].resolve({ success: true, result: detail }); await second
  pending[0].resolve({ success: true, result: rows[0] }); await first
  assert.equal(events.findLast(event => event[0] === 'select')[2].id, 'b')
  const readingEvents = events.length
  mounted.state.editSelected()
  assert.equal(events.length, readingEvents)
  pending[2].resolve({ success: true, result: detail }); await flush()
  assert.equal(events.length, readingEvents, 'Opening an editor must not change the reading object or its loading state')
  assert.equal(mounted.state.current.value.properties.custom, 'retained')
  assert.deepEqual(vue.toRaw(mounted.state.current.value.geoJson), { features: [] })
  assert.equal(rows[1].geoJson, undefined)
  const failure = mounted.state.areaSelect(['a'], { node: rows[0] })
  pending[3].reject(new Error('denied')); await failure
  assert.equal(mounted.state.detailFailed.value, true)
  assert.deepEqual(events.findLast(event => event[0] === 'select'), ['select'])
  const retry = mounted.state.retrySelection()
  pending[4].resolve({ success: true, result: rows[0] }); await retry
  assert.equal(mounted.state.detailFailed.value, false)
  mounted.unmount()
})

test('late or failed editor reads preserve the current selection and reading content', async () => {
  const pending = [], events = []
  const mounted = regionDirectoryFixture({ getRegionDetail: id => new Promise((resolve, reject) => pending.push({ id, resolve, reject })) }, events)
  await flush()
  const a = { id: 'a', name: 'A' }, b = { id: 'b', name: 'B' }
  mounted.state.treeData.value = [a, b]
  const readA = mounted.state.areaSelect(['a'], { node: a })
  pending[0].resolve({ success: true, result: a }); await readA
  const editA = mounted.state.editSelected()
  const readB = mounted.state.areaSelect(['b'], { node: b })
  pending[2].resolve({ success: true, result: b }); await readB
  pending[1].resolve({ success: true, result: a }); await editA
  assert.equal(mounted.state.visible.value, false)
  assert.deepEqual(mounted.state.selectedKeys.value, ['b'])
  const readingEvents = events.length
  const editB = mounted.state.editSelected()
  pending[3].reject(new Error('denied')); await editB
  assert.equal(events.length, readingEvents)
  assert.equal(mounted.state.detailFailed.value, false)
  assert.deepEqual(mounted.state.selectedKeys.value, ['b'])
  const cancelled = mounted.state.editSelected()
  mounted.state.onClose()
  pending[4].resolve({ success: true, result: b }); await cancelled
  assert.equal(mounted.state.visible.value, false)
  mounted.unmount()
})

test('an in-flight built-in catalog read is shared across editor openings', async () => {
  let calls = 0, complete
  const { useArea } = load(resolve(root, 'views/resources/Region/hooks.ts'), {
    vue, '@device-manager-ui/api/geo/region': {
      getBuiltinRegionTree: () => { calls++; return new Promise(resolve => { complete = resolve }) },
    },
  })
  const mounted = mount(() => useArea())
  const first = mounted.state.loadBuiltin()
  await mounted.state.loadBuiltin()
  assert.equal(calls, 1)
  complete({ success: true, result: [{ id: 'country', name: 'China' }] })
  await first
  assert.equal(mounted.state.builtinLoading.value, false)
  assert.equal(mounted.state.areaTree.value[0].id, 'country')
  mounted.unmount()
})

test('virtual directory search preserves translations and drag writes only changed hierarchy fields', async () => {
  const writes = []
  const mounted = regionDirectoryFixture({ updateRegionOrder: async rows => { writes.push(rows); return { success: true } } })
  await flush()
  mounted.state.treeData.value = [
    { id: 'a', name: '甲', code: '01', sortIndex: 1, i18nMessages: { name: { en: 'Alpha' } }, geoJson: { retained: true } },
    { id: 'b', name: 'B', code: '02', sortIndex: 2 }, { id: 'c', name: 'C', code: '03', sortIndex: 3 },
  ]
  mounted.state.searchValue.value = 'alpha'
  assert.deepEqual(mounted.state.filteredTreeData.value.map(node => node.id), ['a'])
  mounted.state.searchValue.value = ''
  await mounted.state.onDrop({ dragNode: { key: 'c' }, node: { key: 'a', pos: '0-0' }, dropToGap: true, dropPosition: -1 })
  assert.deepEqual(mounted.state.treeData.value.map(node => node.id), ['c', 'a', 'b'])
  for (const row of writes[0]) assert.deepEqual(Object.keys(row).sort(), ['id', 'parentId', 'sortIndex'])
  assert.equal(mounted.state.treeData.value[1].geoJson.retained, true)
  mounted.state.treeData.value = [
    { id: 'p', sortIndex: 1, children: [{ id: 'child', parentId: 'p', sortIndex: 1 }] },
    { id: 'q', sortIndex: 2, children: [], isLeaf: true },
  ]
  await mounted.state.onDrop({ dragNode: { key: 'child' }, node: { key: 'q', pos: '0-1' }, dropToGap: false, dropPosition: 0 })
  assert.equal(mounted.state.treeData.value[0].isLeaf, true)
  assert.equal(mounted.state.treeData.value[1].isLeaf, false)
  assert.equal(mounted.state.treeData.value[1].children[0].parentId, 'q')
  assert.deepEqual(writes[1], [{ id: 'child', parentId: 'q', sortIndex: 1 }])
  mounted.unmount()
})

test('regions with absent configuration retain the original built-in default while explicit custom regions stay custom', () => {
  const { useRegionWorkspace } = load(resolve(root, 'views/resources/Region/useRegionWorkspace.ts'), {
    vue,
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh') }) },
    './hooks': { REGION_KEY: Symbol('region') },
    './util': { MAP_TOOL: { district: 'district' } },
    './weather/useWeatherLocations': { useWeatherLocations: () => ({ available: vue.ref(false) }) },
    '@jetlinks-web-core/components': { i18nText: name => name },
  })
  const mounted = mount(useRegionWorkspace)
  mounted.state.onSelect('500101', { id: 'legacy-county', name: '万州区', properties: null })
  assert.equal(mounted.state.selectedArea.value.builtin, true)
  mounted.state.onSelect('500101', { id: 'custom-county', name: 'Custom area', properties: { type: 'custom' } })
  assert.equal(mounted.state.selectedArea.value.builtin, false)
  mounted.unmount()
})

test('region entry belongs to resources and keeps the original component and area action permissions', () => {
  const menus = JSON.parse(readFileSync(resolve(root, 'baseMenu.json'), 'utf8'))
  const resource = menus.find(menu => menu.code === 'resources')
  const region = resource.children.find(menu => menu.code === 'system/Region')
  assert.equal(region.id, 'area-management')
  assert.equal(region.owner, 'iot')
  assert.equal(region.url, '/resources/regions')
  assert.equal(region.options.componentCode, 'system/Region')
  const authenticationRoot = resolve(root, '../authentication-manager-ui')
  const authenticationMenus = JSON.parse(readFileSync(resolve(authenticationRoot, 'baseMenu.json'), 'utf8'))
  assert.equal(authenticationMenus.flatMap(menu => menu.children || []).some(menu => menu.code === 'system/Region'), false)
  assert.equal(existsSync(resolve(authenticationRoot, 'views/system/Region/index.vue')), false)
  assert.equal(existsSync(resolve(authenticationRoot, 'api/system/region.ts')), false)
  assert.deepEqual(region.permissions, [{ permission: 'area', actions: ['query'] }])
  assert.deepEqual(region.buttons.map(button => [button.id, button.permissions[0].actions]), [
    ['add', ['save']], ['update', ['save']], ['delete', ['delete']],
  ])
  for (const language of ['zh', 'en', 'ja']) {
    const messages = JSON.parse(readFileSync(resolve(root, `locales/lang/${language}.json`), 'utf8'))
    assert.ok(messages['Region.weather.forecast'])
    assert.ok(messages['Region.weather.noLocations'])
    const weatherView = readFileSync(resolve(root, 'components/Weather/WeatherView.vue'), 'utf8')
    for (const [, key] of weatherView.matchAll(/['"](Region\.weather\.[\w]+)['"]/g)) assert.ok(messages[key], `${language}: ${key}`)
    if (language === 'zh') {
      for (const [key, value] of Object.entries(messages)) {
        if (key.startsWith('Region.') || /^Save\.(index\.968210|BuildIn\.317807|GeoJsonModal\.692990)/.test(key) || key.startsWith('LeftTree.index.191696')) {
          assert.ok(!value.includes('区域'), `${key} must use 地区 consistently`)
        }
      }
    }
  }
})

test('weather time preserves an actual epoch zero timestamp', () => {
  const { formatWeatherTime } = load(resolve(root, 'components/Weather/weatherPresentation.ts'))
  assert.equal(formatWeatherTime(null), '—')
  assert.notEqual(formatWeatherTime(0), '—')
})

test('weather presentation preserves missing values, source order and hourly accumulation semantics', () => {
  const { weatherNumber, weatherCoordinates, weatherForecastData } = load(resolve(root, 'components/Weather/weatherPresentation.ts'))
  assert.equal(weatherNumber(0), '0')
  assert.equal(weatherNumber(null), '—')
  assert.equal(weatherNumber(NaN), '—')
  assert.equal(weatherCoordinates({ longitude: 106.55046081542969, latitude: 29.56376075744629 }), '106.5505, 29.5638')
  const samples = [
    { validTime: 3, temperatureC: 0, precipitationMm: 0, accumulationMillis: 3_600_000 },
    { validTime: 1, temperatureC: 10, precipitationMm: 2, accumulationMillis: 3_600_000 },
    { validTime: 2, temperatureC: null, precipitationMm: 5 },
  ]
  assert.deepEqual(weatherForecastData(samples), { times: [1, 2, 3], temperature: [10, null, 0], precipitation: [2, null, 0] })
  assert.equal(samples[0].validTime, 3)
})

test('weather artwork uses platform enum values and independent daylight without provider codes', () => {
  const { weatherIconKind } = load(resolve(root, 'components/Weather/weatherIcons.ts'))
  const cases = { clear: 'sun', overcast: 'cloud', cloudy: 'cloud', partlyCloudy: 'partlyCloudy', rain: 'rain', rainShowers: 'rain',
    freezingRain: 'rain', thunderstorm: 'thunder', thunderstormWithHail: 'thunder', snow: 'snow', snowShowers: 'snow', sleet: 'sleet',
    mist: 'fog', fog: 'fog', haze: 'haze', blowingSand: 'dust', dust: 'dust', sandstorm: 'dust', hot: 'hot', cold: 'cold', unknown: 'unknown' }
  for (const [value, kind] of Object.entries(cases)) assert.equal(weatherIconKind(value), kind)
  assert.equal(weatherIconKind('clear', false), 'moon')
  assert.equal(weatherIconKind('partlyCloudy', false), 'cloudyNight')
  assert.equal(weatherIconKind('cloudy', false), 'cloudyNight')
  for (const code of [null, undefined, '', '104', 'qweather', '雾', '501<script>', 'future']) assert.equal(weatherIconKind(code), 'unknown')
})

test('current weather localizes source directions and precipitation without losing zero degrees or unknown descriptions', () => {
  const filename = resolve(root, 'components/Weather/WeatherView.vue')
  const script = compileScript(parse(readFileSync(filename, 'utf8'), { filename }).descriptor, { id: filename }).content
  const { code } = transformSync(script, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  const messages = Object.fromEntries(['zh', 'en', 'ja'].map(language => [language,
    JSON.parse(readFileSync(resolve(root, `locales/lang/${language}.json`), 'utf8'))]))
  const presentation = load(resolve(root, 'components/Weather/weatherPresentation.ts'))
  const i18n = require('vue-i18n').createI18n({ legacy: false, locale: 'zh-CN', fallbackLocale: 'zh', messages })
  const locale = i18n.global.locale
  const dependencies = {
    vue, 'vue-i18n': { useI18n: () => i18n.global },
    'ant-design-vue': { theme: { useToken: () => ({ token: vue.ref({}) }) }, Empty: {} },
    '@ant-design/icons-vue': {}, '@jetlinks-web-core/components/Echarts': {}, 'echarts/charts': {}, 'echarts/components': {},
    './WeatherIcon.vue': {}, './weatherIcons': {}, './weatherPresentation': presentation,
  }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  const sample = { validTime: 1, windDirection: 'n', windDirectionDegrees: 0, dewPointC: 0, precipitationType: 'none' }
  const props = vue.reactive({ current: { samples: [sample] }, currentExpired: false, forecastExpired: false })
  const mounted = mount(() => module.exports.default.setup(props, { expose: () => {} }))
  assert.equal(mounted.state.windDirection.value, '北风 · 0°')
  assert.equal(mounted.state.precipitationType.value, '无降水')
  locale.value = 'en'; assert.equal(mounted.state.windDirection.value, 'North · 0°')
  locale.value = 'ja'; assert.equal(mounted.state.windDirection.value, '北 · 0°')
  props.current.samples[0] = { validTime: 2, windDirection: 'Source description', precipitationType: 'unknown-kind' }
  assert.equal(mounted.state.windDirection.value, 'Source description')
  assert.equal(mounted.state.precipitationType.value, 'unknown-kind')
  assert.equal(presentation.weatherDirection(null), '')
  assert.equal(presentation.weatherDirection(0), '0°')
  assert.equal(presentation.weatherDirection(NaN), '')
  mounted.unmount()
})

test('region GeoJSON view preserves holes, source CRS and data while rejecting incomplete geometry', () => {
  const { regionGeoJson } = load(resolve(root, 'views/resources/Region/MapTool/regionGeoJson.ts'))
  const outer = [[106, 29], [107, 29], [107, 30], [106, 30]]
  const hole = [[106.2, 29.2], [106.3, 29.2], [106.3, 29.3]]
  const feature = { type: 'Feature', properties: { name: 'Boundary', coordinateSystem: 'GCJ-02' }, geometry: { type: 'Polygon', coordinates: [outer, hole] } }
  const result = regionGeoJson(feature)
  assert.equal(result.features[0].geometry.coordinates.length, 2)
  assert.equal(result.features[0].geometry.coordinates[0].length, 5)
  assert.equal(outer.length, 4, 'Closing the display ring must not mutate saved geometry')
  assert.equal(result.features[0].properties.coordinateSystem, 'GCJ-02')
  assert.equal(regionGeoJson({ features: [feature, { geometry: { type: 'Polygon', coordinates: [] } }] }), undefined)
  assert.equal(regionGeoJson({ type: 'Polygon', coordinates: [[[181, 29], [107, 29], [107, 30]]] }), undefined)
  assert.equal(regionGeoJson('invalid'), undefined)
  const legacy = { type: 'Feature', features: [{ type: 'FeatureCollection', geometry: { type: 'Polygon', coordinates: [[{lng:106,lat:29},{lng:107,lat:29},{lng:107,lat:30}]] } }] }
  assert.deepEqual(regionGeoJson(legacy).features[0].geometry.coordinates[0][0], [106, 29])
})

test('map save and cancel keep the same region editing session after extraction', () => {
  const calls = [], warnings = []
  const { useRegionMap } = load(resolve(root, 'views/resources/Region/MapTool/useRegionMap.ts'), {
    vue,
    './regionGeoJson': load(resolve(root, 'views/resources/Region/MapTool/regionGeoJson.ts')),
    '../hooks': {
      useRegion: () => ({ openSave: value => calls.push(value) }),
      useHistory: () => ({ revoke: () => {}, addRecord: () => {}, reset: () => {}, hasHistory: vue.ref(false) }),
    },
    '../util': { MAP_TOOL: { polygon: 'polygon', rectangle: 'rectangle', circle: 'circle', district: 'district', geoJson: 'geoJson' } },
    '@jetlinks-web/utils': { randomNumber: () => 1, onlyMessage: message => warnings.push(message) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
  })
  const mounted = mount(useRegionMap)
  mounted.state.toolSave()
  assert.equal(warnings.length, 1)
  const drawing = { features: [{ geometry: { coordinates: [[1, 2]] } }] }
  mounted.state.mapActions.showTool(drawing)
  mounted.state.toolSave()
  assert.equal(vue.toRaw(calls[0]), drawing)
  mounted.state.toolClose()
  assert.equal(calls[1], undefined)
  assert.equal(mounted.state.showTool.value, false)
  mounted.unmount()
})

test('turning off built-in child synchronization keeps the save contract boolean', () => {
  const filename = resolve(root, 'views/resources/Region/Save/BuildIn.vue')
  const script = compileScript(parse(readFileSync(filename, 'utf8'), { filename }).descriptor, { id: filename }).content
  const { code } = transformSync(script, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => name === 'vue-i18n'
    ? { useI18n: () => ({ t: key => key }) } : require(name), module, module.exports)
  const events = []
  const setup = module.exports.default.setup({ value: '001', name: '', children: [], areaTree: [], sync: true, syncAll: true },
    { emit: (...args) => events.push(args), expose: () => {} })
  setup.onCheckChange(false)
  assert.equal(setup.radioValue.value, false)
  assert.deepEqual(events, [['update:sync', false], ['update:syncAll', false]])
})

test('switching region discards old results, expiry uses source deadline, and reload stays a snapshot read', async () => {
  const pending = []
  const { useEnvironmentData } = load(resolve(root, 'hooks/useEnvironmentData.ts'), {
    vue, '@vueuse/core': { useIntervalFn: () => ({}) },
    '@device-manager-ui/api/geo/weather': { getAreaWeather: id => new Promise(resolve => pending.push({ id, resolve })) },
  })
  const area = vue.ref({ areaId: 'first' })
  const mounted = mount(() => useEnvironmentData(area))
  assert.equal(mounted.state.loading.value, true)
  area.value = { areaId: 'second' }; await flush()
  pending[1].resolve({ success: true, result: { location: { id: 'second' }, current: { expiresAt: 1 }, forecast: { expiresAt: Date.now() + 60_000 } } })
  await flush()
  assert.equal(mounted.state.report.value.location.id, 'second')
  assert.equal(mounted.state.currentExpired.value, true)
  assert.equal(mounted.state.forecastExpired.value, false)
  pending[0].resolve({ success: true, result: { location: { id: 'first' } } }); await flush()
  assert.equal(mounted.state.report.value.location.id, 'second')
  const reload = mounted.state.load()
  assert.deepEqual(pending.map(item => item.id), ['first', 'second', 'second'])
  mounted.unmount()
  pending[2].resolve({ success: true, result: { location: { id: 'late' } } }); await reload
  assert.equal(mounted.state.report.value, undefined)
})

test('environment products only read when active and failures preserve the selected products original data', async () => {
  const calls = [], product = vue.ref('current'), active = vue.ref(false), area = vue.ref({ areaId: 'area' })
  let fail = false
  const { useEnvironmentData } = load(resolve(root, 'hooks/useEnvironmentData.ts'), {
    vue, '@vueuse/core': { useIntervalFn: () => ({}) },
    '@device-manager-ui/api/geo/weather': {
      getAreaWeather: async (id, selected) => { calls.push([id, selected]); return { success: true, result: { current: { receivedAt: 5, expiresAt: 10 } } } },
      querySolarRadiation: async query => { calls.push(['solar', query]); return { success: !fail, result: { receivedAt: 8, expiresAt: 10, samples: [] } } },
      queryAirQuality: async query => { calls.push(['air', query]); return { success: true, result: { receivedAt: 9, expiresAt: 10, samples: [] } } },
    },
  })
  const mounted = mount(() => useEnvironmentData(area, product, active))
  await flush(); assert.deepEqual(calls, [])
  active.value = true; await flush(); assert.deepEqual(calls, [['area', 'current']])
  product.value = 'solarRadiation'; await flush(); assert.equal(mounted.state.solar.value.receivedAt, 8)
  fail = true; await mounted.state.load(); assert.equal(mounted.state.failed.value, true); assert.equal(mounted.state.solar.value.receivedAt, 8)
  product.value = 'airQualityForecast'; await flush(); assert.deepEqual(calls.at(-1), ['air', { areaId: 'area', forecast: true }])
  active.value = false; await flush(); const count = calls.length
  area.value = { areaId: 'other' }; await flush(); assert.equal(calls.length, count); assert.equal(mounted.state.air.value, undefined)
  mounted.unmount()
})

test('weather overview reads visible current and forecast independently and keeps hidden products idle', async () => {
  const pending = [], calls = []
  const weather = load(resolve(root, 'hooks/useEnvironmentData.ts'), {
    vue, '@vueuse/core': { useIntervalFn: () => ({}) },
    '@device-manager-ui/api/geo/weather': {
      getAreaWeather: (id, product) => new Promise(resolve => { calls.push(product); pending.push({ product, resolve }) }),
      querySolarRadiation: async () => { calls.push('solarRadiation'); return { success: true, result: { receivedAt: 1, expiresAt: Date.now() + 60000, samples: [] } } },
    },
  })
  const filename = resolve(root, 'views/resources/Region/weather/AreaWeatherPane.vue')
  const script = compileScript(parse(readFileSync(filename, 'utf8'), { filename }).descriptor, { id: filename }).content
  const { code } = transformSync(script, { loader: 'ts', format: 'cjs' }), module = { exports: {} }
  const dependencies = {
    vue, 'vue-i18n': { useI18n: () => ({ t: key => key }) }, '@ant-design/icons-vue': {},
    '@device-manager-ui/hooks/useEnvironmentData': weather,
    '@device-manager-ui/hooks/useGeoLocation': load(resolve(root, 'hooks/useGeoLocation.ts'), { vue,
      '@device-manager-ui/api/geo/weather': { resolveGeoLocation: async () => ({ success: true, result: { name: 'Area', longitude: 0, latitude: 0 } }) } }),
    '@device-manager-ui/components/GeoLocationPicker/index.vue': {}, '@device-manager-ui/components/Weather': {}, '@device-manager-ui/components/Weather/EnvironmentView.vue': {},
    '@jetlinks-web-core/components': {}, '@device-manager-ui/components/Weather/weatherPresentation': {},
  }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  const props = vue.reactive({ areaId: 'area', active: false, products: ['solarRadiation'], weatherProducts: ['current', 'hourlyForecast'] })
  const mounted = mount(() => module.exports.default.setup(props, { expose: () => {} }))
  await flush(); assert.deepEqual(calls, [])
  props.active = true; await flush(); assert.deepEqual(calls, ['current', 'hourlyForecast'])
  const location = { name: 'Area', longitude: 0, latitude: 0 }
  pending[0].resolve({ success: true, result: { location, current: { receivedAt: 1, expiresAt: Date.now() + 60000 } } }); await flush()
  assert.equal(mounted.state.currentReport.value.current.receivedAt, 1)
  assert.equal(mounted.state.forecastLoading.value, true)
  pending[1].resolve({ success: false }); await flush()
  assert.equal(mounted.state.forecastFailed.value, true)
  assert.equal(mounted.state.currentReport.value.current.receivedAt, 1)
  assert.equal(mounted.state.report.value.location.name, 'Area')
  mounted.state.product.value = 'solarRadiation'; await flush()
  assert.equal(calls.at(-1), 'solarRadiation'); assert.equal(mounted.state.report.value, undefined)
  assert.ok(mounted.state.solar.value)
  props.active = false; await flush(); props.areaId = 'other'; await flush()
  const before = calls.length
  props.weatherProducts = ['hourlyForecast']; mounted.state.product.value = 'weather'; await flush()
  assert.equal(calls.length, before)
  props.active = true; await flush()
  assert.deepEqual(calls.slice(before), ['hourlyForecast'])
  mounted.unmount(); pending.at(-1).resolve({ success: false }); await flush()
})

test('the directory uses the shared NDJSON no-paging transport, basic fields, bounded batches and abort cleanup', async () => {
  const { Subject } = require('rxjs'), source = new Subject(), calls = [], batches = []
  const api = load(resolve(root, 'api/geo/region.ts'), {
    '@jetlinks-web/core': { request: {} }, '@jetlinks-web-core/utils/concurrency-control': {},
    '@jetlinks-web-core/utils/ndjson-precision': { postRuntimeNdJson: (...args) => { calls.push(args); return source } },
  })
  const controller = new AbortController()
  const result = api.streamRegionList({ paging: true }, rows => batches.push(rows), controller.signal)
  for (let index = 0; index < 129; index++) source.next({ id: String(index), name: 'Region', level: 1 })
  assert.equal(batches.length, 1); assert.equal(batches[0].length, 128)
  source.complete(); await result; assert.equal(batches[1].length, 1)
  assert.equal(calls[0][0], '/area/_query/no-paging'); assert.equal(calls[0][1].paging, false)
  assert.equal(calls[0][1].includes.includes('geoJson'), false); assert.equal(calls[0][1].includes.includes('properties'), false)
  const other = new Subject()
  const cancelled = load(resolve(root, 'api/geo/region.ts'), {
    '@jetlinks-web/core': { request: {} }, '@jetlinks-web-core/utils/concurrency-control': {},
    '@jetlinks-web-core/utils/ndjson-precision': { postRuntimeNdJson: () => other },
  })
  const aborter = new AbortController(), pending = cancelled.streamRegionList({}, () => assert.fail('No batch after cancellation'), aborter.signal)
  aborter.abort(); await assert.rejects(pending, { name: 'AbortError' }); assert.equal(other.observed, false)
})

test('weather read failure has a recoverable state and absent binding stays empty', async () => {
  let failed = true
  const { useEnvironmentData } = load(resolve(root, 'hooks/useEnvironmentData.ts'), {
    vue, '@vueuse/core': { useIntervalFn: () => ({}) },
    '@device-manager-ui/api/geo/weather': { getAreaWeather: async () => ({ success: !failed, result: {} }) },
  })
  const mounted = mount(() => useEnvironmentData(vue.ref({ areaId: 'area' })))
  await flush()
  assert.equal(mounted.state.failed.value, true)
  failed = false; await mounted.state.load()
  assert.equal(mounted.state.failed.value, false)
  assert.equal(mounted.state.report.value.location, undefined)
  assert.equal(mounted.state.currentExpired.value, true)
  mounted.unmount()
})

test('weather capability is discovered from enabled providers and retains known support through temporary failures', async () => {
  let response = { success: false, status: 404 }
  let error
  const { useWeatherLocations } = load(resolve(root, 'views/resources/Region/weather/useWeatherLocations.ts'), {
    vue,
    '@device-manager-ui/api/geo/weather': { getWeatherCapabilities: async () => {
      if (error) throw error
      return response
    } },
  })
  const mounted = mount(useWeatherLocations)
  await flush()
  assert.equal(mounted.state.available.value, false)
  assert.equal(mounted.state.failed.value, false)
  response = { success: true, result: { enabled: true, locations: [{ id: 'location' }], coordinateQueryEnabled: false } }
  await mounted.state.load()
  assert.equal(mounted.state.available.value, true)
  error = { response: { status: 503 } }
  await mounted.state.load()
  assert.equal(mounted.state.available.value, true)
  assert.equal(mounted.state.failed.value, true)
  error = undefined
  response = { success: true, result: { enabled: true, locations: [], coordinateQueryEnabled: true } }
  await mounted.state.load()
  assert.equal(mounted.state.available.value, true)
  assert.equal(mounted.state.coordinateQueryEnabled.value, true)
  response = { success: true, result: { enabled: true, locations: [], coordinateQueryEnabled: false, nameQueryEnabled: true } }
  await mounted.state.load()
  assert.equal(mounted.state.available.value, true)
  assert.equal(mounted.state.nameQueryEnabled.value, true)
  assert.equal(mounted.state.coordinateQueryEnabled.value, false)
  response = { success: true, result: { enabled: false, locations: [], coordinateQueryEnabled: false } }
  await mounted.state.load()
  assert.equal(mounted.state.available.value, false)
  assert.equal(mounted.state.nameQueryEnabled.value, false)
  mounted.unmount()
})

test('an empty built-in catalog never silently selects an unseen region', () => {
  const filename = resolve(root, 'views/resources/Region/Save/BuildIn.vue')
  const script = compileScript(parse(readFileSync(filename, 'utf8'), { filename }).descriptor, { id: filename }).content
  const { code } = transformSync(script, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }, events = []
  new Function('require', 'module', 'exports', code)(name => name === 'vue-i18n'
    ? { useI18n: () => ({ t: key => key }) } : require(name), module, module.exports)
  const setup = module.exports.default.setup({ value: '', name: '', areaTree: [], sync: true, syncAll: false },
    { emit: (...args) => events.push(args), expose: () => {} })
  assert.equal(setup._value.value, undefined)
  assert.deepEqual(events, [])
  setup.onSelect('009991', { name: 'Selected', code: '009991', level: 3 })
  assert.deepEqual(events, [['update:name', 'Selected'], ['update:catalogLevel', 3], ['update:value', '009991']])
})

test('region translation drafts keep other languages and cancel without mutating the loaded entity', async () => {
  const original = { id: 'area', name: 'Name', code: '009991', fullName: 'Stable path',
    state: { value: 'disabled', text: 'Disabled' }, parentId: 'old-parent',
    i18nMessages: { name: { en: 'English', ja: '日本語' }, description: { ja: '説明' } },
    properties: { type: 'custom', partition: 'none', sync: false, syncAll: false, weatherLocationId: 'retained' } }
  const events = [], saved = []
  const { useRegionSave } = load(resolve(root, 'views/resources/Region/Save/useRegionSave.ts'), {
    vue,
    '@device-manager-ui/api/geo/region': { updateRegion: async data => { saved.push(data); return { status: 200 } } },
    '@jetlinks-web/utils': { onlyMessage: () => {} },
    '@jetlinks-web-core/components': { i18nText: value => value },
    '../hooks': { useRegion: () => ({ mapReadOnly: () => {}, stateInit: () => {} }) },
    '../util': { syncChildren: () => [] },
    '../weather/useWeatherLocations': { useWeatherLocations: () => ({ available: vue.ref(false) }) },
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('en') }) },
  })
  const parent = { id: 'old-parent', name: 'Old parent', state: { value: 'disabled', text: 'Disabled' }, children: [{ id: 'active-child', name: 'Child', state: { value: 'enabled', text: 'Enabled' } }] }
  const mounted = mount(() => useRegionSave({ data: original, treeData: [parent], areaTree: [], mode: 'edit' }, (...args) => events.push(args)))
  assert.equal(mounted.state.areaList.value[0].disabled, true)
  assert.equal(mounted.state.areaList.value[0].children[0].disabled, false)
  assert.equal(mounted.state.modelRef.parentId, 'old-parent')
  mounted.state.modelRef.i18nMessages.name.en = 'Changed'
  mounted.state.handleCancel()
  assert.equal(original.i18nMessages.name.en, 'English')
  assert.deepEqual(saved, [])
  mounted.state.formRef.value = { validate: async () => {} }
  mounted.state.handleSave()
  await flush(); await flush()
  assert.equal(saved[0].i18nMessages.name.en, 'Changed')
  assert.equal(saved[0].i18nMessages.name.ja, '日本語')
  assert.equal(saved[0].i18nMessages.description.ja, '説明')
  assert.equal(saved[0].properties.weatherLocationId, 'retained')
  assert.equal(saved[0].fullName, 'Stable path')
  assert.equal('state' in saved[0], false, 'Ordinary edits must not roll back a concurrent state change')
  assert.equal(original.state.value, 'disabled')
  mounted.unmount()
  const legacy = { ...original, properties: null }
  const legacyMounted = mount(() => useRegionSave({ data: legacy, treeData: [], areaTree: [], mode: 'edit' }, () => {}))
  assert.equal(legacyMounted.state.modelRef.properties.type, 'builtin')
  assert.equal(legacyMounted.state.modelRef.properties.partition, 'none')
  assert.equal(legacy.properties, null, 'Applying form defaults must not mutate the source record')
  legacyMounted.unmount()
})
