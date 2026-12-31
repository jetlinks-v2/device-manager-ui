import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import test from 'node:test'
import { createDetail } from './iotDeviceDetailP0.test.mjs'
import { transformSync } from 'esbuild'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp, reactive, ref, h, KeepAlive } from 'vue'
import { renderToString } from 'vue/server-renderer'
import * as vueRuntime from 'vue'
import { Subject } from 'rxjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const filename = '../views/device/Instance/Detail/Running/Property/index.vue'
const raw = readFileSync(new URL(filename, import.meta.url), 'utf8')
const { descriptor, errors } = parse(raw, { filename: fileURLToPath(new URL(filename, import.meta.url)) })
assert.deepEqual(errors, [])
// Compile the complete production SFC as well as executing its request/lifecycle declarations below.
const compiled = compileScript(descriptor, { id: 'device-property-subscription' })
transformSync(compiled.content, { loader: 'ts' })
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const ok = value => ({ status: 200, result: [{ data: { value: { property: 'temperature', value }, timestamp: 1 } }] })

function fixture(t) {
  const requests = [], subscriptions = []
  const context = { instanceStore: reactive({ current: { id: 'device-a', productId: 'product-a' } }), dataSource: ref([{ id: 'temperature' }]) }
  const loader = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => 'localized:' + key }) },
    '../../../../../../store/instance': { useInstanceStore: () => context.instanceStore },
    '../../../../../../api/dashboard': { dashboard(params) { const pending = deferred(); requests.push({ params, ...pending }); return pending.promise } },
    '../../../../list/services/iotDeviceDetailReal.service': { subscribeDeviceProperties(...args) {
      const entry = { args, closed: false }; subscriptions.push(entry); return { unsubscribe() { entry.closed = true } }
    } },
  })
  const { usePropertyRealtime } = loader(fileURLToPath(new URL('../views/device/Instance/Detail/Running/Property/usePropertyRealtime.ts', import.meta.url)))
  let api
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { api = usePropertyRealtime(context.dataSource); return () => h('div') } })
  app.mount(view.root)
  Object.assign(context, api)
  let disposed = false
  const dispose = () => { if (!disposed) { disposed = true; app.unmount() } }
  t.after(dispose)
  return { context, api, requests, subscriptions, dispose }
}

test('a snapshot arriving after switching to device access cannot recreate a subscription', async t => {
  const f = fixture(t), pending = f.api.getDashboard()
  f.dispose()
  f.requests[0].resolve(ok(9))
  await pending
  assert.equal(f.subscriptions.length, 0)
  assert.equal(Object.keys(f.context.propertyValue.value).length, 0)
})

test('changing shared device identity invalidates in-flight queries and releases existing subscriptions', async t => {
  const f = fixture(t)
  const first = f.api.getDashboard(); f.requests[0].resolve(ok(1)); await first
  assert.equal(f.subscriptions.length, 1)
  f.context.instanceStore.current = { id: 'device-b', productId: 'product-b' }
  assert.equal(f.subscriptions[0].closed, true)
  assert.equal(Object.keys(f.context.propertyValue.value).length, 0)
  const pending = f.api.getDashboard()
  f.context.instanceStore.current.id = 'device-c'
  assert.equal(f.context.loading.value, false)
  f.requests[1].resolve(ok(2)); await pending
  assert.equal(f.subscriptions.length, 1)
})

test('rapid pagination subscribes only to the latest property list and preserves live values', async t => {
  const f = fixture(t), older = f.api.getDashboard()
  f.context.dataSource.value = [{ id: 'humidity' }]
  const newer = f.api.getDashboard()
  f.requests[1].resolve({ status: 200, result: [] }); await newer
  f.requests[0].resolve(ok(99)); await older
  assert.equal(f.subscriptions.length, 1)
  assert.deepEqual(Array.from(f.subscriptions[0].args[2]), ['humidity'])
  f.subscriptions[0].args[3]({ property: 'humidity', value: 0, timestamp: 123 })
  assert.equal(f.context.propertyValue.value.humidity.value, 0)
  assert.equal(f.context.propertyValue.value.humidity.timestamp, 123)
  assert.equal(f.context.propertyValue.value.temperature, undefined)
  assert.equal(f.context.error.value, '')
})

test('failed snapshots never create a second forbidden websocket request', async t => {
  const f = fixture(t), forbidden = f.api.getDashboard()
  f.requests[0].resolve({ status: 403 }); await forbidden
  assert.equal(f.context.loading.value, false)
  assert.equal(f.context.error.value, 'localized:DeviceDataCapability.error.loadFailed')
  const failed = f.api.getDashboard()
  assert.equal(f.context.error.value, '')
  f.requests[1].reject(new Error('request failed'))
  await assert.rejects(failed, /request failed/)
  assert.equal(f.context.loading.value, false)
  assert.equal(f.subscriptions.length, 0)
})

