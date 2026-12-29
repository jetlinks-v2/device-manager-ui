import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

const root = new URL('../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')
const mappingFile = 'views/device/Instance/Detail/components/DeviceIdMapping.vue'
const modalFile = 'views/device/Instance/Detail/Info/components/InklingModal/index.vue'
const headerFile = 'views/device/list/components/device-detail/IotDeviceDetailHeader.vue'
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const ok = result => ({ success: true, result })
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const target = id => ({ id, accessId: 'access-' + id, accessProvider: 'plugin_gateway' })

function load(file, dependencies) {
  const module = { exports: {} }
  const code = transformSync(read(file), { loader: 'ts', format: 'cjs', target: 'es2022' }).code
  new Function('require', 'exports', 'module', code)(name => {
    assert.ok(name in dependencies, `Missing dependency ${name}`)
    return dependencies[name]
  }, module.exports, module)
  return module.exports
}

function fixture(t, options = {}) {
  const calls = [], saved = []
  const props = vue.reactive({ device: target('new'), canUpdate: true, ...options.props })
  const store = vue.reactive({ current: target('legacy'), setCurrent(device) { this.current = device } })
  const service = load('services/inklingDevice.ts', {
    '../api/instance': { queryDeviceAccessDetail: options.access ?? (async id => { calls.push(['access', id]); return ok({ channelId: 'plugin' }) }) },
    '../utils/inklingDevice': load('utils/inklingDevice.ts', {}),
    '../api/link/accessConfig': {},
    '../api/link/plugin': { getPluginData: options.mapping ?? (async (...args) => { calls.push(['mapping', ...args]); return ok({ externalId: 'external' }) }) },
  })
  const { useDeviceIdMapping } = load('views/device/Instance/Detail/components/useDeviceIdMapping.ts', {
    vue: { ...vue, onActivated() {}, onDeactivated() {} },
    '../../../../../store/instance': { useInstanceStore: () => store },
    '../../../../../api/instance': { detail: async id => {
      calls.push(['refresh', id])
      if (options.detail) return options.detail(id)
      return { status: 200, result: { ...target(id), refreshed: true } }
    } },
    '../../../../../services/inklingDevice': service,
  })
  const scope = vue.effectScope()
  const state = scope.run(() => useDeviceIdMapping(props, id => saved.push(id)))
  t.after(() => scope.stop())
  return { state, props, store, calls, saved, scope }
}

