import assert from 'node:assert/strict'
import test from 'node:test'
import { createPinia } from 'pinia'
import * as vue from 'vue'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const device = (id, name = id) => ({
  id, name, productId: 'product', metadata: '{"properties":[]}', state: { value: 'offline' },
})

// 运行整个生产 Hook 和 Pinia Store；延迟 HTTP 应答，并保留退订前已排队的推送入口。
function environment(t) {
  const requests = [], subscriptions = [], releases = [], runtimes = []
  const route = vue.reactive({ matched: [{ name: 'device/Instance/Detail' }], params: { id: 'A' }, query: {} })
  const api = {
    detail(id) {
      return new Promise((resolve, reject) => {
        requests.push({ id, reply: (name) => resolve({ status: 200, result: device(id, name) }), reject })
      })
    },
  }
  const wsClient = {
    getWebSocket(_key, _topic, { deviceId }) {
      return {
        subscribe(callback) {
          const session = {
            deviceId, unsubscriptions: 0,
            push: type => callback({ payload: { value: { type } } }),
            unsubscribe() { session.unsubscriptions++ },
          }
          subscriptions.push(session)
          return session
        },
      }
    },
  }
  const aiStore = vue.reactive({
    agentList: [], parameters: {},
    prepareAgentConversation(_client, parameters) { this.parameters = parameters },
    async queryAgent(_client, parameters) {
      this.parameters = {}
      const pending = this.parameters
      await vue.nextTick()
      if (this.parameters !== pending) return
      this.parameters = parameters
      this.agentList = [{}]
    },
    releaseAgentConversation(client) { releases.push(client); this.parameters = {}; this.agentList = [] },
  })
  const modules = runtimeModules({
    vue, 'vue-router': { useRoute: () => route, useRouter: () => ({}) },
    '../api/instance': api, '../../../../api/instance': api,
    '@jetlinks-web/core': { wsClient },
    '@jetlinks-web/utils': { onlyMessage() {} },
    '@jetlinks-web/hooks': { useRouterParams: () => ({ params: vue.ref({}) }) },
    '@jetlinks-web-core/store': {
      useAIStore: () => aiStore, useMenuStore: () => ({}), useUserStore: () => ({}),
      useSystemStore: () => ({}), useAuthStore: () => ({ hasPermission: () => false }),
    },
    '@jetlinks-web-core/hooks': { useRegistryOptions: ({ baseOptions }) => ({ mergedOptions: baseOptions }) },
    '@jetlinks-web-core/api/comm': {}, '@jetlinks-web-core/utils/utils': {}, '../../../../assets': {},
    '@device-manager-ui/utils/dashboardProject': { isApplyDashboard: () => false },
    '../../list/hooks/useIotDeviceRouting': { resolveIotProjectId: () => 'P' },
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: { getResourceItem: () => undefined } },
    '../../list/hooks/useDeviceDetailTabs': { useDeviceDetailTabs: () => vue.ref([]) },
    './asyncComponent': { tabs: { Running: {}, Metadata: {} } },
    './edgeDiagnosisTool': { isEdgeDiagnosisAccessProvider: () => false },
    './agentDiagnosisManual': { buildEdgeDiagnosisClientToolsDescription: () => '' },
    './clientTools': {
      createDeviceDetailClientToolRuntime() {
        const runtime = {
          stops: 0, disposals: 0, handleClientToolCall() {},
          subscribeClientTools: () => () => { runtime.stops++ },
          dispose() { runtime.disposals++ },
        }
        runtimes.push(runtime)
        return runtime
      },
    },
  })
  const pinia = createPinia()
  const store = modules.load('store/instance.ts').useInstanceStore(pinia)
  const { useDeviceInstanceDetail } = modules.load('views/device/Instance/Detail/useDeviceInstanceDetail.ts')
  function mount(deviceId) {
    const { renderer, root } = createComponentRenderer()
    const visible = vue.ref(true)
    let state
    const Detail = vue.defineComponent({
      setup() {
        state = useDeviceInstanceDetail({ deviceId })
        return () => vue.h('div')
      },
    })
    const app = renderer.createApp({
      render: () => vue.h(vue.KeepAlive, null, { default: () => visible.value ? vue.h(Detail) : null }),
    })
    app.use(pinia)
    app.mount(root)
    t.after(() => { if (root.children.length) app.unmount() })
    return { state, unmount: () => app.unmount(), async show(value) { visible.value = value; await flush() } }
  }
  return {
    mount, store, route, requests, subscriptions, releases, runtimes, aiStore,
    active: () => subscriptions.filter(item => !item.unsubscriptions).map(item => item.deviceId),
  }
}

