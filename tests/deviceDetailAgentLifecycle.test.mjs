import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { detailComponents } from './helpers/detailComponents.mjs'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import * as vue from 'vue'
import { createPinia } from 'pinia'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const readRelative = path => readFile(new URL(path, import.meta.url), 'utf8')

test('both device detail entries enable object reads and retain deployment delivery groups', async () => {
  const parameters = await readRelative('../views/device/list/agent/deviceDetailAgent.parameters.ts')
  const unified = await readRelative('../views/device/list/agent/useDeviceDetailAgent.ts')
  const instance = await readRelative('../views/device/Instance/Detail/useDeviceInstanceDetail.ts')
  assert.match(parameters, /'builtinToolGroup\.media\.enabled': false/)
  assert.match(parameters, /'builtinToolGroup\.objects\.enabled': true/)
  assert.match(parameters, /'builtinToolGroup\.validate\.enabled': false/)
  assert.doesNotMatch(parameters, /builtinToolGroups:/)
  assert.doesNotMatch(parameters, /builtinToolGroup\.(?:document|fs|chart|dataset|memory|script)\.enabled/)
  assert.match(unified, /const parameters = \{\s*\.\.\.DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS/)
  assert.match(instance, /const buildDeviceDetailAgentParameters = [\s\S]*?return \{\s*\.\.\.DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS/)
})

// 模型声明、采样和完整文件由 deviceMetadataAgent.test.mjs 经真实客户端运行时验证。

test('closing the child mapping save dialog rejects route navigation without discarding edits', async t => {
  const guards = []
  let dialog, saves = 0
  const modules = runtimeModules({
    vue: { ...vue, onMounted() {}, onActivated() {}, onDeactivated() {} },
    'vue-router': { onBeforeRouteUpdate: guard => guards.push(guard), onBeforeRouteLeave: guard => guards.push(guard) },
    '@jetlinks-web/utils': { getToken: () => 'test-token', EventEmitter: { subscribe() {}, unSubscribe() {} } },
    'ant-design-vue': { Modal: { confirm: options => { dialog = options; return { destroy() {} } } } },
  })
  const scope = vue.effectScope()
  scope.run(() => modules.load('views/device/Instance/Detail/Child/useChildMappingLeave.ts').useChildMappingLeave({
    $t: key => key, editStatus: vue.ref(true), isToDetail: vue.ref(false),
  }, next => { saves++; next() }))
  t.after(() => scope.stop())
  assert.equal(guards.length, 2)
  for (const guard of guards) {
    const savesBefore = saves, result = []
    guard({}, {}, decision => result.push(decision))
    dialog.onCancel({ triggerCancel: true })
    assert.deepEqual(result, [false])
    assert.equal(saves, savesBefore)
    guard({}, {}, decision => result.push(decision))
    dialog.onCancel({ triggerCancel: false })
    assert.deepEqual(result, [false, undefined])
    guard({}, {}, decision => result.push(decision))
    dialog.onOk()
    assert.deepEqual(result, [false, undefined, undefined])
  }
  assert.equal(saves, 2)
})

// 生命周期测试挂载公开宿主和真实 Hook。记录 Store 与运行时边界，工具执行、导航校验由 Agent 加载器另测。
function mountAssistant(t, props, options = {}) {
  const prepares = [], releases = [], queries = [], services = [], navigations = [], runtimes = []
  const route = vue.reactive({ params: { gatewayId: 'route-only' }, query: { keep: 1 } })
  const store = {
    parameters: {}, pendingClientId: '', activeClientId: '',
    prepareAgentConversation(client, parameters) {
      this.parameters = parameters
      this.pendingClientId = client
      prepares.push([client, parameters.deviceId])
    },
    releaseAgentConversation(client) {
      releases.push(client)
      this.parameters = {}
      this.pendingClientId = this.activeClientId = ''
    },
    async queryAgent(client, parameters) {
      queries.push(parameters)
      this.parameters = parameters
      this.activeClientId = client
      if (queries.length === 1) await options.pending
    },
  }
  const dependencies = {
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace(value) {
      navigations.push(value)
      route.query = value.query
    } }) },
    '@jetlinks-web-core/store/ai': { useAIStore: () => store },
    '../hooks/useIotDeviceRouting': { resolveIotProjectId: () => 'P' },
    '../services/adapters/iotDeviceApiAdapter': { mapApiDevice: device => device },
    '../services/iotDevice.service': {},
    './deviceDetailAgent.service': { createDeviceDetailAgentService(device, config) {
      const service = { device, ...config, disposed: false, dispose() { this.disposed = true } }
      services.push(service)
      return service
    } },
    './deviceDetailAgent.tools': { createDeviceDetailAgentTools: (_service, config) => config.tabs },
    './deviceDetailAgent.workflows': { createDeviceDetailAgentWorkflows: () => [] },
    '@jetlinks-web-core/layout/components/AiChat/clientTools': {
      createAiClientToolRuntime(tabs) {
        const runtime = {
          clientTools: tabs, disposed: false, stopped: false,
          subscribeClientTools(callback) { this.changed = callback; return () => { this.stopped = true } },
          dispose() { this.disposed = true },
        }
        runtimes.push(runtime)
        return runtime
      },
    },
  }
  const host = 'views/device/list/agent/DeviceDetailAgentHost.vue'
  // 仅替换网关网络、授权与注册表边界，真实页面决定助手归属、设备来源及可见页签。
  if (options.gateway) Object.assign(dependencies, {
    '@jetlinks-web-core/store': {
      useMenuStore: () => ({}), useAuthStore: () => ({ hasPermission: () => false }), useSystemStore: () => ({}),
    },
    'ant-design-vue': {}, '@jetlinks-web/utils': {}, 'vue-clipboard3': () => ({}),
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: {
      getResourceItem: (mod, group, name) => mod === 'device-manager-ui' && group === 'components'
        && name === 'DeviceDetailAgentHost' ? f.component(host) : undefined,
      hasResourceItem: () => false, onChange: () => () => {},
    } },
    './hooks/useGatewayDetailActions': { useGatewayDetailActions: () => ({ permissions: {} }) },
    './hooks/useGatewayFirmwareUpgrade': { useGatewayFirmwareUpgrade: () => ({}) },
    './hooks/useGatewayRuntimeDashboard': { useGatewayRuntimeDashboard: () => ({}) },
    '../services/gatewayConsole.service': { gatewayConsoleService: {
      loadGateway: async id => ({ ok: true, data: { id, deviceId: 'device-' + id, runtimeDevice: { id: 'device-' + id } } }),
      loadGatewaySummary: async () => ({ ok: true, data: {} }),
    } },
    '../services/gatewayProjectRuntime.service': {}, '../services/gatewayProjectRuntimeRealtime.service': {},
    '../services/runtimeQueryClient': {},
    './useGatewayBackendSupport': { useGatewayBackendSupport: () => ({ remoteModes: [] }) },
    './useRuntimeScope': { useRuntimeScope: () => ({ active: vue.ref(false), key: vue.ref('limited') }) },
  })
  const f = detailComponents(t, dependencies)
  if (options.hook) {
    const { renderer, root } = createComponentRenderer()
    const { useDeviceDetailAgent } = f.load('views/device/list/agent/useDeviceDetailAgent.ts')
    const app = renderer.createApp({ setup() { useDeviceDetailAgent(options.hook); return () => vue.h('div') } })
    app.mount(root)
    t.after(() => app.unmount())
  } else {
    f.mount(options.gateway ? '../edge-master-ui/views/workbench/gateway/GatewayDetailPage.vue' : host, props, options.visible)
  }
  const link = href => {
    let prevented = false
    const result = queries.at(-1).markdownLinkHandler({ href, event: { preventDefault() { prevented = true } } })
    assert.equal(prevented, result)
    return result
  }
  return { prepares, releases, queries, services, navigations, runtimes, store, link, route, all: f.all }
}