function modal(t, options = {}) {
  const calls = [], submitted = [], messages = []
  const props = vue.reactive({ internalId: 'device-A', accessId: 'gateway-A', id: 'external-A', ...options.props })
  const { useDeviceIdMappingModal } = load('views/device/Instance/Detail/Info/components/InklingModal/useDeviceIdMappingModal.ts', {
    vue: { ...vue, onActivated() {}, onDeactivated() {} }, 'vue-router': { useRoute: () => ({ params: options.params ?? { id: 'unrelated-route-id' } }) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web/utils': { onlyMessage: (...args) => messages.push(args) },
    '../../../../../../../api/link/plugin': { savePluginData: async (...args) => { calls.push(args); return options.save ? options.save(...args) : ok({}) } },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => useDeviceIdMappingModal(props, id => submitted.push(id), () => {}))
  t.after(() => scope.stop())
  return { state, props, calls, submitted, messages, scope }
}

test('new plugin detail queries the displayed device, opens its mapping and refreshes through its host', async t => {
  const { state, calls, saved } = fixture(t)
  await flush()
  assert.equal(state.inklingDeviceId.value, 'external')
  assert.deepEqual(calls, [['access', 'new'], ['mapping', 'device', 'access-new', 'new']])
  await state.openInklingModal()
  assert.equal(state.inkingVisible.value, true)
  await state.saveInkling()
  assert.equal(state.inkingVisible.value, false)
  assert.deepEqual(saved, ['new'])
  assert.equal(calls.some(call => call[0] === 'refresh'), false)
})

test('old plugin detail still uses and refreshes the instance context', async t => {
  const { state, calls, saved, store } = fixture(t, { props: { device: undefined } })
  await flush()
  await state.saveInkling()
  assert.ok(calls.some(call => call[0] === 'refresh' && call[1] === 'legacy'))
  assert.equal(store.current.refreshed, true)
  assert.deepEqual(saved, ['legacy'])
})

test('an explicit legacy detail failure cannot overwrite the Store or suppress saved and mapping recheck', async t => {
  const { state, calls, saved, store } = fixture(t, {
    props: { device: undefined },
    detail: id => ({ status: 200, success: false, result: { ...target(id), name: 'rejected' } }),
  })
  await flush()
  const original = store.current
  await state.openInklingModal()
  await state.saveInkling()
  assert.equal(store.current, original)
  assert.deepEqual(saved, ['legacy'])
  assert.equal(calls.filter(([kind]) => kind === 'mapping').length, 3)
})

test('reopening the same device keeps the prior saved notification and the new editor intact', async t => {
  const pending = deferred()
  const { state, calls, saved, store } = fixture(t, { props: { device: undefined }, detail: () => pending.promise })
  await flush()
  await state.openInklingModal()
  const saving = state.saveInkling()
  await state.openInklingModal()
  assert.equal(state.inkingVisible.value, true)
  pending.resolve(ok({ ...target('legacy'), refreshed: true }))
  await saving
  assert.deepEqual(saved, ['legacy'])
  assert.equal(store.current.refreshed, true)
  assert.equal(state.inkingVisible.value, true)
  assert.equal(state.inklingDeviceId.value, 'external')
  assert.equal(calls.filter(([kind]) => kind === 'mapping').length, 3)
})

test('non-plugin devices do not query mappings and readonly viewers cannot open editing', async t => {
  const plain = fixture(t, { props: { device: { ...target('plain'), accessProvider: 'mqtt-server-gateway' } } })
  await plain.state.openInklingModal()
  assert.equal(plain.state.isPluginGateway.value, false)
  assert.deepEqual(plain.calls, [])
  const readonly = fixture(t, { props: { canUpdate: false } })
  await flush()
  await readonly.state.openInklingModal()
  assert.equal(readonly.state.inkingVisible.value, false)
})

test('late responses cannot replace another device mapping or reopen the previous dialog', async t => {
  const pending = deferred()
  const { state, props } = fixture(t, { mapping: async (_, __, id) => id === 'new' ? pending.promise : ok({ externalId: 'external-B' }) })
  props.device = target('B')
  await flush()
  assert.equal(state.inklingDeviceId.value, 'external-B')
  await state.openInklingModal()
  assert.equal(state.inkingVisible.value, true)
  pending.resolve(ok({ externalId: 'stale-A' }))
  await flush()
  assert.equal(state.inklingDeviceId.value, 'external-B')
  props.device = target('C')
  await flush()
  assert.equal(state.inkingVisible.value, false)
})

test('failed mapping load releases loading and retries before opening', async t => {
  let fail = true
  const { state } = fixture(t, { access: async () => { if (fail) throw new Error('Offline'); return ok({ channelId: 'plugin' }) } })
  await flush()
  assert.equal(state.loading.value, false)
  assert.equal(state.loadFailed.value, true)
  await state.openInklingModal()
  assert.equal(state.inkingVisible.value, false)
  fail = false
  await state.openInklingModal()
  assert.equal(state.inkingVisible.value, true)
  assert.equal(state.loadFailed.value, false)
})

test('mapping saves the explicit device and selected external ID once despite an unrelated route', async t => {
  const pending = deferred()
  const { state, calls, submitted } = modal(t, { save: () => pending.promise })
  state.checkKey.value = 'external-selected'
  const saving = state.handleOk()
  await state.handleOk()
  assert.deepEqual(calls, [['device', 'gateway-A', 'device-A', 'external-selected']])
  pending.resolve(ok({}))
  await saving
  assert.deepEqual(submitted, ['external-selected'])
  assert.equal(state.loading.value, false)
})

test('mapping modal preserves old id and new deviceId route fallbacks', async t => {
  for (const params of [{ id: 'old-device' }, { deviceId: 'new-device' }]) {
    const { state, calls } = modal(t, { props: { internalId: undefined }, params })
    await state.handleOk()
    assert.equal(calls[0][2], params.id ?? params.deviceId)
  }
})

test('failed writes and empty selections do not submit, and a stale completion does not refresh another device', async t => {
  const failure = modal(t, { save: async () => { throw new Error('Offline') } })
  await failure.state.handleOk()
  assert.equal(failure.state.loading.value, false)
  assert.deepEqual(failure.submitted, [])
  failure.state.checkKey.value = ''
  await failure.state.handleOk()
  assert.equal(failure.calls.length, 1)
  assert.equal(failure.messages.length, 1)
  const pending = deferred()
  const stale = modal(t, { save: () => pending.promise })
  const saving = stale.state.handleOk()
  stale.props.internalId = 'device-B'
  pending.resolve(ok({}))
  await saving
  assert.deepEqual(stale.submitted, [])
})

const require = createRequire(import.meta.url)
const pass = { setup: (_, { slots }) => () => vue.h('span', slots.default?.()) }
async function render(file, state, components = {}) {
  const template = parse(read(file)).descriptor.template.content
  const compiled = compileTemplate({ source: template, filename: file, id: file })
  assert.deepEqual(compiled.errors, [])
  const code = transformSync(compiled.code, { format: 'cjs' }).code
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(require, module, module.exports)
  const resolved = Object.fromEntries([...compiled.code.matchAll(/resolveComponent\("([^"]+)"\)/g)].map(([, name]) => [name,
    components[name] ?? (name === 'a-button' ? { setup: (_, { slots }) => () => vue.h('button', slots.default?.()) } : pass),
  ]))
  const app = vue.createSSRApp({ components: resolved, setup: () => state, render: module.exports.render })
  app.config.globalProperties.$t = key => key
  app.config.warnHandler = () => {}
  return renderToString(app)
}

test('mapping entry hides for ordinary devices and readonly users retain status without an edit button', async () => {
  for (const [isPluginGateway, canUpdate, expected] of [[false, true, false], [true, false, false], [true, true, true]]) {
    const html = await render(mappingFile, { isPluginGateway, canUpdate, loading: false, inkingVisible: false, mappingLabel: 'Mapped' })
    assert.equal(html.includes('<button'), expected)
    assert.equal(html.includes('Mapped'), isPluginGateway)
  }
})

test('current device header places the mapping icon beside ID and keeps it out of the action menu', async () => {
  const html = await render(headerFile, { device: { ...target('new'), name: 'New' }, deviceNameText: 'New', deviceTypeText: 'Device',
    deviceSnText: 'new', deviceStatus: undefined, thingModelTags: [], canDeviceAction: () => true,
    canOpenProductDetail: false, parentDeviceId: '', isDeviceDisabled: false, actionBusyId: '',
  }, {
    DetailHeader: { setup: (_, { slots }) => () => vue.h('header', [slots.identifier?.(), slots.meta?.({ expanded: false }), slots.actions?.()]) },
    DetailIdentifier: { props: ['value'], setup: (props,{slots}) => () => vue.h('span', [vue.h('button', { 'data-copy-id': props.value }, 'Copy ID'), slots.after?.()]) },
    DeviceDetailActions: { setup: (_, { slots }) => () => slots.more?.() },
    DeviceIdMapping: { props: { device:Object, canUpdate:Boolean, iconOnly:Boolean }, setup: props => () => vue.h('button', { 'data-mapping-device': props.device.id, 'data-can-update': String(props.canUpdate), 'data-icon-only': String(props.iconOnly) }, 'Map ID') },
  })
  assert.match(html, /data-mapping-device="new"/)
  assert.ok(html.indexOf('data-copy-id') < html.indexOf('data-mapping-device'))
  assert.match(html, /data-icon-only="true"/)
  // 保存后重读当前设备由 deviceDetailHost 在生产宿主上触发 saved 事件验证。
})

test('changed mapping components compile using their real imported prop types', () => {
  for (const file of [mappingFile, modalFile, headerFile]) {
    const filename = fileURLToPath(new URL(file, root))
    const descriptor = parse(read(file), { filename }).descriptor
    assert.ok(compileScript(descriptor, { id: file }).content)
    assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename, id: file }).errors, [])
  }
})

