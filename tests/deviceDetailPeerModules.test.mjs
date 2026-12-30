import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { createPinia } from 'pinia'
import * as vue from 'vue'
import { KeepAlive, Teleport, h, reactive, ref, watch } from 'vue'
import { createComponentLoader, createComponentRenderer, flush, passthrough, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import { detailComponents, detailHostDependencies, shell } from './helpers/detailComponents.mjs'
import { createDetail } from './iotDeviceDetailP0.test.mjs'

const { useInstanceStore } = runtimeModules({ '../api/instance': {} }).load('store/instance.ts')
const embedded = (id, panel = 'thing-model') => ({ deviceId: id, deviceDetail: { id }, panel, updatePermission: false })

// Vue 驱动真实缓存生命周期，Pinia 保留 setCurrent 后的代理引用，避免用手工回调模拟所有权。
async function mountDetail(t, options = {}, pinia = createPinia()) {
  const { renderer, root } = createComponentRenderer()
  const visible = ref(true)
  let fixture
  const Panel = { setup() {
    fixture = createDetail(t, { ...options, store: useInstanceStore(pinia) })
    return () => h('article')
  } }
  const app = renderer.createApp({ setup: () => () => h(KeepAlive, null, {
    default: () => visible.value ? h(Panel) : h('span'),
  }) })
  app.use(pinia)
  app.mount(root)
  const unmount = () => { if (root.children.length) app.unmount() }
  t.after(unmount)
  await fixture.state.ready
  await flush()
  return { ...fixture, unmount, async show(value) { visible.value = value; await flush() } }
}

function metadataEvents() {
  const listeners = new Set()
  return {
    listeners,
    subscribe(names, listener) { assert.deepEqual(names, ['MetadataChanged']); listeners.add(listener) },
    unSubscribe(names, listener) { assert.deepEqual(names, ['MetadataChanged']); listeners.delete(listener) },
    emit(id, type = 'device') { listeners.forEach(listener => listener({ id, type })) },
  }
}

test('KeepAlive resumes with a fresh snapshot for the latest visible keys before subscribing', async t => {
  const props = reactive({ embedded: embedded('A', 'data') })
  const reads = [], resume = Promise.withResolvers()
  const f = await mountDetail(t, { props, properties: ['x', 'y'], api: { queryDashboard([{ params }]) {
    reads.push([params.deviceId, ...params.properties])
    return reads.length === 1 ? { result: [] } : resume.promise
  } } })
  f.state.setPropertyPageRealtimeKeys(['x'])
  await flush()
  assert.deepEqual(f.activeKeys(), [['x']])
  f.state.tagEditorOpen.value = true
  await f.show(false)
  props.embedded.panel = 'alarm'
  await flush()
  props.embedded.panel = 'data'
  f.state.setPropertyPageRealtimeKeys(['y'])
  await flush()
  assert.deepEqual(reads, [['A', 'x']])
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [0, []])
  await f.show(true)
  assert.deepEqual(reads, [['A', 'x'], ['A', 'y']])
  assert.equal(f.state.tagEditorOpen.value, false)
  assert.deepEqual(f.activeKeys(), [])
  resume.resolve({ result: [{ data: { value: { property: 'y', value: 0 } } }] })
  await flush()
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [1, [['y']]])
  assert.equal(f.state.realtimeProperties.value[1].value, '0')
  f.propertyCallbacks[0]({ property: 'y', value: 99 })
  assert.equal(f.state.realtimeProperties.value[1].value, '0')
})

test('inactive MetadataChanged is coalesced into one reload on activation and disposed listeners stay inert', async t => {
  const events = metadataEvents()
  const f = await mountDetail(t, { EventEmitter: events })
  const pipeline = ['device', 'diagnosis']
  assert.deepEqual(f.calls, pipeline)
  f.calls.length = 0
  events.emit('B')
  events.emit('A', 'product')
  await flush()
  assert.deepEqual(f.calls, [])
  events.emit('A')
  await flush()
  assert.deepEqual(f.calls, pipeline)
  f.calls.length = 0
  await f.show(false)
  events.emit('A')
  events.emit('A')
  await flush()
  assert.deepEqual(f.calls, [])
  await f.show(true)
  assert.deepEqual(f.calls, pipeline)
  const [queued] = events.listeners
  f.unmount()
  assert.equal(events.listeners.size, 0)
  queued({ type: 'device', id: 'A' })
  await flush()
  assert.deepEqual(f.calls, pipeline)
})

test('embedded panels use host data and permissions without custom content or route writes', async t => {
  const props = reactive({ embedded: embedded('A') })
  const events = metadataEvents(), changes = []
  const f = await mountDetail(t, { props, custom: true, query: { tab: 'logs', sub: 'original' },
    EventEmitter: events, onEmbeddedMetadataChanged: () => changes.push(props.embedded.deviceId) })
  assert.equal(f.state.detailContent.value, undefined)
  assert.equal(f.state.deviceUpdatePermission.value, false)
  events.emit('B')
  events.emit('A', 'product')
  events.emit('A')
  assert.deepEqual(changes, ['A'])
  props.embedded.deviceDetail = { id: 'A', name: 'updated' }
  props.embedded.panel = 'documents'
  await flush()
  assert.equal(f.state.deviceNameText.value, 'updated')
  assert.equal(f.state.activeTab.value, 'documents')
  f.state.setActiveTab('access')
  f.state.setPrimaryTab('overview')
  assert.deepEqual(f.route.query, { tab: 'logs', sub: 'original' })
  assert.deepEqual(f.calls, [])
  const [queued] = events.listeners
  f.unmount()
  assert.equal(events.listeners.size, 0)
  queued({ type: 'device', id: 'A' })
  assert.deepEqual(changes, ['A'])
})

test('only the last Pinia writer can release metadata across A → B → A and same-device takeovers', async t => {
  const pinia = createPinia(), props = reactive({ embedded: embedded('A') })
  const first = await mountDetail(t, { props }, pinia)
  const { store } = first
  const original = store.current
  const second = await mountDetail(t, { props: { embedded: embedded('A') } }, pinia)
  assert.notEqual(store.current, original)
  for (const id of ['B', 'A']) {
    props.embedded = embedded(id)
    await flush()
    assert.equal(store.current.id, id)
  }
  const latest = store.current
  second.unmount()
  assert.equal(store.current, latest)
  const third = await mountDetail(t, { props: { embedded: embedded('A') } }, pinia)
  const owner = store.current
  assert.notEqual(owner, latest)
  first.unmount()
  assert.equal(store.current, owner)
  third.unmount()
  assert.deepEqual(store.current, {})
})

for (const [method, kind, api] of [
  ['toggleDeviceEnabled', 'toggle', 'deployDevice_api'],
  ['confirmDeleteDevice', 'delete', 'deleteDevice_api'],
]) {
  test(kind + ' blocks repeated and competing header operations until completion', async t => {
    const request = Promise.withResolvers(), writes = [], pushes = [], messages = []
    const submit = id => { writes.push(id); return request.promise }
    const f = createDetail(t, { device: { status: 'disabled' }, push: value => pushes.push(value),
      onlyMessage: key => messages.push(key), deviceApi: { deployDevice_api: submit, deleteDevice_api: submit } })
    await f.state.ready
    const pending = f.state[method]()
    const duplicate = f.state[method]()
    const competing = kind === 'toggle' ? f.state.confirmDeleteDevice() : f.state.toggleDeviceEnabled()
    assert.deepEqual(writes, ['A'])
    assert.deepEqual([f.state.actionBusyId.value, f.state.actionKind.value], ['A', kind])
    const reload = Promise.withResolvers()
    f.service.getDevice = () => reload.promise
    request.resolve()
    await flush()
    if (kind === 'toggle') {
      assert.equal(f.state.actionBusyId.value, 'A')
      await f.state.toggleDeviceEnabled()
      assert.deepEqual(writes, ['A'])
    }
    reload.resolve({ ok: true, data: { id: 'A' } })
    await Promise.all([pending, duplicate, competing])
    assert.deepEqual([f.state.actionBusyId.value, f.state.actionKind.value], ['', ''])
    assert.equal(messages.length, 1)
    assert.equal(pushes.length, kind === 'delete' ? 1 : 0)
  })

  for (const change of ['device', 'project', 'dispose', 'A → B → A']) {
    test(kind + ' ignores stale completion after ' + change + ' and preserves the next lock', async t => {
      const props = reactive({ embedded: change === 'device' || change === 'A → B → A' ? embedded('A') : undefined })
      const pending = [], effects = []
      const f = createDetail(t, { props, device: { status: 'disabled' }, onlyMessage: key => effects.push(key),
        push: value => effects.push(value), deviceApi: { [api]() {
          const request = Promise.withResolvers()
          pending.push(request)
          return request.promise
        } } })
      await f.state.ready
      const old = f.state[method]()
      if (props.embedded) props.embedded = embedded('B')
      if (change === 'project') f.route.project = 'Q'
      if (change === 'dispose') f.dispose()
      await flush()
      if (change === 'A → B → A') { props.embedded = embedded('A'); await flush() }
      const next = change === 'dispose' ? undefined : f.state[method]()
      assert.equal(pending.length, next ? 2 : 1)
      const before = [...f.calls]
      if (change === 'A → B → A') pending[0].reject(Error('stale'))
      else pending[0].resolve()
      await old
      assert.deepEqual(effects, [])
      assert.deepEqual(f.calls, before)
      assert.deepEqual([f.state.actionBusyId.value, f.state.actionKind.value], next ? [f.state.device.value.id, kind] : ['', ''])
      if (next) {
        pending[1].resolve()
        await next
        assert.deepEqual([f.state.actionBusyId.value, f.state.actionKind.value], ['', ''])
      }
    })
  }
}

