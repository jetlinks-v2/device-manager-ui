import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { fileURLToPath } from 'node:url'
import { compileScript, compileStyleAsync, parse } from 'vue/compiler-sfc'
import { createComponentRenderer, flush, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailHostDependencies } from './helpers/detailComponents.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const base = 'views/device/list/'
const detail = 'components/device-detail/'
test('guide and session alerts compile the same scoped warning and success colors in both themes', async () => {
  for (const [component, selector] of [['GuidePane', '.access-guide-tip'], ['SessionAlert', '.offline-alert']]) {
    const url = new URL(`../${base}${detail}IotDeviceAccess${component}.vue`, import.meta.url)
    const style = parse(readFileSync(url, 'utf8')).descriptor.styles[0]
    const filename = fileURLToPath(style.src ? new URL(style.src, url) : url)
    const { errors, rawResult } = await compileStyleAsync({
      filename, source: style.src ? readFileSync(filename, 'utf8') : style.content,
      id: 'data-v-access', scoped: style.scoped, preprocessLang: style.lang,
    })
    assert.deepEqual(errors, [])
    const rules = new Map(rawResult.root.nodes.filter(node => node.selector).map(node => [
      node.selector, Object.fromEntries(node.nodes.map(prop => [prop.prop, prop.value])),
    ]))
    for (const [type, bg, ink, icon, darkBg, darkIcon] of [
      ['warning', '#fff7e8', '#7a3e00', '#ff7d00', '#422c16', '#ffbe70'],
      ['success', '#e8ffea', '#0b5d31', '#00b42a', '#153829', '#77e6a6'],
    ]) {
      const light = `${selector}.ant-alert-${type}[data-v-access]`
      const dark = `:root[data-theme-style="dark"] ${light}`
      assert.equal(rules.get(light).background, `var(--shell-status-${type}-bg, ${bg})`)
      assert.equal(rules.get(light).color, ink)
      assert.equal(rules.get(light + ' .ant-alert-icon').color, icon)
      assert.equal(rules.get(dark).background, `var(--shell-status-${type}-bg, ${darkBg})`)
      assert.equal(rules.get(dark + ' .ant-alert-icon').color, darkIcon)
    }
  }
})

const device = (id, status = 'offline') => ({ id, productId: 'product-' + id, status, configuration: { name: id } })
const ok = result => ({ status: 200, result })
const translate = key => key
const defaults = {
  getDeviceAccessDetail: async id => ok({ id }),
  queryDeviceConfig: async id => ok([{ name: id, properties: [] }]),
  existsDevicePrincipalSupport: async () => ok(true),
  getDevicePrincipal: async id => ok([{ id }]),
  queryDeviceProductDocuments_api: async () => [],
}

// 每个请求独立放行，精确控制旧请求在新响应之前、之后及卸载后的恢复顺序。
function pending() {
  const calls = []
  return {
    calls,
    request(...args) {
      const call = Promise.withResolvers()
      calls.push({ ...call, args })
      return call.promise
    },
  }
}

function environment(t, overrides = {}) {
  const messages = [], saved = [], calls = []
  const api = Object.fromEntries(Object.entries({ ...defaults, ...overrides }).map(([key, fn]) => [
    key, (...args) => {
      calls.push([key, ...args])
      return fn(...args)
    },
  ]))
  const deps = {
    vue,
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: { onChange: () => () => {}, getResourceItem: () => undefined } },
    '@jetlinks-web-core/store': {
      useMenuStore: () => ({ hasMenu: () => false }),
      useAuthStore: () => ({ hasPermission: () => true }),
    },
    '../../hooks/useDeviceDetailPermissions': { useDeviceDetailPermissions: () => () => true },
    '@device-manager-ui/hooks/useMetricSupport': {},
    'vue-router': { useRoute: () => ({ query: {} }), onBeforeRouteLeave() {}, onBeforeRouteUpdate() {} },
    'vue-i18n': { useI18n: () => ({ t: translate }) },
    'vue-clipboard3': () => ({ toClipboard: async () => {} }),
    '@jetlinks-web-core/components/DocumentHelp': { render: () => null },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => false },
    '@jetlinks-web/core': {},
    '@jetlinks-web-core/utils': { onlyMessage: (...args) => messages.push(args) },
    '@jetlinks-web/utils': { onlyMessage: (...args) => messages.push(args) },
    '../services/iotDeviceDetailReal.service': { iotDeviceDetailRealApi: api },
    '../../services/iotDeviceDetailReal.service': { iotDeviceDetailRealApi: api },
    '../../../../api/device': api,
  }
  const { load } = runtimeModules(deps)
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const props = vue.reactive({ device: device('A') })
  const access = () => scope.run(() => load(base + 'hooks/useIotDeviceAccessDetail')
    .useIotDeviceAccessDetail(props, id => saved.push(id)))
  const sessions = () => scope.run(() => load(base + detail + 'useIotDeviceAccessSessions')
    .useIotDeviceAccessSessions(vue.computed(() => props.device.id), vue.computed(() => props.device.status === 'online')))
  return { deps, load, scope, props, saved, messages, calls, access, sessions }
}

