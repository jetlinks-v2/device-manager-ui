import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url), root = resolve(import.meta.dirname, '..')
const renderer = vue.createRenderer({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })
function mount(setup) {
  let state
  const app = renderer.createApp({ setup() { state = setup(); return () => vue.h('div') } })
  app.mount({}); return { state, unmount: () => app.unmount() }
}
const flush = async () => { for (let index = 0; index < 5; index++) { await Promise.resolve(); await vue.nextTick() } }
function load(path, dependencies = {}) {
  const filename = resolve(root, path)
  const source = readFileSync(filename, 'utf8')
  const script = path.endsWith('.vue') ? compileScript(parse(source, { filename }).descriptor, { id: filename }).content : source
  const { code } = transformSync(script, { loader: 'ts', format: 'cjs' }), module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  return module.exports
}
function pane(api, props) {
  const dependencies = { vue, '@vueuse/core': { useIntervalFn() {} }, '@device-manager-ui/api/geo/weather': api }
  const component = load('views/resources/Region/weather/AreaWeatherPane.vue', { vue,
    'vue-i18n': { useI18n: () => ({ t: key => key }) }, '@ant-design/icons-vue': {},
    '@device-manager-ui/hooks/useEnvironmentData': load('hooks/useEnvironmentData.ts', dependencies),
    '@device-manager-ui/hooks/useGeoLocation': load('hooks/useGeoLocation.ts', dependencies),
    '@device-manager-ui/components/GeoLocationPicker/index.vue': {}, '@device-manager-ui/components/Weather': {},
    '@device-manager-ui/components/Weather/EnvironmentView.vue': {}, '@jetlinks-web-core/components': {},
    '@device-manager-ui/components/Weather/weatherPresentation': {},
  }).default
  return mount(() => component.setup(props, { expose() {} }))
}
const point = { name: 'Selected point', longitude: 0, latitude: 0 }
const snapshot = () => ({ source: 'test', receivedAt: 1, expiresAt: 2, samples: [{ validTime: 1, temperatureC: 0 }] })

test('one location context gates every product and temporary selections never replace the management region', async () => {
  const calls = []
  const api = {
    resolveGeoLocation: async query => { calls.push(['resolve', query]); return { success: true, result: query.areaId === 'country' ? null : point } },
    getAreaWeather: async (id, product) => { calls.push([product, { areaId: id }]); return { success: true, result: { location: point, [product === 'current' ? 'current' : 'forecast']: snapshot() } } },
    querySolarRadiation: async query => { calls.push(['solar', query]); return { success: true, result: { ...snapshot(), requestedLocation: point } } },
    queryAirQuality: async query => { calls.push(['air', query]); return { success: true, result: { ...snapshot(), requestedLocation: point } } },
  }
  const props = vue.reactive({ areaId: 'country', active: false, products: ['solarRadiation', 'airQuality'], weatherProducts: ['current', 'hourlyForecast'] })
  const mounted = pane(api, props)
  await flush(); assert.deepEqual(calls, [])
  props.active = true; await flush(); assert.equal(mounted.state.resolutionState.value, 'unresolved')
  mounted.state.product.value = 'solarRadiation'; await flush()
  mounted.state.product.value = 'airQuality'; await flush()
  assert.deepEqual(calls, [['resolve', { areaId: 'country' }]])
  mounted.state.previewQuery.value = { areaId: 'city' }; await flush()
  assert.deepEqual(calls.at(-1), ['air', { areaId: 'city', forecast: false }])
  assert.equal(props.areaId, 'country'); assert.equal(mounted.state.positionResolved.value, true)
  mounted.state.product.value = 'weather'; await flush()
  assert.deepEqual(calls.slice(-2), [['current', { areaId: 'city' }], ['hourlyForecast', { areaId: 'city' }]])
  assert.equal(calls.filter(item => item[0] === 'resolve').length, 2)
  props.active = false; await flush(); const count = calls.length
  props.areaId = 'new-region'; await flush(); assert.equal(mounted.state.previewQuery.value, undefined)
  assert.equal(calls.length, count); assert.equal(mounted.state.report.value, undefined)
  mounted.unmount()
})