test('incomplete device definitions and empty property pages make no requests', async t => {
  const f = fixture(t)
  for (const [id, productId, properties] of [['', 'p', ['a']], ['d', '', ['a']], ['d', 'p', []]]) {
    f.context.instanceStore.current = { id, productId }
    f.context.dataSource.value = properties.map(id => ({ id }))
    await f.api.getDashboard()
  }
  assert.equal(f.requests.length, 0)
  assert.equal(f.subscriptions.length, 0)
})

test('shared property subscription uses the product topic and the device permission parameter', () => {
  const calls = [], stream = new Subject()
  const modules = runtimeModules({
    '@jetlinks-web-core/utils/json': createComponentLoader()(fileURLToPath(new URL('../../../jetlinks-web-core/src/utils/json/index.ts', import.meta.url))),
    '@jetlinks-web/core': { request: {}, wsClient: { getWebSocket(...args) { calls.push(args); return stream } } },
    '@jetlinks-web/utils': { randomString: () => 'test' },
    '@device-manager-ui/api/deviceListDefaultTerms': { withIotDeviceListDefaultTerms: value => value },
  })
  const { subscribeDeviceProperties } = modules.load('views/device/list/services/iotDeviceDetailReal.service.ts')
  assert.equal(subscribeDeviceProperties('device', '', ['a'], () => {}), undefined)
  assert.equal(subscribeDeviceProperties('', 'product', ['a'], () => {}), undefined)
  assert.equal(subscribeDeviceProperties('device', 'product', [], () => {}), undefined)
  assert.equal(calls.length, 0)
  const values = []
  const sub = subscribeDeviceProperties('device', 'product', ['a'], value => values.push(value))
  assert.equal(calls[0][1], '/dashboard/device/product/properties/realTime')
  assert.equal(calls[0][2].deviceId, 'device')
  stream.next({ payload: { value: { property: 'a', value: 0 }, timestamp: 123 } })
  assert.equal(values[0].value, 0)
  assert.equal(values[0].timestamp, 123)
  sub.unsubscribe()
  assert.equal(stream.observed, false)
})

test('single-property websocket frames keep their property when another subscribed property is named value', () => {
  const stream = new Subject()
  const modules = runtimeModules({
    '@jetlinks-web/core': { request: {}, wsClient: { getWebSocket() { return stream } } },
    '@jetlinks-web/utils': { randomString: () => 'test' },
  })
  const { subscribeDeviceProperties } = modules.load('views/device/list/services/iotDeviceDetailReal.service.ts')
  const values = []
  const subscription = subscribeDeviceProperties('device', 'product', ['value', 'temperature'], value => values.push(value))

  stream.next({ payload: {
    timestamp: 123,
    timeString: '2026-11-19 10:00:00',
    value: { property: 'temperature', value: 21.5, formatValue: '21.5℃', state: 'normal', unit: '℃' },
  } })
  stream.next({ payload: {
    timestamp: 124,
    value: { property: 'value', value: 7, formatValue: '7', state: 'normal' },
  } })
  stream.next({ payload: {
    timestamp: 125,
    data: { value: { property: 'temperature', value: 22 } },
  } })
  stream.next({ payload: {
    timestamp: 126,
    value: { temperature: 23, value: 8 },
  } })

  assert.deepEqual(values.map(item => [item.property, item.value, item.timestamp]), [
    ['temperature', 21.5, 123],
    ['value', 7, 124],
    ['temperature', 22, 125],
    ['temperature', 23, 126],
    ['value', 8, 126],
  ])
  subscription.unsubscribe()
})

test('only overview and property tabs consume realtime properties', async t => {
  const snapshots = []
  const f = createDetail(t, {
    device: { thingModelMetadata: { properties: [
      { id: 'focused', expands: { isKeyMetric: true } }, { id: 'visible' }, { id: 'all' },
    ] } },
    api: { async queryDashboard([query]) { snapshots.push([...query.params.properties]); return { result: [] } } },
  })
  await f.state.ready
  assert.deepEqual(f.activeKeys(), [['focused', 'visible']])
  f.state.setPropertyPageRealtimeKeys(['visible'])
  f.state.setActiveTab('data')
  await flush()
  assert.deepEqual(f.activeKeys(), [['visible']])
  f.route.query.sub = 'event'
  f.state.setPropertyPageRealtimeKeys([])
  await flush()
  assert.deepEqual(f.activeKeys(), [])
  for (const tab of ['access', 'logs', 'alarm', 'thing-model', 'commands', 'property-rules']) {
    f.state.setActiveTab(tab)
    await flush()
    assert.equal(f.state.activeTab.value, tab)
    assert.deepEqual(f.activeKeys(), [], tab)
  }
  assert.deepEqual(snapshots, [['focused', 'visible'], ['visible']])
  assert.equal(f.propertyCallbacks.length, 2)
})