test('mapping dialog keeps both string IDs visible and disables confirmation until a device is selected', async () => {
  const Modal = { props: ['okButtonProps'], setup: (props, { slots }) => () => vue.h('section', [slots.default?.(), vue.h('button', { disabled: props.okButtonProps.disabled }, 'Confirm')]) }
  for (const selected of [undefined, 'external-device-123']) {
    const html = await render(modalFile, { internalId: '2096860670194954240', checkKey: selected, loading: false }, { 'a-modal': Modal })
    assert.match(html, /2096860670194954240/)
    assert.equal(html.includes('external-device-123'), !!selected)
    assert.equal(html.includes('disabled'), !selected)
  }
})


test('device adapter carries the real access ID and does not reuse a stale fallback gateway', () => {
  const { mapApiDevice } = load('views/device/list/services/adapters/iotDeviceApiAdapter.ts', {
    '@device-manager-ui/api/deviceDetail': { iotDeviceDetailRealApi: {} }, '@device-manager-ui/api/instance': {},
    '@jetlinks-web-core/locales': { global: { t: key => key } },
    '@device-manager-ui/api/deviceGroup': {},
    '@device-manager-ui/api/deviceListDefaultTerms': {},
    '@device-manager-ui/api/spaceArea': {},
    '../shared/serviceResult': {},
    './iotDeviceMockAdapter': { createIotDeviceMockAdapter: () => ({}) },
  })
  const current = mapApiDevice({ ...target('new') }, 'project')
  assert.equal(current.accessId, 'access-new')
  assert.equal(current.accessProvider, 'plugin_gateway')
  assert.equal(mapApiDevice({ id: 'new', accessProvider: 'plugin_gateway' }, 'project', current).accessId, undefined)
})