test('a late save cannot block the next device or release its tag lock', async t => {
  const props = reactive({ embedded: embedded('A') }), saves = [], messages = []
  const f = createDetail(t, { props, onlyMessage: key => messages.push(key), api: { saveTags(id) {
    const request = Promise.withResolvers()
    saves.push({ id, ...request })
    return request.promise
  } } })
  await f.state.ready
  const prior = f.state.saveTags([{ key: 'key', value: 0 }])
  props.embedded = embedded('B')
  await flush()
  f.state.tagEditorOpen.value = true
  const current = f.state.saveTags([{ key: 'key', value: false }])
  assert.deepEqual(saves.map(item => item.id), ['A', 'B'])
  saves[0].resolve()
  assert.equal(await prior, false)
  assert.deepEqual(messages, [])
  assert.equal(f.state.savingTags.value, true)
  assert.equal(f.state.tagEditorOpen.value, true)
  saves[1].resolve()
  assert.equal(await current, true)
  assert.equal(f.state.savingTags.value, false)
  assert.equal(f.state.tagEditorOpen.value, false)
  assert.equal(messages.length, 1)
})

test('rule and todo drawers follow their target and clear it on identity change', async t => {
  const rules = [{ id: '1', status: '建议调整' }, { id: '2', status: '正常' }]
  const { state, route } = createDetail(t, { device: { rules } })
  await state.ready
  assert.equal(state.ruleInfoTitle.value, 'IotDeviceDetail.detail.ruleInfo')
  assert.equal(state.ruleInfoSub.value, '')
  const todo = { id: 'T', title: 'adjust', actionKind: 'adjust-rule' }
  state.openTodoHandler(todo)
  state.openRelatedRules(todo)
  assert.equal(state.todoHandlerOpen.value, true)
  assert.deepEqual(state.handlingTodo.value, todo)
  assert.equal(state.ruleInfoOpen.value, true)
  assert.equal(state.ruleInfoTitle.value, 'IotDeviceDetail.detail.relatedRules')
  assert.equal(state.ruleInfoSub.value, 'adjust')
  assert.deepEqual(state.activeRuleRows.value, [rules[0]])
  state.openRelatedRules({ ...todo, actionKind: 'verify-alarm' })
  assert.deepEqual(state.activeRuleRows.value, rules)
  state.openRelatedRules({ ...todo, actionKind: 'other' })
  assert.deepEqual(state.activeRuleRows.value, [])
  route.project = 'Q'
  await flush()
  assert.deepEqual([state.todoHandlerOpen.value, state.ruleInfoOpen.value], [false, false])
  assert.deepEqual([state.handlingTodo.value, state.activeRuleTodo.value], [null, null])
})

const presentation = runtimeModules().load('views/device/list/hooks/iotDeviceDetailPresentation.ts')

test('summary text, units, access modes and status payloads handle absent and unknown fields', () => {
  const { displayDeviceText, formatDeviceTypeText, formatPropertyUnit, normalizePropertyAccessTypes, mapStatePayloadToStatus } = presentation
  assert.deepEqual([0, false, '', ' ', null, undefined].map(displayDeviceText), ['0', 'false', '--', '--', '--', '--'])
  assert.equal(formatDeviceTypeText({ deviceTypeValue: 'gateway' }, key => key), 'IotDeviceList.deviceType.gateway')
  assert.equal(formatDeviceTypeText({ deviceTypeValue: 'future', deviceType: 'custom' }, key => key), 'custom')
  assert.deepEqual(['V', { unitName: 'A' }, { unit: { symbol: '℃' } }, { unit: 'W' }, { unknown: 1 }, null]
    .map(formatPropertyUnit), ['V', 'A', '℃', 'W', undefined, undefined])
  assert.deepEqual(normalizePropertyAccessTypes(' read, write, '), ['read', 'write'])
  assert.deepEqual(normalizePropertyAccessTypes(['read', null, 'write']), ['read', 'write'])
  assert.deepEqual(normalizePropertyAccessTypes({ bogus: true }), [])
  assert.deepEqual([{ value: { type: 'ONLINE' } }, { state: { value: 'notActive' } }, { state: 'Offline' },
    { value: 'future' }, null].map(mapStatePayloadToStatus), ['online', 'disabled', 'offline', undefined, undefined])
})

test('property matching preserves exact and ambiguous IDs and serializes legitimate falsy values', () => {
  const { normalizeRealtimePropertyValue: normalize, serializeRealtimePropertyValue: serialize } = presentation
  const known = ['Temp', 'TEMP', 'Power']
  assert.deepEqual(['Temp', 'temp', 'power', 'unknown'].map(property => normalize({ property }, known, '-').property),
    ['Temp', 'temp', 'Power', 'unknown'])
  assert.equal(normalize({}, known, '-'), undefined)
  assert.equal(normalize({ id: 'power', value: false }, known, '-').formatValue, false)
  assert.equal(normalize({ key: 'Temp', value: 1, formatValue: 0 }, known, '-').formatValue, 0)
  assert.equal(normalize({ property: 'Temp', value: '' }, known, '-').formatValue, '')
  assert.equal(normalize({ property: 'Temp', value: null }, known, '-').timeString, '-')
  const cycle = {}
  cycle.self = cycle
  assert.deepEqual([0, false, '', null, undefined, { x: false }, cycle].map(serialize),
    ['0', 'false', '', '--', '--', '{"x":false}', '--'])
})

test('property and event rows retain raw values, millisecond timestamps and metadata priority', () => {
  const { collectDeviceRealtimePropertyKeys, buildRealtimePropertyRows, buildRealtimeEventRows } = presentation
  const device = { thingModelMetadata: {
    properties: [
      { id: 'x', name: 'X', valueType: { type: 'double', unit: { text: 'V' } },
        expands: { type: 'read, write', isKeyMetric: true }, sourceSemanticTypes: ['valid', 10] },
      { id: 'enabled' }, { id: 'empty' }, { id: 'object' }, { id: 'missing' }, { unknown: 'x' },
    ],
    events: [{ id: 'alert', expands: { level: 'urgent' }, output: { properties: [{ id: 'reason' }] } },
      { name: 'notice', level: 'warn' }, { id: 'other', level: 'new' }, {}],
  }, telemetry: [{ key: 'point' }] }
  const template = { dataPoints: [{ key: 'x', name: 'legacy' }, { key: 'template' }] }
  assert.deepEqual(collectDeviceRealtimePropertyKeys(device, template), ['x', 'enabled', 'empty', 'object', 'missing', 'point', 'template'])
  const rows = buildRealtimePropertyRows(device, template, {
    x: { property: 'x', value: 0, timestamp: 1234 }, enabled: { property: 'enabled', value: false },
    empty: { property: 'empty', value: '' }, object: { property: 'object', value: { v: 1 } },
  }, { noReport: 'none', defaultGroup: 'default' })
  assert.deepEqual(rows.map(row => [row.value, row.hasValue]), [['0', true], ['false', true], ['', true], ['{"v":1}', true], ['--', false]])
  const x = rows[0]
  assert.deepEqual([x.name, x.rawValue, x.timestamp, x.unit, x.accessMode, x.focused, x.sourceSemanticTypes],
    ['X', 0, 1234, 'V', 'readwrite', true, ['valid']])
  assert.deepEqual([rows[4].tone, rows[4].updatedAt, rows[4].groupName], ['stale', 'none', 'default'])
  const events = buildRealtimeEventRows(device)
  assert.deepEqual(events.map(row => [row.id, row.level]), [['alert', 'critical'], ['notice', 'major'], ['other', 'info']])
  assert.deepEqual(events[0].outputs, [{ id: 'reason' }])
})

test('child count respects explicit zero and legacy mapping never inherits stale protocol or product metadata', () => {
  const { extractChildDeviceCount, buildLegacyDeviceInstance } = presentation
  for (const [result, expected] of [[{ total: 0, page: { total: 4 }, data: [1] }, 0],
    [{ page: { total: 0 }, records: [1] }, 0], [{ records: [1, 2] }, 2], [[1], 1], [null, 0]]) {
    assert.equal(extractChildDeviceCount({ result }), expected)
  }
  const device = { id: 'A', productId: 'P', productKey: 'template', status: 'offline', deviceType: '网关', deviceTypeValue: 'gateway',
    thingModelMetadata: { properties: [{ id: 'x' }] }, productThingModelMetadata: { properties: [] }, independentMetadata: true,
    protocol: 'tcp', transport: 'MQTT', features: [{ id: 'locked' }], configuration: { enabled: false } }
  const legacy = buildLegacyDeviceInstance(device)
  assert.deepEqual(JSON.parse(legacy.metadata), device.thingModelMetadata)
  assert.deepEqual(JSON.parse(legacy.productMetadata), device.productThingModelMetadata)
  assert.deepEqual([legacy.id, legacy.productId, legacy.protocol, legacy.transport, legacy.independentMetadata], ['A', 'P', 'tcp', 'MQTT', true])
  assert.deepEqual(legacy.state, { value: 'offline', text: 'offline' })
  assert.deepEqual(legacy.deviceType, { value: 'gateway', text: '网关' })
  assert.deepEqual(legacy.features, device.features)
  assert.deepEqual(legacy.configuration, device.configuration)
  const empty = buildLegacyDeviceInstance({ id: 'B', productKey: 'fallback' })
  assert.deepEqual(JSON.parse(empty.metadata), { properties: [], events: [], functions: [], tags: [] })
  assert.equal(empty.productMetadata, empty.metadata)
  assert.deepEqual([empty.productId, empty.transport, empty.protocol, empty.features], ['fallback', undefined, undefined, []])
})