test('公开助手默认使用统一详情页签，显式页签、默认项及链接跟随宿主更新', async t => {
  const props = vue.reactive({ deviceId: 'A', deviceDetail: { id: 'A', name: 'a' } })
  const f = mountAssistant(t, props)
  const defaults = ['overview', 'access', 'commands', 'data', 'alarm', 'logs']
  assert.deepEqual(f.prepares, [['deviceDetailChat', 'A']])
  assert.deepEqual(f.queries[0].clientTools, defaults)
  assert.equal(f.queries[0].subjectId, 'A')
  assert.equal(f.queries[0].subjectType, 'device')
  assert.equal(f.queries[0].bubbleIcon, 'HddOutlined')
  assert.equal(f.queries[0].bubbleIconBadge, 'MessageOutlined')
  assert.equal(f.queries[0].bubbleClassName, 'ai-float-btn-wrapper--device-agent')
  assert.equal(f.services[0].tabSurface.defaultTab, 'overview')
  assert.equal(f.link('#tab=overview'), true)
  assert.equal(f.link('#tab=runtime'), false)
  props.tabs = ['runtime', 'access', 'thing-model']
  await flush()
  assert.equal(f.services[0].disposed, true)
  assert.equal(f.services.at(-1).tabSurface.defaultTab, 'runtime')
  props.defaultTab = 'access'
  await flush()
  assert.deepEqual(f.queries.at(-1).clientTools, props.tabs)
  assert.equal(f.services.at(-1).tabSurface.defaultTab, 'access')
  assert.equal(f.link('tab://thing-model'), true)
  assert.equal(f.link('#tab=logs'), false)
  await f.services.at(-1).tabSurface.navigate('runtime')
  assert.deepEqual(f.navigations.map(n => n.query), ['overview', 'thing-model', 'runtime'].map(tab => ({ keep: 1, tab })))
  assert.deepEqual(f.releases, [])
})

