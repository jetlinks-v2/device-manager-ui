import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { KeepAlive, effectScope, h, nextTick, onScopeDispose, reactive, ref, shallowRef, Suspense, watch } from 'vue'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import { createDetail } from './iotDeviceDetailP0.test.mjs'

test('a detail response arriving after disposal cannot rebuild subscriptions or continue loading', async t => {
  const response = Promise.withResolvers()
  const f = createDetail(t, { custom: true, service: { getDevice: () => response.promise } })
  f.dispose()
  response.resolve({ ok: true, data: { id: 'A' } })
  await f.state.ready
  assert.equal(f.state.device.value, null)
  assert.equal(f.activeStatus(), 0)
  assert.deepEqual(f.calls, [])
  await f.refresh()
  assert.deepEqual(f.calls, [])
})

test('embedded configuration panels reuse the host definition without snapshots or realtime subscriptions', async t => {
  const device = { id: 'A', productKey: 'product', name: 'Gateway', thingModelMetadata: { properties: [{ id: 'temperature' }] } }
  const props = reactive({ embedded: { deviceId: 'A', deviceDetail: device, panel: 'property-rules', updatePermission: false } })
  let snapshots = 0
  const f = createDetail(t, { props, api: { async queryDashboard() { snapshots++; return { result: [] } } } })
  await f.state.ready
  for (const panel of ['property-rules', 'thing-model']) {
    props.embedded.panel = panel
    await flush()
    assert.equal(f.state.device.value.id, 'A')
    assert.equal(f.store.current.productId, 'product')
    assert.equal(snapshots, 0)
    assert.equal(f.activeStatus(), 0)
    assert.deepEqual(f.activeKeys(), [])
    assert.deepEqual(f.calls, [])
  }
  props.embedded.panel = 'data'
  f.state.setPropertyPageRealtimeKeys(['temperature'])
  await flush()
  assert.equal(snapshots, 1, 'the data panel still loads its requested property snapshot')
  assert.equal(f.activeStatus(), 1)
  assert.deepEqual(f.activeKeys(), [['temperature']])
  assert.deepEqual(f.calls, [], 'embedded data must not load independent detail diagnostics')
})

test('disposing the gateway detail after the child is loaded cannot clear the child metadata', async t => {
  const store = reactive({ current: {}, setCurrent(value) { this.current = value } })
  const gateway = createDetail(t, { custom: true, store, id: ref('gateway'), properties: ['gateway-status'] })
  await gateway.state.ready
  const child = createDetail(t, { custom: true, store, id: ref('child'), properties: ['temperature'] })
  await child.state.ready
  const childCurrent = store.current
  gateway.dispose()
  assert.equal(store.current, childCurrent)
  assert.equal(store.current.id, 'child')
  assert.deepEqual(JSON.parse(store.current.metadata).properties.map(item => item.id), ['temperature'])
  child.dispose()
  assert.deepEqual(Object.keys(store.current), [], 'the current owner still clears its own state')
})

test('disposing an older embedded panel of the same device preserves the newer panel metadata', async t => {
  const store = reactive({ current: {}, setCurrent(value) { this.current = value } })
  const props = { embedded: { deviceId: 'A', deviceDetail: { id: 'A' }, panel: 'thing-model' } }
  const previous = createDetail(t, { store, props })
  await previous.state.ready
  const current = createDetail(t, { store, props })
  await current.state.ready
  const latest = store.current
  previous.dispose()
  assert.equal(store.current, latest, 'device ID alone cannot distinguish two owners of the same device')
})

test('keyed Suspense navigation preserves child metadata and prevents the retiring detail from loading it', async t => {
  const { renderer, root } = createComponentRenderer()
  const routeDeviceId = ref('gateway')
  const store = reactive({ current: {}, setCurrent(value) { this.current = value } })
  const requested = [], disposed = []
  const childReady = Promise.withResolvers()
  const Detail = { async setup() {
    const mountedId = routeDeviceId.value
    const f = createDetail(t, {
      id: routeDeviceId, store, custom: true,
      service: { async getDevice(_project, id) {
        requested.push(mountedId + ':' + id)
        return { ok: true, data: { id, thingModelMetadata: { properties: [{ id: id + '-property' }] } } }
      } },
    })
    if (mountedId === 'child') f.state.detailContentRef.value.refresh = () => childReady.promise
    onScopeDispose(() => disposed.push(mountedId))
    await f.state.ready
    return () => h('div')
  } }
  const app = renderer.createApp({ setup: () => () => h(Suspense, null, {
    default: () => h(Detail, { key: routeDeviceId.value }),
  }) })
  app.mount(root)
  t.after(() => app.unmount())
  await flush()
  assert.equal(store.current.id, 'gateway')
  routeDeviceId.value = 'child'
  await flush()
  assert.equal(store.current.id, 'child')
  assert.deepEqual(disposed, [], 'the old detail remains mounted while the new async setup is pending')
  assert.deepEqual(requested, ['gateway:gateway', 'child:child'], 'the old route watcher cannot load the new device')
  childReady.resolve()
  await flush()
  assert.deepEqual(disposed, ['gateway'])
  assert.equal(store.current.id, 'child')
  assert.deepEqual(JSON.parse(store.current.metadata).properties.map(item => item.id), ['child-property'])
})

