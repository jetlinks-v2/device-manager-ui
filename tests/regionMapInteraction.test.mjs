import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { resolve } from 'node:path'
import { refDebounced } from '@vueuse/core'

const root = resolve(import.meta.dirname, '..'), require = createRequire(import.meta.url)
const vue = require('vue'), { transformSync } = require('esbuild'), { parse, compileScript } = require('vue/compiler-sfc')
function load(source, dependencies = {}) {
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' }), module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  return module.exports
}
const helpers = load(readFileSync(resolve(root, 'views/resources/Region/MapTool/mapPoints.ts'), 'utf8'))
const viewportHelpers = load(readFileSync(resolve(root, 'views/resources/Region/MapTool/mapViewport.ts'), 'utf8'), { './mapPoints': helpers })
const cameraHelpers = load(readFileSync(resolve(root, 'views/resources/Region/MapTool/useRegionMapCamera.ts'), 'utf8'), { './mapViewport': viewportHelpers })
const point = (objectId, x = 1, name = objectId) => ({ objectId, objectType: 'device', name, coordinates: [x, 2] })
const renderer = vue.createRenderer({ createElement: () => ({ children: [] }), createText: text => ({ text }), createComment: () => ({}),
  insert: (child, parent) => parent.children?.push(child), remove: () => {}, setText: () => {}, setElementText: () => {},
  parentNode: () => null, nextSibling: () => null, patchProp: () => {} })
function mount(points) {
  const registrations = [], listeners = []
  const descriptor = parse(readFileSync(resolve(root, 'views/resources/Region/MapTool/RegionMapCanvas.vue'), 'utf8')).descriptor
  const compiled = compileScript(descriptor, { id: 'interaction-check' })
  const component = load(compiled.content, {
    vue, '@vueuse/core': { refDebounced, useResizeObserver() {}, useEventListener: (...args) => listeners.push(args) }, 'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh') }) },
    'ant-design-vue': { theme: { useToken: () => ({ token: vue.ref({}) }) } }, '@ant-design/icons-vue': {},
    '@jetlinks-web-core/components/AMapComponent': {}, '@jetlinks-web-core/components/Echarts': {},
    '@jetlinks-web-core/components': { i18nText: value => value }, 'echarts/core': { registerMap: (...args) => registrations.push(args), use() {} },
    'echarts/charts': {}, 'echarts/components': {}, './mapPoints': helpers, './useRegionMapCamera': cameraHelpers,
  }).default
  const emitted = [], setup = component.setup; let state
  component.setup = (props, context) => { state = setup(props, context); return () => vue.h('div') }
  const feature = id => ({ properties: { areaId: id, name: id }, geometry: { type: 'Polygon', coordinates: [[[0,0],[10,0],[0,10],[0,0]]] } })
  const view = vue.reactive({ scene: { area: { id: 'root', name: 'Root' }, boundary: { features: [feature('root')] }, children: { features: [feature('child')] } }, points, childrenVisible: true, hasMapKey: false, canOpenDetails: true })
  const app = renderer.createApp(component, { view, onViewport: value => emitted.push(value) }); app.mount({ children: [] })
  return { state, emitted, view, registrations, listeners, unmount: () => app.unmount() }
}

function fakeChart(changes = [], actions = []) {
  let geo = { zoom: 1, center: [0, 0] }
  return { convertToPixel: (_context, value) => value.map(coordinate => coordinate * 10),
    convertFromPixel: (_context, value) => value.map(coordinate => coordinate / 10),
    getWidth: () => 800, getHeight: () => 500, getOption: () => ({ geo: [geo] }),
    setOption: value => { changes.push(value); geo = { ...geo, ...value.geo } }, dispatchAction: value => actions.push(value) }
}

test('boundary clicks focus the map without changing the management region; drags do not click', () => {
  const points = [point('a'), point('b', 3)], mounted = mount(points), changes = []
  mounted.state.onChartReady(fakeChart(changes))
  mounted.state.events.click({ componentType: 'geo', name: 'child' })
  assert.deepEqual(changes[0].geo.center, [5, 5]); assert.equal(mounted.view.scene.area.id, 'root')
  assert.equal(mounted.state.selected.value.length, 0)
  mounted.state.camera.pointerDown({ clientX: 10, clientY: 10 }); mounted.state.camera.pointerUp({ clientX: 40, clientY: 10 })
  mounted.state.events.click({ componentType: 'geo', name: 'child' })
  assert.equal(changes.length, 1)
  mounted.unmount()
})

test('device clusters expand first while coincident points expose the bounded device list', () => {
  const points = [point('a'), point('b', 3)], mounted = mount(points), changes = []
  mounted.state.onChartReady(fakeChart(changes))
  mounted.state.events.click({ data: { points } })
  assert.equal(mounted.state.selected.value.length, 0); assert.deepEqual(changes[0].geo.center, [2, 2])
  mounted.state.events.click({ data: { points: [point('same-A'), point('same-B')] } })
  assert.equal(mounted.state.selected.value.length, 2); assert.equal(changes.length, 1)
  mounted.unmount()
})