test('cached A reclaims Pinia after B and an inactive response cannot replace the visible writer', async t => {
  const pinia = createPinia(), store = useInstanceStore(pinia)
  const a = await mountDetail(t, { id: ref('A') }, pinia)
  const delayed = Promise.withResolvers()
  a.service.getDevice = () => delayed.promise
  const pending = a.refresh()
  await a.show(false)
  const b = await mountDetail(t, { id: ref('B') }, pinia)
  const currentB = store.current
  delayed.resolve({ ok: true, data: { id: 'A', name: 'late A' } })
  await pending
  assert.equal(store.current, currentB)
  await b.show(false)
  await a.show(true)
  assert.equal(store.current.id, 'A')
  assert.equal(store.current.name, 'late A')
  const currentA = store.current
  b.unmount()
  assert.equal(store.current, currentA)
  a.unmount()
  assert.deepEqual(store.current, {})
})

test('a project switch that changes overview keys requests exactly one new snapshot', async t => {
  const reads = []
  const f = createDetail(t, {
    service: { async getDevice(project, id) {
      return { ok: true, data: { id, productKey: 'p', thingModelMetadata: { properties: [{ id: project }] } } }
    } },
    api: { async queryDashboard([{ params }]) { reads.push([...params.properties]); return { result: [] } } },
  })
  await f.state.ready
  f.route.project = 'Q'
  await flush()
  assert.deepEqual(reads, [['P'], ['Q']])
  assert.deepEqual(f.activeKeys(), [['Q']])
})

test('deactivating during a resume snapshot rejects that response even after a second activation', async t => {
  const reads = []
  const f = await mountDetail(t, { properties: ['x'] })
  f.api.queryDashboard = () => {
    const request = Promise.withResolvers()
    reads.push(request)
    return request.promise
  }
  for (let cycle = 0; cycle < 2; cycle++) {
    await f.show(false)
    await f.show(true)
  }
  assert.equal(reads.length, 2)
  const snapshot = value => ({ result: [{ data: { value: { property: 'x', value } } }] })
  reads[1].resolve(snapshot(2))
  await flush()
  reads[0].resolve(snapshot(1))
  await flush()
  assert.equal(f.state.realtimeProperties.value[0].value, '2')
  assert.deepEqual(f.activeKeys(), [['x']])
  assert.equal(f.activeStatus(), 1)
})

test('a failed disable can be retried and an enabled device cannot be deleted', async t => {
  let writes = 0
  const messages = []
  const f = createDetail(t, { device: { status: 'online' }, onlyMessage: (...args) => messages.push(args),
    deviceApi: { async undeployDevice_api() { if (++writes === 1) throw Error('failed') } } })
  await f.state.ready
  await f.state.confirmDeleteDevice()
  assert.deepEqual(messages, [])
  await f.state.toggleDeviceEnabled()
  assert.deepEqual(messages, [['failed', 'error']])
  assert.deepEqual([f.state.actionBusyId.value, f.state.actionKind.value], ['', ''])
  await f.state.toggleDeviceEnabled()
  assert.equal(writes, 2)
  assert.equal(messages.at(-1)[0], 'IotDeviceDetail.detail.disabledMessage')
})

const pipeline = ['device', 'diagnosis']
const snapshotOf = (...values) => ({ result: values.map(value => ({ data: { value } })) })

for (const [method, api, message] of [
  ['toggleDeviceEnabled', 'deployDevice_api', 'enabledMessage'],
  ['confirmDeleteDevice', 'deleteDevice_api', 'deletedMessage'],
]) {
  test('P0-1 ' + method + ' survives both local and full reads of the same device', async t => {
    const events = metadataEvents(), messages = [], paths = []
    let write = Promise.withResolvers()
    const f = await mountDetail(t, { device: { status: 'disabled' }, EventEmitter: events,
      deviceApi: { [api]: () => write.promise }, push: value => paths.push(value.path),
      onlyMessage: (...args) => messages.push(args) })
    const pending = f.state[method]()
    await f.state.onDetailContentChanged('A')
    events.emit('A')
    await flush()
    f.calls.length = 0
    write.resolve()
    await pending
    assert.deepEqual(messages, [['IotDeviceDetail.detail.' + message]])
    assert.deepEqual(paths, api === 'deleteDevice_api' ? ['P/devices'] : [])
    assert.deepEqual(f.calls, paths.length ? [] : pipeline)
    write = Promise.withResolvers()
    const failed = f.state[method]()
    await f.state.onDetailContentChanged('A')
    write.reject(Error('write failed'))
    await failed
    assert.deepEqual(messages.at(-1), ['write failed', 'error'])
  })

  test('P1-2 ' + method + ' finishes silently while hidden and checks the device on return', async t => {
    const effects = [], write = Promise.withResolvers()
    const f = await mountDetail(t, { device: { status: 'disabled' }, deviceApi: { [api]: () => write.promise },
      push: value => effects.push(value), onlyMessage: key => effects.push(key) })
    f.calls.length = 0
    const pending = f.state[method]()
    await f.show(false)
    assert.equal(f.state.actionBusyId.value, 'A')
    write.resolve()
    await pending
    assert.deepEqual([effects, f.calls, f.state.actionBusyId.value], [[], [], ''])
    await f.show(true)
    assert.deepEqual(f.calls, pipeline)
  })
}

test('P0-1 a member switch isolates the previous write and a failed post-write read preserves success', async t => {
  const messages = [], write = Promise.withResolvers()
  const f = await mountDetail(t, { device: { status: 'disabled' }, deviceApi: { deployDevice_api: () => write.promise },
    onlyMessage: (...args) => messages.push(args) })
  const pending = f.state.toggleDeviceEnabled()
  f.calls.length = 0
  await f.refresh()
  write.resolve()
  await pending
  await flush()
  assert.deepEqual(messages, [])
  assert.deepEqual(f.calls, [...pipeline, ...pipeline])
  f.service.getDevice = async () => { throw Error('read failed') }
  await f.state.toggleDeviceEnabled()
  assert.deepEqual(messages, [['IotDeviceDetail.detail.enabledMessage']])
})

test('P0-2 invalidated A hides its editor until it owns Pinia, even if B unmounts mid-read', async t => {
  const events = metadataEvents(), pinia = createPinia(), read = Promise.withResolvers()
  const a = await mountDetail(t, { EventEmitter: events, query: { tab: 'thing-model' } }, pinia)
  await a.show(false)
  const b = await mountDetail(t, { id: ref('B') }, pinia)
  await b.show(false)
  const owner = b.store.current, published = []
  t.after(watch(a.state.device, value => {
    if (value) published.push([value.id, a.store.current.id])
  }, { flush: 'sync' }))
  events.emit('A')
  a.service.getDevice = () => read.promise
  await a.show(true)
  assert.equal(a.state.device.value, null)
  assert.equal(a.store.current, owner)
  b.unmount()
  assert.equal(a.state.device.value, null)
  assert.deepEqual(a.store.current, {})
  read.resolve({ ok: true, data: { id: 'A' } })
  await flush()
  assert.deepEqual(published, [['A', 'A']])
  assert.equal(a.state.activeTab.value, 'thing-model')
})

test('P0-3 rejected resume snapshot restores both channels and permits a same-selection retry', async t => {
  const f = await mountDetail(t, { properties: ['x'] })
  let attempts = 0
  f.api.queryDashboard = async () => {
    if (++attempts === 1) throw Error('dashboard unavailable')
    return snapshotOf({ property: 'x', value: false })
  }
  await f.show(false)
  await f.show(true)
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [1, [['x']]])
  f.propertyCallbacks.at(-1)({ property: 'x', value: 0 })
  assert.equal(f.state.realtimeProperties.value[0].value, '0')
  await f.show(false)
  await f.show(true)
  assert.equal(attempts, 2)
  assert.equal(f.state.realtimeProperties.value[0].value, 'false')
})

for (const stage of ['getDevice', 'queryChildDevices', 'getDeviceHealthDiagnosis', 'custom']) {
  test('P1-1 pausing at ' + stage + ' defers the remaining stages to one complete reload', async t => {
    const f = await mountDetail(t, { custom: stage === 'custom', device: { deviceTypeValue: 'gateway' } })
    const owner = stage === 'queryChildDevices' ? f.api : f.service
    const key = stage === 'custom' ? 'getDevice' : stage
    const original = owner[key], delayed = Promise.withResolvers()
    owner[key] = () => delayed.promise
    const pending = f.refresh()
    await flush()
    await f.show(false)
    f.calls.length = 0
    delayed.resolve({ ok: true, data: key === 'getDevice' ? { id: 'A', deviceTypeValue: 'gateway' } : ['late'] })
    await pending
    assert.deepEqual(f.calls, [])
    assert.deepEqual(f.state.deviceCommands.value, [])
    owner[key] = original
    await f.show(true)
    assert.deepEqual(f.calls, stage === 'custom' ? ['device', 'content'] : ['device', 'children', 'diagnosis'])
  })
}

