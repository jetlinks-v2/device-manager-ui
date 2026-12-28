import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'

const require = createRequire(import.meta.url), root = resolve(import.meta.dirname, '..')
function load(path, dependencies = {}, globals = {}) {
  const { code } = transformSync(readFileSync(resolve(root, path), 'utf8'), { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ...Object.keys(globals), code)(name => dependencies[name] || require(name), module, module.exports, ...Object.values(globals))
  return module.exports
}
const regionMapToolPath = 'views/resources/Region/MapTool/'
const regionGeoJson = load(`${regionMapToolPath}regionGeoJson.ts`)
const mapTool = load('views/resources/Region/util.ts').MAP_TOOL

function rectangleEditor() {
  const saved = [], warnings = []
  const state = { openSave: value => saved.push(JSON.parse(JSON.stringify(value))) }
  const { useHistory } = load('views/resources/Region/hooks.ts', { vue, '@device-manager-ui/api/geo/region': {} }, { computed: vue.computed })
  const editor = load(`${regionMapToolPath}useRegionMap.ts`, {
    vue, 'vue-i18n': { useI18n: () => ({ t: value => value }) },
    '@jetlinks-web/utils': { randomNumber: () => 1, onlyMessage: value => warnings.push(value) },
    '../hooks': { useRegion: () => state, useHistory }, '../util': { MAP_TOOL: mapTool }, './regionGeoJson': regionGeoJson,
  }).useRegionMap()
  return { editor, saved, state, warnings }
}

const box = (west, south, east, north) => [[[west, south], [east, south], [east, north], [west, north], [west, south]]]
const savedCoordinates = item => item.features[0].geometry.coordinates

test('drawing, resizing and undoing a rectangle submit a closed Polygon instead of diagonal points', () => {
  const { editor, saved } = rectangleEditor()
  editor.changeToolType(mapTool.rectangle)
  editor.toolDraw([[106.6, 29.6], [106.4, 29.4]])
  editor.toolSave()
  assert.equal(saved[0].type, 'FeatureCollection')
  assert.equal(saved[0].features[0].type, 'Feature')
  assert.equal(saved[0].features[0].properties.type, mapTool.rectangle)
  assert.equal(saved[0].features[0].geometry.type, 'Polygon')
  assert.deepEqual(savedCoordinates(saved[0]), box(106.4, 29.4, 106.6, 29.6))
  assert.ok(regionGeoJson.regionGeoJson(saved[0]))
  editor.updateRectangle([[106.3, 29.3], [106.7, 29.7]])
  editor.toolSave()
  assert.deepEqual(savedCoordinates(saved[1]), box(106.3, 29.3, 106.7, 29.7))
  editor.onRevoke()
  editor.toolSave()
  assert.deepEqual(savedCoordinates(saved[2]), savedCoordinates(saved[0]))
})

test('saved rectangles reopen as two corners and legacy rectangles are normalized on resave', () => {
  const { editor, state, saved } = rectangleEditor()
  state.type = mapTool.rectangle
  const coordinates = box(106.4, 29.4, 106.6, 29.6)
  const bounds = [[106.4, 29.4], [106.6, 29.6]]
  editor.mapActions.showGeoJson(coordinates)
  assert.deepEqual(editor.pathData.value, bounds)
  editor.mapActions.showTool({ features: [{ properties: { type: mapTool.rectangle }, geometry: { type: 'Polygon', coordinates: bounds } }] })
  editor.mapActions.showGeoJson(bounds)
  assert.deepEqual(editor.pathData.value, bounds)
  editor.toolSave()
  assert.deepEqual(savedCoordinates(saved[0]), coordinates)
})

test('reopening a rectangle does not convert GeoJSON objects or mutate state when undo is unavailable', () => {
  const { editor, state } = rectangleEditor()
  const geoJson = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { type: mapTool.rectangle } }] }
  state.type = mapTool.rectangle
  editor.mapActions.showGeoJson(geoJson)
  assert.deepEqual(editor.pathData.value, geoJson)
  editor.onRevoke()
  assert.deepEqual(editor.pathData.value, geoJson)
})