test('direct name/coordinate queries use common commands while area reads preserve their original permission boundary', async () => {
  const calls = []
  const { useEnvironmentData } = load('hooks/useEnvironmentData.ts', { vue, '@vueuse/core': { useIntervalFn() {} },
    '@device-manager-ui/api/geo/weather': {
      getAreaWeather: async id => { calls.push(['area', id]); return { success: true, result: { location: point, current: snapshot() } } },
      queryCurrentWeather: async query => { calls.push(['current', query]); return { success: true, result: { requestedLocation: point, snapshot: snapshot() } } },
      queryWeatherForecast: async query => { calls.push(['forecast', query]); return { success: true, result: { requestedLocation: point, snapshot: snapshot() } } },
    } })
  const query = vue.ref({ areaId: 'private-region' }), product = vue.ref('current')
  const mounted = mount(() => useEnvironmentData(query, product))
  await flush(); assert.deepEqual(calls, [['area', 'private-region']])
  query.value = { name: '保定', administrativeContext: '中国河北省' }; await flush()
  assert.deepEqual(calls.at(-1), ['current', query.value]); assert.equal(mounted.state.report.value.current.samples[0].temperatureC, 0)
  assert.equal(mounted.state.report.value.requestedAreaId, undefined)
  product.value = 'hourlyForecast'; query.value = { longitude: 0, latitude: 0 }; await flush()
  assert.deepEqual(calls.at(-1), ['forecast', { longitude: 0, latitude: 0 }]); assert.ok(mounted.state.report.value.forecast)
  mounted.unmount()
})

test('location cancellation, late results, cooldown errors and reactivation retain one correct query identity', async () => {
  const pending = []
  const { useGeoLocation } = load('hooks/useGeoLocation.ts', { vue, '@device-manager-ui/api/geo/weather': {
    resolveGeoLocation: (query, signal) => new Promise((resolve, reject) => pending.push({ query, signal, resolve, reject })),
  } })
  const query = vue.ref({ areaId: 'first' }), active = vue.ref(false)
  const mounted = mount(() => useGeoLocation(query, active))
  assert.equal(pending.length, 0)
  active.value = true; query.value = { areaId: 'second' }
  assert.equal(pending[0].signal.aborted, true)
  pending[0].resolve({ success: true, result: { ...point, name: 'late' } }); await flush()
  assert.equal(mounted.state.location.value, undefined)
  pending[1].resolve({ success: true, result: point }); await flush(); assert.equal(mounted.state.ready.value, true)
  active.value = false; active.value = true; assert.equal(pending.length, 2)
  const retry = mounted.state.resolve(); active.value = false
  assert.equal(pending[2].signal.aborted, true)
  pending[2].resolve({ success: true, result: null }); await retry
  active.value = true; assert.equal(pending.length, 4)
  pending[3].reject({ response: { data: { code: 'geo_location_ambiguous' } } }); await flush()
  assert.equal(mounted.state.status.value, 'ambiguous')
  query.value = { name: 'refined', administrativeContext: 'specific context' }
  const last = pending.at(-1); mounted.unmount(); assert.equal(last.signal.aborted, true)
  last.resolve({ success: true, result: point }); await flush()
})

test('resolution failure preserves prepared facts and their original expiry without new product requests', async () => {
  let fail = false, products = 0
  const mounted = pane({
    resolveGeoLocation: async () => { if (fail) throw Error('source failed'); return { success: true, result: point } },
    getAreaWeather: async () => { products++; return { success: true, result: { location: point, current: snapshot() } } },
  }, vue.reactive({ areaId: 'area', active: true, products: [], weatherProducts: ['current'] }))
  await flush(); const original = mounted.state.currentReport.value.current
  assert.equal(mounted.state.currentExpired.value, true); assert.equal(products, 1)
  fail = true; await mounted.state.load(); await flush()
  assert.equal(mounted.state.failed.value, true); assert.equal(products, 1)
  assert.deepEqual(mounted.state.currentReport.value.current, original)
  mounted.unmount()
})