test('P1-1 hidden tag completion and changed cannot consume a metadata reload', async t => {
  const events = metadataEvents(), messages = [], write = Promise.withResolvers()
  const f = await mountDetail(t, { EventEmitter: events, onlyMessage: key => messages.push(key), api: { saveTags: () => write.promise } })
  const pending = f.state.saveTags([{ key: 'k', value: 0 }])
  f.calls.length = 0
  await f.show(false)
  events.emit('A')
  await f.state.onDetailContentChanged('A')
  write.resolve()
  await pending
  assert.deepEqual([messages, f.calls], [[], []])
  await f.show(true)
  assert.deepEqual(f.calls, pipeline)
})

test('P1-2 hidden todo and copy cannot refresh or notify until activation', async t => {
  const messages = [], done = Promise.withResolvers()
  const f = await mountDetail(t, { onlyMessage: key => messages.push(key), clipboard: { toClipboard: () => done.promise },
    service: { completeTodo: () => done.promise } })
  f.calls.length = 0
  const pending = Promise.all([f.state.onCompleteTodo('t'), f.state.copyDeviceId()])
  await f.show(false)
  done.resolve()
  await pending
  assert.deepEqual([messages, f.calls], [[], []])
  await f.show(true)
  assert.deepEqual(f.calls, pipeline)
})

test('P1-3 embedded metadata events coalesce on resume and never follow a project switch', async t => {
  const props = reactive({ embedded: embedded('A') }), events = metadataEvents(), changes = []
  const f = await mountDetail(t, { props, EventEmitter: events, onEmbeddedMetadataChanged: () => changes.push(props.embedded.deviceId) })
  await f.show(false)
  events.emit('A')
  events.emit('A')
  events.emit('B')
  assert.deepEqual(changes, [])
  await f.show(true)
  assert.deepEqual(changes, ['A'])
  await f.show(false)
  events.emit('A')
  f.route.project = 'Q'
  await flush()
  await f.show(true)
  assert.deepEqual(changes, ['A'])
  assert.deepEqual(f.calls, [])
})

test('P1-4 same ID in another project cannot write or subscribe before acceptance', async t => {
  const writes = [], read = Promise.withResolvers()
  const f = await mountDetail(t, { properties: ['x'], device: { status: 'disabled' },
    deviceApi: { deleteDevice_api: id => writes.push(id) },
    service: { completeTodo: () => writes.push('todo'), executeDeviceCommand: () => { writes.push('command'); return {} } },
    api: { saveTags: () => writes.push('tag') } })
  f.service.getDevice = () => read.promise
  f.route.project = 'Q'
  await flush()
  f.route.query.tab = 'logs'
  await flush()
  const attempted = Promise.all([f.state.confirmDeleteDevice(), f.state.onCompleteTodo('t'), f.state.onExecuteDeviceCommand('c', {}),
    f.state.saveTags([{ key: 'x', value: false }])])
  await flush()
  assert.deepEqual(writes, [])
  await attempted
  assert.equal(f.state.device.value, null)
  assert.deepEqual(f.store.current, {})
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [0, []])
  read.resolve({ ok: true, data: { id: 'A', name: 'Q/A' } })
  await flush()
  assert.equal(f.store.current.name, 'Q/A')
  assert.equal(f.activeStatus(), 1)
})

test('P1-5 local reads do not truncate the children and diagnosis pipeline', async t => {
  const f = await mountDetail(t, { device: { deviceTypeValue: 'gateway' } })
  const pending = Promise.withResolvers()
  f.api.queryChildDevices = () => pending.promise
  f.calls.length = 0
  const full = f.refresh()
  await flush()
  await f.state.onDetailContentChanged('A')
  await f.state.saveTags([{ key: 'x', value: 0 }])
  pending.resolve({ result: { total: 3 } })
  await full
  assert.deepEqual(f.calls, ['device', 'device', 'save-tags:A', 'device', 'diagnosis'])
})

test('P1-5 failed device acceptance is retried on the next activation', async t => {
  const f = await mountDetail(t)
  const original = f.service.getDevice
  f.service.getDevice = async () => ({ ok: false })
  await f.refresh()
  assert.equal(f.state.device.value, null)
  f.service.getDevice = original
  f.calls.length = 0
  await f.show(false)
  await f.show(true)
  assert.deepEqual(f.calls, pipeline)
})

test('P1-5 mismatched embedded definition cannot become an accepted cache entry', async t => {
  const props = reactive({ embedded: embedded('A') })
  props.embedded.deviceDetail.id = 'B'
  const f = await mountDetail(t, { props })
  assert.equal(f.state.device.value, null)
  await f.show(false)
  props.embedded.deviceDetail.id = 'A'
  await f.show(true)
  assert.equal(f.state.device.value.id, 'A')
})

test('P1-6 snapshot cannot overwrite newer pushes even when timestamps are missing', async t => {
  const f = await mountDetail(t, { properties: ['x', 'y', 'z'] })
  const read = Promise.withResolvers()
  f.api.queryDashboard = () => read.promise
  const pending = f.state.onDetailContentChanged('A')
  await flush()
  const push = f.propertyCallbacks.at(-1), telemetry = f.state.device.value.telemetry
  push({ property: 'x', value: 99, timestamp: 200 })
  push({ property: 'y', value: false })
  read.resolve(snapshotOf({ property: 'x', value: 1, timestamp: 100 }, { property: 'y', value: 2 },
    { property: 'z', value: '', timestamp: 300 }))
  await pending
  const rows = () => f.state.realtimeProperties.value.map(item => item.value)
  assert.deepEqual(rows(), ['99', 'false', ''])
  assert.equal(f.state.device.value.lastReportAt, 200)
  assert.equal(f.state.device.value.telemetry, telemetry)
  push({ property: 'x', value: 5, timestamp: 100 })
  assert.deepEqual(rows(), ['99', 'false', ''])
  await f.show(false)
  await f.show(true)
  assert.equal(rows()[0], '99')
})

for (const initial of ['overview', 'logs']) {
  test('P1-7 ready reconciles the last selection after leaving ' + initial, async t => {
    const diagnosis = Promise.withResolvers(), reads = []
    const f = createDetail(t, { properties: ['x'], query: { tab: initial }, service: { getDeviceHealthDiagnosis: () => diagnosis.promise },
      api: { queryDashboard([{ params }]) { reads.push(params.properties); return snapshotOf() } } })
    await flush()
    f.route.query.tab = initial === 'overview' ? 'logs' : 'overview'
    await flush()
    diagnosis.resolve({ ok: true, data: { timeline: {}, features: { points: [] } } })
    await f.state.ready
    await flush()
    assert.deepEqual(reads, [['x']])
    assert.deepEqual(f.activeKeys(), initial === 'overview' ? [] : [['x']])
  })
}

test('P1-7 a selection abandoned before its snapshot resolves cannot publish values', async t => {
  const read = Promise.withResolvers()
  const f = createDetail(t, { properties: ['x'], api: { queryDashboard: () => read.promise } })
  await flush()
  f.route.query.tab = 'logs'
  await flush()
  read.resolve(snapshotOf({ property: 'x', value: 3 }))
  await f.state.ready
  assert.equal(f.state.realtimeProperties.value[0].hasValue, false)
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [1, []])
})

for (const mixed of [false, true]) {
  test('P1-8 all deletes settle before partial reconciliation and unlock, mixed=' + mixed, async t => {
    const second = Promise.withResolvers(), failure = Error('delete failed'), removed = [], messages = []
    const thingModelTags = ['a', 'b'].map(key => ({ key, id: 'stored-' + key, value: 0 }))
    const f = await mountDetail(t, { device: { thingModelTags }, onlyMessage: key => messages.push(key),
      api: { async deleteTag(id, key) {
        removed.push([id, key])
        if (key === 'stored-a') throw failure
        return second.promise
      } } })
    f.state.tagEditorOpen.value = true
    f.calls.length = 0
    const pending = assert.rejects(f.state.saveTags([{ key: 'a' }, { key: 'b' }, ...(mixed ? [{ key: 'c', value: false }] : [])]),
      error => error === failure)
    await flush()
    assert.deepEqual(removed, [['A', 'stored-a'], ['A', 'stored-b']])
    const locked = f.state.savingTags.value
    assert.deepEqual(f.calls, mixed ? ['save-tags:A'] : [])
    if (mixed) second.reject(Error('second failure'))
    else second.resolve()
    await pending
    assert.equal(locked, true)
    assert.deepEqual(f.calls, mixed ? ['save-tags:A', 'device'] : ['device'])
    assert.deepEqual([f.state.savingTags.value, f.state.tagEditorOpen.value, messages], [false, true, []])
  })
}

