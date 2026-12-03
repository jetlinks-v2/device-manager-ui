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

test('deleting the selected region ancestor restores a surviving selection', async () => {
  const child = { id: 'child', code: '00101', name: 'Child' }
  const events = []
  const confirmations = []
  const { useRegionTree } = load(resolve(root, 'views/resources/Region/LeftTree/useRegionTree.ts'), {
    vue,
    '@jetlinks-web-core/components': { i18nText: value => value },
    '@device-manager-ui/api/geo/region': {
      getRegion: async () => ({ success: true, result: [{ id: 'parent', children: [child] }, { id: 'other', code: '002' }] }),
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
  mounted.state.areaSelect(['child'], { node: child })
  mounted.state.onNodeAction({ key: 'delete' }, { id: 'parent' })
  await confirmations[0].onOk()
  assert.deepEqual(mounted.state.selectedKeys.value, ['other'])
  assert.deepEqual(events.at(-1), ['select', '002', mounted.state.treeData.value[0]])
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

test('external attribution permits HTTP(S) and keeps an actual epoch zero timestamp', () => {
  const { safeWeatherUrl, formatWeatherTime } = load(resolve(root, 'components/Weather/weatherPresentation.ts'))
  assert.equal(safeWeatherUrl('https://developer.qweather.com/attribution.html'), true)
  for (const value of ['javascript:alert(1)', 'data:text/html,hi', '/relative', 'not a url']) assert.equal(safeWeatherUrl(value), false)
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

test('weather artwork uses source-qualified condition codes and keeps unknown conditions neutral', () => {
  const { weatherIconKind } = load(resolve(root, 'components/Weather/weatherIcons.ts'))
  const cases = { '100': 'sun', '150': 'moon', '104': 'cloud', '102': 'partlyCloudy', '153': 'cloudyNight',
    '305': 'rain', '313': 'rain', '302': 'thunder', '400': 'snow', '405': 'sleet', '501': 'fog', '515': 'fog',
    '502': 'haze', '504': 'dust', '900': 'hot', '901': 'cold', '999': 'unknown' }
  for (const [code, kind] of Object.entries(cases)) assert.equal(weatherIconKind('qweather', code), kind)
  for (const code of [null, undefined, '', 'rain', '雾', '501<script>', '599']) assert.equal(weatherIconKind('qweather', code), 'unknown')
  assert.equal(weatherIconKind('another-source', '100'), 'unknown')
  assert.equal(weatherIconKind(undefined, '501'), 'unknown')
})

test('map save and cancel keep the same region editing session after extraction', () => {
  const calls = [], warnings = []
  const { useRegionMap } = load(resolve(root, 'views/resources/Region/MapTool/useRegionMap.ts'), {
    vue,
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
  const { useAreaWeather } = load(resolve(root, 'views/resources/Region/weather/useAreaWeather.ts'), {
    vue, '@vueuse/core': { useIntervalFn: () => ({}) },
    '@device-manager-ui/api/geo/weather': { getAreaWeather: id => new Promise(resolve => pending.push({ id, resolve })) },
  })
  const area = vue.ref('first')
  const mounted = mount(() => useAreaWeather(area))
  assert.equal(mounted.state.loading.value, true)
  area.value = 'second'; await flush()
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

test('weather read failure has a recoverable state and absent binding stays empty', async () => {
  let failed = true
  const { useAreaWeather } = load(resolve(root, 'views/resources/Region/weather/useAreaWeather.ts'), {
    vue, '@vueuse/core': { useIntervalFn: () => ({}) },
    '@device-manager-ui/api/geo/weather': { getAreaWeather: async () => ({ success: !failed, result: {} }) },
  })
  const mounted = mount(() => useAreaWeather(vue.ref('area')))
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
  setup.onSelect('009991', { name: 'Selected', code: '009991' })
  assert.deepEqual(events, [['update:name', 'Selected'], ['update:value', '009991']])
})

test('region translation drafts keep other languages and cancel without mutating the loaded entity', async () => {
  const original = { id: 'area', name: 'Name', code: '009991', fullName: 'Stable path',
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
  const mounted = mount(() => useRegionSave({ data: original, treeData: [], areaTree: [], mode: 'edit' }, (...args) => events.push(args)))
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
  mounted.unmount()
})