test('mutable query parameters cancel old product reads and late responses cannot overwrite the new location', async () => {
  const pending = []
  const { useEnvironmentData } = load('hooks/useEnvironmentData.ts', { vue, '@vueuse/core': { useIntervalFn() {} },
    '@device-manager-ui/api/geo/weather': { queryCurrentWeather: (query, signal) => new Promise(resolve => pending.push({ query, signal, resolve })) } })
  const query = vue.ref({ name: 'first' }), active = vue.ref(true)
  const mounted = mount(() => useEnvironmentData(query, vue.ref('current'), active))
  query.value.name = 'second'; await flush()
  assert.equal(pending[0].signal.aborted, true); assert.equal(pending[0].query.name, 'first')
  pending[0].resolve({ success: true, result: { requestedLocation: { name: 'late' }, snapshot: snapshot() } }); await flush()
  assert.equal(mounted.state.report.value, undefined)
  pending[1].resolve({ success: true, result: { requestedLocation: point, snapshot: snapshot() } }); await flush()
  assert.equal(mounted.state.report.value.location.name, point.name)
  const reload = mounted.state.load(); active.value = false
  assert.equal(pending[2].signal.aborted, true)
  pending[2].resolve({ success: false }); await reload
  assert.equal(mounted.state.failed.value, false); assert.ok(mounted.state.report.value.current)
  mounted.unmount()
})

test('location input exposes only permitted modes and uses explicit confirmation for compound values', () => {
  const events = [], props = vue.reactive({ coordinateEnabled: false, nameEnabled: true, locations: [] })
  const component = load('components/GeoLocationPicker/index.vue', { vue, 'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@ant-design/icons-vue': {}, '@jetlinks-web-core/components': {} }).default
  const mounted = mount(() => component.setup(props, { expose() {}, emit: (...args) => events.push(args) }))
  assert.deepEqual(mounted.state.modes.value.map(item => item.value), [])
  props.coordinateEnabled = true
  assert.deepEqual(mounted.state.modes.value.map(item => item.value), ['name', 'coordinates'])
  mounted.state.mode.value = 'name'; mounted.state.name.value = ' 保定 '; mounted.state.context.value = ' 河北省 '
  mounted.state.onEnter({ isComposing: true }); assert.equal(events.length, 0)
  mounted.state.confirm(); assert.deepEqual(events[0], ['select', { name: '保定', administrativeContext: '河北省' }])
  mounted.state.mode.value = 'coordinates'; mounted.state.longitude.value = 0; mounted.state.latitude.value = 0
  assert.equal(mounted.state.valid.value, true); mounted.state.confirm()
  assert.deepEqual(events[1], ['select', { longitude: 0, latitude: 0, exact: false }])
  mounted.unmount()
})

test('temporary location input defaults to an available mode and closes when capabilities disappear', async () => {
  const events = [], props = vue.reactive({ query: { areaId: 'country' }, coordinateEnabled: false, nameEnabled: true,
    locations: [{ id: 'fixed', name: 'Configured point' }] })
  const component = load('components/GeoLocationPicker/index.vue', { vue, 'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@ant-design/icons-vue': {}, '@jetlinks-web-core/components': {} }).default
  const mounted = mount(() => component.setup(props, { expose() {}, emit: (...args) => events.push(args) }))
  mounted.state.open.value = true; await flush()
  assert.equal(mounted.state.mode.value, 'location')
  assert.deepEqual(events, [])
  mounted.state.open.value = false; await flush()
  assert.deepEqual(props.query, { areaId: 'country' })
  assert.deepEqual(events, [])
  mounted.state.open.value = true; await flush()
  mounted.state.selectConfigured('fixed')
  assert.deepEqual(events, [['select', { location: 'fixed' }]])
  assert.deepEqual(props.query, { areaId: 'country' })
  mounted.state.open.value = true; await flush()
  props.locations = []; await flush()
  assert.equal(mounted.state.open.value, false)
  assert.deepEqual(mounted.state.modes.value, [])
  props.coordinateEnabled = true; await flush()
  mounted.state.open.value = true; await flush()
  assert.equal(mounted.state.mode.value, 'name')
  assert.equal(mounted.state.valid.value, false)
  mounted.state.name.value = ' Beijing '; mounted.state.confirm()
  assert.deepEqual(events.at(-1), ['select', { name: 'Beijing', administrativeContext: undefined }])
  assert.deepEqual(props.query, { areaId: 'country' })
  mounted.unmount()
})
