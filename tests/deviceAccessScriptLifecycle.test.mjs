import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const deferred = () => { let resolve, reject; const promise = new Promise((done, fail) => { resolve = done; reject = fail }); return { promise, resolve, reject } }
const settle = async () => { for (let i = 0; i < 12; i++) await vue.nextTick() }
const base = 'views/device/Instance/Detail/'

function environment(t, api = {}, extra = {}) {
  const activate = [], deactivate = [], notices = [], events = []
  const store = vue.reactive({ current: { id: 'a', productId: 'product-a', protocol: 'protocol-a', transport: 'MQTT', state: { value: 'offline' } } })
  const modules = runtimeModules({
    vue: { ...vue, onActivated: fn => activate.push(fn), onDeactivated: fn => deactivate.push(fn) },
    'ant-design-vue': { message: { warning() {} } },
    '@vueuse/core': { useFullscreen: () => ({ toggle() {} }) },
    'vue-clipboard3': { __esModule: true, default: () => ({ toClipboard: async () => {} }) },
    '@jetlinks-web/utils': { onlyMessage: (...args) => notices.push(args) },
    '@jetlinks-web-core/utils/comm': { onlyMessage: (...args) => notices.push(args) },
    '@jetlinks-web-core/store/menu': { useMenuStore: () => ({ jumpPage() {} }) },
    '../../../../../store/instance': { useInstanceStore: () => store },
    '../../../../../api/instance': { queryDeviceAccessProviders: async () => ({ status: 200, result: [{ id: 'MQTT', description: 'MQTT provider' }] }), ...api },
    ...extra,
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  return { modules, store, scope, notices, events, activate: () => activate.forEach(fn => fn()), deactivate: () => deactivate.forEach(fn => fn()) }
}
function device(id) { return { id, productId: `product-${id}`, protocol: `protocol-${id}`, transport: 'MQTT', state: { value: 'offline' } } }
function detail(id) { return { status: 200, result: { id: `access-${id}`, provider: 'MQTT', name: `Gateway ${id}`, transportDetail: { document: '${device.id} ${access.name} ${principal.token}' } } } }
function principal(token) { return { status: 200, result: [{ identity: { type: 'device', identifier: token }, credential: { type: 'token', content: { token } } }] } }

test('late access credentials cannot enter another device document or loading state', async t => {
  const credentials = [], e = environment(t, {
    existsDevicePrincipalSupport: async () => ({ status: 200, result: true }),
    queryDeviceAccessDetail: async id => detail(id),
    getDevicePrincipal(id) { const pending = deferred(); credentials.push({ id, ...pending }); return pending.promise },
  })
  const view = e.scope.run(() => e.modules.load(base + 'DeviceAccess/useInstanceAccessGuide.ts').useInstanceAccessGuide())
  await settle()
  assert.equal(credentials.length, 1)
  e.store.current = device('b')
  await settle()
  assert.equal(credentials.length, 2)
  credentials[1].resolve(principal('token-b'))
  await settle()
  assert.equal(view.protocolDocument.value, 'b Gateway b token-b')
  credentials[0].resolve(principal('token-a'))
  await settle()
  assert.equal(view.protocolDocument.value, 'b Gateway b token-b')
  assert.equal(view.access.value.id, 'access-b')
  assert.equal(view.loading.value, false)
})

test('a late support result cannot start a credential query for the previous device and failures have retry', async t => {
  const support = [], credentials = [], e = environment(t, {
    existsDevicePrincipalSupport() { const pending = deferred(); support.push(pending); return pending.promise },
    queryDeviceAccessDetail: async id => detail(id),
    getDevicePrincipal: async id => { credentials.push(id); return principal(`token-${id}`) },
  })
  const view = e.scope.run(() => e.modules.load(base + 'DeviceAccess/useInstanceAccessGuide.ts').useInstanceAccessGuide())
  e.store.current = device('b')
  support[0].resolve({ status: 200, result: true })
  await settle()
  assert.deepEqual(credentials, [])
  support[1].reject(new Error('access unavailable'))
  await settle()
  assert.equal(view.error.value, '')
  assert.equal(view.auxiliaryError.value, 'access unavailable')
  assert.equal(view.access.value.id, 'access-b')
  assert.equal(view.protocolDocument.value, 'b Gateway b ')
  assert.equal(view.loading.value, false)
  const retry = view.retry()
  support[2].resolve({ status: 200, result: true })
  await retry
  assert.deepEqual(credentials, ['b'])
  assert.equal(view.protocolDocument.value, 'b Gateway b token-b')
  assert.equal(view.error.value, '')
  assert.equal(view.auxiliaryError.value, '')
})

test('cached access pages release pending reads and reload current credentials on activation', async t => {
  const credentials = [], e = environment(t, {
    existsDevicePrincipalSupport: async () => ({ status: 200, result: true }),
    queryDeviceAccessDetail: async id => detail(id),
    getDevicePrincipal(id) { const pending = deferred(); credentials.push({ id, ...pending }); return pending.promise },
  })
  const view = e.scope.run(() => e.modules.load(base + 'DeviceAccess/useInstanceAccessGuide.ts').useInstanceAccessGuide())
  e.activate()
  await settle()
  assert.equal(credentials.length, 1)
  e.deactivate()
  credentials[0].resolve(principal('old-token'))
  await settle()
  assert.equal(view.protocolDocument.value, '')
  assert.equal(view.loading.value, false)
  e.store.current = device('b')
  await settle()
  assert.equal(credentials.length, 1)
  e.activate()
  await settle()
  assert.equal(credentials[1].id, 'b')
  e.scope.stop()
  credentials[1].resolve(principal('disposed'))
  await settle()
  assert.equal(view.protocolDocument.value, '')
})

test('script tips, tests and saves are isolated by device and duplicate or canceled work cannot update UI', async t => {
  const tips = [], tests = [], saves = [], e = environment(t, {
    queryCodeTips(productId, id) { const pending = deferred(); tips.push({ id, ...pending }); return pending.promise },
    getProtocal: async id => ({ status: 200, result: { routes: [{ topic: id }] } }),
    testCode(body) { const pending = deferred(); tests.push({ body, ...pending }); return pending.promise },
    saveDeviceCode(productId, id, body) { const pending = deferred(); saves.push({ productId, id, body, ...pending }); return pending.promise },
  })
  const props = vue.reactive({ codec: { deviceId: 'a', configuration: { script: 'script-a' } } })
  const view = e.scope.run(() => e.modules.load(base + 'Parsing/useDeviceScriptCodec.ts').useDeviceScriptCodec(props, event => e.events.push(event)))
  view.topic.value = 'topic-a'; view.simulation.value = 'payload-a'
  const firstTest = view.debug()
  await view.debug()
  assert.equal(tests.length, 1)
  const firstSave = view.saveCodec()
  await view.saveCodec()
  assert.equal(saves.length, 1)
  assert.deepEqual([saves[0].productId, saves[0].id], ['product-a', 'a'])
  e.store.current = device('b')
  props.codec = { deviceId: 'b', configuration: { script: 'script-b' } }
  tips[0].resolve({ success: true, result: 'old types' })
  tests[0].resolve({ status: 200, result: { success: true, outputs: ['old test'] } })
  saves[0].resolve({ status: 200 })
  await Promise.all([firstTest, firstSave]); await settle()
  assert.equal(view.typescriptTip.typescript, '')
  assert.equal(view.resultDisplay.value, undefined)
  assert.deepEqual(e.events, [])
  tips[1].resolve({ success: true, result: 'current types' })
  await settle()
  assert.equal(view.typescriptTip.typescript, 'current types')
  view.topic.value = 'topic-b'; view.simulation.value = 'payload-b'
  const canceled = view.debug()
  view.cancelTest()
  tests[1].resolve({ status: 200, result: { success: true, outputs: ['canceled'] } })
  await canceled
  assert.equal(view.loading.value, false)
  assert.equal(view.resultDisplay.value, undefined)
  const saving = view.saveCodec()
  saves[1].reject(new Error('save failed'))
  await saving
  assert.equal(view.savingConfig.value, false)
  assert.equal(view.editorValue.value, 'script-b')
  assert.equal(view.error.value, 'save failed')
})

test('restoring a device script blocks stale saves until the inherited script is explicitly edited', async t => {
  const deletion = deferred(), inherited = deferred(), saves = []
  let deleted = false
  const e = environment(t, {
    queryCodeTips: async () => ({ status: 200 }), getProtocal: async () => ({ status: 200 }),
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'jsr223' }] }),
    deviceCode: async () => deleted ? inherited.promise : { status: 200, result: { provider: 'jsr223', deviceId: 'a', configuration: { script: 'device' } } },
    delDeviceCode: async () => { await deletion.promise; deleted = true; return { status: 200 } },
    saveDeviceCode: async (...args) => { saves.push(args); return { status: 200 } },
  })
  const page = e.scope.run(() => e.modules.load(base + 'Parsing/useDeviceParsingPage.ts').useDeviceParsingPage())
  await settle()
  const props = { get codec() { return page.codecState.value } }
  const s = e.scope.run(() => e.modules.load(base + 'Parsing/useDeviceScriptCodec.ts').useDeviceScriptCodec(props,
    event => event === 'restored' ? page.retry() : page.getDeviceCode()))
  assert.equal(s.readOnly.value, false)
  const restoring = s.rest()
  e.store.current = { ...e.store.current, name: 'same device' }
  await settle()
  assert.equal(s.savingConfig.value, true)
  await s.saveCodec()
  deletion.resolve()
  await restoring
  await s.saveCodec()
  assert.equal(saves.length, 0)
  assert.equal(page.ruleType.value, undefined)
  inherited.resolve({ status: 200, result: { provider: 'jsr223', configuration: { script: 'product' } } })
  await settle()
  assert.equal(s.editorValue.value, 'product')
  await s.saveCodec()
  assert.equal(saves.length, 0)
  s.readOnly.value = false
  s.editorValue.value = 'override'
  await s.saveCodec()
  assert.deepEqual(saves.map(([product, device, body]) => [product, device, body.configuration.script]), [['product-a', 'a', 'override']])
})