// 在内存编译三个真实入口，保留生产 Hook、Vue watch 和卸载过程。展示壳只渲染当前页签。
function mount(t, env, activeTab = 'overview') {
  const { deps, load, props, saved } = env
  const shell = { setup: (_, { slots }) => () => vue.h('shell', slots.default?.()) }
  const tabs = {
    props: ['activeKey'],
    setup: (props, { slots }) => () => slots.default().find(pane => pane.key === props.activeKey),
  }
  const components = {
    '@device-manager-ui/views/device/components/DeviceDetailTabs.vue': tabs,
  }
  const compile = path => {
    const filename = base + path
    const source = readFileSync(new URL('../' + filename, import.meta.url), 'utf8')
    const { descriptor } = parse(source, { filename })
    const script = compileScript(descriptor, { id: filename, inlineTemplate: true })
    const { code } = transformSync(script.content, { loader: 'ts', format: 'cjs' })
    const module = { exports: {} }
    new Function('require', 'module', 'exports', code)(id => {
      if (id.endsWith('.vue')) return components[id] ?? shell
      if (Object.hasOwn(deps, id)) return deps[id]
      const target = new URL(id, new URL('../' + filename, import.meta.url))
      return load(decodeURIComponent(target.pathname))
    }, module, module.exports)
    return module.exports.default
  }
  const state = Object.assign(props, {
    $t: translate, activeTab, activeGroupSections: [], activeRuleRows: [], thingModelTags: [], realtimeProperties: [], deviceCommands: [],
    onDetailContentChanged: id => saved.push(id),
  })
  Object.assign(deps, detailHostDependencies(() => state))
  components['./IotDeviceAccessGuidePane.vue'] = compile(detail + 'IotDeviceAccessGuidePane.vue')
  components['./device-detail/IotDeviceAccessDetailTab.vue'] = compile(detail + 'IotDeviceAccessDetailTab.vue')
  const content = compile('components/IotDeviceDetailView.vue')
  const { renderer, root } = createComponentRenderer()
  const visible = vue.ref(true)
  const app = renderer.createApp({
    render: () => vue.h(vue.KeepAlive, null, { default: () => visible.value
      ? vue.h(vue.Suspense, null, { default: () => vue.h(content) }) : null }),
  })
  for (const name of ['PageChrome', 'FullPage', 'a-tab-pane', 'a-spin', 'CloudEmpty', 'a-alert', 'a-list', 'a-list-item',
    'a-list-item-meta', 'a-button', 'AIcon', 'a-badge', 'a-modal', 'a-form', 'a-form-item', 'a-select',
    'a-switch', 'a-input-password', 'a-input', 'j-permission-button']) app.component(name, shell)
  app.mount(root)
  t.after(() => app.unmount())
  return {
    state, visible,
    spinner: () => walk(root, node => 'spinning' in node.props)[0]?.props.spinning,
    confirm: () => walk(root, node => 'onOk' in node.props)[0].props.onOk(),
  }
}

