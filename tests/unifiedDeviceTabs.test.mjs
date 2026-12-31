import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { defineComponent, h, onUnmounted, reactive, ref } from 'vue'
import { createComponentLoader, createComponentRenderer, flush, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const file = name => fileURLToPath(new URL('../views/device/list/unified/' + name, import.meta.url))
const gatewayTerms = [{ column: 'productId$product-info', value: 'accessProvider in (agent-device-gateway,agent-media-device-gateway)' }]
const deviceTerms = []

// 执行真实入口、能力检查与列表查询，仅用小型渲染器替换表格、网络及宿主依赖。
function mount(t, { type, probe = async () => true, installed = true, privateMode = false, rows = [], business = false } = {}) {
  const route = reactive(type === 'gateway'
    ? { name: 'edge', path: '/resources/devices/edge-nodes', query: {} }
    : { name: 'devices', path: '/resources/devices/list', query: type ? { type } : {} })
  if (business) Object.assign(route, { path: '/resources/video/devices', query: {},
    meta: { deviceList: { menuCode: 'video/devices', path: '/resources/video/devices', type: 'video' } } })
  const allowed = ref(true), view = ref(true), requests = [], sessions = [], guides = []
  const gateway = {
    id: 'gateway', label: () => 'gateway', order: 20, menuCode: 'iot-user-edge-node-list', terms: () => gatewayTerms,
    isSupported: probe, matches: row => ['agent-device-gateway', 'agent-media-device-gateway'].includes(row.accessProvider),
    listGuide: props => { guides.push(props); return h('guide') },
  }
  const video = { id: 'video', label: () => 'video', order: 30, menuCode: 'video/resources', matches: row => row.accessProvider === 'onvif',
    terms: () => [{ column: 'kind', value: 'video' }] }
  const menu = { hasMenu: () => allowed.value, getMenu: code => code === 'iot-user-edge-node-list' ? (allowed.value ? { routeName: 'edge' } : undefined) : { routeName: 'devices' } }
  const stubs = {
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: next => {
      if (next.name === 'edge') Object.assign(route, { name: 'edge', path: '/resources/devices/edge-nodes' })
      route.query = next.query
    } }) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web/utils': { getToken: () => 'test' },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => '' },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => privateMode },
    '@jetlinks-web-core/components': { CloudEmpty: (_, { slots }) => h('unavailable', slots.default?.()) },
    '@jetlinks-web-core/store': {
      useMenuStore: () => menu,
      useAuthStore: () => ({ hasPermission: code => view.value && code === 'iot-user-edge-node-list:view' }),
    },
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: {
      getResourceItem: (module, kind, id) => installed && module === 'edge-master-ui' && kind === 'deviceListProviders' && id === 'gateway' ? gateway : undefined,
      getAllModuleIds: () => installed ? ['media', 'edge-master-ui'] : ['media'],
      getResource: id => id === 'media' ? { video } : { gateway },
    } },
    '../../../../api/device': {
      queryDeviceRows_api: async (_, terms) => { requests.push(['rows', terms]); return rows },
      aggregateDevices_api: async (_, terms) => { requests.push(['status', terms]); return [] },
    },
    '../../../../api/device-library': { queryDeviceLibraryProductFilterOptions_api: async () => [] },
    '../../../../api/deviceGroup': {},
    '../../../../deviceScope': { useDeviceScope: counts => ({
      counts, terms: ref([]), scopeType: ref('area'), scopeId: ref(''), ensureReady: async () => {},
    }) },
    '@jetlinks-web-core/components/ConditionFilter': { decodeConditionFilterQuery: () => [], encodeConditionFilterQuery: () => '' },
    '../../../../deviceListFilter': { getDeviceListCommonFilterFields: () => [], getDeviceListFilterFields: () => [{ dataIndex: 'name', title: 'Device' }, { dataIndex: 'id', title: 'ID' }], getDeviceListSearchTerms: () => [] },
  }
  const load = createComponentLoader(stubs)
  const { useUnifiedDeviceList } = load(file('useUnifiedDeviceList.ts'))
  stubs['./index.vue'] = defineComponent({
    props: ['gateway', 'video'],
    setup(props, { slots }) {
      const list = useUnifiedDeviceList(props.gateway, props.video)
      const session = { list, closed: false }
      sessions.push(session)
      onUnmounted(() => { session.closed = true })
      return () => h('list', { type: list.activeType.value }, slots.guide?.({
        request: 4, configurationRequest: 2, projectId: 'project', refresh: list.refresh,
      }))
    },
  })
  stubs['./UnifiedDeviceListSkeleton.vue'] = defineComponent({
    props: ['edgeNodes'],
    setup(props) {
      return () => h('list-skeleton', { edgeNodes: props.edgeNodes })
    },
  })
  stubs['./EdgeNodeListPage.vue'] = load(file('EdgeNodeListPage.vue'))
  stubs['./ListEntry.vue'] = load(file('ListEntry.vue'))
  const { renderer, root } = createComponentRenderer()
  const devicePage = load(file('Page.vue')).default
  const edgePage = stubs['./EdgeNodeListPage.vue'].default
  const app = renderer.createApp({ render: () => h(route.name === 'edge' ? edgePage : devicePage) })
  for (const tag of ['a-spin', 'router-view', 'a-button']) app.component(tag, (_, { slots }) => h(tag, slots.default?.()))
  app.mount(root)
  t.after(() => app.unmount())
  return { route, requests, sessions, guides, allowed, view, find: tag => walk(root, node => node.type === tag)[0] }
}