test('embedded detail can still change device without a keyed remount', async t => {
  const props = reactive({ embedded: { deviceId: 'A', deviceDetail: { id: 'A' }, panel: 'thing-model' } })
  const f = createDetail(t, { props })
  await f.state.ready
  props.embedded.deviceId = 'B'
  props.embedded.deviceDetail = { id: 'B', thingModelMetadata: { properties: [{ id: 'updated' }] } }
  await flush()
  assert.equal(f.store.current.id, 'B')
  assert.equal(JSON.parse(f.store.current.metadata).properties[0].id, 'updated')
})

test('a snapshot for the previous route cannot write values or start subscriptions', async t => {
  const response = Promise.withResolvers(), requested = Promise.withResolvers()
  const f = createDetail(t, {
    properties: ['temperature'],
    api: { queryDashboard() { requested.resolve(); return response.promise } },
  })
  await requested.promise
  f.route.params.id = 'B'
  response.resolve({ result: [{ data: { value: { property: 'temperature', value: 8 } } }] })
  await f.state.ready
  assert.deepEqual(f.state.realtimeProperties.value.map(item => item.value), ['--'])
  assert.equal(f.activeStatus(), 0)
  assert.deepEqual(f.activeKeys(), [])
  assert.deepEqual(f.calls, ['device'])
})

test('the newest detail wins and same-device refresh keeps one working status subscription', async t => {
  const older = Promise.withResolvers()
  let requestCount = 0
  const f = createDetail(t, { custom: true, service: {
    getDevice: () => ++requestCount === 1 ? older.promise : Promise.resolve({ ok: true, data: { id: 'A', name: 'new' } }),
  } })
  await f.refresh()
  older.resolve({ ok: true, data: { id: 'A', name: 'old' } })
  await f.state.ready
  assert.equal(f.state.device.value.name, 'new')
  await f.refresh()
  f.statusCallbacks.at(-1)({ value: 'offline' })
  assert.equal(f.state.device.value.status, 'offline')
  assert.equal(f.activeStatus(), 1)
  f.dispose()
  f.statusCallbacks.at(-1)({ value: 'online' })
  assert.equal(f.state.device.value.status, 'offline')
  assert.equal(f.activeStatus(), 0)
})

test('out-of-order property snapshots keep the newest requested value', async t => {
  const older = Promise.withResolvers(), newer = Promise.withResolvers()
  let requestCount = 0
  const f = createDetail(t, {
    properties: ['temperature', 'humidity'], query: { tab: 'data' },
    api: { queryDashboard: () => ++requestCount === 1 ? older.promise : newer.promise },
  })
  await f.state.ready
  f.state.setPropertyPageRealtimeKeys(['temperature'])
  await nextTick()
  f.state.setPropertyPageRealtimeKeys(['temperature', 'humidity'])
  await nextTick()
  assert.equal(requestCount, 2)
  newer.resolve({ result: [{ data: { value: { property: 'temperature', value: 2 } } }] })
  await flush()
  older.resolve({ result: [{ data: { value: { property: 'temperature', value: 1 } } }] })
  await flush()
  assert.equal(f.state.realtimeProperties.value.find(item => item.id === 'temperature').value, '2')
  assert.deepEqual(f.activeKeys(), [['temperature', 'humidity']])
})

test('disposal during a later loading stage stops the remaining default pipeline', async t => {
  const response = Promise.withResolvers(), requested = Promise.withResolvers()
  const f = createDetail(t, { service: { listDeviceCommands() { requested.resolve(); return response.promise } } })
  await requested.promise
  f.dispose()
  response.resolve({ ok: true, data: ['late'] })
  await f.state.ready
  assert.equal(f.state.deviceCommands.value.length, 0)
  assert.deepEqual(f.calls, ['device'])
  assert.equal(f.activeStatus(), 0)
})