test('拉流日志随权限、设备与媒体模块注册变化，退出后释放监听', t => {
  const { deps, load, scope, props } = environment(t)
  const permission = vue.ref(false)
  const panel = { name: 'MediaDevicePlaybackStatus' }
  let listener, registered = false
  deps['@jetlinks-web-core/store'].useMenuStore = () => ({ hasMenu: key => key === 'video/resources' && permission.value })
  deps['@jetlinks-web-core/utils/module-registry'].moduleRegistry = {
    onChange(fn) { listener = fn; return () => { listener = undefined } },
    getResourceItem(moduleId, group, key) {
      if (!registered || moduleId !== 'jetlinks-media-ui') return
      if (group === 'apis' && key === 'matchesPlaybackStatusDevice') return current => current.id === 'A'
      if (group === 'components' && key === 'MediaDevicePlaybackStatus') return panel
    },
  }
  const { useMediaPlaybackComponent } = load(base + 'hooks/useDeviceDetailTabs')
  const playback = scope.run(() => useMediaPlaybackComponent(() => props.device))
  assert.equal(playback.value, undefined)
  permission.value = true
  assert.equal(playback.value, undefined)
  registered = true
  listener()
  assert.equal(playback.value, panel)
  props.device = device('B')
  assert.equal(playback.value, undefined)
  props.device = device('A')
  permission.value = false
  assert.equal(playback.value, undefined)
  scope.stop()
  assert.equal(listener, undefined)
})

test('真实详情仅在进入接入配置时加载，每次切回只查当前设备一轮', async t => {
  const env = environment(t)
  const { state } = mount(t, env)
  const names = Object.keys(defaults)
  const counts = []
  const record = async () => {
    await flush()
    counts.push(names.map(name => env.calls.filter(([key]) => key === name).length))
  }
  await record()
  state.activeTab = 'access'
  await record()
  state.activeTab = 'overview'
  await record()
  state.activeTab = 'access'
  await record()
  t.diagnostic(JSON.stringify({ names, cumulative: counts }))
  assert.deepEqual(counts, [0, 1, 1, 2].map(count => names.map(() => count)))
  state.activeTab = 'overview'
  await flush()
  state.device = device('B')
  await flush()
  state.activeTab = 'access'
  await flush()
  assert.deepEqual(env.calls.filter(([key]) => key === 'getDevicePrincipal').map(([, id]) => id), ['A', 'A', 'B'])
})

test('真实面板切设备时旧请求完成不能提前关闭新设备的加载遮罩', async t => {
  const access = pending()
  const { state, spinner } = mount(t, environment(t, { getDeviceAccessDetail: access.request }), 'access')
  await flush()
  state.device = device('B')
  await flush()
  access.calls[0].resolve(ok({ id: 'A' }))
  await flush()
  assert.equal(spinner(), true)
  access.calls[1].resolve(ok({ id: 'B' }))
  await flush()
  assert.equal(spinner(), false)
})

test('A 的接入详情、配置组、凭证和指南晚到时保留 B 的数据', async t => {
  const access = pending(), config = pending(), principal = pending(), file = pending()
  const env = environment(t, {
    getDeviceAccessDetail: access.request, queryDeviceConfig: config.request, getDevicePrincipal: principal.request,
    queryDeviceProductDocuments_api: async fileId => [{ fileId }], readDeviceDocumentFileText_api: file.request,
  })
  const view = env.access()
  const old = view.loadAll()
  await flush()
  env.props.device = device('B')
  view.resetAccessState()
  const current = view.loadAll()
  await flush()
  function finish(index, id) {
    access.calls[index].resolve(ok({ id }))
    config.calls[index].resolve(ok([{ name: id, properties: [] }]))
    principal.calls[index].resolve(ok([{ id }]))
    file.calls[index].resolve(id)
  }
  finish(1, 'B')
  await current
  finish(0, 'A')
  await old
  assert.deepEqual([view.accessDetail.value.id, view.configGroups.value[0].name, view.principalRows.value[0].id,
    view.accessGuideDocument.value], ['B', 'B', 'B', 'B'])
})

test('同设备重复刷新只允许最新批次回写和结束加载', async t => {
  const access = pending()
  const view = environment(t, { getDeviceAccessDetail: access.request }).access()
  const first = view.loadAll(), second = view.loadAll(), third = view.loadAll()
  access.calls[0].resolve(ok({ id: 'early' }))
  await first
  assert.equal(view.accessDetail.value.id, undefined)
  assert.equal(view.accessLoading.value, true)
  access.calls[2].resolve(ok({ id: 'new' }))
  await third
  access.calls[1].resolve(ok({ id: 'late' }))
  await second
  assert.equal(view.accessDetail.value.id, 'new')
  assert.equal(view.accessLoading.value, false)
})