test('P1-9 real inline tags discard teleported panel, draft and late failure on KeepAlive deactivation', async t => {
  const visible = ref(true), write = Promise.withResolvers()
  const state = reactive({ $t: key => key, thingModelTags: [{ key: 'x', value: 'original' }],
    savingTags: false, tagsListRef: null, tagsExpanded: false, tagsOverflow: false, canDeviceAction: () => true,
    canRemoveTag: () => false, formatTagTooltipValueOnly: tag => tag.value,
    async saveTags() { state.savingTags = true; try { return await write.promise } finally { state.savingTags = false } } })
  const Surface = { props: ['open'], setup: (props, { slots }) => () => h('surface', [
    slots.display?.({ contentId: 'tag' }), props.open && h(Teleport, { to: 'body' }, slots.default?.()),
  ]) }
  const Form = { props: ['draft'], emits: ['save', 'update:value'], setup: (props, { emit }) => () =>
    h('tag-form', { value: props.draft.value, onClick() { emit('update:value', 'edited'); emit('save') } }) }
  const load = createComponentLoader({ '@jetlinks-web-core/components/DetailMetaItem': passthrough('meta'),
    '@jetlinks-web-core/components/InlineEditSurface': Surface, './TagEditorForm.vue': Form })
  const Tags = load(fileURLToPath(new URL('../views/device/list/components/device-detail/tags/DeviceDetailTags.vue', import.meta.url))).default
  const { renderer, root } = createComponentRenderer()
  const app = renderer.createApp({ render: () => h(KeepAlive, null, { default: () => visible.value ? h(Tags, { state, trigger: true }) : h('span') }) })
  app.component('AIcon', passthrough('icon'))
  app.component('a-button', passthrough('button'))
  app.mount(root)
  t.after(() => app.unmount())
  const body = root.ownerDocument.body
  const trigger = () => walk(root, n => n.props.class === 'device-tags__trigger')[0]
  const edit = () => walk(body, n => n.props['aria-label'] === 'x: original')[0]
  const form = () => walk(body, n => n.type === 'tag-form')[0]
  trigger().props.onClick()
  await flush()
  edit().props.onClick()
  await flush()
  form().props.onClick()
  await flush()
  assert.equal(state.savingTags, true)
  visible.value = false
  await flush()
  assert.equal(body.children.filter(node => node.type === 'div' || node.type === 'tag-form').length, 0)
  write.reject(Error('late failure'))
  await flush()
  visible.value = true
  await flush()
  assert.equal(trigger().props['aria-expanded'], false)
  trigger().props.onClick()
  await flush()
  assert.equal(form(), undefined)
  assert.equal(walk(body, n => n.props.role === 'alert').length, 0)
  edit().props.onClick()
  await flush()
  assert.equal(form().props.value, 'original')
})

test('P1-10 presentation loads under Node with the real shared model helpers', async () => {
  // 只解析生产别名，禁止测试夹具替换本地化模块或注入浏览器全局变量。
  const { outputFiles, metafile } = buildSync({
    entryPoints: [fileURLToPath(new URL('../views/device/list/hooks/iotDeviceDetailPresentation.ts', import.meta.url))],
    platform: 'node', format: 'esm', bundle: true, write: false, metafile: true, logLevel: 'silent',
  })
  const inputs = Object.keys(metafile.inputs)
  assert.deepEqual(inputs.filter(path => !path.includes('jetlinks-web-core/') && !path.includes('node_modules/'))
    .map(path => path.split('/').at(-1)).sort(),
    ['deviceThingModel.ts', 'iotDeviceDetailPresentation.ts'])
  assert.equal(outputFiles.length, 1)
  const { normalizeRealtimePropertyValue, extractChildDeviceCount } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
  for (const result of [[1], { data: [1] }, { records: [1] }, { result: [1] }]) assert.equal(extractChildDeviceCount({ result }), 1)
  const time = timestamp => normalizeRealtimePropertyValue({ property: 'x', timestamp }, ['x'], 'missing').timeString
  assert.deepEqual([undefined, null, '', 'bad'].map(time), ['missing', 'missing', 'missing', 'bad'])
  assert.match(time(0), /^(1969-12-31|1970-01-01) \d\d:\d\d:\d\d$/)
})

test('P2-3 the property table emits the latest page during ready and a local read keeps its subscription', async t => {
  const diagnosis = Promise.withResolvers(), reads = []
  const f = createDetail(t, { properties: ['x', 'y'], query: { tab: 'data' },
    service: { getDeviceHealthDiagnosis: () => diagnosis.promise },
    api: { queryDashboard([{ params }]) { reads.push([...params.properties]); return snapshotOf() } } })
  await flush()
  // 使用生产分页和可见键侦听，仅替代模态框、趋势查询和浏览器尺寸监听。
  const { useIotDeviceDataTableTab } = runtimeModules({
    './useIotDevicePropertyOperation': { useIotDevicePropertyOperation: () => ({ selectedProperty: ref(null) }) },
    './useIotDevicePropertySparklineData': { useIotDevicePropertySparklineData: () => ({}) },
    vue: { ...vue, onMounted() {}, onUnmounted() {} },
  }).load('views/device/list/components/device-detail/useIotDeviceDataTableTab.ts')
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const table = scope.run(() => useIotDeviceDataTableTab({
    deviceId: 'A', get properties() { return f.state.realtimeProperties.value }, events: [],
  }, (event, keys) => {
    assert.equal(event, 'visible-keys-change')
    f.state.setPropertyPageRealtimeKeys(keys)
  }))
  await table.requestPropertyCards({ pageIndex: 0, pageSize: 1 })
  await table.requestPropertyCards({ pageIndex: 1, pageSize: 1 })
  await flush()
  assert.deepEqual(reads, [])
  diagnosis.resolve({ ok: true, data: { timeline: {}, features: { points: [] } } })
  await f.state.ready
  assert.deepEqual(reads, [['y']])
  await f.state.onDetailContentChanged('A')
  await flush()
  assert.deepEqual(reads, [['y'], ['y']])
  assert.deepEqual(f.activeKeys(), [['y']])
})

test('P2-3 tag A → B → A discards the first completion without unlocking the current draft', async t => {
  const props = reactive({ embedded: embedded('A') }), requests = [], messages = []
  const f = await mountDetail(t, { props, onlyMessage: key => messages.push(key), api: { saveTags() {
    const request = Promise.withResolvers()
    requests.push(request)
    return request.promise
  } } })
  const old = f.state.saveTags([{ key: 'x', value: 1 }])
  for (const id of ['B', 'A']) {
    props.embedded = embedded(id)
    await flush()
  }
  f.state.tagEditorOpen.value = true
  const latest = f.state.saveTags([{ key: 'x', value: 2 }])
  requests[0].resolve()
  assert.equal(await old, false)
  assert.deepEqual([messages, f.state.savingTags.value, f.state.tagEditorOpen.value], [[], true, true])
  requests[1].resolve()
  assert.equal(await latest, true)
  assert.deepEqual([messages.length, f.state.savingTags.value, f.state.tagEditorOpen.value], [1, false, false])
})

test('P0-1 a pending member read blocks writes until permission is revalidated', async t => {
  const read = Promise.withResolvers(), writes = []
  const f = await mountDetail(t, { device: { status: 'disabled' }, deviceApi: { deleteDevice_api: id => writes.push(id) } })
  f.service.getDevice = () => read.promise
  const refreshing = f.refresh()
  await f.state.confirmDeleteDevice()
  assert.deepEqual(writes, [])
  read.resolve({ ok: true, data: { id: 'A', status: 'disabled' } })
  await refreshing
  await f.state.confirmDeleteDevice()
  assert.deepEqual(writes, ['A'])
})

test('P0-3 a stale failed resume cannot reopen a paused subscription', async t => {
  const read = Promise.withResolvers()
  const f = await mountDetail(t, { properties: ['x'] })
  f.api.queryDashboard = () => read.promise
  await f.show(false)
  await f.show(true)
  await f.show(false)
  read.reject(Error('stale'))
  await flush()
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [0, []])
})

test('P1-8 hidden partial tag success defers reconciliation and still reports the original error', async t => {
  const first = Promise.withResolvers(), second = Promise.withResolvers(), failure = Error('rejected')
  const thingModelTags = ['x', 'y'].map(key => ({ key, id: key, value: false }))
  const f = await mountDetail(t, { device: { thingModelTags },
    api: { deleteTag: (_id, key) => key === 'x' ? first.promise : second.promise } })
  f.calls.length = 0
  const pending = assert.rejects(f.state.saveTags([{ key: 'x' }, { key: 'y' }]), error => error === failure)
  await f.show(false)
  first.reject(failure)
  second.resolve()
  await pending
  assert.deepEqual(f.calls, [])
  await f.show(true)
  assert.deepEqual(f.calls, pipeline)
})