for (const nextId of ['B', 'A']) {
  test(`旧实例 A 卸载不清空后挂载的 ${nextId} 详情和对话，最后写入者卸载时释放一次`, async t => {
    const e = environment(t)
    const first = e.mount('A')
    e.requests[0].reply('first')
    await flush()
    const second = e.mount(nextId)
    e.requests[1].reply('second')
    await flush()
    const current = e.store.current
    first.unmount()
    assert.deepEqual(e.store.current, device(nextId, 'second'))
    assert.equal(e.store.current, current)
    assert.deepEqual(e.releases, [])
    assert.equal(e.aiStore.parameters.clientToolHandler, e.runtimes[1].handleClientToolCall)
    assert.deepEqual(e.active(), [nextId])
    second.unmount()
    assert.deepEqual(e.store.current, {})
    assert.deepEqual(e.releases, ['deviceDetailChat'])
    assert.deepEqual(e.active(), [])
    assert.deepEqual(e.runtimes.map(r => [r.stops, r.disposals]), [[1, 1], [1, 1]])
  })
}

test('共享详情仍在加载时另一实例接管，旧响应不能抢回 Store 或重建订阅', async t => {
  const e = environment(t)
  const first = e.mount('A')
  e.mount('B')
  e.requests[1].reply()
  await flush()
  e.requests[0].reply()
  await flush()
  assert.deepEqual(e.store.current, device('B'))
  assert.deepEqual(e.active(), ['B'])
  first.unmount()
  assert.deepEqual(e.releases, [])
})

test('同设备对话已由统一详情接管时，即便设备 Store 尚未切换也保留新对话', async t => {
  const e = environment(t)
  const view = e.mount()
  e.requests[0].reply()
  await flush()
  e.aiStore.prepareAgentConversation('deviceDetailChat', { deviceId: 'A', subjectId: 'A' })
  view.unmount()
  assert.deepEqual(e.releases, [])
})

test('首查中卸载释放自己的占位和对话，在途请求结束后不再订阅或改写新详情', async t => {
  const e = environment(t)
  const view = e.mount()
  assert.deepEqual(e.store.current, { id: 'A' })
  view.unmount()
  assert.deepEqual(e.store.current, {})
  assert.deepEqual(e.releases, ['deviceDetailChat'])
  e.store.setCurrent(device('B'))
  e.requests[0].reply()
  await flush()
  assert.deepEqual(e.store.current, device('B'))
  assert.equal(e.subscriptions.length, 0)
})

test('KeepAlive 同设备恢复只重订一次，拒绝停用前的刷新应答和旧推送', async t => {
  const e = environment(t)
  const view = e.mount()
  e.requests[0].reply()
  await flush()
  assert.equal(e.requests.length, 1)
  assert.deepEqual(e.active(), ['A'])
  const current = e.store.current
  const refresh = view.state.handleRefresh()
  await view.show(false)
  assert.deepEqual(e.active(), [])
  e.requests[1].reply('late')
  await refresh
  const hiddenRefresh = view.state.handleRefresh()
  assert.equal(e.requests.length, 2)
  await hiddenRefresh
  assert.equal(e.store.current, current)
  assert.equal(e.subscriptions.length, 1)
  await view.show(true)
  assert.equal(e.requests.length, 2)
  assert.deepEqual(e.active(), ['A'])
  e.subscriptions[0].push('online')
  assert.equal(current.state.value, 'offline')
  e.subscriptions[1].push('online')
  assert.equal(current.state.value, 'online')
  view.unmount()
  assert.deepEqual(e.subscriptions.map(s => s.unsubscriptions), [1, 1])
})