test('切设备后旧支持查询与文档目录不能继续请求凭证或文件', async t => {
  const support = pending(), documents = pending()
  const env = environment(t, { existsDevicePrincipalSupport: support.request, queryDeviceProductDocuments_api: documents.request,
    readDeviceDocumentFileText_api: async () => 'old' })
  const view = env.access()
  const work = view.loadAll()
  env.props.device = device('B')
  support.calls[0].resolve(ok(true))
  documents.calls[0].resolve([{ fileId: 'A' }])
  await work
  assert.deepEqual(env.calls.filter(([key]) => ['getDevicePrincipal', 'readDeviceDocumentFileText_api'].includes(key)), [])
})

test('保存与重置回执按设备隔离，旧回执不能通知宿主或解开新操作锁', async t => {
  const save = pending(), reset = pending()
  const env = environment(t, { saveDeviceConfig: save.request, resetDevicePrincipal: reset.request })
  const view = env.access()
  view.openConfigEditor()
  const old = [view.saveConfig(), view.resetPrincipal()]
  env.props.device = device('B')
  view.resetAccessState()
  assert.equal(view.configEditorOpen.value, false)
  view.openConfigEditor()
  const current = [view.saveConfig(), view.resetPrincipal()]
  save.calls[0].resolve(ok({}))
  reset.calls[0].resolve(ok({}))
  await Promise.all(old)
  assert.deepEqual([env.saved, env.messages, view.savingConfig.value, view.resettingPrincipal.value], [[], [], true, true])
  reset.calls[1].resolve(ok({}))
  await current[1]
  save.calls[1].resolve(ok({}))
  await current[0]
  assert.deepEqual(env.saved, ['B'])
  assert.deepEqual([view.savingConfig.value, view.resettingPrincipal.value, view.configEditorOpen.value], [false, false, false])
})

test('卸载后接入、指南和操作回执不再写入或发起后续请求', async t => {
  const access = pending(), file = pending(), save = pending(), reset = pending()
  const env = environment(t, { getDeviceAccessDetail: access.request, saveDeviceConfig: save.request,
    resetDevicePrincipal: reset.request, queryDeviceProductDocuments_api: async () => [{ fileId: 'A' }],
    readDeviceDocumentFileText_api: file.request })
  const view = env.access()
  const work = [view.loadAll(), view.saveConfig(), view.resetPrincipal()]
  await flush()
  env.scope.stop()
  const count = env.calls.length
  access.calls[0].resolve(ok({ id: 'late' }))
  file.calls[0].resolve('late')
  save.calls[0].resolve(ok({}))
  reset.calls[0].resolve(ok({}))
  await flush()
  assert.equal(env.calls.length, count)
  await Promise.all(work)
  assert.deepEqual([view.accessDetail.value, view.accessGuideDocument.value, env.saved, env.messages], [{}, '', [], []])
})

test('真实接入页切在线设备不被旧会话阻塞，离线切在线只请求一次', async t => {
  const requests = pending()
  const env = environment(t, { getDeviceSessions: requests.request })
  env.props.device = device('A', 'online')
  const { state } = mount(t, env, 'access')
  await flush() // 异步详情宿主完成首次挂载后，立即切换尚未返回会话的设备。
  state.device = device('B', 'online')
  await flush()
  state.device = device('C')
  await flush()
  state.device = device('D', 'online')
  await flush()
  assert.deepEqual(requests.calls.map(call => call.args[0]), ['A', 'B', 'D'])
  for (const call of requests.calls) call.resolve(ok([]))
})

test('会话切设备、手动刷新与清空均隔离旧结果、错误和加载状态', async t => {
  const requests = pending()
  const env = environment(t, { getDeviceSessions: requests.request })
  env.props.device = device('A', 'online')
  const view = env.sessions()
  const old = view.loadSessions(true)
  env.props.device = device('B', 'online')
  const current = view.loadSessions(), refresh = view.loadSessions()
  assert.deepEqual(requests.calls.map(call => call.args[0]), ['A', 'B', 'B'])
  requests.calls[0].reject(new Error('offline'))
  await old
  assert.deepEqual(env.messages, [])
  assert.equal(view.sessionsLoading.value, true)
  requests.calls[2].resolve(ok([{ address: 'new' }]))
  await refresh
  requests.calls[1].resolve(ok([{ address: 'old' }]))
  await current
  assert.equal(view.displayAddress.value, 'new')
  assert.equal(view.sessionsLoading.value, false)
  const last = view.loadSessions()
  view.clearSessions()
  requests.calls[3].resolve(ok([{ address: 'cleared' }]))
  await last
  assert.equal(view.displayAddress.value, '')
})