test('a data-event deep link waits to query until the property pane becomes visible', async t => {
  const snapshots = []
  const f = createDetail(t, {
    query: { tab: 'data', sub: 'event' }, properties: ['cpu'],
    api: { async queryDashboard([query]) { snapshots.push([...query.params.properties]); return { result: [] } } },
  })
  await f.state.ready
  assert.equal(f.state.dataInnerTab.value, 'event')
  const detailView = readFileSync(new URL('../views/device/list/components/IotDeviceDetailView.vue', import.meta.url), 'utf8')
  assert.match(detailView, /:initial-pane="dataInnerTab === 'event' \? 'event' : 'property'"/)
  assert.deepEqual(snapshots, [])
  assert.equal(f.propertyCallbacks.length, 0)

  f.route.query.sub = 'property'
  await flush()
  f.state.setPropertyPageRealtimeKeys(['cpu'])
  await flush()
  assert.deepEqual(snapshots, [['cpu']])
  assert.equal(f.propertyCallbacks.length, 1)
  assert.deepEqual(f.activeKeys(), [['cpu']])
})

test('KeepAlive deactivation releases the property stream and activation creates one current session', async () => {
  const requests = [], subscriptions = [], active = ref(true), source = ref([{ id: 'temperature' }])
  const loader = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => 'localized:' + key }) },
    '../../../../../../store/instance': { useInstanceStore: () => ({ current: { id: 'device', productId: 'product' } }) },
    '../../../../../../api/dashboard': { dashboard() { const pending = deferred(); requests.push(pending); return pending.promise } },
    '../../../../list/services/iotDeviceDetailReal.service': { subscribeDeviceProperties() { const subscription = { closed: false, unsubscribe() { this.closed = true } }; subscriptions.push(subscription); return subscription } },
  })
  const { usePropertyRealtime } = loader(fileURLToPath(new URL('../views/device/Instance/Detail/Running/Property/usePropertyRealtime.ts', import.meta.url)))
  let state
  const Child = { setup() { state = usePropertyRealtime(source); return () => h('article') } }, Other = { render: () => h('aside') }
  const view = createComponentRenderer(), app = view.renderer.createApp({ render: () => h(KeepAlive, null, { default: () => active.value ? h(Child) : h(Other) }) })
  app.mount(view.root)
  try {
    const pending = state.getDashboard()
    active.value = false; await flush(); requests[0].resolve(ok(1)); await pending
    assert.equal(subscriptions.length, 0)
    assert.equal(state.loading.value, false)
    active.value = true; await flush()
    assert.equal(requests.length, 2)
    requests[1].resolve(ok(2)); await flush()
    assert.equal(subscriptions.length, 1)
    active.value = false; await flush()
    assert.equal(subscriptions[0].closed, true)
  } finally { app.unmount() }
})

test('device data distinguishes pending, reported zero, and confirmed empty properties', async t => {
  const snapshot = deferred(), requests = []
  const f = createDetail(t, {
    query: { tab: 'data' }, properties: ['cpu', 'memory'],
    api: { queryDashboard([query]) { requests.push(query.params.properties); return snapshot.promise } },
  })
  await f.state.ready
  const rows = () => f.state.realtimeProperties.value.map(row => [row.identifier, f.state.propertySnapshotState(row), row.value])
  assert.deepEqual(rows(), [['cpu', 'loading', '--'], ['memory', 'loading', '--']])
  f.state.setPropertyPageRealtimeKeys(['cpu', 'memory'])
  await flush()
  assert.deepEqual(requests, [['cpu', 'memory']])
  assert.deepEqual(rows(), [['cpu', 'loading', '--'], ['memory', 'loading', '--']])
  snapshot.resolve({ result: [{ data: { value: { property: 'cpu', value: 0 }, timestamp: 1 } }] })
  await flush()
  assert.deepEqual(rows(), [['cpu', 'ready', '0'], ['memory', 'ready', '--']])
})