// 真实宿主把设备 ID 传给导航，子编辑器从同一 Pinia 读取元数据。仅替换输入、确认框及传输边界。
function metadataHosts(t) {
  const reads = Promise.withResolvers(), saved = [], deleted = [], imports = [], notices = []
  const previous = { ref: globalThis.ref, watch: globalThis.watch, window: globalThis.window }
  Object.assign(globalThis, { ref, watch, window: new EventTarget() })
  const transport = {
    detail(id) { assert.equal(id, 'B'); return reads.promise },
    async deleteMetadata(id) { deleted.push(id); return { status: 200 } },
    async saveMetadata(id, data) { saved.push([id, data.properties.map(item => item.id)]); return { status: 200 } },
  }
  const product = reactive({ detail: ref({}), current: ref({}) })
  const overrides = {
    vue, 'vue-router': { onBeforeRouteUpdate() {}, onBeforeRouteLeave() {} },
    'ant-design-vue': { Modal: { confirm: options => options.onOk() }, message: { info() {} } },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: () => true }) },
    '@jetlinks-web/utils': { onlyMessage() {}, EventEmitter: {
      subscribe() {}, unSubscribe() {}, emit(name, payload) { notices.push([name, payload]) },
    } },
    '@jetlinks-web-core/utils/utils': { isNoCommunity: false },
    '../api/instance': transport, '../../../../api/instance.js': transport, '../../../../api/instance': transport,
    '../../../../../../api/instance': transport, '../../../../api/product': {}, '../../../../../../api/product': {},
    '../../../../store/metadata': { useMetadataStore: () => ({ set: (...args) => imports.push(args) }) },
    '../../../../../../store/product': { useProductStore: () => product },
    '../columns': { useColumns: () => ({}), useSaveUnit: () => ({ unitOptions: ref([]) }) },
    '../utils': { sourceType: [] },
  }
  const { load } = runtimeModules(overrides)
  const useStore = load('store/instance.ts').useInstanceStore
  const store = useStore(createPinia())
  const instance = { useInstanceStore: () => store }
  overrides['../../../../store/instance'] = overrides['../../../../../../store/instance'] = instance
  const path = 'views/device/components/Metadata/'
  overrides['./index'] = { useMetadata: load(path + 'Base/hooks/useMatadata.ts').default,
    useOperateLimits: () => ({ hasOperate: () => false }) }
  const { useMetadataNavigation } = load(path + 'useMetadataNavigation.ts')
  const { useModelEditor } = load(path + 'Base/hooks/useModelEditor.ts')
  async function mount(id) {
    const visible = ref(true), events = metadataEvents()
    const host = { visible, events }
    const Body = { setup() {
      host.model = useModelEditor({ target: 'device', type: 'properties', permission: true, readonly: false })
      host.model.editor.value = { validate: () => [{ id: 'newProp' }], accept() {} }
      return () => h('article')
    } }
    const Metadata = { props: ['type', 'deviceId', 'updatePermission'], setup(props) {
      host.navigation = useMetadataNavigation(props, () => {})
      return () => h(Body)
    } }
    const view = detailComponents(t, {
      ...detailHostDependencies(props => {
        host.fixture = createDetail(t, { store, props, id: ref(id), EventEmitter: events, query: { tab: 'thing-model' } })
        return host.fixture.state
      }),
      '@device-manager-ui/views/device/components/Metadata/index.vue': Metadata,
    })
    view.mount('views/device/list/components/IotDeviceDetailView.vue', {}, visible)
    await flush()
    return host
  }
  function restore() {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
  return { mount, store, reads, saved, deleted, notices, imports, transport, restore }
}

test('R0 late B reset cannot redirect the visible A model save or trigger an import', async t => {
  const f = metadataHosts(t)
  const a = await f.mount('A')
  a.visible.value = false
  await flush()
  const b = await f.mount('B')
  t.after(f.restore)
  const reset = b.navigation.confirmResetMetadata()
  await flush()
  b.visible.value = false
  await flush()
  a.events.emit('A')
  a.visible.value = true
  await flush()
  assert.equal(f.store.current.id, 'A')
  f.reads.resolve({ status: 200, result: { id: 'B', metadata: '{}' } })
  await reset
  await flush()
  const owner = [f.store.current.id, f.store.detail.id]
  assert.equal(await a.model.save(), true)
  assert.deepEqual(f.saved, [['A', ['newProp']]])
  assert.deepEqual(owner, ['A', 'A'])
  assert.deepEqual(f.imports, [])
  assert.deepEqual(f.notices[0], ['MetadataChanged', { type: 'device', id: 'B' }])
})

test('R0 editor refuses foreign targets before validation, after validation and at reset', async t => {
  const f = metadataHosts(t), a = await f.mount('A')
  t.after(f.restore)
  const validation = Promise.withResolvers()
  let validations = 0
  a.model.editor.value.validate = () => { validations++; return validation.promise }
  const save = a.model.save()
  f.store.setCurrent({ id: 'B' })
  validation.resolve([{ id: 'newProp' }])
  assert.equal(await save, false)
  await a.navigation.confirmResetMetadata()
  assert.equal(await a.model.save(), false)
  assert.deepEqual([validations, f.deleted, f.saved], [1, [], []])
})

test('R0 a takeover while virtual rules are saving prevents the following metadata write', async t => {
  const f = metadataHosts(t), a = await f.mount('A')
  t.after(f.restore)
  const rules = Promise.withResolvers(), targets = []
  f.transport.saveDeviceVirtualProperty = (_product, id) => { targets.push(id); return rules.promise }
  a.model.editor.value.validate = () => [{ id: 'x', expands: { virtualRule: { type: 'formula' } } }]
  const save = a.model.save()
  await flush()
  assert.deepEqual(targets, ['A'])
  f.store.setCurrent({ id: 'B' })
  rules.resolve({ status: 200 })
  assert.equal(await save, false)
  assert.deepEqual(f.saved, [])
})

test('R0 reset does not start a read for a different owner acquired during deletion', async t => {
  const f = metadataHosts(t), a = await f.mount('A')
  t.after(f.restore)
  const deletion = Promise.withResolvers(), reads = []
  f.transport.deleteMetadata = () => deletion.promise
  f.transport.detail = async id => { reads.push(id); return { status: 200, result: { id } } }
  const pending = a.navigation.confirmResetMetadata()
  f.store.setCurrent({ id: 'A', name: 'new owner' })
  deletion.resolve({ status: 200 })
  await pending
  assert.deepEqual([reads, f.imports, f.store.current.name], [[], [], 'new owner'])
})

test('R0 refresh generations reject same-reference handoffs and stay isolated across Pinia instances', async () => {
  const read = Promise.withResolvers()
  const { useInstanceStore } = runtimeModules({ '../api/instance': { detail: () => read.promise } }).load('store/instance.ts')
  const first = useInstanceStore(createPinia()), second = useInstanceStore(createPinia())
  const original = { id: 'A' }
  first.setCurrent(original)
  second.setCurrent(original)
  const pending = [first.refresh('A'), second.refresh('A')]
  first.setCurrent({ id: 'B' })
  first.setCurrent(original)
  read.resolve({ status: 200, result: { id: 'A', name: 'refreshed' } })
  assert.deepEqual(await Promise.all(pending), [false, true])
  assert.deepEqual([first.current.name, second.detail.name], [undefined, 'refreshed'])
})

test('device toggles accept the read-back even when the last realtime state is newer', async t => {
  const writes = []
  const f = await mountDetail(t, {
    device: { status: 'online', connectionStatus: 'online', lastSeenTimestamp: 100 }, properties: ['x'],
    deviceApi: {
      undeployDevice_api: async id => { writes.push(['disable', id]); return { status: 200 } },
      deployDevice_api: async id => { writes.push(['enable', id]); return { status: 200 } },
    },
  })
  const oldStatus = f.statusCallbacks.at(-1)
  const before = f.state.device.value
  const disabledRead = Promise.withResolvers()
  f.service.getDevice = () => disabledRead.promise
  f.propertyCallbacks.at(-1)({ property: 'x', value: 42, timestamp: 250 })
  oldStatus({ state: 'offline', timestamp: 200 })
  const disabling = f.state.toggleDeviceEnabled()
  await flush()
  oldStatus({ state: 'offline', timestamp: 300 })
  disabledRead.resolve({ ok: true, data: { ...before, status: 'disabled', connectionStatus: 'disabled' } })
  await disabling
  assert.equal(f.state.device.value.connectionStatus, 'disabled')
  assert.equal(f.state.isDeviceDisabled.value, true)
  assert.equal(f.state.realtimeProperties.value[0].value, '42')
  oldStatus({ state: 'offline', timestamp: 400 })
  assert.equal(f.state.isDeviceDisabled.value, true)
  assert.equal(f.activeStatus(), 1)

  f.statusCallbacks.at(-1)({ state: 'notActive', timestamp: 500 })
  f.service.getDevice = async () => ({ ok: true, data: { ...before, status: 'offline', connectionStatus: 'offline' } })
  await f.state.toggleDeviceEnabled()
  assert.deepEqual(writes, [['disable', 'A'], ['enable', 'A']])
  assert.equal(f.state.isDeviceDisabled.value, false)
  assert.equal(f.state.device.value.connectionStatus, 'offline')
  f.statusCallbacks.at(-1)({ state: 'online', timestamp: 600 })
  assert.equal(f.state.device.value.connectionStatus, 'online')
})

test('enable accepts a new online push while the property snapshot is pending', async t => {
  const f = await mountDetail(t, {
    device: { status: 'disabled', connectionStatus: 'disabled' }, properties: ['x'],
    deviceApi: { deployDevice_api: async () => ({ status: 200 }) },
  })
  const previous = f.statusCallbacks.at(-1)
  const snapshot = Promise.withResolvers()
  f.api.queryDashboard = () => snapshot.promise
  f.service.getDevice = async () => ({ ok: true, data: { ...f.state.device.value, status: 'offline', connectionStatus: 'offline' } })
  const enabling = f.state.toggleDeviceEnabled()
  await flush()
  assert.equal(f.state.device.value.connectionStatus, 'offline')
  assert.equal(f.activeStatus(), 1)
  const current = f.statusCallbacks.at(-1)
  assert.notEqual(current, previous)
  current({ state: 'online', timestamp: 500 })
  previous({ state: 'notActive', timestamp: 600 })
  assert.equal(f.state.device.value.connectionStatus, 'online')
  snapshot.resolve({ result: [] })
  await enabling
  assert.equal(f.state.device.value.connectionStatus, 'online')
  assert.equal(f.activeStatus(), 1)
  assert.equal(f.statusCallbacks.at(-1), current)
})

