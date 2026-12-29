import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const folder = 'views/device/Instance/Detail/Diagnose/Status/'
const pending = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const settle = async () => { for (let i = 0; i < 10; i++) await vue.nextTick() }

// 使用生产 TypeScript、JSX 和 Vue scope，仅替换宿主、HTTP 与视觉组件边界。
function environment(t, api = {}) {
  const activation = [], deactivation = [], notifications = [], cache = new Map()
  const store = vue.reactive({ current: { id: 'device-a', productId: 'product', accessId: 'access', state: { value: 'offline' }, configuration: {} } })
  const PermissionButton = { name: 'PermissionButton' }
  const overrides = {
    vue: { ...vue, onActivated: fn => activation.push(fn), onDeactivated: fn => deactivation.push(fn) },
    'ant-design-vue': { Badge: 'badge', Button: 'button' },
    '@jetlinks-web-core/components/PermissionButton': { __esModule: true, default: PermissionButton },
    '@jetlinks-web-core/locales': { __esModule: true, default: { global: { t: (key, args) => args ? `${key} ${args.join(',')}` : key } } },
    '@jetlinks-web-core/utils/comm': { onlyMessage: (...args) => notifications.push(args) },
    '@jetlinks-web-core/store/menu': { useMenuStore: () => ({ jumpPage() {} }) },
    '../../../../../../store/instance': { useInstanceStore: () => store },
    '../../../../../../api/instance': api,
    '../../../../../../api/product': { _deploy: async () => ({ status: 200 }) },
    '../../../../../../assets': { diagnose: {} },
  }
  function load(relative) {
    let file = resolve(root, relative)
    if (!existsSync(file)) file += '.ts'
    if (cache.has(file)) return cache.get(file)
    const module = { exports: {} }
    cache.set(file, module.exports)
    const source = transformSync(readFileSync(file, 'utf8'), { loader: file.endsWith('.tsx') ? 'tsx' : 'ts', format: 'cjs', jsx: 'automatic', jsxImportSource: 'vue' }).code
    new Function('require', 'module', 'exports', source)(id => {
      if (Object.hasOwn(overrides, id)) return overrides[id]
      if (id.endsWith('.less')) return { __esModule: true, default: {} }
      if (id.startsWith('.')) {
        let target = resolve(dirname(file), id)
        if (!existsSync(target) && existsSync(target + '.tsx')) target += '.tsx'
        return load(target)
      }
      return require(id)
    }, module, module.exports)
    cache.set(file, module.exports)
    return module.exports
  }
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const presentations = load(folder + 'diagnosticPresentations.ts').diagnosticPresentations
  function state() { return scope.run(() => load(folder + 'useDiagnosticState.ts').useDiagnosticState(vue.reactive({ providerType: 'network' }), () => {}, presentations)) }
  return { scope, store, load, state, presentations, PermissionButton, notifications, activate: () => activation.forEach(fn => fn()), deactivate: () => deactivation.forEach(fn => fn()) }
}
function nodes(value, result = []) {
  if (Array.isArray(value)) { value.forEach(item => nodes(item, result)); return result }
  if (!vue.isVNode(value)) return result
  result.push(value)
  if (Array.isArray(value.children)) nodes(value.children, result)
  else if (value.children && typeof value.children.default === 'function') nodes(value.children.default(), result)
  if (vue.isVNode(value.props?.text)) nodes(value.props.text, result)
  return result
}

test('diagnostic waiting is canceled on deactivation and disposal and can resume in a fresh session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const e = environment(t), state = e.state(), initial = state.session()
  const waiting = state.wait(500)
  e.deactivate()
  assert.equal(await waiting, false)
  assert.equal(state.isCurrent(initial), false)
  assert.equal(await state.wait(1), false)
  e.activate()
  const resumed = state.wait(500)
  t.mock.timers.tick(500)
  assert.equal(await resumed, true)
  const disposed = state.wait(500)
  e.scope.stop()
  assert.equal(await disposed, false)
  assert.equal(state.isCurrent(state.session()), false)
})