test('宿主先准备再等匹配设备，刷新复用服务，异步旧响应和注册更新不污染新设备，空 ID 释放', async t => {
  const pending = Promise.withResolvers()
  const props = vue.reactive({ deviceId: 'A', deviceDetail: undefined })
  const f = mountAssistant(t, props, { pending: pending.promise })
  assert.deepEqual(f.prepares, [['deviceDetailChat', 'A']])
  assert.equal(f.queries.length, 0)
  props.deviceDetail = { id: 'A', name: 'a' }
  await flush()
  props.deviceDetail = { id: 'A', name: 'new' }
  await flush()
  assert.equal(f.services.length, 1)
  assert.equal(f.services[0].getDevice().name, 'new')
  props.deviceId = 'B'
  await flush()
  assert.equal(f.queries.length, 1)
  assert.equal(f.services[0].getDevice().id, 'A')
  props.deviceDetail = { id: 'B' }
  await flush()
  pending.resolve()
  await flush()
  f.runtimes[0].clientTools = ['obsolete']
  f.runtimes[0].changed()
  assert.equal(f.runtimes[0].stopped, true)
  assert.equal(f.runtimes[0].disposed, true)
  assert.equal(f.services[1].disposed, false)
  assert.equal(f.store.parameters.subjectId, 'B')
  assert.deepEqual(f.store.parameters.clientTools, f.runtimes[1].clientTools)
  assert.deepEqual(f.releases, [])
  props.deviceId = ''
  await flush()
  assert.deepEqual(f.releases, ['deviceDetailChat'])
  assert.equal(f.services[1].disposed, true)
  assert.equal(f.runtimes[1].disposed, true)
  assert.equal(f.queries.length, 2)
})

test('同设备由别的宿主接管后，旧订阅、空 ID 和卸载均不能改写或释放新助手', async t => {
  const props = vue.reactive({ deviceId: 'A', deviceDetail: { id: 'A' } })
  const f = mountAssistant(t, props)
  const other = { deviceId: 'A', markdownLinkHandler() {}, clientTools: ['new'] }
  f.store.parameters = other
  f.runtimes[0].changed()
  assert.equal(f.store.parameters, other)
  props.deviceId = ''
  await flush()
  assert.equal(f.store.parameters, other)
  assert.ok(f.runtimes[0].disposed)
  t.after(() => assert.deepEqual(f.releases, []))
})