test('switching embedded devices ignores old snapshots and a failed query is not an unreported value', async t => {
  const requests = []
  const props = reactive({ embedded: { deviceId: 'A', deviceDetail: { id: 'A' }, panel: 'data' } })
  const f = createDetail(t, {
    props, properties: ['cpu'],
    api: { queryDashboard([query]) { const pending = deferred(); requests.push({ ...pending, deviceId: query.params.deviceId }); return pending.promise } },
  })
  await f.state.ready
  const state = () => f.state.propertySnapshotState(f.state.realtimeProperties.value[0])
  f.state.setPropertyPageRealtimeKeys(['cpu'])
  await flush()
  props.embedded = { ...props.embedded, deviceId: 'B', deviceDetail: { id: 'B' } }
  await flush()
  f.state.setPropertyPageRealtimeKeys(['cpu'])
  await flush()
  assert.deepEqual(requests.map(request => request.deviceId), ['A', 'B'])
  assert.equal(state(), 'loading')
  requests[0].resolve({ result: [{ data: { value: { property: 'cpu', value: 12 } } }] })
  await flush()
  assert.equal(state(), 'loading')
  requests[1].resolve({ success: false, result: [] })
  await flush()
  assert.equal(state(), 'error')
  f.propertyCallbacks.at(-1)({ property: 'cpu', value: 0, timestamp: 10 })
  await flush()
  assert.equal(state(), 'ready')
  assert.equal(f.state.realtimeProperties.value[0].value, '0')
})

test('property cards render a skeleton instead of unreported text until the snapshot settles', async t => {
  const snapshot = deferred()
  const f = createDetail(t, { query: { tab: 'data' }, properties: ['cpu', 'memory'], api: { queryDashboard: () => snapshot.promise } })
  await f.state.ready
  const path = new URL('../views/device/list/components/device-detail/IotDeviceDataTableTab.vue', import.meta.url)
  const { descriptor, errors } = parse(readFileSync(path, 'utf8'), { filename: fileURLToPath(path) })
  assert.deepEqual(errors, [])
  const compiled = compileScript(descriptor, { id: 'property-snapshot', inlineTemplate: true })
  const module = { exports: {} }
  const cardProps = () => ({
    deviceId: 'A', properties: f.state.realtimeProperties.value, events: [], propertySnapshotState: f.state.propertySnapshotState,
  })
  const modules = runtimeModules({
    '@jetlinks-web-core/locales': { __esModule: true, default: { global: { t: key => key === 'comm.table.empty-2' ? '未上报' : key } } },
    './useIotDevicePropertyOperation': { useIotDevicePropertyOperation: () => ({ selectedProperty: ref() }) },
    './useIotDevicePropertySparklineData': { useIotDevicePropertySparklineData: () => ({ getSparklineRows: () => [] }) },
  })
  new Function('require', 'module', 'exports', transformSync(compiled.content, { loader: 'ts', format: 'cjs' }).code)(id => {
    if (id === 'vue') return vueRuntime
    if (id === './useIotDeviceDataTableTab') return modules.load('views/device/list/components/device-detail/useIotDeviceDataTableTab.ts')
    if (id === '@jetlinks-web-core/components/SkeletonText') return () => h('i', { class: 'snapshot-skeleton' })
    if (id === './IotDevicePropertyValuePreview.vue') return { props: ['value'], render() { return h('span', this.value == null || this.value === '--' ? '未上报' : this.value) } }
    if (id.endsWith('.vue')) return () => null
    throw new Error(id)
  }, module, module.exports)
  function render() {
    const app = createSSRApp(() => h(module.exports.default, cardProps()))
    app.config.globalProperties.$t = key => key === 'IotDeviceDetail.detail.noReport' ? '暂无上报' : key
    for (const name of ['a-segmented', 'a-select', 'a-button', 'a-tooltip', 'AIcon', 'ChipGroup', 'CloudEmpty']) {
      app.component(name, { render() { return h('span', this.$slots.default?.()) } })
    }
    app.component('j-pro-table', { render() { return h('section', cardProps().properties.flatMap(this.$slots.card)) } })
    return renderToString(app)
  }
  f.state.setPropertyPageRealtimeKeys(['cpu', 'memory'])
  await flush()
  const pending = await render()
  assert.match(pending, /snapshot-skeleton/)
  assert.doesNotMatch(pending, /未上报|暂无上报/)
  snapshot.resolve({ result: [{ data: { value: { property: 'cpu', value: 0 }, timestamp: 1 } }] })
  await flush()
  const loaded = await render()
  assert.doesNotMatch(loaded, /snapshot-skeleton/)
  assert.match(loaded, />0</)
  assert.equal(loaded.match(/未上报/g)?.length, 1)
})