test('KeepAlive 隐藏时路由切换不加载，恢复时按最新设备或被替换的 Store 重查', async t => {
  const e = environment(t)
  const view = e.mount()
  e.requests[0].reply()
  await flush()
  await view.show(false)
  e.route.params.id = 'B'
  await flush()
  assert.equal(e.requests.length, 1)
  assert.deepEqual(e.store.current, device('A'))
  await view.show(true)
  assert.deepEqual(e.requests.map(r => r.id), ['A', 'B'])
  e.requests[1].reply()
  await flush()
  assert.deepEqual(e.active(), ['B'])
  await view.show(false)
  e.store.setCurrent(device('C'))
  await view.show(true)
  assert.deepEqual(e.requests.map(r => r.id), ['A', 'B', 'B'])
  e.requests[2].reply('reloaded')
  await flush()
  assert.deepEqual(e.store.current, device('B', 'reloaded'))
  assert.deepEqual(e.active(), ['B'])
  await view.show(false)
  e.store.setCurrent({ id: 'B' })
  await view.show(true)
  assert.deepEqual(e.requests.map(r => r.id), ['A', 'B', 'B', 'B'])
  e.requests[3].reply('restored')
  await flush()
  assert.deepEqual(e.store.current, device('B', 'restored'))
  assert.deepEqual(e.active(), ['B'])
})

test('首查未完成就停用，迟到应答不写占位对象，恢复后可重试失败的首查', async t => {
  const e = environment(t)
  const view = e.mount()
  await view.show(false)
  e.requests[0].reply()
  await flush()
  assert.deepEqual(e.store.current, { id: 'A' })
  assert.equal(e.subscriptions.length, 0)
  await view.show(true)
  e.requests[1].reject(new Error('offline'))
  await flush()
  assert.equal(view.state.detailError.value, 'offline')
  assert.equal(view.state.detailPageLoading.value, false)
  await view.show(false)
  await view.show(true)
  e.requests[2].reply()
  await flush()
  assert.equal(view.state.detailError.value, '')
  assert.deepEqual(e.active(), ['A'])
})

test('快切时旧请求不结束新页面加载，切回原设备也拒绝上一次的推送', async t => {
  const e = environment(t)
  const view = e.mount()
  e.requests[0].reply()
  await flush()
  const refresh = view.state.handleRefresh()
  e.route.params.id = 'B'
  await flush()
  assert.deepEqual(e.active(), [])
  e.requests[1].reply('late')
  await refresh
  assert.equal(view.state.detailPageLoading.value, true)
  assert.deepEqual(e.store.current, { id: 'B' })
  e.route.params.id = 'A'
  await flush()
  e.requests[2].reply()
  await flush()
  assert.equal(view.state.detailPageLoading.value, true)
  e.requests[3].reply('latest')
  await flush()
  assert.equal(view.state.detailPageLoading.value, false)
  e.subscriptions[0].push('online')
  assert.deepEqual(e.store.current, device('A', 'latest'))
  const late = view.state.handleRefresh()
  e.route.params.id = 'B'
  await flush()
  e.requests[5].reply()
  await flush()
  e.requests[4].reply('late after B')
  await late
  e.subscriptions[0].push('online')
  assert.deepEqual(e.store.current, device('B'))
  assert.equal(view.state.detailPageLoading.value, false)
  assert.deepEqual(e.active(), ['B'])
  view.unmount()
  assert.deepEqual(e.active(), [])
})

test('传统详情在同一设备只刷新物模型时同步引用，切设备和停用时旧候选不串写', async t => {
  const e = environment(t)
  const view = e.mount()
  e.requests[0].reply()
  await flush()
  const candidates = () => e.aiStore.parameters.referenceProviders[0].candidates.map(item => item.value)
  assert.deepEqual(candidates(), [])
  e.store.current.metadata = JSON.stringify({ properties: [{ id: 'fresh' }] })
  await flush()
  assert.deepEqual(candidates(), ['properties:fresh'])
  assert.equal(e.aiStore.parameters.composerAddActions[0].visible, true)
  await view.show(false)
  e.store.current.metadata = { functions: [{ id: 'later' }] }
  await flush()
  assert.deepEqual(candidates(), ['properties:fresh'])
  await view.show(true)
  assert.deepEqual(candidates(), ['functions:later'])
  e.route.params.id = 'B'
  await flush()
  assert.equal(e.aiStore.parameters.deviceId, 'B')
  assert.deepEqual(candidates(), [])
  assert.equal(e.aiStore.parameters.composerAddActions[0].visible, false)
  e.requests[1].reply()
  await flush()
  assert.deepEqual(candidates(), [])
})
