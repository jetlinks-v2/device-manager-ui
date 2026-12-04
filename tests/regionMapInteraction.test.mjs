import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..'), require = createRequire(import.meta.url)
const vue = require('vue'), { transformSync } = require('esbuild'), { parse, compileScript } = require('vue/compiler-sfc')
function load(source, dependencies = {}) {
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' }), module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), module, module.exports)
  return module.exports
}
const helpers = load(readFileSync(resolve(root, 'views/resources/Region/MapTool/mapPoints.ts'), 'utf8'))
const point = (objectId, x = 1, name = objectId) => ({ objectId, objectType: 'device', name, coordinates: [x, 2] })
const renderer = vue.createRenderer({ createElement: () => ({ children: [] }), createText: text => ({ text }), createComment: () => ({}),
  insert: (child, parent) => parent.children?.push(child), remove: () => {}, setText: () => {}, setElementText: () => {},
  parentNode: () => null, nextSibling: () => null, patchProp: () => {} })
function mount(points) {
  const descriptor = parse(readFileSync(resolve(root, 'views/resources/Region/MapTool/RegionMapCanvas.vue'), 'utf8')).descriptor
  const compiled = compileScript(descriptor, { id: 'interaction-check' })
  const component = load(compiled.content, {
    vue, 'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh') }) },
    'ant-design-vue': { theme: { useToken: () => ({ token: vue.ref({}) }) } }, '@ant-design/icons-vue': {},
    '@jetlinks-web-core/components/AMapComponent': {}, '@jetlinks-web-core/components/Echarts': {},
    '@jetlinks-web-core/components': { i18nText: value => value }, 'echarts/core': { registerMap() {}, use() {} },
    'echarts/charts': {}, 'echarts/components': {}, './mapPoints': helpers,
  }).default
  const emitted = [], setup = component.setup; let state
  component.setup = (props, context) => { state = setup(props, context); return () => vue.h('div') }
  const feature = id => ({ properties: { areaId: id, name: id }, geometry: { type: 'Polygon', coordinates: [[[0,0],[10,0],[0,10],[0,0]]] } })
  const view = vue.reactive({ scene: { area: { id: 'root', name: 'Root' }, boundary: { features: [feature('root')] }, children: { features: [feature('child')] } }, points, childrenVisible: true, hasMapKey: false, canOpenDetails: true })
  const app = renderer.createApp(component, { view, onNavigate: id => emitted.push(id) }); app.mount({ children: [] })
  return { state, emitted, view, unmount: () => app.unmount() }
}

test('boundary and device clicks select without navigation or camera changes', () => {
  const points = [point('a'), point('b', 3)], mounted = mount(points), changes = []
  mounted.state.onChartReady({ convertToPixel: (_context, value) => value, setOption: value => changes.push(value) })
  mounted.state.events.click({ componentType: 'geo', name: 'child' })
  assert.equal(mounted.state.selectedRegion.value, 'child'); assert.deepEqual(mounted.emitted, [])
  mounted.state.events.click({ data: { points } })
  assert.equal(mounted.state.selected.value.length, 2); assert.equal(mounted.state.selectedRegion.value, undefined)
  assert.deepEqual(changes, []); assert.deepEqual(mounted.emitted, [])
  mounted.unmount()
})

test('native marker clicks share the same selection behavior and close clears both selections', () => {
  const points = [point('a'), point('b', 3)], mounted = mount(points)
  mounted.state.onMarkerClick({ clusterData: points })
  assert.equal(mounted.state.selected.value.length, 2); assert.equal(mounted.state.canExpand.value, true)
  mounted.state.closeSelection(); assert.equal(mounted.state.selected.value.length, 0)
  mounted.state.selectRegion('child'); mounted.state.selectRegion('root')
  assert.equal(mounted.state.selectedRegion.value, undefined); assert.deepEqual(mounted.emitted, [])
  mounted.unmount()
})

test('camera changes only on explicit expansion or device location', () => {
  const points = [point('a'), point('b', 3)], mounted = mount(points), changes = [], actions = []
  mounted.state.onChartReady({ convertToPixel: (_context, value) => value.map(coordinate => coordinate * 10),
    getWidth: () => 800, getHeight: () => 500, getOption: () => ({ geo: [{ zoom: 1 }] }),
    setOption: value => changes.push(value), dispatchAction: value => actions.push(value) })
  mounted.state.selectPoints(points); mounted.state.expandSelection()
  assert.deepEqual(changes[0].geo.center, [2, 2]); assert.ok(changes[0].geo.zoom > 1)
  mounted.state.locate(points[1]); assert.deepEqual(changes[1].geo.center, [3, 2]); assert.equal(mounted.state.locatedId.value, 'b')
  assert.equal(actions.at(-1).type, 'highlight'); assert.deepEqual(mounted.emitted, [])
  mounted.unmount()
})

test('selection changes reset search, paging and located identity; layer closure removes stale devices', async () => {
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