test('缓存页停用期间不接管新会话，恢复按最新设备重建一次，迟到回调不再生效', async t => {
  const visible = vue.ref(true)
  const props = vue.reactive({ deviceId: 'A', deviceDetail: { id: 'A' } })
  const f = mountAssistant(t, props, { visible })
  assert.equal(f.queries.length, 1)
  visible.value = false
  await flush()
  const other = { deviceId: 'A', markdownLinkHandler() {}, clientTools: ['new'] }
  f.store.parameters = other
  f.runtimes[0].changed()
  props.deviceId = 'B'
  props.deviceDetail = { id: 'B' }
  await flush()
  assert.equal(f.store.parameters, other)
  assert.equal(f.prepares.length, 1)
  assert.equal(f.queries.length, 1)
  visible.value = true
  await flush()
  assert.deepEqual(f.queries.map(p => p.deviceId), ['A', 'B'])
  assert.ok(f.runtimes[0].disposed && f.runtimes[0].stopped && f.services[0].disposed)
  f.runtimes[0].changed()
  assert.equal(f.store.parameters.deviceId, 'B')
  assert.deepEqual(f.releases, [])
  t.after(() => assert.deepEqual(f.releases, ['deviceDetailChat']))
})

test('嵌入禁用时不接管或释放外层助手，独立宿主卸载只清理本次资源', t => {
  const embedded = mountAssistant(t, {}, { hook: { deviceId: 'A', enabled: () => false, device: { id: 'A' } } })
  assert.equal(embedded.prepares.length + embedded.queries.length, 0)
  const owner = mountAssistant(t, { deviceId: 'A', deviceDetail: { id: 'A' } })
  t.after(() => {
    assert.deepEqual(embedded.releases, [])
    assert.deepEqual(owner.releases, ['deviceDetailChat'])
    assert.ok(owner.runtimes[0].stopped && owner.runtimes[0].disposed && owner.services[0].disposed)
  })
})