test('a newer detail read still reconciles the completed disable without reusing an old status push', async t => {
  const f = await mountDetail(t, {
    device: { status: 'online', connectionStatus: 'online', lastSeenTimestamp: 100 },
    deviceApi: { undeployDevice_api: async () => ({ status: 200 }) },
  })
  const old = { ...f.state.device.value }
  f.statusCallbacks.at(-1)({ state: 'offline', timestamp: 200 })
  const read = Promise.withResolvers()
  f.service.getDevice = () => read.promise
  const disabling = f.state.toggleDeviceEnabled()
  await flush()
  f.service.getDevice = async () => ({ ok: true, data: { ...old, status: 'disabled', connectionStatus: 'disabled' } })
  await f.state.onDetailContentChanged('A')
  read.resolve({ ok: true, data: old })
  await disabling
  assert.equal(f.state.device.value.connectionStatus, 'disabled')
  assert.equal(f.state.isDeviceDisabled.value, true)
  assert.equal(f.activeStatus(), 1)
})

test('R1 failed enable verification blocks deletion and exposes a retry', async t => {
  const deleted = [], messages = []
  const f = await mountDetail(t, { device: { status: 'disabled' }, onlyMessage: key => messages.push(key),
    deviceApi: { deployDevice_api() {}, deleteDevice_api: id => deleted.push(id) } })
  f.service.getDevice = async () => { throw Error('verification failed') }
  await f.state.toggleDeviceEnabled()
  await f.state.confirmDeleteDevice()
  assert.deepEqual([deleted, messages], [[], ['IotDeviceDetail.detail.enabledMessage']])
  assert.equal(f.state.loadError.value, 'verification failed')
  f.service.getDevice = async () => ({ ok: true, data: { id: 'A', status: 'online' } })
  await f.state.retryLoad()
  assert.equal(f.state.isDeviceDisabled.value, false)
  assert.equal(f.state.loadError.value, '')
})

for (const inactive of [false, true]) {
  test('R1 late member success silently rechecks the new member view, hidden=' + inactive, async t => {
    const write = Promise.withResolvers(), effects = []
    const f = await mountDetail(t, { device: { status: 'disabled' }, onlyMessage: key => effects.push(key),
      deviceApi: { deployDevice_api: () => write.promise, deleteDevice_api: id => effects.push(id) } })
    const pending = f.state.toggleDeviceEnabled()
    await f.refresh()
    if (inactive) await f.show(false)
    f.calls.length = 0
    f.service.getDevice = async () => { f.calls.push('device'); return { ok: true, data: { id: 'A', status: 'online' } } }
    write.resolve()
    await pending
    await flush()
    if (inactive) { assert.deepEqual(f.calls, []); await f.show(true) }
    await f.state.confirmDeleteDevice()
    assert.deepEqual([effects, f.calls, f.state.device.value.status], [[], pipeline, 'online'])
  })
}

test('R2 standalone recovery failure retains back and retry actions in the production host', async t => {
  const visible = ref(true), write = Promise.withResolvers(), paths = []
  let f
  const host = detailComponents(t, {
    ...detailHostDependencies(props => {
      f = createDetail(t, { props, device: { status: 'disabled' }, deviceApi: { deleteDevice_api: () => write.promise },
        push: target => paths.push(target.path) })
      return f.state
    }),
    '@jetlinks-web-core/components/PageBack/index.vue': shell('back'),
  })
  host.mount('views/device/list/components/IotDeviceDetailView.vue', {}, visible)
  await flush()
  const pending = f.state.confirmDeleteDevice()
  visible.value = false
  await flush()
  write.resolve()
  await pending
  const read = f.service.getDevice
  const recovery = Promise.withResolvers()
  f.service.getDevice = () => recovery.promise
  visible.value = true
  await flush()
  assert.equal(host.all('a-alert').length, 0)
  assert.equal(host.all('DetailWorkspaceSkeleton').length, 1)
  recovery.resolve({ ok: false, error: { code: 'NOT_FOUND', message: 'device missing' } })
  await flush()
  assert.deepEqual(paths, [])
  assert.equal(host.all('main').length, 0)
  assert.equal(host.all('CloudEmpty').length, 1)
  assert.equal(host.all('PageChrome').length, 1)
  host.all('back')[0].props.onBack()
  assert.deepEqual(paths, ['P/devices'])
  // Verify network error state exposes alert + retry recovery
  f.service.getDevice = async () => ({ ok: false, error: { code: 'SERVER_ERROR', message: 'network down' } })
  await f.state.retryLoad()
  await flush()
  assert.equal(host.all('a-alert')[0].props.message, 'network down')
  f.service.getDevice = read
  host.byClass('detail-workspace__retry')[0].props.onClick()
  await flush()
  assert.equal(host.all('main').length, 1)
  assert.equal(host.all('a-alert').length, 0)
})

for (const stage of ['getDevice', 'queryChildDevices', 'getDeviceHealthDiagnosis', 'refresh']) {
  test('R2 full pipeline absorbs rejection and retries ' + stage, async t => {
    const f = await mountDetail(t, { device: { deviceTypeValue: 'gateway' }, custom: stage === 'refresh' })
    const owner = stage === 'queryChildDevices' ? f.api : stage === 'refresh' ? f.state.detailContentRef.value : f.service
    const original = owner[stage]
    owner[stage] = async () => { throw Error(stage) }
    await f.refresh()
    assert.equal(f.state.loadError.value, stage)
    assert.equal(!!f.state.device.value, stage !== 'getDevice')
    owner[stage] = original
    await f.show(false)
    await f.show(true)
    assert.equal(f.state.loadError.value, '')
    assert.equal(f.state.device.value.id, 'A')
  })
}

test('R2 rejected background recovery is caught with and without an accepted device', async t => {
  const events = metadataEvents(), f = await mountDetail(t, { EventEmitter: events, device: { deviceTypeValue: 'gateway' } })
  const read = f.service.getDevice
  await f.show(false)
  events.emit('A')
  f.service.getDevice = async () => { throw Error('offline') }
  await f.show(true)
  assert.deepEqual([f.state.device.value, f.state.loadError.value], [null, 'offline'])
  await f.show(false)
  f.service.getDevice = read
  f.api.queryChildDevices = async () => { throw Error('children failed') }
  await f.show(true)
  assert.deepEqual([f.state.device.value.id, f.state.loadError.value], ['A', 'children failed'])
})

test('R3 local read takes over without waiting for a rejected first read', async t => {
  const old = Promise.withResolvers(), f = await mountDetail(t, { deviceApi: { deployDevice_api() {} }, device: { status: 'disabled' } })
  f.calls.length = 0
  f.service.getDevice = () => old.promise
  const action = f.state.toggleDeviceEnabled()
  await flush()
  f.service.getDevice = async () => ({ ok: true, data: { id: 'A', name: 'latest' } })
  await f.state.onDetailContentChanged('A')
  await flush()
  const before = [f.state.actionBusyId.value, ...f.calls]
  old.reject(Error('obsolete'))
  await action
  await flush()
  assert.deepEqual(before, ['', 'diagnosis'])
  assert.deepEqual(f.calls, pipeline.slice(1))
  assert.equal(f.state.device.value.name, 'latest')
  assert.equal(f.state.loadError.value, '')
})

test('R3 stale post-write rejection does not request a second full recovery', async t => {
  const old = Promise.withResolvers(), f = await mountDetail(t, { deviceApi: { deployDevice_api() {} }, device: { status: 'disabled' } })
  const original = f.service.getDevice
  f.service.getDevice = () => old.promise
  const action = f.state.toggleDeviceEnabled()
  await flush()
  await f.show(false)
  f.service.getDevice = original
  await f.show(true)
  f.calls.length = 0
  old.reject(Error('retired'))
  await action
  await f.show(false)
  await f.show(true)
  assert.deepEqual(f.calls, [])
})

for (const full of [false, true]) {
  test('R4 pushes during getDevice survive an older device and snapshot, full=' + full, async t => {
    const pending = Promise.withResolvers(), deleted = [], events = metadataEvents()
    const f = await mountDetail(t, { properties: ['x'], EventEmitter: events, device: { telemetry: [{ key: 'x', value: '1' }] },
      deviceApi: { deleteDevice_api: id => deleted.push(id) } })
    const old = { ...f.state.device.value, status: 'disabled', connectionStatus: 'disabled', lastSeenTimestamp: 100, lastReportAt: 100 }
    f.service.getDevice = () => pending.promise
    f.api.queryDashboard = async () => snapshotOf({ property: 'x', value: 1, timestamp: 100 })
    const reload = full ? events.emit('A') : f.state.onDetailContentChanged('A')
    f.statusCallbacks.at(-1)({ state: 'online', timestamp: 200 })
    f.propertyCallbacks.at(-1)({ property: 'x', value: 99, timestamp: 200, timeString: 'latest' })
    pending.resolve({ ok: true, data: old })
    await reload
    await flush()
    await f.state.confirmDeleteDevice()
    const next = f.state.device.value
    assert.deepEqual([next.status, next.connectionStatus, next.lastSeenTimestamp, next.onlineAt, next.lastReportAt,
      next.telemetry[0].value, next.telemetry[0].updatedAt, f.state.realtimeProperties.value[0].value, deleted],
    ['online', 'online', 200, 200, 200, '99', 'latest', '99', []])
  })
}

test('R4 a later device-level report does not erase the last known values of other points', () => {
  const previous = { id: 'A', productKey: 'p', lastReportAt: 200 }
  const incoming = { ...previous, lastReportAt: 300, telemetry: [{ key: 'x', value: '--' }, { key: 'y', value: '--' }] }
  const next = presentation.mergeIncomingDeviceRealtime(incoming, previous, {
    x: { property: 'x', timestamp: 200, value: false, timeString: 'x-time' },
    y: { property: 'y', value: 0, timeString: 'y-time' },
  })
  assert.deepEqual(next.telemetry.map(row => [row.value, row.updatedAt]), [['false', 'x-time'], ['0', 'y-time']])
  assert.equal(next.lastReportAt, 300)
  assert.equal(incoming.telemetry[0].value, '--')
})