test('mapping context requires both success flags and a channel, but no external ID', async t => {
  for (const [access, mapping] of [
    [{ status: 200, result: { channelId: 'channel' } }, ok({})],
    [ok({ channelId: 'channel' }), { status: 200, result: { externalId: 'external' } }],
    [ok({}), ok({ externalId: 'external' })],
  ]) {
    const { state } = fixture(t, { access: async () => access, mapping: async () => mapping })
    await flush()
    await state.openInklingModal()
    assert.equal(state.loadFailed.value, true)
    assert.equal(state.inkingVisible.value, false)
    assert.equal(state.inklingDeviceId.value, undefined)
    assert.equal(state.channelId.value, undefined)
  }
  const access = deferred(), mapping = deferred(), calls = []
  const { state } = fixture(t, {
    access: () => { calls.push('access'); return access.promise },
    mapping: () => { calls.push('mapping'); return mapping.promise },
  })
  assert.deepEqual(calls, ['access', 'mapping'])
  access.resolve(ok({ channelId: 'channel' }))
  await flush()
  assert.equal(state.channelId.value, undefined)
  mapping.resolve(ok(undefined))
  await flush()
  await state.openInklingModal()
  assert.equal(state.inkingVisible.value, true)
  assert.equal(state.inklingDeviceId.value, undefined)
  assert.equal(state.channelId.value, 'channel')
})

test('modal cancellation, target round trips, new defaults and disposal invalidate writes on the same scope', async t => {
  for (const change of ['cancel', 'target', 'default', 'dispose']) {
    const old = deferred(), latest = deferred()
    let pending = old
    const { state, props, submitted, scope } = modal(t, { save: () => pending.promise })
    state.checkKey.value = 'prior'
    const first = state.handleOk()
    if (change === 'cancel') state.handleCancel()
    if (change === 'target') {
      props.accessId = 'gateway-B'
      props.accessId = 'gateway-A'
    }
    if (change === 'default') props.id = 'server'
    if (change === 'dispose') scope.stop()
    assert.equal(state.loading.value, false)
    assert.equal(state.checkKey.value, props.id)
    pending = latest
    const second = state.handleOk()
    old.resolve(ok({}))
    await first
    assert.deepEqual(submitted, [])
    assert.equal(state.loading.value, change !== 'dispose')
    latest.resolve(ok({}))
    await second
    assert.deepEqual(submitted, change === 'dispose' ? [] : [props.id])
  }
})