test('upstream codec loading rejects the old product response and retries the current failure', async t => {
  const codes = [], e = environment(t, {
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'jsr223' }, { id: 'modbus' }] }),
    deviceCode(productId, id) { const pending = deferred(); codes.push({ productId, id, ...pending }); return pending.promise },
  })
  const view = e.scope.run(() => e.modules.load(base + 'Parsing/useDeviceParsingPage.ts').useDeviceParsingPage())
  e.activate()
  await settle()
  assert.equal(codes.length, 1)
  e.store.current = device('b')
  await settle()
  codes[0].resolve({ status: 200, result: { deviceId: 'a', provider: 'modbus', configuration: { script: 'old' } } })
  await settle()
  assert.equal(view.codecState.value, null)
  assert.equal(view.parsingInitializing.value, true)
  codes[1].reject(new Error('codec unavailable'))
  await settle()
  assert.equal(view.error.value, 'codec unavailable')
  assert.equal(view.parsingInitializing.value, false)
  const retry = view.retry()
  await settle()
  codes[2].resolve({ status: 200, result: { deviceId: 'b', provider: 'jsr223', configuration: { script: 'current' } } })
  await retry
  assert.equal(view.codecState.value.configuration.script, 'current')
  assert.equal(view.ruleType.value, 'javascript')
  assert.equal(view.error.value, '')
  e.deactivate()
  e.store.current = device('c')
  await settle()
  assert.equal(codes.length, 3)
  e.activate()
  await settle()
  assert.equal(codes[3].id, 'c')
  e.scope.stop()
  codes[3].resolve({ status: 200, result: { deviceId: 'c', configuration: { script: 'disposed' } } })
  await settle()
  assert.equal(view.codecState.value, null)
})