test('native maps share focus, viewport emission and coincident selection and release their events', t => {
  const previous = globalThis.AMap
  globalThis.AMap = { LngLat: class { constructor(lng, lat) { this.lng = lng; this.lat = lat } }, Bounds: class { constructor(sw, ne) { this.sw = sw; this.ne = ne } } }
  t.after(() => { globalThis.AMap = previous })
  const points = [point('a'), point('b', 3)], mounted = mount(points), listeners = new Map(), changes = [], removed = []
  const coord = (lng, lat) => ({ getLng: () => lng, getLat: () => lat })
  mounted.state.onMapInit({ getZoom: () => 10, getSize: () => ({ width: 800, height: 500 }),
    getBounds: () => ({ getSouthWest: () => coord(0,0), getNorthEast: () => coord(10,10) }),
    on: (name, callback) => listeners.set(name, callback), off: (name, callback) => removed.push([name,callback]),
    setBounds: bounds => changes.push(bounds), setZoomAndCenter() {} })
  mounted.state.onMarkerClick({ clusterData: points })
  assert.equal(mounted.state.selected.value.length, 0); assert.equal(changes.length, 2)
  mounted.state.onMarkerClick({ clusterData: [point('same-A'), point('same-B')] })
  assert.equal(mounted.state.selected.value.length, 2)
  listeners.get('moveend')(); assert.deepEqual(mounted.emitted[0].bounds, [0,0,10,10])
  mounted.state.closeSelection(); assert.equal(mounted.state.selected.value.length, 0)
  mounted.unmount()
  assert.deepEqual(removed.map(([name]) => name).sort(), ['moveend','zoomend'])
})

test('device location keeps the selected identity and marks the source point', () => {
  const points = [point('a'), point('b', 3)], mounted = mount(points), changes = [], actions = []
  mounted.state.onChartReady(fakeChart(changes, actions))
  mounted.state.selectPoints([points[1]])
  mounted.state.locate(points[1]); assert.deepEqual(changes[0].geo.center, [3, 2]); assert.equal(mounted.state.locatedId.value, 'b')
  assert.equal(actions.at(-1).type, 'highlight'); assert.equal(mounted.view.scene.area.id, 'root')
  mounted.unmount()
})

test('selection changes reset search, paging and located identity; data changes remove stale devices', async () => {
  const mounted = mount([point('a'), point('b')])
  mounted.state.selectPoints([point('a')]); mounted.state.keyword.value = 'other'; mounted.state.page.value = 4; mounted.state.locatedId.value = 'a'
  mounted.state.selectPoints([point('b')])
  assert.equal(mounted.state.keyword.value, ''); assert.equal(mounted.state.page.value, 1); assert.equal(mounted.state.locatedId.value, undefined)
  mounted.view.points = []; await vue.nextTick(); assert.equal(mounted.state.selected.value.length, 0)
  mounted.unmount()
})

test('bounds, local name/ID search and symbol sizes retain source points and treat coincident points exactly', () => {
  const points = [point('device-A', 1, '温度 Sensor'), point('device-B', 1, '压力')]
  assert.deepEqual(helpers.pointBounds(points), [1, 2, 1, 2]); assert.equal(helpers.pointBounds([]), undefined)
  assert.deepEqual(helpers.filterMapPoints(points, ' SENSOR ').map(p => p.objectId), ['device-A'])
  assert.deepEqual(helpers.filterMapPoints(points, 'DEVICE-b').map(p => p.objectId), ['device-B'])
  assert.equal(helpers.filterMapPoints(points, ''), points)
  assert.ok(helpers.mapClusterSize(100) > helpers.mapClusterSize(2)); assert.equal(helpers.mapClusterSize(100000), 36)
  assert.deepEqual(points[0].coordinates, [1, 2])
})

test('detail changes preserve camera and root frame; streaming point batches never register map geometry again', async () => {
  const mounted = mount([point('a')]), chart = fakeChart()
  mounted.state.onChartReady(chart)
  chart.setOption({ geo: { center: [4,5], zoom: 8 } }); mounted.state.events.georoam()
  mounted.view.scene = { ...mounted.view.scene, children: { features: [{ properties: { areaId: 'county', name: 'County' }, geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] } }] } }
  await vue.nextTick()
  const option = mounted.state.option.value, count = mounted.registrations.length
  assert.deepEqual(option.geo.center, [4,5]); assert.equal(option.geo.zoom,8)
  assert.deepEqual(option.geo.boundingCoords, [[0,10],[10,0]])
  mounted.view.points = [point('a'),point('b')]; await vue.nextTick()
  assert.equal(mounted.registrations.length,count); assert.equal(mounted.state.option.value,option)
  mounted.unmount()
})