// 唯一宿主、等待前注册及 embedded 禁用由 deviceDetailHost 的真实挂载验证，这里保留路由声明契约。
test('unified and legacy routes register the device detail agent', async () => {
  const routes = await readRelative('../index.ts')
  assert.match(routes, /const deviceListExtraRoutes = \[[\s\S]*?pageAgentClientId: 'deviceDetailChat'/)
  assert.match(routes, /'iot-user-device-list'[\s\S]*?\.\.\.deviceListExtraRoutes/)
  assert.match(routes, /'iot-user\/device\/list': deviceListExtraRoutes/)
  assert.match(routes, /'device\/Instance'[\s\S]*?pageAgentClientId: 'deviceDetailChat'/)
})

test('同客户端的空 prepare 保留在途查询，切主体后旧应答不能覆盖新会话', async t => {
  // Pinia 文件在宿主由自动导入提供 ref，测试复用相同的 Vue 实例。
  const ref = Object.getOwnPropertyDescriptor(globalThis, 'ref')
  globalThis.ref = vue.ref
  t.after(() => {
    if (ref) Object.defineProperty(globalThis, 'ref', ref)
    else delete globalThis.ref
  })
  const calls = []
  const modules = runtimeModules({
    '@jetlinks-web-core/api/comm': {
      existsAiAgentSupport: async () => true,
      queryAgentList: () => {
        const call = Promise.withResolvers()
        calls.push(call)
        return call.promise
      },
    },
  })
  const store = modules.load('../../jetlinks-web-core/src/store/ai.ts').useAIStore(createPinia())
  const id = 'deviceDetailChat'
  store.prepareAgentConversation(id, { deviceId: 'A' })
  const pending = store.queryAgent(id, { deviceId: 'A' })
  await flush()
  store.prepareAgentConversation(id)
  calls[0].resolve({ success: true, result: [{ id: 'first' }] })
  await pending
  assert.equal(store.parameters.deviceId, 'A')
  store.prepareAgentConversation(id, { deviceId: 'B' })
  const stale = store.queryAgent(id, { deviceId: 'B' })
  await flush()
  store.prepareAgentConversation(id, { deviceId: 'C' })
  calls[1].resolve({ success: true, result: [{ id: 'old' }] })
  await stale
  assert.equal(store.parameters.deviceId, 'C')
  store.$dispose()
})

test('网关在 runtime 挂载页面助手，切页保持会话，切设备只交接本页资源，离页释放', async t => {
  const f = mountAssistant(t, {}, { gateway: true })
  await flush()
  const panel = () => f.all('GatewayDetailTabs')[0].props
  assert.equal(panel()['active-key'], 'runtime')
  assert.deepEqual(panel().tabs.map(tab => tab.key), [
    'runtime', 'access', 'thing-model', 'data', 'alarm', 'documents', 'messages', 'firmwareTasks',
  ])
  assert.deepEqual(f.queries.map(p => p.deviceId), ['device-route-only'])
  assert.equal(f.link('#tab=access'), true)
  await flush()
  assert.equal(panel()['active-key'], 'access')
  f.route.query = { tab: 'thing-model' }
  await flush()
  assert.equal(panel()['active-key'], 'thing-model')
  assert.equal(f.queries.length, 1)
  assert.equal(f.runtimes[0].disposed, false)
  f.route.params.gatewayId = 'next'
  await flush()
  assert.deepEqual(f.queries.map(p => p.deviceId), ['device-route-only', 'device-next'])
  assert.ok(f.runtimes[0].disposed && f.services[0].disposed)
  assert.deepEqual(f.releases, [])
  t.after(() => assert.deepEqual(f.releases, ['deviceDetailChat']))
})

// 网关并未把可导航页签传给助手，下面保留跨仓接线断言，不能用统一详情默认项替代。
test('gateway detail extra route and page host own the agent for the page lifetime', async () => {
  const source = await readRelative('../views/device/list/agent/useDeviceDetailAgent.ts')
  const host = await readRelative('../views/device/list/agent/DeviceDetailAgentHost.vue')
  const register = await readRelative('../register.ts')
  const gatewayRoutes = await readRelative('../../edge-master-ui/index.ts')
  const gatewayPage = await readRelative('../../edge-master-ui/views/workbench/gateway/GatewayDetailPage.vue')

  assert.match(source, /deviceId\?: MaybeRefOrGetter<string \| undefined \| null>/)
  assert.match(source, /enabled\?: MaybeRefOrGetter<boolean>/)
  assert.match(source, /toValue\(options\.deviceId\)/)
  assert.match(source, /route\.params\.deviceId \?\? route\.params\.id \?\? route\.params\.gatewayId/)
  assert.match(source, /if \(!isEnabled\(\)\) \{[\s\S]*disposeLocal\(\)[\s\S]*return/)
  assert.match(source, /onBeforeUnmount\(\(\) => \{[\s\S]*if \(!isEnabled\(\)\) \{[\s\S]*disposeLocal\(\)/)

  assert.match(host, /useDeviceDetailAgent\(\{[\s\S]*deviceId: \(\) => props\.deviceId/)
  assert.match(register, /DeviceDetailAgentHost:/)
  assert.match(gatewayRoutes, /'iot-user-device-list': \{[\s\S]*code: 'GatewayDetail'[\s\S]*pageAgentClientId: 'deviceDetailChat'/)
  assert.match(host, /tabs: \(\) => props\.tabs/)
  assert.match(gatewayPage, /:tabs="detailTabsWithExtensions\.map\(tab => tab\.key\)"/)
  assert.doesNotMatch(source, /IOT_GATEWAY_DETAIL_AGENT_ROUTE_NAME|route\.name/)
  assert.match(gatewayPage, /moduleRegistry\.getResourceItem<Component>\(\s*'device-manager-ui',\s*'components',\s*'DeviceDetailAgentHost'/)
  assert.match(gatewayPage, /gateway\.value\?\.deviceId \|\| String\(listRoute\.params\.gatewayId/)
  assert.doesNotMatch(gatewayPage, /views\/device\/list\/agent/)
  assert.doesNotMatch(gatewayPage, /useDeviceDetailAgent/)
  assert.doesNotMatch(gatewayRoutes, /views\/device\/list\/agent/)
})

test('Instance detail keeps its own agent lifecycle and does not use the unified hook', async () => {
  const instance = await readRelative('../views/device/Instance/Detail/useDeviceInstanceDetail.ts')
  const instanceView = await readRelative('../views/device/Instance/Detail/index.vue')

  assert.match(instance, /const DEVICE_DETAIL_AGENT_CLIENT_ID = 'deviceDetailChat'/)
  assert.match(instance, /prepareAgentConversation\(DEVICE_DETAIL_AGENT_CLIENT_ID/)
  assert.match(instance, /releaseAgentConversation\(DEVICE_DETAIL_AGENT_CLIENT_ID/)
  assert.doesNotMatch(instance, /useDeviceDetailAgent/)
  assert.doesNotMatch(instanceView, /useDeviceDetailAgent/)
})