test('custom content refreshes after the header; changed reloads only its matching header without a loop', async t => {
  const f = createDetail(t, { custom: true })
  await f.state.ready
  assert.deepEqual(f.calls, ['device', 'content'])
  await f.state.onDetailContentChanged('A')
  assert.deepEqual(f.calls, ['device', 'content', 'device'])
  await f.state.onDetailContentChanged('B')
  assert.equal(f.calls.length, 3)
  f.state.detailContentRef.value = undefined
  await f.refresh()
  assert.equal(f.calls.length, 4, 'initial load tolerates an unmounted child ref')
  f.dispose()
  await f.state.onDetailContentChanged('A')
  assert.equal(f.calls.length, 4)
})

test('ordinary devices keep commands, workbench, child devices and diagnosis loading', async t => {
  // 子设备数是内部状态，观察真实 ref 的写入，避免为断言向模板暴露计数或按源码变量名取值。
  const counts = []
  const f = createDetail(t, {
    device: { deviceTypeValue: 'gateway' },
    observeRef(source) {
      if (typeof source.value === 'number') watch(source, value => counts.push(value), { flush: 'sync' })
    },
  })
  await f.state.ready
  assert.deepEqual(f.calls, ['device', 'commands', 'workbench', 'children', 'diagnosis'])
  assert.deepEqual(counts, [2])
  assert.equal(f.activeStatus(), 1)
})

test('header tag writes refresh custom content without adding default-content queries', async t => {
  for (const custom of [true, false]) {
    const f = createDetail(t, { custom })
    await f.state.ready
    f.calls.length = 0
    await f.state.saveTags([{ id: 'tag', value: 'new' }])
    assert.deepEqual(f.calls, ['save-tags:A', 'device', ...(custom ? ['content'] : [])])
    assert.equal(f.state.savingTags.value, false)
  }
  const response = Promise.withResolvers()
  const f = createDetail(t, { custom: true, api: { saveTags: () => response.promise } })
  await f.state.ready
  f.calls.length = 0
  const pending = f.state.saveTags([{ id: 'tag', value: 'new' }])
  f.route.params.id = 'B'
  response.resolve()
  await pending
  assert.deepEqual(f.calls, [], 'a completed write cannot refresh another device')
})

test('syncs device features and mapping protocol context without retaining the previous transport', async t => {
  const features = [
    { id: 'propertyNotInsertable', name: '属性模型不可新增' },
    { id: 'eventNotInsertable', name: '物模型事件不可新增' },
    { id: 'custom-rule', name: '任意后端规则' },
  ]
  const props = reactive({ embedded: { deviceId: 'A', panel: 'thing-model', deviceDetail: {
    id: 'A', name: 'device-a', features, protocol: 'mapping-protocol', transport: 'MQTT', accessProvider: 'network',
    thingModelMetadata: { properties: [], functions: [], events: [], tags: [] },
  } } })
  const { state, store } = createDetail(t, { props })
  await state.ready
  assert.deepEqual(store.current.features, features)
  assert.equal(store.current.protocol, 'mapping-protocol')
  assert.equal(store.current.transport, 'MQTT')
  assert.equal(store.current.accessProvider, 'network')
  props.embedded.deviceId = 'B'
  props.embedded.deviceDetail = { id: 'B', protocol: 'collector-gateway' }
  await flush()
  assert.equal(store.current.id, 'B')
  assert.equal(store.current.protocol, 'collector-gateway')
  assert.equal(store.current.transport, undefined)
  assert.equal(store.current.accessProvider, undefined)
})

test('the actual provider hook follows loaded accessProvider, ignores list query and falls back for ordinary devices', () => {
  const resources = new Map(), listeners = new Set()
  const route = ref({ query: { type: 'video' } })
  const moduleRegistry = {
    getAllModuleIds: () => [...resources.keys()],
    getResource: id => resources.get(id) || {},
    onChange: listener => { listeners.add(listener); return () => listeners.delete(listener) },
  }
  const modules = runtimeModules({
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => false },
    './api/device': {},
    'vue-router': { useRoute: () => route.value },
  })
  const { useDeviceListProvider } = modules.load('views/device/list/hooks/useDeviceListProvider.ts')
  const { matchesVideoDevice } = modules.load('../jetlinks-media-ui/deviceListProvider.ts')
  const scope = effectScope(), device = shallowRef(null)
  const provider = scope.run(() => useDeviceListProvider(device))
  const video = { id: 'video', matches: matchesVideoDevice, detailContent: { component: {} } }
  try {
    assert.equal(provider.value, undefined)
    device.value = { id: 'A', accessProvider: 'fixed-media' }
    assert.equal(provider.value, undefined, 'registration may arrive after device data')
    resources.set('media', { video }); listeners.forEach(listener => listener())
    assert.equal(provider.value, video)
    route.value.query.type = 'device'
    assert.equal(provider.value, video)
    for (const accessProvider of ['gb28181-2016', 'onvif', 'media-plugin']) {
      device.value = { id: 'A', accessProvider }
      assert.equal(provider.value, video)
    }
    route.value.query.type = 'video'
    device.value = { id: 'B', accessProvider: 'mqtt' }
    assert.equal(provider.value, undefined, 'ordinary devices retain default content even under a video query')
    device.value = { id: 'A', accessProvider: 'fixed-media' }
    resources.clear(); listeners.forEach(listener => listener())
    assert.equal(provider.value, undefined)
  } finally { scope.stop() }
  assert.equal(listeners.size, 0, 'provider registry subscription is disposed with its scope')
})