test('R4 comparable timestamps outrank revision changes and ties favor live values', async t => {
  const read = Promise.withResolvers(), f = await mountDetail(t, { properties: ['x', 'y'] })
  f.api.queryDashboard = () => read.promise
  const reload = f.state.onDetailContentChanged('A')
  await flush()
  for (const property of ['x', 'y']) f.propertyCallbacks.at(-1)({ property, timestamp: 100, value: 100 })
  read.resolve(snapshotOf({ property: 'x', timestamp: 200, value: 200 }, { property: 'y', timestamp: 100, value: 0 }))
  await reload
  assert.deepEqual(f.state.realtimeProperties.value.map(row => row.value), ['200', '100'])
})

test('R4 malformed resume result restores both channels and permits another snapshot', async t => {
  const f = await mountDetail(t, { properties: ['x'] })
  f.api.queryDashboard = async () => ({ result: { data: [] } })
  await f.show(false)
  await f.show(true)
  assert.deepEqual([f.activeStatus(), f.activeKeys()], [1, [['x']]])
  f.api.queryDashboard = async () => snapshotOf({ property: 'x', value: 2 })
  await f.show(false)
  await f.show(true)
  assert.equal(f.state.realtimeProperties.value[0].value, '2')
})

test('R4 replacing a product isolates same-name properties and retired pushes', async t => {
  const f = await mountDetail(t, { properties: ['x'] })
  const push = f.propertyCallbacks.at(-1)
  push({ property: 'x', value: 99, timestamp: 200 })
  const snapshot = Promise.withResolvers()
  f.api.queryDashboard = () => snapshot.promise
  f.service.getDevice = async () => ({ ok: true, data: { ...f.state.device.value, productKey: 'new', lastReportAt: 100 } })
  const reload = f.state.onDetailContentChanged('A')
  await flush()
  push({ property: 'x', value: 123, timestamp: 300 })
  snapshot.resolve(snapshotOf({ property: 'x', value: 0, timestamp: 100 }))
  await reload
  assert.equal(f.state.realtimeProperties.value[0].value, '0')
})

test('R4 same keys remain visible after changing products in the data panel', async t => {
  const props = reactive({ embedded: embedded('A', 'data') })
  const f = await mountDetail(t, { props, properties: ['x'] })
  f.state.setPropertyPageRealtimeKeys(['x'])
  await flush()
  f.propertyCallbacks.at(-1)({ property: 'x', value: 99, timestamp: 200 })
  f.api.queryDashboard = async () => snapshotOf({ property: 'x', value: 0, timestamp: 100 })
  props.embedded.deviceDetail = { id: 'A', productKey: 'other' }
  await flush()
  assert.deepEqual([f.activeKeys(), f.state.realtimeProperties.value[0].value], [[['x']], '0'])
})

test('R5 paused batch stops before destructive deletes and reconciles the completed write once', async t => {
  const write = Promise.withResolvers(), events = metadataEvents(), effects = []
  const f = await mountDetail(t, { EventEmitter: events, onlyMessage: key => effects.push(key),
    device: { thingModelTags: [{ id: 'stored-y', key: 'y', value: 1 }] },
    api: { saveTags: () => write.promise, deleteTag: (...args) => effects.push(args) } })
  f.calls.length = 0
  const saved = f.state.saveTags([{ key: 'x', value: false }, { key: 'y' }])
  await f.show(false)
  events.emit('A')
  write.resolve()
  assert.deepEqual([await saved, effects, f.calls], [false, [], []])
  await f.show(true)
  assert.deepEqual(f.calls, pipeline)
})

test('R5 real parent link cannot start a query from a hidden child cache write', async t => {
  const read = Promise.withResolvers(), parents = [], visible = ref(true)
  const route = reactive({ matched: [{ name: 'iot-user-device-list/Detail' }], params: { id: 'A' }, query: {} })
  const service = { getDevice: async () => ({ ok: true, data: { id: 'A' } }) }
  // 单独挂主 Hook，保留生产父设备侦听，避免共用夹具的父设备替身掩盖后台请求。
  const { useIotDeviceDetailView } = runtimeModules({
    vue, 'vue-router': { useRoute: () => route, useRouter: () => ({}) },
    '@jetlinks-web-core/store': { useMenuStore: () => ({}), useAuthStore: () => ({}), useSystemStore: () => ({}) },
    '@jetlinks-web-core/utils/utils': {},
    '@jetlinks-web-core/utils': { EventEmitter: { subscribe() {}, unSubscribe() {} }, onlyMessage() {} },
    '@jetlinks-web/utils': { EventEmitter: { subscribe() {}, unSubscribe() {} } },
    'vue-clipboard3': () => ({}), '@device-manager-ui/api/device': {},
    '@device-manager-ui/api/instance': { async detail(id) { parents.push(id); return { result: { id } } } },
    './useIotDeviceRouting': { resolveIotProjectId: () => 'P' },
    './useDeviceListProvider': { useDeviceListProvider: () => ref({ detailContent: {} }) },
    './useDeviceLibrary': { useDeviceLibrary: () => ({ devices: ref([]) }) },
    './useIotDataAccessRefresh': { useIotDataAccessRefresh() {} },
    './useDeviceDetailTabs': { useDeviceDetailTabs: () => ref([]) },
    './useDeviceDetailPermissions': { useDeviceDetailPermissions: () => () => true },
    '@device-manager-ui/store/instance': { useInstanceStore: () => useInstanceStore(createPinia()) },
    '../services/iotDevice.service': { iotDeviceService: service },
    '../services/adapters/iotDeviceApiAdapter': { mapApiDevice: value => value, mapDeviceCommandsFromMetadata: () => [] },
    '../services/iotDeviceDetailReal.service': { subscribeDeviceStatus() {} },
  }).load('views/device/list/hooks/useIotDeviceDetailView.ts')
  let state
  const Panel = { setup() { state = useIotDeviceDetailView(); return () => h('article') } }
  const { renderer, root } = createComponentRenderer()
  const app = renderer.createApp({ render: () => h(KeepAlive, null, { default: () => visible.value ? h(Panel) : null }) })
  app.mount(root)
  t.after(() => app.unmount())
  await state.ready
  service.getDevice = () => read.promise
  const pending = state.onDetailContentChanged('A')
  visible.value = false
  await flush()
  read.resolve({ ok: true, data: { id: 'A', deviceTypeValue: 'childrenDevice', parentId: 'gateway' } })
  await pending
  await flush()
  assert.deepEqual(parents, [])
  for (const next of [true, false, true]) { visible.value = next; await flush() }
  assert.deepEqual(parents, ['gateway'])
})

test('R6 embedded same ID across projects waits for a new matching definition', async t => {
  const props = reactive({ embedded: embedded('A', 'data') })
  props.embedded.deviceDetail.name = 'P only'
  const f = await mountDetail(t, { props, properties: ['x'] })
  f.state.setPropertyPageRealtimeKeys(['x'])
  await flush()
  assert.equal(f.activeStatus(), 1)
  f.route.project = 'Q'
  await flush()
  const empty = () => assert.deepEqual([f.state.device.value, f.store.current, f.activeStatus(), f.activeKeys()], [null, {}, 0, []])
  empty()
  props.embedded.deviceDetail = { id: 'A', projectId: 'P' }
  await flush()
  empty()
  props.embedded.deviceDetail = { id: 'A', projectId: 'Q', name: 'Q only' }
  await flush()
  assert.deepEqual([f.state.device.value.name, f.store.current.name, f.activeStatus()], ['Q only', 'Q only', 1])
})

test('R7 successful inline save followed by a rejected read closes the draft and reconciles on resume', async t => {
  const messages = [], tag = { key: 'x', value: 'old' }
  const f = await mountDetail(t, { device: { thingModelTags: [tag] }, onlyMessage: message => messages.push(message) })
  const { useTagEditor } = runtimeModules().load('views/device/list/components/device-detail/tags/useTagEditor.ts')
  const state = reactive(f.state), editor = useTagEditor(() => state)
  editor.edit(tag)
  editor.draft.value.value = 'edit'
  f.service.getDevice = async () => { throw Error('read failed') }
  await editor.save()
  assert.deepEqual([messages, editor.failed.value, editor.draft.value, state.savingTags],
    [['IotDeviceDetail.detail.saveSuccess'], false, undefined, false])
  f.calls.length = 0
  f.service.getDevice = async () => {
    f.calls.push('device')
    return { ok: true, data: { id: 'A', thingModelTags: [{ key: 'x', value: 'edit' }] } }
  }
  await f.show(false)
  await f.show(true)
  assert.deepEqual([f.calls, state.thingModelTags[0].value], [pipeline, 'edit'])
})

test('R7 partial deletion keeps the original failure when reconciliation rejects', async t => {
  const failure = Error('delete failed')
  const f = await mountDetail(t, { device: { thingModelTags: [{ key: 'x', id: 'stored-x' }] },
    api: { async deleteTag() { throw failure } } })
  f.service.getDevice = async () => { throw Error('read failed') }
  f.state.tagEditorOpen.value = true
  await assert.rejects(f.state.saveTags([{ key: 'y', value: 0 }, { key: 'x' }]), error => error === failure)
  assert.deepEqual([f.state.savingTags.value, f.state.tagEditorOpen.value], [false, true])
})