test('独立视频入口不需要 type 参数即可只查询视频设备', async t => {
  const f = mount(t, { business: true })
  await flush()
  assert.equal(f.sessions[0].list.activeType.value, 'video')
  assert.deepEqual(f.requests.slice().sort(), [['rows', [{ column: 'kind', value: 'video' }]], ['status', [{ column: 'kind', value: 'video' }]]])
})

test('设备与边缘节点分别挂载，筛选保持实例，详情和批量子路由仍有出口', async t => {
  for (const privateMode of [true, false]) {
    const f = mount(t, { privateMode })
    await flush()
    const [first] = f.sessions
    assert.equal(first.list.activeType.value, 'device')
    assert.deepEqual(first.list.filterFields.value.map(field => field.title), ['Device', 'ID'])
    assert.deepEqual(first.list.scope.counts.value[0].terms, deviceTerms)
    assert.deepEqual(f.requests.splice(0).sort(), [['rows', deviceTerms], ['status', deviceTerms]])
    assert.equal(f.guides.length, 0)
    first.list.selectedIds.value = ['old']
    Object.assign(f.route, { name: 'edge', path: '/resources/devices/edge-nodes', query: {} })
    await flush()
    const edge = f.sessions.at(-1)
    assert.equal(first.closed, true)
    assert.equal(edge.list.activeType.value, 'gateway')
    assert.deepEqual(edge.list.filterFields.value.map(field => field.title), ['UnifiedDeviceList.gatewayName', 'UnifiedDeviceList.gatewayId'])
    assert.deepEqual(edge.list.selectedIds.value, [])
    assert.deepEqual(edge.list.scope.counts.value[0].terms, gatewayTerms)
    assert.deepEqual(f.requests.splice(0).sort(), [['rows', gatewayTerms], ['status', gatewayTerms]])
    assert.equal(f.guides.at(-1).request, 4)
    edge.list.changeStatus('offline')
    await flush()
    assert.equal(f.sessions.at(-1), edge)
    assert.equal(f.route.query.type, undefined)
    assert.equal(f.route.path, '/resources/devices/edge-nodes')
    assert.deepEqual(f.requests.splice(0).sort(), [['rows', gatewayTerms]])
    for (const name of ['GatewayDetail', 'Batch']) {
      f.route.name = name
      await flush()
      assert.ok(f.find('router-view'))
      assert.equal(f.find('list'), undefined)
      f.route.name = 'edge'
      await flush()
      assert.equal(f.find('list').props.type, 'gateway')
    }
    for (const type of ['all', 'device', undefined, 'video']) {
      Object.assign(f.route, { name: 'devices', path: '/resources/devices/list', query: { type } })
      await flush()
      assert.equal(f.find('list').props.type, type === 'video' ? 'video' : 'device')
    }
  }
})