test('device summary tooltips share the visible empty text without truncating configured values', async t => {
  const fields = ['regionText', 'regionFullText', 'businessGroupText', 'businessGroupFullText', 'lastSeenText']
  const { hook, state } = createDetail(t)
  await state.ready
  const zh = JSON.parse(await readFile(new URL('../locales/lang/zh.json', import.meta.url), 'utf8'))
  const coreZh = JSON.parse(await readFile(new URL('../../../jetlinks-web-core/src/locales/lang/zh.json', import.meta.url), 'utf8'))
  const device = ref({ area: '--', groupName: '未分组', lastSeen: '--' })
  const translate = (key, values) => (zh[key] ?? coreZh[key]).replace(/\{(\w+)\}/g, (_, name) => values[name])
  const values = () => {
    const summary = hook.formatDeviceDetailSummary(device.value, translate)
    return fields.map(key => summary[key])
  }
  assert.deepEqual(values(), ['未配置', '未配置', '未配置', '未配置', '未上报'])
  device.value = {}
  assert.equal(values()[4], '未上报')
  device.value = {
    areaBindings: [{ area: 'A' }, { area: 'B' }, { area: 'C' }],
    groupBindings: [{ name: 'X' }, { name: 'Y' }, { name: 'Z' }],
    lastSeen: '2026-11-20 15:30',
  }
  const [area, areaFull, group, groupFull, lastSeen] = values()
  assert.notEqual(area, areaFull)
  assert.notEqual(group, groupFull)
  assert.deepEqual([areaFull, groupFull, lastSeen], ['A、B、C', 'X、Y、Z', '2026-11-20 15:30'])
})

test('real Vue KeepAlive releases detail subscriptions and resumes only the active device', async t => {
  const { renderer, root } = createComponentRenderer()
  const visible = ref(true), id = ref('A')
  let current, reads = 0
  const Detail = { setup() {
    current = createDetail(t, { properties: ['temperature'], id, service: {
      async getDevice(_project, key) {
        reads++
        return { ok: true, data: { id: key, productKey: 'p', thingModelMetadata: {
          properties: [{ id: 'temperature', expands: { isKeyMetric: true } }],
        } } }
      },
    } })
    return () => h('article')
  } }
  const app = renderer.createApp({ setup: () => () => h(KeepAlive, null, {
    default: () => visible.value ? h(Detail, { key: id.value }) : h('span'),
  }) })
  app.mount(root)
  t.after(() => { if (root.children.length) app.unmount() })
  await flush()
  assert.equal(reads, 1)
  assert.equal(current.activeStatus(), 1)
  assert.deepEqual(current.activeKeys(), [['temperature']])
  visible.value = false
  await flush()
  assert.equal(current.activeStatus(), 0)
  assert.deepEqual(current.activeKeys(), [])
  visible.value = true
  await flush()
  assert.equal(reads, 1, 'same-device cache activation does not repeat initial data loading')
  current.statusCallbacks.at(-1)({ state: 'online' })
  const reports = []
  const stop = watch(() => current.state.realtimeProperties.value[0].value, value => reports.push(value), { flush: 'sync' })
  t.after(stop)
  current.propertyCallbacks[1]({ property: 'temperature', value: 2 })
  current.propertyCallbacks[0]({ property: 'temperature', value: 99 })
  assert.deepEqual(reports, ['2'], 'old property callbacks stay invalid after reactivation')
  current.statusCallbacks[0]({ state: 'offline' })
  assert.equal(current.state.device.value.status, 'online', 'callbacks queued before deactivation stay invalid after resume')
  visible.value = false
  await flush()
  id.value = 'B'
  await flush()
  assert.equal(reads, 1, 'inactive cached details perform no new device lookup')
  current.statusCallbacks.at(-1)({ state: 'offline' })
  assert.equal(current.state.device.value.id, 'A', 'a late old status callback cannot switch cached identity')
  visible.value = true
  await flush()
  assert.equal(reads, 2)
  assert.equal(current.state.device.value.id, 'B')
  assert.equal(current.activeStatus(), 1)
  assert.deepEqual(current.activeKeys(), [['temperature']])
  app.unmount()
  assert.equal(current.activeStatus(), 0)
  assert.deepEqual(current.activeKeys(), [])
})