test('degenerate rectangles are not submitted and polygon point paths keep their existing format', () => {
  const { editor, saved, warnings } = rectangleEditor()
  editor.changeToolType(mapTool.rectangle)
  editor.toolDraw([[106.4, 29.4], [106.4, 29.6]])
  editor.toolSave()
  assert.equal(saved.length, 0)
  assert.equal(warnings.length, 1)
  editor.changeToolType(mapTool.polygon)
  const points = [[106.4, 29.4], [106.6, 29.4], [106.6, 29.6]]
  editor.toolDraw(points)
  editor.toolSave()
  assert.deepEqual(savedCoordinates(saved[0]), [points])
})

const apiDependencies = { '@jetlinks-web/core': { request: {} }, '@jetlinks-web/constants': { TOKEN_KEY: 'X-Access-Token' },
  '@jetlinks-web/utils': { getToken: () => 'local-test' }, '@jetlinks-web-core/utils': { getBaseApi: () => '/api' } }
const api = load('api/geo/map.ts', apiDependencies)
const point = (id = 'a') => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [106.5, 29.5] },
  properties: { objectId: id, objectType: 'device', deviceName: '重庆・位置', timestamp: 1234 } })

test('SSE decoder preserves UTF-8 names across every byte and CRLF boundary', () => {
  const events = [], decoder = new api.GeoStreamDecoder((...event) => events.push(event))
  const bytes = new TextEncoder().encode(`: heartbeat\r\n\r\ndata: ${JSON.stringify({ features: [point()] })}\r\n\r\nevent: complete\r\ndata: {"truncated":true}\r\n\r\n`)
  for (const byte of bytes) decoder.push(Uint8Array.of(byte))
  decoder.push()
  assert.equal(events.length, 2)
  assert.equal(api.geoMapPoints(events[0][1])[0].name, '重庆・位置')
  assert.deepEqual(events[1], ['complete', { truncated: true }])
})

test('point parsing rejects invalid geometry and retains source time and identity', () => {
  const parsed = api.geoMapPoints({ features: [point(), { ...point('bad'), geometry: { type: 'Point', coordinates: [Infinity, 95] } },
    { ...point('polygon'), geometry: { type: 'Polygon', coordinates: [] } }] })
  assert.equal(parsed.length, 1); assert.equal(parsed[0].timestamp, 1234); assert.equal(parsed[0].objectId, 'a')
  assert.throws(() => api.geoMapPoints({ result: [] }))
})