test('a failed production diagnostic terminates loading and marks unfinished checks as errors', async t => {
  const e = environment(t, { queryDeviceAccessDetail: async () => { throw new Error('network unavailable') } }), events = []
  const view = e.scope.run(() => e.load(folder + 'useDiagnosticWorkspace.ts').useDiagnosticWorkspace(vue.reactive({ providerType: 'network' }), (...event) => events.push(event), e.presentations))
  await settle()
  assert.equal(view.status.value, 'finish')
  assert.equal(view.error.value, 'network unavailable')
  assert.equal(view.list.value.some(item => item.status === 'loading'), false)
  assert.equal(events.filter(event => event[0] === 'stateChange').at(-1)[1], 'error')
  assert.deepEqual(e.notifications.at(-1), ['network unavailable', 'error'])
})

test('network diagnostics reject old replies and their real JSX action activates the captured channel', async t => {
  const requests = [], started = []
  const e = environment(t, { queryDeviceAccessDetail() { const request = pending(); requests.push(request); return request.promise }, startNetwork: async id => { started.push(id); return { success: true } } })
  const state = e.state()
  state.wait = async () => true
  state.list.value = [{ key: 'network', name: 'Network', status: 'loading' }]
  const run = e.scope.run(() => e.load(folder + 'useDiagnoseNetwork.ts').useDiagnoseNetwork(state))
  const old = run()
  state.cancel()
  requests[0].resolve({ status: 200, result: { id: 'old', channelId: 'old-channel', channelInfo: { addresses: [{ health: 1 }] } } })
  await old
  assert.deepEqual(state.gateway.value, {})
  assert.equal(state.list.value[0].status, 'loading')
  const current = run()
  requests[1].resolve({ status: 200, result: { id: 'current', channelId: 'current-channel', channelInfo: { addresses: [{ health: -1 }] } } })
  await current
  const all = nodes(state.list.value[0].info)
  const action = all.find(node => node.type === e.PermissionButton)
  assert.equal(typeof action.props.popConfirm.onConfirm, 'function')
  assert.equal(all.some(node => String(node.children).includes('i18n.global.t(')), false)
  await action.props.popConfirm.onConfirm()
  assert.deepEqual(started, ['current-channel'])
  assert.equal(state.list.value[0].status, 'success')
})

test('OneNet configuration JSX keeps inspection and confirmation callbacks connected', async t => {
  const e = environment(t, { queryDeviceConfig: async () => ({ status: 200, result: [{ id: 'credentials', name: 'Credentials' }] }) })
  e.store.current.accessProvider = 'OneNet'
  e.store.current.configuration = { onenet_imei: 'imei' }
  const state = e.state()
  state.wait = async () => true
  const run = e.scope.run(() => e.load(folder + 'useDiagnoseOnenet.ts').useDiagnoseOnenet(state))
  await run()
  const all = nodes(state.list.value[0].info)
  const inspect = all.find(node => node.type === 'button')
  inspect.props.onClick()
  assert.equal(state.artificialVisible.value, true)
  assert.equal(state.artificialData.value.data.id, 'credentials')
  const confirm = all.find(node => node.type === e.PermissionButton)
  assert.equal(typeof confirm.props.popConfirm.onConfirm, 'function')
  confirm.props.popConfirm.onConfirm()
  assert.equal(state.list.value[0].status, 'success')
})

test('network advice JSX reads independent gateway and device values and exposes its configuration action', t => {
  const e = environment(t), actions = []
  const gateway = vue.ref({ channelInfo: { addresses: [{ address: 'a:1', health: 1 }, { address: 'b:2', health: -1 }] } })
  const addresses = nodes(e.presentations.renderNetworkAddresses({ gateway }))
  assert.ok(addresses.some(node => node.children?.includes?.('a:1')))
  const advice = nodes(e.presentations.renderConfiguredProtocolRoutes({ device: vue.ref({ accessProvider: 'MQTT' }), openAccessConfiguration: () => actions.push('open') }))
  advice.find(node => node.type === 'button').props.onClick()
  assert.deepEqual(actions, ['open'])
})