test('unavailable device codecs keep their saved provider and reject implicit saves until explicitly switched', async t => {
  let provider = 'modbus', saves = 0
  const e = environment(t, {
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'jsr223' }] }),
    deviceCode: async () => ({ status: 200, result: { provider, configuration: { saved: 42 } } }),
  })
  const s = e.scope.run(() => e.modules.load(base + 'Parsing/useDeviceParsingPage.ts').useDeviceParsingPage())
  await settle()
  for (const id of ['modbus', 'custom']) {
    if (id !== provider) {
      provider = id
      await s.onTopReload()
    }
    assert.equal(s.ruleType.value, undefined)
    assert.deepEqual(s.codecState.value, { provider, configuration: { saved: 42 } })
    s.onRuleTypeMenuClick({ key: 'modbus' })
    assert.equal(s.ruleType.value, undefined)
    s.scriptCodecRef.value = { saveCodec() { saves++ } }
    s.onScriptSave()
    assert.equal(saves, 0)
  }
  s.onRuleTypeMenuClick({ key: 'javascript' })
  assert.equal(s.ruleType.value, 'javascript')
  assert.equal(saves, 0)
})

test('a failed capability lookup can retry and an empty list never creates an editor', async t => {
  let offline = true
  const e = environment(t, {
    getTransparentCodecSupports: async () => offline ? { status: 503 } : { status: 200, result: [] },
    deviceCode: async () => ({ status: 200, result: null }),
  })
  const s = e.scope.run(() => e.modules.load(base + 'Parsing/useDeviceParsingPage.ts').useDeviceParsingPage())
  await settle()
  assert.ok(s.error.value)
  offline = false
  await s.retry()
  assert.equal(s.error.value, '')
  assert.equal(s.ruleType.value, undefined)
  assert.deepEqual(s.parsingCodecMenuItems.value, [])
})