test('rapid native zoom writes once per click and publishes only the last completed target', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const previous = { requestAnimationFrame: globalThis.requestAnimationFrame, matchMedia: globalThis.matchMedia }
  globalThis.requestAnimationFrame = () => { throw new Error('camera must not rebuild the chart every animation frame') }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => Object.assign(globalThis, previous))
  const changes = [], mounted = mount([]), chart = fakeChart(changes)
  mounted.state.onChartReady(chart); await vue.nextTick()
  mounted.state.camera.zoomBy(2)
  const emitted = mounted.emitted.length
  mounted.state.camera.pointerDown({ clientX: 10, clientY: 10 }); mounted.state.camera.pointerUp({ clientX: 10, clientY: 10 })
  assert.equal(mounted.emitted.length, emitted, 'stationary control clicks do not publish an intermediate animated viewport')
  mounted.state.camera.zoomBy(2)
  assert.equal(changes.length, 2); assert.equal(changes[1].animationDurationUpdate, 240)
  assert.equal(chart.getOption().geo[0].zoom, 4)
  t.mock.timers.tick(239); assert.equal(mounted.emitted.length, emitted)
  t.mock.timers.tick(1); assert.equal(mounted.emitted.length, emitted + 1)
  mounted.state.camera.zoomBy(2); mounted.state.camera.pointerDown({ clientX: 10, clientY: 10 })
  t.mock.timers.tick(240); assert.equal(mounted.emitted.length, emitted + 1)
  mounted.state.camera.pointerUp({ clientX: 10, clientY: 10 })
  assert.equal(mounted.emitted.length, emitted + 2, 'a target finishing while held is published on release')
  mounted.state.camera.zoomBy(2); mounted.unmount()
  t.mock.timers.tick(1000); assert.equal(mounted.emitted.length, emitted + 2)
})

test('reduced motion commits the native camera immediately', t => {
  const previous = { requestAnimationFrame: globalThis.requestAnimationFrame, matchMedia: globalThis.matchMedia }
  globalThis.requestAnimationFrame = () => {}; globalThis.matchMedia = () => ({ matches: true })
  t.after(() => Object.assign(globalThis, previous))
  const changes = [], mounted = mount([])
  mounted.state.onChartReady(fakeChart(changes)); mounted.state.camera.zoomBy(2)
  assert.equal(changes.length, 1); assert.equal(changes[0].animation, false)
  assert.equal(changes[0].animationDurationUpdate, 0)
  assert.equal(mounted.emitted.length, 1)
  mounted.unmount()
})

test('panning retains the data snapshot; scaling regroups only after settling', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const points = [point('a', 1), point('b', 4), point('c', 10)], mounted = mount(points), chart = fakeChart()
  const offset = [0, 0]
  chart.convertToPixel = (_context, value) => value.map((coordinate, index) => coordinate * 10 + offset[index])
  mounted.state.onChartReady(chart); await vue.nextTick()
  const clusters = mounted.state.clusters.value, snapshot = mounted.state.dataOption.value, emitted = mounted.emitted.length
  mounted.state.camera.pointerDown({ clientX: 10, clientY: 10 })
  for (const translation of [30, 75, -19]) {
    offset[0] = translation; offset[1] = translation / 2
    chart.setOption({ geo: { center: [translation, 0] } }); mounted.state.events.georoam()
    assert.equal(mounted.state.clusters.value, clusters)
    assert.equal(mounted.state.dataOption.value, snapshot)
    assert.deepEqual(helpers.clusterMapPoints(points, value => chart.convertToPixel({}, value)), clusters)
    assert.equal(mounted.emitted.length, emitted)
  }
  const [events, release] = mounted.listeners[0]
  assert.deepEqual(events, ['pointerup', 'pointercancel'])
  release({ clientX: 1000, clientY: 1000 })
  assert.equal(mounted.emitted.length, emitted + 1)
  chart.setOption({ geo: { zoom: 2 } }); mounted.state.events.georoam()
  await vue.nextTick(); t.mock.timers.tick(179)
  assert.equal(mounted.state.clusters.value, clusters)
  t.mock.timers.tick(1)
  assert.notEqual(mounted.state.clusters.value, clusters)
  const scaled = mounted.state.clusters.value
  chart.getWidth = () => 1000; mounted.state.camera.publish()
  await vue.nextTick(); t.mock.timers.tick(180)
  assert.notEqual(mounted.state.clusters.value, scaled)
  mounted.state.camera.pointerDown({ clientX: 10, clientY: 10 })
  const beforeCancel = mounted.emitted.length
  mounted.state.events.georoam(); assert.equal(mounted.emitted.length, beforeCancel)
  release({ type: 'pointercancel', clientX: 30, clientY: 10 })
  assert.equal(mounted.emitted.length, beforeCancel + 1)
  mounted.unmount()
})