test('会话自动刷新在离线及卸载时释放定时器，卸载后忽略在途响应', async t => {
  const timers = new Set(), requests = pending()
  t.mock.method(globalThis, 'setTimeout', fn => { timers.add(fn); return fn })
  t.mock.method(globalThis, 'clearTimeout', fn => timers.delete(fn))
  t.mock.method(Date, 'now', () => 10000)
  const env = environment(t, { getDeviceSessions: requests.request })
  env.props.device = device('A', 'online')
  const view = env.sessions()
  view.scheduleSessionAutoRefresh()
  view.scheduleSessionAutoRefresh()
  assert.equal(timers.size, 1)
  env.props.device.status = 'offline'
  await vue.nextTick()
  assert.equal(timers.size, 0)
  env.props.device.status = 'online'
  await vue.nextTick()
  view.scheduleSessionAutoRefresh()
  view.scheduleSessionAutoRefresh()
  assert.equal(timers.size, 1)
  env.scope.stop()
  assert.equal(timers.size, 0)
  for (const call of requests.calls) call.resolve(ok([{ address: 'late' }]))
  await flush()
  assert.equal(view.displayAddress.value, '')
})

test('切出接入页后保存成功也不通知宿主，切回后只上报当前设备', async t => {
  const save = pending()
  const env = environment(t, { saveDeviceConfig: save.request })
  const { state, confirm } = mount(t, env, 'access')
  await flush()
  const old = confirm()
  state.activeTab = 'overview'
  await flush()
  const count = env.calls.length
  save.calls[0].resolve(ok({}))
  await old
  assert.deepEqual([env.saved, env.messages, env.calls.length], [[], [], count])
  state.device = device('B')
  state.activeTab = 'access'
  await flush()
  const current = confirm()
  save.calls[1].resolve(ok({}))
  await current
  assert.deepEqual(env.saved, ['B'])
})

test('同设备重置会话后旧保存、重置和文档失败不影响新操作', async t => {
  const save = pending(), reset = pending(), documents = pending()
  const env = environment(t, { saveDeviceConfig: save.request, resetDevicePrincipal: reset.request,
    queryDeviceProductDocuments_api: documents.request })
  const view = env.access()
  const start = () => Promise.all([view.loadAll(), view.saveConfig(), view.resetPrincipal()])
  const old = start()
  view.resetAccessState()
  const current = start()
  for (const request of [save, reset, documents]) request.calls[0].reject(new Error('stale'))
  await old
  assert.deepEqual([view.savingConfig.value, view.resettingPrincipal.value, view.accessGuideLoading.value,
    view.accessGuideLoadFailed.value, env.messages], [true, true, true, false, []])
  save.calls[1].resolve({ status: 400 })
  reset.calls[1].resolve({ status: 400 })
  documents.calls[1].resolve([])
  await current
  assert.deepEqual([view.savingConfig.value, view.resettingPrincipal.value, view.accessGuideLoading.value], [false, false, false])
})

test('B 会话先完成后 A 成功晚到，仍展示 B 且不提示 A 的刷新结果', async t => {
  const requests = pending()
  const env = environment(t, { getDeviceSessions: requests.request })
  env.props.device = device('A', 'online')
  const view = env.sessions()
  const old = view.loadSessions(true)
  env.props.device = device('B', 'online')
  const current = view.loadSessions()
  assert.equal(requests.calls.length, 2)
  requests.calls[1].resolve(ok([{ address: 'B' }]))
  await current
  requests.calls[0].resolve(ok([{ address: 'A' }]))
  await old
  assert.deepEqual([view.displayAddress.value, view.sessionsLoading.value, env.messages], ['B', false, []])
})

test('KeepAlive 停用期间不加载或续查凭证，恢复只加载当前设备', async t => {
  const support = pending()
  const env = environment(t, { existsDevicePrincipalSupport: support.request })
  const { state, visible } = mount(t, env, 'access')
  await flush()
  visible.value = false
  await flush()
  support.calls[0].resolve(ok(true))
  state.device = device('B')
  await flush()
  assert.equal(support.calls.length, 1)
  assert.equal(env.calls.some(([key]) => key === 'getDevicePrincipal'), false)
  visible.value = true
  await flush()
  assert.equal(support.calls.length, 2)
  support.calls[1].resolve(ok(true))
  await flush()
  assert.deepEqual(env.calls.filter(([key]) => key === 'getDevicePrincipal'), [['getDevicePrincipal', 'B']])
})