test('optional support and provider failures retain the main document without querying credentials', async t => {
  let credentialCalls = 0
  const e = environment(t, {
    existsDevicePrincipalSupport: async () => ({ status: 403, result: false, message: 'not permitted' }),
    queryDeviceAccessDetail: async id => detail(id),
    getDevicePrincipal: async () => { credentialCalls++; return principal('forbidden') },
    queryDeviceAccessProviders: async () => { throw new Error('provider list unavailable') },
  })
  const view = e.scope.run(() => e.modules.load(base + 'DeviceAccess/useInstanceAccessGuide.ts').useInstanceAccessGuide())
  await settle()
  assert.equal(credentialCalls, 0)
  assert.equal(view.error.value, '')
  assert.equal(view.access.value.id, 'access-a')
  assert.equal(view.protocolDocument.value, 'a Gateway a ')
  assert.match(view.auxiliaryError.value, /not permitted.*provider list unavailable/)
})

test('main access failure has an independent retry and unsupported principal support stays optional', async t => {
  let accessCalls = 0, credentialCalls = 0
  const e = environment(t, {
    existsDevicePrincipalSupport: async () => ({ status: 200, result: false }),
    queryDeviceAccessDetail: async id => { accessCalls++; if (accessCalls === 1) throw new Error('main unavailable'); return detail(id) },
    getDevicePrincipal: async () => { credentialCalls++; return principal('unsupported') },
  })
  const view = e.scope.run(() => e.modules.load(base + 'DeviceAccess/useInstanceAccessGuide.ts').useInstanceAccessGuide())
  await settle()
  assert.equal(view.error.value, 'main unavailable')
  assert.equal(view.loading.value, false)
  await view.retry()
  assert.equal(view.error.value, '')
  assert.equal(view.auxiliaryError.value, '')
  assert.equal(view.access.value.id, 'access-a')
  assert.equal(credentialCalls, 0)
})