test('POST stream requires explicit completion, sends no token in the URL, and retains the server truncation flag', async () => {
  const previous = globalThis.fetch
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, ...options }
    return new Response(`data: ${JSON.stringify({ features: [point()] })}\n\nevent: complete\ndata: {"truncated":true}\n\n`,
      { headers: { 'content-type': 'text/event-stream' } })
  }
  try {
    const batches = [], completion = [], controller = new AbortController()
    await api.streamMapObjects({ type: 'Polygon', coordinates: [] }, controller.signal, value => batches.push(value), value => completion.push(value))
    assert.deepEqual(completion, [true]); assert.equal(batches[0][0].objectId, 'a')
    assert.equal(request.method, 'POST'); assert.equal(request.signal, controller.signal)
    assert.equal(request.headers['X-Access-Token'], 'local-test'); assert.ok(!request.url.includes('local-test'))
    assert.equal(JSON.parse(request.body).filter.paging, false)
    globalThis.fetch = async () => new Response(`data: ${JSON.stringify({ features: [point()] })}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    await assert.rejects(api.streamMapObjects({}, controller.signal, () => {}, () => {}), /interrupted/)
  } finally { globalThis.fetch = previous }
})

test('cancelling inside one event stops later events from the same network chunk', async () => {
  const previous = globalThis.fetch, controller = new AbortController()
  globalThis.fetch = async () => new Response(`data: ${JSON.stringify({ features: [point('first')] })}\n\ndata: ${JSON.stringify({ features: [point('late')] })}\n\nevent: complete\ndata: {"truncated":false}\n\n`,
    { headers: { 'content-type': 'text/event-stream' } })
  try {
    const batches = [], completion = []
    await assert.rejects(api.streamMapObjects({}, controller.signal, value => { batches.push(value); controller.abort() }, value => completion.push(value)), { name: 'AbortError' })
    assert.equal(batches.length, 1); assert.equal(completion.length, 0)
  } finally { globalThis.fetch = previous }
})

const renderer = vue.createRenderer({ createElement: () => ({ children: [] }), createText: text => ({ text }), createComment: () => ({}),
  insert: (child, parent) => parent.children?.push(child), remove: () => {}, setText: () => {}, setElementText: () => {},
  parentNode: () => null, nextSibling: () => null, patchProp: () => {} })
function mount(setup) {
  let state
  const app = renderer.createApp({ setup() { state = setup(); return () => vue.h('div') } }); app.mount({ children: [] })
  return { state, unmount: () => app.unmount() }
}
const flush = async () => { for (let i = 0; i < 8; i++) { await Promise.resolve(); await vue.nextTick() } }
const triangle = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [0, 10], [0, 0]]] } }] }
function hook(dependencies) {
  const map = { ...api, ...dependencies }
  const shared = { vue, '@device-manager-ui/api/geo/map': map,
    '../util': load('views/resources/Region/util.ts'),
    '@jetlinks-web-core/utils/concurrency-control': load('../../jetlinks-web-core/src/utils/concurrency-control.ts'),
    './regionGeoJson': load('views/resources/Region/MapTool/regionGeoJson.ts'),
    './mapViewport': load('views/resources/Region/MapTool/mapViewport.ts', { './mapPoints': load('views/resources/Region/MapTool/mapPoints.ts') }) }
  return load('views/resources/Region/MapTool/useRegionMapView.ts', {
    ...shared, '@device-manager-ui/api/geo/region': {},
    './useRegionMapLayers': load('views/resources/Region/MapTool/useRegionMapLayers.ts', shared),
  }).useRegionMapView
}
const viewport = { bounds: [-180,-90,180,90], width: 800, height: 500 }
const settleViewport = async state => { state.updateViewport(viewport); await new Promise(resolve => setTimeout(resolve, 210)); await flush() }

test('region changes cancel stale requests and object callbacks cannot overwrite a newer scene', async () => {
  const pending = [], streams = []
  const useView = hook({ getAreaMap: (id, width, signal) => new Promise(resolve => pending.push({ id, signal, resolve })),
    getGeoProvider: async () => ({ success: true, result: { supportsRangeSearch: false } }),
    streamMapObjects: async (shape, signal, batch, complete) => { streams.push({ signal, batch }); batch([{ ...api.geoMapPoints({ features: [point()] })[0], objectId: 'new' }]); complete(false) } })
  const area = vue.ref({ id: 'old', name: 'Old' }), mounted = mount(() => useView(area, vue.ref(800)))
  area.value = { id: 'new', name: 'New' }; await flush()
  assert.equal(pending[0].signal.aborted, true)
  const response = id => ({ success: true, result: { area: { id, name: id }, boundary: triangle, children: { features: [] }, unavailable: [] } })
  pending[1].resolve(response('new')); await flush()
  assert.equal(streams.length, 0, 'wait for a real visible viewport before reading devices')
  await settleViewport(mounted.state)
  pending[0].resolve(response('old')); await flush()
  assert.equal(mounted.state.scene.value.area.id, 'new'); assert.equal(mounted.state.points.value[0].objectId, 'new')
  mounted.unmount(); assert.equal(streams[0].signal.aborted, true)
})

test('bounded points and partial-stream failures remain visible without claiming a full result', async () => {
  const useView = hook({ getAreaMap: async () => ({ success: true, result: { area: { id: 'a', name: 'A' }, boundary: triangle, children: { features: [] }, unavailable: [] } }),
    getGeoProvider: async () => ({ success: true, result: { supportsRangeSearch: false } }),
    streamMapObjects: async (_shape, _signal, batch) => {
      batch(Array.from({ length: 3000 }, (_, index) => ({ objectId: String(index), objectType: 'device', coordinates: [1, 1], name: String(index) })))
    } })
  const mounted = mount(() => useView(vue.ref({ id: 'a', name: 'A' }), vue.ref(800)))
  await flush(); await settleViewport(mounted.state)
  assert.equal(mounted.state.points.value.length, 2000); assert.equal(mounted.state.pointsFailed.value, true)
  mounted.unmount()
})

test('viewport bursts debounce boundary and device reads together and disposal cancels pending work', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const details = [], streams = [], child = { ...triangle.features[0], properties: { areaId: 'child', catalogLevel: 2 } }
  const useView = hook({
    getAreaMap: async id => {
      if (id !== 'a') details.push(id)
      return { success: true, result: { area: { id, name: id }, boundary: triangle,
        children: { features: id === 'a' ? [child] : [] }, unavailable: [] } }
    },
    getGeoProvider: async () => ({ success: true, result: { supportsRangeSearch: false } }),
    streamMapObjects: (_shape, signal, _batch, _complete, view) => new Promise(resolve => {
      streams.push({ signal, view }); signal.addEventListener('abort', resolve, { once: true })
    }),
  })
  const mounted = mount(() => useView(vue.ref({ id: 'a', name: 'A' }), vue.ref(800)))
  try {
    await flush()
    mounted.state.updateViewport({ ...viewport, bounds: [0, 0, 10, 10] })
    t.mock.timers.tick(100)
    const last = { ...viewport, bounds: [0, 0, 9, 9] }
    mounted.state.updateViewport(last)
    t.mock.timers.tick(179); await flush()
    assert.equal(details.length, 0); assert.equal(streams.length, 0)
    t.mock.timers.tick(1); await flush()
    assert.deepEqual(details, ['child']); assert.equal(streams.length, 1)
    assert.deepEqual(streams[0].view, last)
    mounted.state.updateViewport({ ...last, bounds: [...last.bounds] })
    t.mock.timers.tick(200); await flush()
    assert.equal(details.length, 1); assert.equal(streams.length, 1)
    mounted.state.updateViewport({ ...viewport, bounds: [1, 1, 8, 8] })
    assert.equal(streams[0].signal.aborted, true)
  } finally { mounted.unmount() }
  t.mock.timers.tick(1000); await flush()
  assert.equal(details.length, 1); assert.equal(streams.length, 1)
})

test('screen clusters preserve distinct identities and polygon holes do not corrupt bounds', () => {
  const { clusterMapPoints, regionBounds } = load('views/resources/Region/MapTool/mapPoints.ts')
  const points = [0, 1, 100].map((lon, i) => ({ objectId: String(i), objectType: 'device', name: String(i), coordinates: [lon, 1] }))
  const result = clusterMapPoints(points, value => value, 44)
  assert.deepEqual(result.map(cell => cell.points.length), [2, 1]); assert.deepEqual(points[0].coordinates, [0, 1])
  assert.deepEqual(regionBounds(triangle.features), [0, 0, 10, 10])
})

test('all map controls and bounded/partial states have Chinese, English and Japanese translations', () => {
  const keys = new Set(['Region.map.parent', 'Region.map.limited', 'Region.map.objectsFailed', 'Region.map.coordinateMismatch'])
  for (const filename of ['RegionMapPane.vue', 'RegionMapCanvas.vue']) {
    const source = readFileSync(resolve(root, 'views/resources/Region/MapTool', filename), 'utf8')
    for (const match of source.matchAll(/t\('(Region\.map\.[^']+)'/g)) keys.add(match[1])
  }
  for (const locale of ['zh', 'en', 'ja']) {
    const messages = JSON.parse(readFileSync(resolve(root, `locales/lang/${locale}.json`), 'utf8'))
    for (const key of keys) assert.ok(messages[key], `${locale}: ${key}`)
  }
})

test('device requests clip the exact region geometry without changing its scope or authorization filter', async () => {
  const original = globalThis.fetch, shape = triangle.features[0].geometry
  let body
  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body)
    return new Response('event: complete\ndata: {"truncated":false}\n\n', { headers: { 'content-type': 'text/event-stream' } })
  }
  try {
    await api.streamMapObjects(shape, new AbortController().signal, () => {}, () => {}, { bounds: [1,2,3,4], width: 800, height: 500 })
    assert.deepEqual(body.shape.clip, { left: '1,4', right: '3,2' })
    assert.deepEqual(body.shape.coordinates, shape.coordinates); assert.equal(shape.clip, undefined)
    assert.equal(body.filter.paging, false); assert.equal(body.filter.terms[0].value, 'Point')
  } finally { globalThis.fetch = original }
})

test('region device queries send a server-side reference and viewport without display geometry',async()=>{
  const original=globalThis.fetch;let body
  globalThis.fetch=async(_url,options)=>{body=JSON.parse(options.body);return new Response('event: complete\ndata: {"truncated":false}\n\n',{headers:{'content-type':'text/event-stream'}})}
  try {
    await api.streamMapObjects({areaId:'country'},new AbortController().signal,()=>{},()=>{},{bounds:[1,2,3,4],width:800,height:500})
    assert.equal(body.areaId,'country');assert.deepEqual(body.shape,{clip:{left:'1,4',right:'3,2'}})
    assert.equal(body.filter.terms[0].value,'Point')
  } finally {globalThis.fetch=original}
})
