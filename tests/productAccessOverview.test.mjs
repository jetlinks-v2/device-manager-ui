import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
function load(path, mocks = {}) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  new Function('require', 'exports', code)(id => id in mocks ? mocks[id] : require(id), exports)
  return exports
}
const fieldHook = load('../views/device/Product/Detail/DeviceAccess/hooks/useProductAccessFields.ts', { 'vue-i18n': { useI18n: () => ({ t: key => key }) } })
function fields(t, properties, values) {
  const props = vue.reactive({ groups: [{ properties }], modelValue: values, readonly: false })
  const scope = vue.effectScope(), patches = []
  const state = scope.run(() => fieldHook.useProductAccessFields(props, (_event, patch) => { patches.push(patch); Object.assign(props.modelValue, patch) }))
  t.after(() => scope.stop())
  return { state, props, patches }
}
const property = (key, kind = 'string', expands = {}) => ({ property: key, name: key, type: { type: kind, expands } })

function accessOverview(state, useAgentPageFields = () => {}) {
  const { useProductAccessOverview } = load('../views/device/Product/Detail/DeviceAccess/hooks/useProductAccessOverview.ts', {
    '@jetlinks-web-core/layout/components/AiChat/useAgentPageFields': { useAgentPageFields },
    vue: { ...vue, useId: () => 'test' },
    '@vueuse/core': { useElementSize: () => ({ width: vue.ref(1000) }) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/components/Splitter/useResponsivePanel': { useResponsivePanel: () => ({}) },
    '@jetlinks-web-core/store/menu': { useMenuStore: () => ({ hasMenu: () => false }) },
    '@jetlinks-web-core/utils/project-runtime': { isProjectRuntime: () => false },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => false },
    '../../../../../../deviceListProvider': { getProductDeviceListMenuCode: () => 'iot-user-device-list' },
    '../../../../../../utils/i18n': { getI18nText: (item, key) => item?.[key] },
  })
  return useProductAccessOverview(state)
}

test('page help follows visible protocol fields without exposing values or carrying them across products', () => {
  const current = { id: 'p1' }
  const access = vue.ref({ id: 'gw' })
  const activeKey = vue.ref([])
  const accessLoading = vue.ref(false), accessError = vue.ref(false)
  let fields
  accessOverview({ productStore: { current }, access, activeKey, accessLoading, accessError }, (page, read) => {
    assert.equal(page, 'device/Product')
    fields = read
  })
  const expected = [{
    section: 'Product.access.connection', name: 'DeviceAccess.index.594346-6',
    description: 'Product.access.help.connection.text Product.access.help.protocol.text',
  }]
  assert.deepEqual(fields(), [])
  access.value = {
    id: 'gw', protocolDetail: { name: 'current protocol' },
    get configuration() { assert.fail('must not read connection parameters') },
    get channelInfo() { assert.fail('must not read addresses') },
  }
  assert.deepEqual(fields(), expected)
  for (const hidden of [accessLoading, accessError]) {
    hidden.value = true
    assert.deepEqual(fields(), [])
    hidden.value = false
  }
  access.value = {
    id: 'composite', provider: 'composite-device-gateway',
    configuration: { gateways: [{ id: 'a' }, { id: 'b', protocolDetail: { name: 'private' } }], token: 'secret' },
  }
  activeKey.value = ['a']
  assert.deepEqual(fields(), [])
  activeKey.value = ['b']
  assert.deepEqual(fields(), expected)
  current.id = 'p2'
  assert.deepEqual(fields(), [])
})

test('connection information distinguishes a missing network from an empty address', () => {
  const overview = accessOverview({ access: vue.ref({}), productStore: { current: {} } })
  assert.deepEqual(overview.connection({ channel: 'network', channelId: 'deleted' }), {
    addresses: [], protocol: '', emptyText: 'Product.access.networkMissing',
  })
  const address = { address: 'mqtt://iot.example.com:1883', health: -2 }
  assert.deepEqual(overview.connection({ channel: 'network', channelInfo: { id: 'network', addresses: [address] } }), {
    addresses: [address], protocol: '', emptyText: undefined,
  })
  assert.equal(overview.connection({ channel: 'network', channelInfo: { id: 'network', addresses: [] } }).emptyText, undefined)
  assert.equal(overview.connection({ channel: 'plugin' }).emptyText, undefined)
})

test('field confirmation emits only its own patch and retains another field draft', async t => {
  const f = fields(t, [property('a'), property('b')], { a: 'old-a', b: 'old-b', global: 1 })
  f.state.change('a', 'draft-a')
  f.state.change('b', 'new-b')
  assert.equal((await f.state.submit('b', 'new-b')).ok, true)
  await vue.nextTick()
  assert.deepEqual(f.patches, [{ b: 'new-b' }])
  assert.equal(f.state.groups.value[0].fields[0].value, 'draft-a')
  assert.equal(f.props.modelValue.a, 'old-a')
})

test('parameter groups omit empty sections and reset closes their inline editors', t => {
  const f = fields(t, [property('version')], { version: 'auto' })
  f.props.groups.unshift({ name: 'Empty', properties: [] })
  assert.equal(f.state.groups.value.length, 1)
  const opened = []
  f.state.editor.value = [{ editField: key => opened.push(key) }]
  f.state.edit()
  assert.deepEqual(opened, ['version'])
  f.state.change('version', '2019')
  const revision = f.state.resetRevision.value
  f.state.reset()
  assert.equal(f.state.resetRevision.value, revision + 1)
  assert.equal(f.state.groups.value[0].fields[0].value, 'auto')
})