test('边缘直链等待探测，失败、撤权、未装配时不会退回设备查询，可原页重试', async t => {
  let resolve
  const f = mount(t, { type: 'gateway', probe: () => new Promise(done => { resolve = done }) })
  await flush()
  assert.ok(f.find('list-skeleton'))
  assert.equal(f.find('a-spin'), undefined)
  assert.deepEqual(f.requests, [])
  resolve(false)
  await flush()
  assert.ok(f.find('unavailable'))
  assert.deepEqual(f.requests, [])
  f.find('a-button').props.onClick()
  await flush()
  resolve(true)
  await flush()
  assert.deepEqual(f.requests.splice(0).sort(), [['rows', gatewayTerms], ['status', gatewayTerms]])
  f.view.value = false
  await flush()
  assert.ok(f.find('unavailable'))
  assert.deepEqual(f.requests, [])
  f.allowed.value = false
  f.view.value = true
  await flush()
  assert.ok(f.find('unavailable'))
  const absent = mount(t, { type: 'gateway', installed: false })
  await flush()
  assert.ok(absent.find('unavailable'))
  assert.deepEqual(absent.requests, [])
})

test('离开边缘节点后迟到的服务探测无法重开引导或覆盖设备列表', async t => {
  let resolve
  const f = mount(t, { type: 'gateway', probe: () => new Promise(done => { resolve = done }) })
  await flush()
  const oldProbe = resolve
  Object.assign(f.route, { name: 'devices', path: '/resources/devices/list', query: {} })
  await flush()
  oldProbe(true)
  await flush()
  assert.deepEqual(f.requests.slice().sort(), [['rows', deviceTerms], ['status', deviceTerms]])
  assert.equal(f.sessions.length, 1)
  assert.equal(f.guides.length, 0)
})

test('两个入口均无分类页签和空的页头容器', () => {
  for (const name of ['Page.vue', 'ListEntry.vue', 'EdgeNodeListPage.vue', 'index.vue']) {
    assert.doesNotMatch(readFileSync(file(name), 'utf8'), /SlantedTabs|slanted-tabs|PageChrome/)
  }
})

test('旧收藏只重定向到授权的节点路由，保留筛选和接入动作', async t => {
  for (const authorized of [true, false]) {
    const f = mount(t)
    await flush()
    f.requests.length = 0
    f.allowed.value = authorized
    f.route.query = { type: 'gateway', action: 'create', q: 'filter' }
    await flush()
    if (authorized) {
      assert.equal(f.route.path, '/resources/devices/edge-nodes')
      assert.deepEqual(f.route.query, { action: 'create', q: 'filter' })
      assert.deepEqual(f.requests.slice().sort(), [['rows', gatewayTerms], ['status', gatewayTerms]])
    } else {
      assert.ok(f.find('unavailable'))
      assert.deepEqual(f.requests, [])
    }
  }
})

test('设备列表同时查询并识别普通设备、视频设备与边缘网关，未授权或无边缘服务时不暴露网关入口', async t => {
  const sample = [
    { id: 'd1', accessProvider: 'mqtt-server-gateway' },
    { id: 'v1', accessProvider: 'onvif' },
    { id: 'g1', accessProvider: 'agent-device-gateway' },
    { id: 'gm1', accessProvider: 'agent-media-device-gateway' },
  ]
  const full = mount(t, { rows: sample })
  await flush()
  const list = full.sessions[0].list
  assert.deepEqual(list.baseTerms.value, [])
  assert.deepEqual(list.providers.value.map(provider => provider.id), ['device', 'gateway', 'video'])
  assert.deepEqual(list.rows.value.map(row => [row.id, row.category, list.providerOf(row)?.id]), [
    ['d1', 'device', 'device'],
    ['v1', 'video', 'video'],
    ['g1', 'gateway', 'gateway'],
    ['gm1', 'gateway', 'gateway'],
  ])

  const unsupported = mount(t, { rows: sample, probe: async () => false })
  await flush()
  const limited = unsupported.sessions[0].list
  assert.deepEqual(limited.providers.value.map(provider => provider.id), ['device', 'video'])
  assert.equal(limited.providerOf(limited.rows.value[2]), undefined)
  assert.equal(limited.providerOf(limited.rows.value[3]), undefined)
  assert.equal(limited.providerOf(limited.rows.value[1])?.id, 'video')
  assert.equal(limited.providerOf(limited.rows.value[0])?.id, 'device')
})