test('group validation includes unconfirmed edits and keeps dotted field keys intact', async t => {
  const f = fields(t, [property('channel.value'), property('enabled', 'boolean')], { 'channel.value': 'old', enabled: false, unrelated: 1 })
  f.state.change('channel.value', 'typed')
  const patch = await f.state.validate()
  assert.deepEqual(patch, { 'channel.value': 'typed', enabled: false })
  assert.equal(f.patches.length, 0)
  assert.equal(f.props.modelValue['channel.value'], 'old')
  f.state.reset()
  assert.equal(f.state.groups.value[0].fields[0].value, 'old')
})

test('required and maximum-length validation retain the rejected input', async t => {
  const f = fields(t, [property('name', 'string', { required: true, maxLength: 3 })], { name: 'old' })
  f.state.change('name', 'long')
  assert.equal((await f.state.submit('name', 'long')).ok, false)
  assert.equal(f.state.groups.value[0].fields[0].value, 'long')
  await assert.rejects(f.state.validate())
  assert.equal(typeof f.state.groups.value[0].fields[0].error, 'string')
  f.state.change('name', 'ok')
  assert.equal(f.state.groups.value[0].fields[0].error, undefined)
  assert.equal(f.patches.length, 0)
})

test('password editing never displays the saved secret and blank cancellation retains it', async t => {
  const f = fields(t, [property('secret', 'password')], { secret: 'saved-secret' })
  const definition = f.state.groups.value[0].fields[0]
  assert.equal(definition.value, ''); assert.equal(definition.initialValue, ''); assert.equal(definition.secretSet, true)
  f.state.change('secret', '')
  assert.equal((await f.state.validate()).secret, 'saved-secret')
  assert.equal(f.patches.length, 0)
})

test('numeric strings retain their representation and zero stays readable', t => {
  const f = fields(t, [property('legacy', 'double'), property('zero', 'int')], { legacy: '9007199254740993', zero: 0 })
  const [legacy, zero] = f.state.groups.value[0].fields
  assert.equal(legacy.editor, 'custom'); assert.equal(legacy.value, '9007199254740993')
  assert.equal(zero.editor, 'number'); assert.equal(zero.displayValue, '0')
})

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
function productStore(t, api) {
  const { useProductStore: config } = load('../store/product.ts', { pinia: { defineStore: options => options }, '../api/product': api, '@jetlinks-web-core/utils': { encodeQuery: value => value } })
  const state = vue.reactive(config.state())
  for (const [key, action] of Object.entries(config.actions)) state[key] = action.bind(state)
  return state
}

test('late detail reads cannot replace an accepted inline change', async t => {
  const pending = deferred()
  const store = productStore(t, { detail: () => pending.promise, queryDetailList: () => pending.promise })
  const read = store.getDetail('p')
  store.setCurrent({ id: 'p', name: 'accepted', storePolicy: 'policy-2' })
  pending.resolve({ status: 200, result: { data: [{ id: 'p', name: 'old' }], name: 'old', storePolicy: 'none' } })
  await read
  assert.equal(store.current.name, 'accepted'); assert.equal(store.current.storePolicy, 'policy-2')
})

test('the most recent detail request owns the product and late counts cannot change another product', async t => {
  const a = deferred(), b = deferred(), count = deferred()
  const store = productStore(t, {
    detail: id => id === 'a' ? a.promise : b.promise,
    queryDetailList: query => query.terms[0].value === 'a' ? a.promise : b.promise,
    getDeviceNumber: () => count.promise,
  })
  const first = store.getDetail('a'), second = store.refresh('b')
  b.resolve({ status: 200, result: { id: 'b', data: [{ id: 'b' }] } })
  await vue.nextTick(); await new Promise(resolve => setImmediate(resolve))
  a.resolve({ status: 200, result: { id: 'a', data: [{ id: 'a' }] } }); await first
  assert.equal(store.current.id, 'b')
  store.setCurrent({ id: 'c' }); count.resolve({ status: 200, result: 10 }); await second
  assert.equal(store.current.id, 'c'); assert.equal(store.current.count, undefined)
})

test('detail failure can retry and optional count failure keeps the loaded product visible', async t => {
  const route = vue.reactive({ params: { id: 'p' } })
  let mode = 'fail', accepted = 0
  const store = vue.reactive({ current: {}, reSet() { this.current = {} }, async refresh(id) { if (mode !== 'fail') this.current = { id }; if (mode !== 'ok') throw new Error('read failed') } })
  const { useProductDetailLoad } = load('../views/device/Product/Detail/hooks/useProductDetailLoad.ts', { 'vue-router': { useRoute: () => route }, '../../../../../store/product': { useProductStore: () => store } })
  const scope = vue.effectScope()
  const reader = scope.run(() => useProductDetailLoad(() => { accepted++ }))
  t.after(() => scope.stop())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reader.failed.value, true); assert.equal(accepted, 0)
  mode = 'ok'; await reader.load()
  assert.equal(reader.failed.value, false); assert.equal(accepted, 1)
  mode = 'count-fails'; await reader.load()
  assert.equal(reader.failed.value, false); assert.equal(store.current.id, 'p'); assert.equal(accepted, 2)
})
