import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createPinia } from 'pinia'
import * as vue from 'vue'
import { build } from 'esbuild'
import { createComponentRenderer, flush, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailComponents, shell } from './helpers/detailComponents.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const translate = key => key
const detail = 'views/device/Instance/Detail/'
const visibleTabs = [{ key: 'Log', label: '日志' }, { key: 'AlarmRecord', label: '告警记录' }, { key: 'Running', label: '运行状态' }]

// 只允许已知的纯模块进入闭包。直接执行内存中的 ESM，绕过会注入 Vue、Locale 的测试加载器。
async function loadBundledFactory(name) {
  const { metafile, outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
    entryPoints: [detail + name + '.ts'], bundle: true, platform: 'neutral', format: 'esm',
    write: false, metafile: true, target: 'es2022',
  })
  const module = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
  return { module, metafile }
}

const { module: agent, metafile: agentMeta } = await loadBundledFactory('deviceInstanceDetailAgentConfig')
const { module: presentation, metafile: presentationMeta } = await loadBundledFactory('deviceInstanceDetailPresentation')

test('配置与展示工厂脱离 Vue、Pinia、路由、组件、Locale 和浏览器加载', () => {
  assert.deepEqual(Object.keys(agentMeta.inputs).sort(), [
    detail + 'agentDiagnosisManual.ts', detail + 'deviceInstanceDetailAgentConfig.ts',
    'views/device/list/agent/deviceDetailAgent.parameters.ts', 'views/device/list/agent/deviceDetailEdge.shared.ts',
  ])
  assert.deepEqual(Object.keys(presentationMeta.inputs), [detail + 'deviceInstanceDetailPresentation.ts'])
  for (const meta of [agentMeta, presentationMeta]) {
    assert.deepEqual(Object.values(meta.outputs).flatMap(output => output.imports), [])
  }
  assert.equal(agent.resolveDeviceAgentLinkTab('https://app.test/#tab=Log', visibleTabs), '')
  assert.equal(agent.isDeviceAgentTabLink('https://app.test/#tab=Log', visibleTabs), false)
})

test('六项工作流保留顺序、优先级和诊断步骤，边端指南仅在支持时追加', () => {
  const guides = agent.createDeviceDetailAgentWorkflowGuides(translate)
  assert.equal(guides.length, 6)
  assert.deepEqual(guides.map(item => item.id), [
    'device-today-operation', 'device-offline-diagnosis', 'device-trace-diagnosis',
    'device-bring-online', 'device-property-trend', 'device-alarm-diagnosis',
  ])
  assert.deepEqual(guides.map(item => [item.priority, item.steps.length, item.output.length]), [
    [100, 6, 4], [90, 5, 4], [95, 3, 5], [80, 3, 3], [70, 3, 4], [75, 4, 5],
  ])
  assert.deepEqual(guides[0].steps.at(-1).inputs, { timeRange: 'DeviceDetail.agentGuides.inputs.today', interval: '1h' })
  assert.equal(guides[4].steps.at(-1).required, true)
  assert.deepEqual(guides[5].notes, ['DeviceDetail.agentGuides.alarm.notes.0'])
  assert.deepEqual(agent.getDeviceDetailWorkflowGuides(false, translate), guides)
  const edge = agent.getDeviceDetailWorkflowGuides(true, translate)
  assert.deepEqual(edge.slice(0, 6), guides)
  assert.deepEqual(edge.slice(6).map(item => item.id), [
    'edge-health-check', 'edge-offline-unstable-diagnosis', 'edge-ai-runtime-diagnosis',
    'edge-buffer-backlog-diagnosis', 'edge-runtime-log-analysis', 'edge-jvm-readonly-diagnosis',
  ])
})

test('工具兼容 name 与未知字段，始终排除旧远程文件工具，普通设备再排除边端诊断', () => {
  const mixedTools = [
    { id: 'ordinary', payload: 1 },
    { id: 'edge_remote_file_read' },
    { id: 'edge_runtime_summary' },
    { name: 'edge_mbean_summary' },
    { name: 'unknown', custom: true },
  ]
  assert.deepEqual(agent.filterDeviceDetailClientTools(undefined, false), [])
  assert.deepEqual(agent.filterDeviceDetailClientTools([], false), [])
  assert.deepEqual(agent.filterDeviceDetailClientTools([{ name: 'edge_remote_file_head' }], true), [])
  assert.deepEqual(agent.filterDeviceDetailClientTools(mixedTools, false), [mixedTools[0], mixedTools[4]])
  assert.deepEqual(agent.filterDeviceDetailClientTools(mixedTools, true), [
    { id: 'ordinary', payload: 1 }, { id: 'edge_runtime_summary' },
    { name: 'edge_mbean_summary' }, { name: 'unknown', custom: true },
  ])
})

test('系统提示保留边端能力说明，空页签与可见页签链接分别渲染', () => {
  const promptTranslate = (key, params) => params?.links ? `${key}:${params.links}` : key
  const edgePrompt = agent.buildDeviceDetailAgentSystemPrompt({ isEdgeSupported: true, visibleTabs, t: promptTranslate })
  const plainPrompt = agent.buildDeviceDetailAgentSystemPrompt({ isEdgeSupported: false, visibleTabs: [], t: translate })
  assert.match(edgePrompt, /edgeSupported/)
  assert.ok(edgePrompt.includes('[日志](#tab=Log)、[告警记录](#tab=AlarmRecord)、[运行状态](#tab=Running)'))
  assert.match(plainPrompt, /edgeUnsupported/)
  assert.match(plainPrompt, /tabPrompt\.empty/)
})

test('七种状态逐项匹配开场白和三条翻译后的提示示例', () => {
  const localize = key => 'translated-' + key
  for (const [state, edge, branch, prefix, examples] of [
    ['online', false, 'online', 'online', ['todayStatus', 'alarm', 'propertyTrend']],
    ['offline', false, 'offline', 'offline', ['bringOnline', 'reason', 'history']],
    ['notActive', false, 'notActive', 'notActive', ['activate', 'accessConfig', 'firstOnline']],
    [undefined, false, 'default', 'default', ['status', 'alarm', 'accessConfig']],
    ['online', true, 'edgeOnline', 'edge.online', ['health', 'connection', 'logs']],
    ['offline', true, 'edgeOffline', 'edge.offline', ['reason', 'connection', 'logs']],
    ['notActive', true, 'edgeDefault', 'edge.default', ['health', 'backlog', 'logs']],
  ]) {
    const opening = 'DeviceDetail.agent.opening.' + branch
    const prompts = examples.map(key => 'DeviceDetail.agent.prompt.' + prefix + '.' + key)
    assert.deepEqual(agent.getDeviceDetailAgentPromptConfig(state, edge), { opening, prompts })
    assert.equal(agent.buildDeviceDetailAgentOpeningStatement(state, edge, localize), localize(opening))
    assert.deepEqual(agent.buildDeviceDetailAgentPromptExamples(state, edge, localize), prompts.map(localize))
  }
})

test('页签链接兼容别名、协议和异常编码，仅接受同源 URL，区分目标解析与链接识别', () => {
  const tabs = [...visibleTabs, { key: 'custom', label: '实时曲线' }]
  for (const [href, expected, recognized] of [
    ['#tab=Log', 'Log', true], ['#deviceTab=Running', 'Running', true], ['#Running', 'Running', true],
    ['#告警记录', 'AlarmRecord', true], ['https://app.test/#tab=Log', 'Log', true],
    ['https://evil.test/#tab=Log', '', false], ['https://app.test/', '', false],
    ['tab://Log?extra=1', 'Log', true], ['tab://Terminal', 'Terminal', true], ['tab://', '', true],
    ['jetlinks://device-detail/tab/' + encodeURIComponent('告警记录'), 'AlarmRecord', true],
    ['jetlinks://device-detail/tab/%E0%A4%A', '%E0%A4%A', true],
    ['logs', 'Log', true], ['实时曲线', 'custom', true], ['terminal', 'Terminal', false],
    ['unknown-tab', '', false], ['', '', false], ['   ', '', false],
  ]) {
    assert.equal(agent.resolveDeviceAgentLinkTab(href, tabs, 'https://app.test'), expected, href)
    assert.equal(agent.isDeviceAgentTabLink(href, tabs, 'https://app.test'), recognized, href)
  }
})

test('空 ID 不发布快照，名称可省略，主体和工具绑定到当前设备', () => {
  const runtime = { handleClientToolCall() {}, clientToolsName: 'test-tools' }
  assert.equal(agent.buildDeviceDetailAgentParametersSnapshot({ deviceId: '', isEdgeSupported: false, clientToolsVersion: 1, clientToolRuntime: runtime }), undefined)
  const unnamed = agent.buildDeviceDetailAgentParametersSnapshot({
    deviceId: ' d1 ', isEdgeSupported: false, clientToolsVersion: 1, clientToolRuntime: runtime,
  })
  assert.equal(Object.hasOwn(unnamed, 'deviceName'), false)
  assert.equal(Object.hasOwn(unnamed, 'subjectName'), false)
  assert.equal(unnamed.subjectId, 'd1')
  assert.deepEqual(unnamed.referenceProviders, [])
  assert.deepEqual(unnamed.composerAddActions, [])
  const snapshot = agent.buildDeviceDetailAgentParametersSnapshot({
    deviceId: 'd1', deviceName: 'Device 1', isEdgeSupported: false, visibleTabs,
    stateValue: 'online', clientTools: [{ id: 'ordinary' }, { id: 'edge_runtime_summary' }], clientToolsVersion: 2, clientToolRuntime: runtime,
    t: translate,
  })
  assert.equal(snapshot.deviceId, 'd1')
  assert.equal(snapshot.subjectId, 'd1')
  assert.equal(snapshot.subjectType, 'device')
  assert.equal(snapshot.clientToolsVersion, 2)
  assert.equal(snapshot.clientToolHandler, runtime.handleClientToolCall)
  assert.equal(snapshot.clientToolsName, 'test-tools')
  assert.deepEqual(snapshot.clientTools, [{ id: 'ordinary' }])
  assert.equal(snapshot.deviceName, 'Device 1')
  assert.equal(snapshot.subjectName, 'Device 1')
  assert.equal(snapshot['builtinToolGroup.objects.enabled'], true)
  assert.equal(snapshot['builtinToolGroup.media.enabled'], false)
  assert.equal(snapshot['builtinToolGroup.validate.enabled'], false)
})

test('标签保留 0 和 false，按类型、格式值、原值依次解析，提示框展示对象 JSON', () => {
  const boolean = { type: 'boolean', trueText: '是', trueValue: true, falseText: '否', falseValue: false }
  const enumeration = { type: 'enum', elements: [{ text: '零', value: 0 }] }
  for (const [item, formatted, empty, line, tooltip] of [
    ...['', '   ', null, undefined].map(value => [{ key: 'k', value }, value, true, 'k（空）', '空']),
    [{ name: '值', key: 'k', value: 0 }, 0, false, '值：0', '0'],
    [{ key: 'k', value: false }, false, false, 'k：false', 'false'],
    [{ value: true, dataType: boolean }, '是', false, '：是', '是'],
    [{ value: false, dataType: boolean }, '否', false, '：否', '否'],
    [{ value: 0, dataType: enumeration, formatValue: '备用' }, '零', false, '：零', '零'],
    [{ value: '0', dataType: enumeration, formatValue: '备用' }, '备用', false, '：备用', '备用'],
    [{ value: '', formatValue: 0 }, 0, false, '：0', '0'],
    [{ value: { nested: 1 } }, { nested: 1 }, false, '：[object Object]', '{"nested":1}'],
    [{}, undefined, true, '（空）', '空'],
  ]) {
    assert.deepEqual(presentation.formatTagValue(item), formatted)
    assert.equal(presentation.isTagValueEmpty(item), empty)
    assert.equal(presentation.formatTagLine(item, '空'), line)
    assert.equal(presentation.formatTagTooltipValueOnly(item, '空'), tooltip)
  }
})

test('头像优先使用直链，文件 ID 经解析，出错或缺失时回退，状态文本按设备状态翻译', () => {
  const avatar = current => presentation.resolveDeviceAvatarSrc(current, false, 'fallback', id => `file://${id}`)
  assert.equal(avatar(undefined), 'fallback')
  assert.equal(avatar({ photoUrl: '' }), 'fallback')
  assert.equal(avatar({ photoUrl: 'http://photo', devicePhotoUrl: 'other' }), 'http://photo')
  assert.equal(avatar({ photoUrl: 'data:image/png;base64,x' }), 'data:image/png;base64,x')
  assert.equal(avatar({ photoUrl: '/photo.png' }), '/photo.png')
  assert.equal(avatar({ photoUrl: 'file-id' }), 'file://file-id')
  assert.equal(avatar({ devicePhotoUrl: 'device-file' }), 'file://device-file')
  assert.equal(presentation.resolveDeviceAvatarSrc({ photoUrl: 'http://photo' }, true, 'fallback', id => id), 'fallback')
  assert.equal(presentation.getDeviceStatusText('online', translate), 'DashBoard.index.954313-11')
  assert.equal(presentation.getDeviceStatusText('offline', translate), 'DashBoard.index.954313-12')
  assert.equal(presentation.getDeviceStatusText('notActive', translate), 'DashBoard.index.954313-10')
  assert.equal(presentation.getDeviceStatusText('unknown', translate), '')
})

test('内置页签按权限、版本、设备能力及网关类型组合，规则紧跟物模型', () => {
  const base = ['Info', 'Running', 'Metadata', 'Function', 'Log', 'DeviceRelationship', 'DeviceDocument']
  const keys = (device, options = {}) => presentation.buildDeviceDetailBuiltinTabs({
    device, showThreshold: false, isNoCommunity: false, isAdmin: false, applyDashboard: false,
    hasPermission: () => false, t: translate, ...options,
  }).map(item => item.key)
  const rules = [...base.slice(0, 3), 'AlarmConfig', ...base.slice(3)]
  const features = ['deviceShadow-manager', 'supportFirmware', 'transparentCodec', 'diffMetadataSameProduct'].map(id => ({ id }))
  const gateway = { deviceType: { value: 'gateway' } }
  const full = { showThreshold: true, isNoCommunity: true, isAdmin: true, applyDashboard: true, hasPermission: () => true }
  assert.deepEqual(keys(undefined), base)
  for (const protocol of ['', 'modbus-tcp', 'opc-ua']) assert.deepEqual(keys({ protocol }), base)
  assert.deepEqual(keys({ protocol: 'mqtt' }), [...base, 'Diagnose'])
  assert.deepEqual(keys(gateway, { isAdmin: true }), [...base, 'ChildDevice'])
  for (const accessProvider of ['agent-device-gateway', 'agent-media-device-gateway']) {
    assert.deepEqual(keys({ accessProvider }), [...base, 'Terminal'])
    assert.deepEqual(keys({ ...gateway, accessProvider }), [...base, 'Child', 'Terminal'])
    assert.deepEqual(keys({ ...gateway, accessProvider, protocol: 'mqtt', features }, full), [
      ...rules, 'AlarmRecord', 'Invalid', 'CardManagement', 'Shadow', 'Firmware', 'Diagnose', 'Parsing',
      'Child', 'MetadataMap', 'Terminal', 'VisionModel', 'Dashboard',
    ])
  }
  assert.deepEqual(keys({ features }, { ...full, isNoCommunity: false }),
    [...rules, 'AlarmRecord', 'Parsing', 'MetadataMap', 'Dashboard'])
  assert.deepEqual(keys({ features }, { ...full, hasPermission: () => false }),
    [...rules, 'Shadow', 'Parsing', 'MetadataMap', 'Dashboard'])
  assert.deepEqual(keys({}, { ...full, showThreshold: false }), [...base, 'CardManagement', 'Dashboard'])
  for (const [code, expected] of [
    ['rule-engine/Alarm/Log:view', ['AlarmRecord', 'Invalid']],
    ['iot-card/CardManagement:view', ['CardManagement']],
    ['device/Firmware:view', ['Firmware']],
  ]) {
    assert.deepEqual(keys({ features: [{ id: 'supportFirmware' }] }, {
      showThreshold: true, isNoCommunity: true, hasPermission: permission => permission === code,
    }), [...rules, ...expected])
  }
})

const tabsOf = keys => keys.map(key => ({ key, tab: key }))

test('页签排序保留无 Info 的原序，移动接入入口、聚合运行诊断物模型并移除 Info', () => {
  const ordered = keys => presentation.orderBuiltinDeviceDetailTabs(keys && tabsOf(keys)).map(item => item.key)
  assert.deepEqual(ordered(undefined), [])
  assert.deepEqual(ordered([]), [])
  assert.deepEqual(ordered(['Metadata', 'Log', 'Diagnose', 'Running']), ['Metadata', 'Log', 'Diagnose', 'Running'])
  assert.deepEqual(ordered(['Info', 'Log']), ['Log'])
  assert.deepEqual(ordered(['Log', 'Info', 'Function', 'DeviceAccess', 'DeviceDetail']),
    ['Log', 'DeviceDetail', 'DeviceAccess', 'Function'])
  assert.deepEqual(ordered(['Info', 'Metadata', 'Running', 'Diagnose', 'DeviceAccess', 'Log']),
    ['Running', 'Diagnose', 'Metadata', 'DeviceAccess', 'Log'])
  assert.deepEqual(ordered(['Info', 'Metadata', 'Log', 'DeviceAccess', 'Running', 'Diagnose', 'DeviceDetail']),
    ['DeviceDetail', 'Running', 'Diagnose', 'Metadata', 'DeviceAccess', 'Log'])
})

test('默认页签优先恢复有效别名，忽略 Info，按在线状态及可用项回退', () => {
  const choose = (stateValue, requestedTab, keys = ['Info', 'Log', 'Running', 'Diagnose']) =>
    presentation.resolveDefaultDeviceDetailTabKey({
      orderedTabs: tabsOf(keys), stateValue, requestedTab, normalizeTabKey: agent.normalizeDeviceAgentTabKey,
    })
  assert.equal(choose('online'), 'Running')
  assert.equal(choose('offline'), 'Diagnose')
  assert.equal(choose('offline', 'Info'), 'Diagnose')
  assert.equal(choose('offline', 'logs'), 'Log')
  assert.equal(choose('online', '设备接入'), 'Diagnose')
  assert.equal(choose('offline', 'missing', ['Log', 'Running']), 'Running')
  assert.equal(choose('offline', undefined, ['Info', 'Metadata', 'Log']), 'Metadata')
  assert.equal(choose('online', undefined, ['Info']), 'Running')
})

test('聚合处理优先于扩展布局，仪表盘与普通内容保留各自滚动样式', () => {
  const style = (activeTabKey, hasActiveExtension, isProcessingEntryActive) => presentation.buildDeviceDetailContentStyle({
    hasMultiProcessingSections: true, isProcessingEntryActive, hasActiveExtension, activeTabKey,
  })
  assert.deepEqual(style('metrics', true, true),
    { height: '100%', minHeight: '0', padding: '0 var(--space-4) var(--space-4)', overflow: 'auto' })
  assert.deepEqual(style('ext', true, false), { height: '100%', minHeight: '0', padding: '0', overflow: 'auto' })
  assert.deepEqual(style('Dashboard', false, false), { height: '100%', padding: '0', overflow: 'hidden' })
  assert.deepEqual(style('Running', false, false), { height: '100%', padding: '24px', overflowY: 'auto' })
})

const device = (id, name = id, extra = {}) => ({
  id,
  name,
  productId: 'product',
  protocol: 'mqtt',
  metadata: '{"properties":[]}',
  state: { value: 'offline', text: 'offline' },
  ...extra,
})

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function replaceGlobal(t, key, value) {
  // 一个用例可能创建多个真实 AI 环境，只由首次安装者恢复原始描述符。
  if (globalThis[key] === value) return
  const original = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, key, original)
    else delete globalThis[key]
  })
}

function createEnvironment(t, options = {}) {
  const detailRequests = []
  const deployRequests = []
  const disconnectRequests = []
  const modifyRequests = []
  const imageReads = []
  const agentRequests = []
  const messages = []
  const releases = []
  const prepares = []
  const queries = []
  const runtimes = []
  const productJumps = []
  const routerReplaces = []
  const eventCallbacks = new Map()
  const subscriptions = []
  const route = vue.reactive({
    matched: [{ name: 'device/Instance/Detail' }],
    params: { id: 'A' },
    query: {},
  })

  const api = {
    detail(id) {
      const request = deferred()
      const entry = {
        id,
        ...request,
        reply(name = id, extra = {}) {
          request.resolve({ status: 200, result: device(id, name, extra) })
        },
      }
      detailRequests.push(entry)
      return request.promise
    },
    _deploy(id) {
      const request = deferred()
      deployRequests.push({ id, ...request })
      return request.promise
    },
    _disconnect(id) {
      const request = deferred()
      disconnectRequests.push({ id, ...request })
      return request.promise
    },
    modifyByDeviceId(id, payload) {
      const request = deferred()
      modifyRequests.push({ id, payload, ...request })
      return request.promise
    },
  }

  const comm = {
    getFileReadUrl: url => url,
    getFileUrlById: id => `file://${id}`,
    existsAiAgentSupport: () => Promise.resolve(options.aiSupported !== false),
    queryAgentList: (_pagePoint, clientId) => {
      const request = deferred()
      agentRequests.push({ clientId, ...request })
      return request.promise
    },
  }

  const eventEmitter = {
    emit(name, callback) {
      if (!eventCallbacks.has(name)) eventCallbacks.set(name, [])
      eventCallbacks.get(name).push(callback)
    },
    subscribe() {},
    unSubscribe() {},
  }

  const wsClient = {
    getWebSocket(_key, _topic, { deviceId }) {
      return {
        subscribe(callback) {
          const session = {
            deviceId,
            unsubscriptions: 0,
            push(type) { callback({ payload: { value: { type } } }) },
            unsubscribe() { session.unsubscriptions += 1 },
          }
          subscriptions.push(session)
          return session
        },
      }
    },
  }

  const fakeAiStore = vue.reactive({
    agentList: [],
    parameters: {},
    activeClientId: '',
    pendingClientId: '',
    showAiButton: false,
    prepares,
    queries,
    prepareAgentConversation(clientId, parameters) {
      prepares.push({ clientId, parameters })
      this.pendingClientId = clientId
      this.parameters = parameters
    },
    queryAgent(clientId, parameters) {
      queries.push({ clientId, parameters })
      this.activeClientId = clientId
      this.pendingClientId = ''
      this.parameters = parameters
      this.agentList = [{}]
      return Promise.resolve()
    },
    releaseAgentConversation(clientId) {
      releases.push(clientId)
      this.activeClientId = ''
      this.pendingClientId = ''
      this.showAiButton = false
      this.agentList = []
      this.parameters = {}
    },
  })

  const runtimeFactory = () => {
    const runtime = {
      clientTools: options.clientTools ?? [],
      clientToolsVersion: 1,
      clientToolsName: 'test-device-tools',
      clientToolsDescription: 'test tools',
      handleClientToolCall() {},
      unsubscriptions: 0,
      toolCallbacks: [],
      subscribeClientTools(callback) {
        runtime.toolCallbacks.push(callback)
        return () => { runtime.unsubscriptions++ }
      },
      dispose() { runtime.disposed = true },
      disposed: false,
    }
    runtimes.push(runtime)
    return runtime
  }

  // 真实 AI Store 在模块加载后替换同一闭包引用，Hook 仍通过统一 store 入口获取它。
  let aiStore = fakeAiStore
  const moduleOverrides = {
    vue,
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({
        replace(value) {
          routerReplaces.push(value)
        },
      }),
    },
    '../api/instance': api,
    '../../../../api/instance': api,
    '@jetlinks-web/core': { wsClient },
    '@jetlinks-web/utils': {
      onlyMessage(message, type) { messages.push({ message, type }) },
      getBase64ByImg(file, callback) { imageReads.push({ file, callback }) },
      EventEmitter: eventEmitter,
    },
    '@jetlinks-web/hooks': { useRouterParams: () => ({ params: vue.ref({}) }) },
    '@jetlinks-web-core/store': {
      useAIStore: () => aiStore,
      useMenuStore: () => ({ jumpPage: (...args) => productJumps.push(args) }),
      useUserStore: () => ({ isAdmin: false }),
      useSystemStore: () => (options.system ?? { showThreshold: false }),
      useAuthStore: () => ({ hasPermission: () => false }),
    },
    '@jetlinks-web-core/hooks': { useRegistryOptions: ({ baseOptions }) => ({ mergedOptions: baseOptions }) },
    '@jetlinks-web-core/api/comm': comm,
    '@jetlinks-web-core/services/file-address': { getFileReadUrl: comm.getFileReadUrl, getFileReadFallbackUrl: () => '' },
    '@jetlinks-web-core/hooks/useFileReadImage': { useFileReadImage: raw => { const phase = vue.ref('primary'); const value = vue.computed(() => typeof raw === 'function' ? raw() : raw); return { src: vue.computed(() => phase.value === 'failed' ? '' : value.value), referrerpolicy: vue.computed(() => undefined), handleError() { phase.value = 'failed'; return true } } } },
    '@jetlinks-web-core/utils/utils': { openEdgeUrl: async () => {}, isNoCommunity: false },
    '../../../../assets': { device: { deviceCard: 'device-card', button: 'refresh-icon' } },
    '@device-manager-ui/utils/dashboardProject': { isApplyDashboard: () => false },
    '../../list/hooks/useIotDeviceRouting': { resolveIotProjectId: () => 'P' },
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: { getResourceItem: () => undefined } },
    '../../list/hooks/useDeviceDetailTabs': {
      useDeviceDetailTabs: () => vue.ref(options.extensions ?? []),
    },
    './asyncComponent': { tabs: { Running: {}, Metadata: {}, Child: {} } },
    './edgeDiagnosisTool': {
      isEdgeDiagnosisAccessProvider: provider => provider === 'agent-device-gateway' || provider === 'agent-media-device-gateway',
    },
    './agentDiagnosisManual': {
      buildEdgeDiagnosisClientToolsDescription: edge => edge ? 'edge tools' : 'no edge tools',
      createEdgeDiagnosisWorkflowGuides: () => [{ id: 'edge-diagnosis' }],
      isEdgeDiagnosisToolId: id => id === 'edge_runtime_summary',
    },
    './clientTools': options.realTools ?? { createDeviceDetailClientToolRuntime: runtimeFactory },
  }
  const modules = runtimeModules(moduleOverrides)
  const pinia = createPinia()

  if (options.realAi) {
    replaceGlobal(t, 'ref', vue.ref)
    const aiModule = modules.load('../../jetlinks-web-core/src/store/ai.ts')
    aiStore = aiModule.useAIStore(pinia)
    t.after(aiStore.$onAction(({ name, args: [clientId, parameters] }) => {
      if (name === 'prepareAgentConversation') prepares.push({ clientId, parameters })
      if (name === 'queryAgent') queries.push({ clientId, parameters })
      if (name === 'releaseAgentConversation') releases.push(clientId)
    }))
  }

  const instanceStore = modules.load('store/instance.ts').useInstanceStore(pinia)
  const { useDeviceInstanceDetail } = modules.load('views/device/Instance/Detail/useDeviceInstanceDetail.ts')

  function mount(optionsOrId = {}) {
    const hookOptions = typeof optionsOrId === 'string' ? { deviceId: optionsOrId } : optionsOrId
    const { renderer, root } = createComponentRenderer()
    const visible = vue.ref(true)
    let state
    const Detail = vue.defineComponent({
      setup() {
        state = useDeviceInstanceDetail(hookOptions, options.onChanged)
        return () => vue.h('div')
      },
    })
    const app = renderer.createApp({
      render: () => vue.h(vue.KeepAlive, null, { default: () => visible.value ? vue.h(Detail) : null }),
    })
    app.use(pinia)
    app.mount(root)
    t.after(() => { if (root.children.length) app.unmount() })
    return {
      state,
      visible,
      unmount: () => app.unmount(),
      async show(value) {
        visible.value = value
        await flush()
      },
    }
  }

  return {
    api,
    modules,
    moduleOverrides,
    route,
    pinia,
    instanceStore,
    mount,
    detailRequests,
    deployRequests,
    disconnectRequests,
    modifyRequests,
    imageReads,
    agentRequests,
    messages,
    releases,
    prepares,
    queries,
    runtimes,
    subscriptions,
    productJumps,
    routerReplaces,
    eventCallbacks,
    aiStore,
  }
}

function resolveWrite(request, response = { status: 200, success: true }) {
  request.resolve(response)
}

// contentOnly 只应渲染内容。AI 运行时和共享会话属于外层宿主，写操作仍要刷新并通知宿主。
test('contentOnly 嵌入模式不接管外层 AI，写操作仍刷新详情并通知 onChanged', async t => {
  const changed = []
  const e = createEnvironment(t, { onChanged: id => changed.push(id) })
  const outerHandler = () => {}
  e.aiStore.parameters = { deviceId: 'outer', markdownLinkHandler: outerHandler }
  const parameterSnapshot = parameters => ({
    deviceId: parameters?.deviceId,
    keepsOuterHandler: parameters?.markdownLinkHandler === outerHandler,
    hasClientToolHandler: typeof parameters?.clientToolHandler === 'function',
  })
  const view = e.mount({ deviceId: 'A', contentOnly: true })
  e.detailRequests[0].reply()
  await flush()
  const beforeWrites = {
    prepares: e.prepares.length,
    queries: e.queries.length,
    runtimes: e.runtimes.length,
    parameters: parameterSnapshot(e.aiStore.parameters),
  }

  const action = view.state.handleAction()
  assert.equal(e.deployRequests.length, 1)
  resolveWrite(e.deployRequests[0])
  await flush()
  assert.equal(e.detailRequests.length, 2)
  e.detailRequests[1].reply()
  await action

  const disconnect = view.state.handleDisconnect()
  assert.equal(e.disconnectRequests.length, 1)
  resolveWrite(e.disconnectRequests[0])
  await flush()
  assert.equal(e.detailRequests.length, 3)
  e.detailRequests[2].reply()
  await disconnect

  const afterWrites = { changed: [...changed], releases: [...e.releases] }
  view.unmount()
  assert.deepEqual({ beforeWrites, afterWrites, parametersAfterUnmount: parameterSnapshot(e.aiStore.parameters) }, {
    beforeWrites: {
      prepares: 0,
      queries: 0,
      runtimes: 0,
      parameters: { deviceId: 'outer', keepsOuterHandler: true, hasClientToolHandler: false },
    },
    afterWrites: { changed: ['A', 'A'], releases: [] },
    parametersAfterUnmount: { deviceId: 'outer', keepsOuterHandler: true, hasClientToolHandler: false },
  })
})

// 真实 AI Store 的 queryVersion 只有释放在途会话才会使迟到列表失效。
test('KeepAlive 停用取消本实例在途 queryAgent，恢复后重新接管且保留会话所有权', async t => {
  const e = createEnvironment(t, { realAi: true })
  const view = e.mount({ deviceId: 'A' })
  e.detailRequests[0].reply()
  await flush()
  assert.equal(e.agentRequests.length, 1)

  await view.show(false)
  e.agentRequests[0].resolve({ success: true, result: [{}] })
  await flush()
  const afterLateQuery = {
    showAiButton: e.aiStore.showAiButton,
    activeClientId: e.aiStore.activeClientId,
    clientToolHandler: e.aiStore.parameters.clientToolHandler,
  }

  await view.show(true)
  await flush()
  if (e.agentRequests[1]) e.agentRequests[1].resolve({ success: true, result: [{}] })
  await flush()
  const afterResume = {
    requests: e.agentRequests.length,
    showAiButton: e.aiStore.showAiButton,
    activeClientId: e.aiStore.activeClientId,
    deviceId: e.aiStore.parameters.deviceId,
  }

  await view.show(false)
  e.aiStore.releaseAgentConversation('deviceDetailChat')
  await view.show(true)
  await flush()
  if (e.agentRequests[2]) e.agentRequests[2].resolve({ success: true, result: [{}] })
  await flush()
  assert.deepEqual({ afterLateQuery, afterResume, afterReclaim: {
    requests: e.agentRequests.length,
    showAiButton: e.aiStore.showAiButton,
    deviceId: e.aiStore.parameters.deviceId,
    hasClientToolHandler: typeof e.aiStore.parameters.clientToolHandler === 'function',
  } }, {
    afterLateQuery: { showAiButton: false, activeClientId: '', clientToolHandler: undefined },
    afterResume: { requests: 2, showAiButton: true, activeClientId: 'deviceDetailChat', deviceId: 'A' },
    afterReclaim: { requests: 3, showAiButton: true, deviceId: 'A', hasClientToolHandler: true },
  })
})

test('名称保存防重入，切设备后旧响应不能解锁或关闭新设备编辑器', async t => {
  const changed = []
  const e = createEnvironment(t, { onChanged: id => changed.push(id) })
  const view = e.mount({})
  e.detailRequests[0].reply('A')
  await flush()

  view.state.isEditingName.value = true
  view.state.onNameInput({ target: { innerText: 'A-renamed' } })
  const saveA = view.state.handleSaveName()
  const duplicateA = view.state.handleSaveName()
  const duplicateCount = e.modifyRequests.length

  e.route.params.id = 'B'
  await flush()
  e.detailRequests[1].reply('B')
  await flush()
  const savingAfterSwitch = view.state.savingName.value
  view.state.isEditingName.value = true
  view.state.onNameInput({ target: { innerText: 'B-renamed' } })
  const saveB = view.state.handleSaveName()
  const requestsAfterB = e.modifyRequests.length

  for (const request of e.modifyRequests.filter(item => item.id === 'A')) resolveWrite(request)
  await flush()
  const afterOldResponse = {
    savingName: view.state.savingName.value,
    isEditingName: view.state.isEditingName.value,
    changed: [...changed],
    successMessages: e.messages.filter(item => item.message === 'Save.index.902471-16').length,
  }

  const bRequest = e.modifyRequests.find(item => item.id === 'B')
  if (bRequest) resolveWrite(bRequest)
  await flush()
  if (e.detailRequests[2]) e.detailRequests[2].reply('B-renamed')
  await Promise.all([saveA, duplicateA, saveB])
  assert.deepEqual({ duplicateCount, savingAfterSwitch, requestsAfterB, afterOldResponse, final: {
    isEditingName: view.state.isEditingName.value,
    changed: [...changed],
    successMessages: e.messages.filter(item => item.message === 'Save.index.902471-16').length,
  } }, {
    duplicateCount: 1,
    savingAfterSwitch: false,
    requestsAfterB: 2,
    afterOldResponse: { savingName: true, isEditingName: true, changed: [], successMessages: 0 },
    final: { isEditingName: false, changed: ['B'], successMessages: 1 },
  })
})

test('启停与断连共享并发锁，切设备后旧响应不吐司，停用态直接拦截', async t => {
  const changed = []
  const e = createEnvironment(t, { onChanged: id => changed.push(id) })
  const view = e.mount({})
  e.detailRequests[0].reply('A')
  await flush()

  const deploy = view.state.handleAction()
  const duplicateDeploy = view.state.handleAction()
  const concurrentDisconnect = view.state.handleDisconnect()
  const concurrentCounts = { deploy: e.deployRequests.length, disconnect: e.disconnectRequests.length }

  e.route.params.id = 'B'
  await flush()
  e.detailRequests[1].reply('B')
  await flush()
  for (const request of e.deployRequests) resolveWrite(request)
  for (const request of e.disconnectRequests) resolveWrite(request)
  await deploy
  await duplicateDeploy
  await concurrentDisconnect
  const afterOldAction = {
    successMessages: e.messages.filter(item => item.message === 'Detail.index.957187-27').length,
    changed: [...changed],
  }

  const failedDisconnect = view.state.handleDisconnect()
  const disconnectBeforeFailure = e.disconnectRequests.length
  e.disconnectRequests.at(-1).reject(new Error('disconnect failed'))
  await assert.rejects(failedDisconnect, /disconnect failed/)
  const retryDisconnect = view.state.handleDisconnect()
  const retryCount = e.disconnectRequests.length
  resolveWrite(e.disconnectRequests.at(-1))
  await flush()
  if (e.detailRequests[2]) e.detailRequests[2].reply('B')
  await retryDisconnect

  await view.show(false)
  const hiddenAction = view.state.handleAction()
  const hiddenDisconnect = view.state.handleDisconnect()
  for (const request of e.deployRequests.slice(2)) resolveWrite(request)
  for (const request of e.disconnectRequests.slice(2)) resolveWrite(request)
  await Promise.all([hiddenAction, hiddenDisconnect])
  const hiddenCounts = { deploy: e.deployRequests.length, disconnect: e.disconnectRequests.length }
  assert.deepEqual({ concurrentCounts, afterOldAction, disconnectBeforeFailure, retryCount, hiddenCounts }, {
    concurrentCounts: { deploy: 1, disconnect: 0 },
    afterOldAction: { successMessages: 0, changed: [] },
    disconnectBeforeFailure: 1,
    retryCount: 2,
    hiddenCounts: { deploy: 1, disconnect: 2 },
  })
})

test('同 ID 双实例交替挂载时旧 WebSocket 推送不能改写新所有者，最终卸载清空 current 与 detail', async t => {
  const e = createEnvironment(t)
  const first = e.mount('A')
  e.detailRequests[0].reply('A1')
  await flush()
  const second = e.mount('A')
  e.detailRequests[1].reply('A2')
  await flush()
  assert.equal(e.subscriptions.length, 2)
  assert.equal(e.instanceStore.current.state.value, 'offline')

  e.subscriptions[0].push('online')
  const afterOldPush = e.instanceStore.current.state.value
  e.subscriptions[1].push('online')
  const afterNewPush = e.instanceStore.current.state.value

  first.unmount()
  assert.equal(e.instanceStore.current.id, 'A')
  second.unmount()
  assert.deepEqual({ afterOldPush, afterNewPush, current: e.instanceStore.current, detail: e.instanceStore.detail }, {
    afterOldPush: 'offline',
    afterNewPush: 'online',
    current: {},
    detail: {},
  })
})

test('A→B→A 切回拒绝第一轮 A 和 B 的迟到刷新，最终只释放新 A', async t => {
  const e = createEnvironment(t)
  const view = e.mount()
  const pending = []
  for (const [index, id] of ['A', 'B', 'A'].entries()) {
    e.route.params.id = id
    await flush()
    const request = e.detailRequests.at(-1)
    assert.equal(request.id, id)
    request.reply(id + index)
    await flush()
    assert.equal(e.instanceStore.current.name, id + index)
    assert.equal(e.aiStore.parameters.subjectName, id + index)
    if (index < 2) pending.push({ refresh: view.state.handleRefresh(), request: e.detailRequests.at(-1) })
  }
  const current = e.instanceStore.current
  const parameters = e.aiStore.parameters
  for (const { request, refresh } of pending.reverse()) {
    request.reply('stale')
    await refresh
  }
  e.subscriptions[0].push('online')
  assert.equal(e.instanceStore.current, current)
  assert.equal(current.state.value, 'offline')
  assert.equal(e.aiStore.parameters, parameters)
  assert.deepEqual(e.messages, [])
  assert.deepEqual(e.releases, [])
  view.unmount()
  assert.deepEqual(e.instanceStore.current, {})
  assert.deepEqual(e.instanceStore.detail, {})
  assert.deepEqual(e.aiStore.parameters, {})
  assert.deepEqual(e.releases, ['deviceDetailChat'])
})

test('A、B、新 A 交替挂载，旧实例卸载不能释放接管者的详情或助手', async t => {
  const e = createEnvironment(t)
  const mount = async (id, name) => {
    const view = e.mount(id)
    e.detailRequests.at(-1).reply(name)
    await flush()
    return view
  }
  const a = await mount('A', 'first')
  const b = await mount('B', 'second')
  const bCurrent = e.instanceStore.current, bParams = e.aiStore.parameters
  assert.equal(bParams.subjectName, 'second')
  a.unmount()
  await flush()
  assert.equal(e.instanceStore.current, bCurrent)
  assert.equal(e.aiStore.parameters, bParams)
  const next = await mount('A', 'third')
  const current = e.instanceStore.current, parameters = e.aiStore.parameters
  assert.equal(current.name, 'third')
  assert.equal(parameters.subjectName, 'third')
  assert.notEqual(parameters.markdownLinkHandler, bParams.markdownLinkHandler)
  b.unmount()
  await flush()
  assert.equal(e.instanceStore.current, current)
  assert.equal(e.aiStore.parameters, parameters)
  assert.deepEqual(e.releases, [])
  assert.deepEqual(e.runtimes.map(item => item.disposed), [true, true, false])
  next.unmount()
  assert.deepEqual(e.instanceStore.current, {})
  assert.deepEqual(e.instanceStore.detail, {})
  assert.deepEqual(e.aiStore.parameters, {})
  assert.deepEqual(e.releases, ['deviceDetailChat'])
  assert.deepEqual(e.runtimes.map(item => item.unsubscriptions), [1, 1, 1])
})

// 编译入口和三个直接子组件，在同一棵渲染树检查真实 DOM 标记与模板 ref。
for (const contentOnly of [false, true]) {
  test('真实详情 SFC ' + (contentOnly ? '嵌入' : '独立') + '模式渲染、公开方法与写后 changed', async t => {
    const e = createEnvironment(t)
    e.aiStore.parameters = { deviceId: 'outer', markdownLinkHandler() {} }
    const outer = e.aiStore.parameters
    const components = detailComponents(t, e.moduleOverrides, [
      'DeviceInstanceDetailHeader', 'DeviceInstanceDetailContent', 'DeviceInstanceDetailOverlays',
    ])
    const Detail = components.component('views/device/Instance/Detail/index.vue')
    const { renderer, root } = createComponentRenderer()
    const exposed = vue.ref(), changed = []
    const app = renderer.createApp({
      render: () => vue.h(Detail, { deviceId: 'B', contentOnly, ref: exposed, onChanged: id => changed.push(id) }),
    })
    app.component('j-page-container', {
      setup(_, { slots }) { return () => vue.h('div', [slots.title?.(), slots.extra?.(), slots.default?.()]) },
    })
    for (const name of ['full-page', 'a-space', 'a-button', 'a-tooltip', 'a-tabs', 'a-tab-pane', 'a-alert',
      'a-badge', 'a-tag', 'a-popover', 'AIcon', 'j-permission-button', 'j-ellipsis', 'RegistryComponent']) {
      app.component(name, shell(name))
    }
    app.use(e.pinia)
    app.mount(root)
    t.after(() => { if (root.children.length) app.unmount() })
    const count = name => walk(root, node => node.props.class?.split(' ').includes(name)).length
    assert.equal(count('device-detail-content-wrap--skeleton'), 1)
    assert.equal(e.detailRequests[0].id, 'B')
    e.detailRequests[0].reply()
    await flush()
    assert.equal(count('device-detail-content-wrap--skeleton'), 0)
    assert.equal(count('device-detail-title-row'), contentOnly ? 0 : 1)
    assert.equal(count('device-instance-detail-content'), 1)
    assert.equal(count('device-instance-detail-content--embedded'), contentOnly ? 1 : 0)
    assert.equal(count('device-photo-file-input'), 1)
    const api = exposed.value
    assert.equal(api.refresh, api.handleRefresh)
    api.jumpProduct()
    assert.deepEqual(e.productJumps, [['device/Product/Detail', { params: { id: 'product' } }]])
    const refresh = api.refresh()
    assert.equal(e.detailRequests.length, 2)
    e.detailRequests[1].reply()
    await refresh
    assert.deepEqual(changed, [])
    for (const [method, requests] of [['handleAction', e.deployRequests], ['handleDisconnect', e.disconnectRequests]]) {
      const write = api[method]()
      assert.equal(requests[0].id, 'B')
      resolveWrite(requests[0])
      await flush()
      assert.equal(e.detailRequests.length, changed.length + 3)
      assert.equal(e.detailRequests.at(-1).id, 'B')
      e.detailRequests.at(-1).reply()
      await write
    }
    assert.deepEqual(changed, ['B', 'B'])
    if (contentOnly) {
      assert.equal(e.aiStore.parameters, outer)
      assert.deepEqual([e.prepares.length, e.queries.length, e.runtimes.length], [0, 0, 0])
    } else {
      assert.equal(e.aiStore.parameters.deviceId, 'B')
      assert.equal(e.queries.length, 1)
    }
    app.unmount()
    assert.deepEqual(e.releases, contentOnly ? [] : ['deviceDetailChat'])
    if (contentOnly) assert.equal(e.aiStore.parameters, outer)
  })
}

test('contentOnly true→false→true 动态切换只创建并释放本实例助手运行时', async t => {
  const e = createEnvironment(t)
  const props = vue.reactive({ deviceId: 'A', contentOnly: true })
  const view = e.mount(props)
  e.detailRequests[0].reply('A')
  await flush()
  assert.equal(e.runtimes.length, 0)
  for (const takeover of [false, true]) {
    props.contentOnly = false
    await flush()
    assert.equal(e.runtimes.length, takeover ? 2 : 1)
    assert.equal(e.queries.length, e.runtimes.length)
    assert.equal(e.aiStore.parameters.subjectId, 'A')
    if (takeover) e.aiStore.parameters = { deviceId: 'A', markdownLinkHandler() {} }
    const owner = e.aiStore.parameters
    props.contentOnly = true
    await flush()
    assert.equal(e.runtimes.at(-1).disposed, true)
    assert.equal(e.runtimes.at(-1).unsubscriptions, 1)
    assert.deepEqual(e.releases, ['deviceDetailChat'])
    if (takeover) assert.equal(e.aiStore.parameters, owner)
    else assert.deepEqual(e.aiStore.parameters, {})
  }
  const outer = e.aiStore.parameters
  view.unmount()
  assert.equal(e.aiStore.parameters, outer)
  assert.deepEqual(e.releases, ['deviceDetailChat'])
  assert.deepEqual(e.runtimes.map(item => item.unsubscriptions), [1, 1])
})

for (const transition of ['切换设备', 'KeepAlive 停用']) {
  test('等待扩展页签刷新期间' + transition + '，子组件迟到返回不弹刷新提示', async t => {
    const e = createEnvironment(t, { extensions: [{ key: 'ext', label: () => '扩展' }] })
    e.route.query.tab = 'ext'
    const view = e.mount()
    e.detailRequests[0].reply()
    await flush()
    const child = deferred()
    let calls = 0
    view.state.componentRef.value = { handleRefresh() { calls++; return child.promise } }
    const refresh = view.state.handleRefresh()
    e.detailRequests[1].reply()
    await flush()
    assert.equal(calls, 1)
    assert.deepEqual(e.messages, [])
    if (transition === '切换设备') {
      e.route.params.id = 'B'
      await flush()
      assert.equal(e.detailRequests[2].id, 'B')
      e.detailRequests[2].reply()
      await flush()
    } else {
      await view.show(false)
    }
    child.resolve()
    await refresh
    assert.deepEqual(e.messages, [])
  })
}

test('照片与标签保存关闭面板，回读成功后通知宿主，停用时均不回读', async t => {
  const changed = []
  const e = createEnvironment(t, { onChanged: id => changed.push(id) })
  const view = e.mount('B')
  const { state } = view
  e.detailRequests[0].reply()
  await flush()
  state.photoTempSrc.value = 'data:image/example'
  state.avatarError.value = true
  const panels = [
    [state.photoPanelVisible, state.handlePhotoPanelSaved],
    [state.tagsPanelVisible, state.handleTagsPanelSave],
  ]
  for (const [index, [visible, save]] of panels.entries()) {
    visible.value = true
    const saving = save()
    assert.equal(visible.value, false)
    assert.equal(state.photoTempSrc.value, undefined)
    assert.equal(state.avatarError.value, false)
    assert.equal(e.detailRequests.length, index + 2)
    assert.equal(changed.length, index)
    assert.equal(e.detailRequests.at(-1).id, 'B')
    e.detailRequests.at(-1).reply('saved-' + index)
    await saving
    assert.equal(e.instanceStore.current.name, 'saved-' + index)
    assert.equal(changed.length, index + 1)
  }
  await view.show(false)
  for (const [, save] of panels) await save()
  assert.equal(e.detailRequests.length, 3)
  assert.deepEqual(changed, ['B', 'B'])
})

test('名称为空或超长时提示并保留编辑器，去空格后未改名时静默关闭', async t => {
  const e = createEnvironment(t)
  const { state } = e.mount('A')
  e.detailRequests[0].reply()
  await flush()
  state.isEditingName.value = true
  for (const [innerText, message] of [['   ', 'Save.index.902471-7'], ['x'.repeat(65), 'Save.index.902471-3'], [' A ', undefined]]) {
    state.onNameInput({ target: { innerText } })
    await state.handleSaveName()
    assert.equal(state.isEditingName.value, Boolean(message))
    assert.equal(state.savingName.value, false)
    assert.deepEqual(e.messages.splice(0), message ? [{ message, type: 'error' }] : [])
  }
  assert.equal(e.modifyRequests.length, 0)
  assert.equal(e.detailRequests.length, 1)
})

test('助手只导航可见页签，空协议目标不处理，不可见的 Terminal 由宿主消费', async t => {
  const e = createEnvironment(t, { realAi: true })
  e.mount('A')
  e.detailRequests[0].reply()
  await flush()
  e.agentRequests[0].resolve({ success: true, result: [{}] })
  await flush()
  const handler = e.aiStore.parameters.markdownLinkHandler
  let prevented = 0
  const link = href => handler({ href, event: { preventDefault() { prevented++ } } })
  assert.equal(e.instanceStore.tabActiveKey, 'Diagnose')
  assert.equal(link('#tab=Running'), true)
  assert.equal(prevented, 1)
  assert.equal(link('tab://'), false)
  assert.equal(link('tab://Terminal'), true)
  assert.equal(prevented, 1)
  assert.equal(e.instanceStore.tabActiveKey, 'Running')
  assert.deepEqual(e.routerReplaces, [{ query: { tab: 'Running' } }])
})

// 直接观测 Agent 的导航回调，防止下游 hasTab 再次过滤而掩盖一次错误调用。
test('不可见协议链接不会调用传入的导航回调', t => {
  const e = createEnvironment(t)
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const navigations = []
  const { useDeviceInstanceDetailAgent } = e.modules.load(detail + 'useDeviceInstanceDetailAgent.ts')
  const session = scope.run(() => useDeviceInstanceDetailAgent({
    enabled: () => true, isActive: () => true, getDevice: () => device('A'), getResolvedDeviceId: () => 'A',
    getVisibleTabs: () => visibleTabs, hasTab: key => visibleTabs.some(tab => tab.key === key),
    onNavigateTab: key => navigations.push(key), referenceProviders: vue.ref([]), composerAddActions: vue.ref([]),
    t: translate,
  }))
  session.prepare('A')
  session.sync()
  const handler = e.aiStore.parameters.markdownLinkHandler
  const event = { preventDefault: t.mock.fn() }
  assert.equal(handler({ href: 'tab://Terminal', event }), true)
  assert.equal(handler({ href: 'tab://', event }), false)
  assert.deepEqual(navigations, [])
  assert.equal(event.preventDefault.mock.callCount(), 0)
  assert.equal(handler({ href: '#tab=Log', event }), true)
  assert.deepEqual(navigations, ['Log'])
  assert.equal(event.preventDefault.mock.callCount(), 1)
})

test('异步图片读取在切设备或 KeepAlive 停用后不显示裁剪面板', async t => {
  const e = createEnvironment(t)
  const view = e.mount({})
  e.detailRequests[0].reply('A')
  await flush()

  const inputA = { files: [{}], value: 'selected' }
  view.state.handlePhotoFileSelected({ target: inputA })
  assert.equal(e.imageReads.length, 1)
  e.route.params.id = 'B'
  await flush()
  e.detailRequests[1].reply('B')
  await flush()
  e.imageReads[0].callback('data:image/a')
  const afterSwitch = { visible: view.state.photoPanelVisible.value, temp: view.state.photoTempSrc.value }

  const inputB = { files: [{}], value: 'selected' }
  view.state.handlePhotoFileSelected({ target: inputB })
  assert.equal(e.imageReads.length, 2)
  await view.show(false)
  e.imageReads[1].callback('data:image/b')
  assert.deepEqual({ afterSwitch, afterDeactivate: {
    visible: view.state.photoPanelVisible.value,
    temp: view.state.photoTempSrc.value,
  } }, {
    afterSwitch: { visible: false, temp: undefined },
    afterDeactivate: { visible: false, temp: undefined },
  })
})

test('AlarmConfig 与 metrics 合并为 data-processing，路由提交前保留旧页签', async t => {
  const e = createEnvironment(t, {
    system: { showThreshold: true },
    extensions: [{ key: 'metrics', label: () => 'metrics' }],
  })
  const view = e.mount({ deviceId: 'A' })
  e.detailRequests[0].reply('A')
  await flush()

  const keys = view.state.pageContainerTabList.value.map(item => item.key)
  assert.equal(keys.includes('data-processing'), true)
  assert.equal(keys.includes('AlarmConfig'), false)
  assert.equal(keys.includes('metrics'), false)

  e.instanceStore.tabActiveKey = 'AlarmConfig'
  e.route.query = { tab: 'AlarmConfig', from: 'list' }
  view.state.onTabChange('metrics')
  assert.equal(e.instanceStore.tabActiveKey, 'AlarmConfig')
  assert.deepEqual(e.routerReplaces.at(-1).query, { tab: 'metrics', from: 'list' })

  e.route.query = { tab: 'metrics', from: 'list' }
  view.state.onTabChange('metrics', false)
  assert.equal(e.instanceStore.tabActiveKey, 'metrics')
  assert.equal(view.state.pageContainerTabActiveKey.value, 'data-processing')
})

test('Metadata 与 Child 离开确认在停用或切设备后使延迟回调失效', async t => {
  const e = createEnvironment(t)
  const view = e.mount({})
  e.detailRequests[0].reply('A', {
    deviceType: { value: 'gateway' },
    accessProvider: 'agent-device-gateway',
  })
  await flush()

  e.instanceStore.tabActiveKey = 'Metadata'
  view.state.onTabChange('Running')
  const [metadataApply] = e.eventCallbacks.get('MetadataTabs')
  assert.equal(typeof metadataApply, 'function')
  await view.show(false)
  metadataApply()
  const afterMetadata = e.instanceStore.tabActiveKey
  await view.show(true)

  e.instanceStore.tabActiveKey = 'Child'
  view.state.onTabChange('Running')
  const [childApply] = e.eventCallbacks.get('ChildTabs')
  assert.equal(typeof childApply, 'function')
  await view.show(false)
  childApply()
  assert.deepEqual({ afterMetadata, afterChild: e.instanceStore.tabActiveKey }, { afterMetadata: 'Metadata', afterChild: 'Child' })
})

test('真实 AI 参数保留三项内置开关并按边端能力过滤工具与扩展提示', async t => {
  const tools = [
    { id: 'ordinary_tool' },
    { id: 'edge_remote_file_list' },
    { id: 'edge_runtime_summary' },
  ]
  const ordinary = createEnvironment(t, { realAi: true, clientTools: tools })
  const ordinaryView = ordinary.mount({ deviceId: 'A' })
  ordinary.detailRequests[0].reply('A', { accessProvider: 'mqtt' })
  await flush()
  ordinary.agentRequests[0].resolve({ success: true, result: [{}] })
  await flush()
  const ordinaryParameters = ordinary.aiStore.parameters
  assert.deepEqual(ordinaryParameters.clientTools.map(item => item.id), ['ordinary_tool'])
  assert.equal(ordinaryParameters['builtinToolGroup.objects.enabled'], true)
  assert.equal(ordinaryParameters['builtinToolGroup.media.enabled'], false)
  assert.equal(ordinaryParameters['builtinToolGroup.validate.enabled'], false)
  assert.equal(ordinaryParameters.workflowGuides.some(item => item.id === 'edge-diagnosis'), false)
  assert.match(ordinaryParameters.systemPrompt, /edgeUnsupported/)
  assert.equal(typeof ordinaryParameters.openingStatement, 'string')
  assert.equal(ordinaryParameters.promptExamples.length, 3)
  ordinaryView.unmount()

  const edge = createEnvironment(t, { realAi: true, clientTools: tools })
  const edgeView = edge.mount({ deviceId: 'A' })
  edge.detailRequests[0].reply('A', { accessProvider: 'agent-device-gateway', state: { value: 'online' } })
  await flush()
  edge.agentRequests[0].resolve({ success: true, result: [{}] })
  await flush()
  const edgeParameters = edge.aiStore.parameters
  assert.deepEqual(edgeParameters.clientTools.map(item => item.id), ['ordinary_tool', 'edge_runtime_summary'])
  assert.equal(edgeParameters.workflowGuides.some(item => item.id === 'edge-diagnosis'), true)
  assert.match(edgeParameters.systemPrompt, /edgeSupported/)
  assert.equal(edgeParameters.openingStatement, 'DeviceDetail.agent.opening.edgeOnline')
  assert.equal(edgeParameters.promptExamples.length, 3)
  edgeView.unmount()
})

// 与 agent-tools 入口共用声明和语言适配。真实工具及其上下文在内存中打包，网络传输不可用。
let realTools
async function loadDetailClientTools() {
  if (realTools) return realTools
  const unavailable = () => { throw new Error('模型读取不得发起网络请求') }
  const transport = new Proxy({}, { get: () => unavailable })
  const boundaries = {
    '@jetlinks-web/core': { request: transport, wsClient: transport, ndJson: transport, createNdJson: () => transport },
    '@jetlinks-web/utils': { randomString: () => 'test', getToken: () => undefined },
    '@jetlinks-web-core/utils': { getBaseApi: () => '/api' },
    '@jetlinks-web-core/router': { hasRoute: () => false, push: unavailable },
  }
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
    entryPoints: [detail + 'clientTools.ts'], bundle: true, write: false, platform: 'node', format: 'cjs', target: 'node22',
    alias: {
      '@jetlinks-web-core/locales': './tests/i18n.test-shim.ts',
      '@jetlinks-web-core': '../../jetlinks-web-core/src',
    },
    define: { 'import.meta.env': '{}', 'window.__MICRO_APP_ENVIRONMENT__': 'false' },
    plugins: [{
      name: 'detail-tool-boundaries',
      setup(api) {
        api.onResolve({ filter: /^@jetlinks-web/ }, ({ path }) =>
          Object.hasOwn(boundaries, path) ? { path, external: true } : undefined)
      },
    }],
  })
  const require = createRequire(import.meta.url)
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', outputFiles[0].text)(
    id => boundaries[id] ?? require(id), mod, mod.exports,
  )
  realTools = mod.exports
  return realTools
}

const modelWith = id => JSON.stringify({ properties: [{ id, valueType: 'string' }] })

async function loadView(e, props = {}, name, extra) {
  const view = e.mount(props)
  assert.equal(view.state.instanceStore, e.instanceStore)
  e.detailRequests.at(-1).reply(name, extra)
  await flush()
  assert.equal(view.state.detailPageLoading.value, false)
  assert.equal(view.state.detailError.value, '')
  return view
}

async function completeAgent(e, index) {
  assert.equal(e.agentRequests[index].clientId, 'deviceDetailChat')
  e.agentRequests[index].resolve({ success: true, result: [{ id: 'agent' }] })
  await flush()
  assert.equal(e.aiStore.activeClientId, 'deviceDetailChat')
  assert.equal(e.aiStore.showAiButton, true)
}

function startRename(state) {
  state.handleEditName()
  state.onNameInput({ target: { innerText: 'renamed' } })
  return state.handleSaveName()
}

// 串行驱动每个入口，以免启停与断开共用的动作锁掩盖第二次越权请求。
// 对意外发出的请求也交付响应，确保红测能记录所有目标和额外回读。
async function tryUnavailableWrites(e, state) {
  const reads = e.detailRequests.length
  const attempts = {}
  for (const [key, requests, invoke] of [
    ['disconnect', e.disconnectRequests, state.handleDisconnect],
    ['deploy', e.deployRequests, state.handleAction],
    ['rename', e.modifyRequests, () => startRename(state)],
  ]) {
    const start = requests.length
    const before = e.detailRequests.length
    const pending = invoke()
    const issued = requests.slice(start)
    attempts[key] = issued.map(item => item.id)
    for (const request of issued) resolveWrite(request)
    await flush()
    for (const request of e.detailRequests.slice(before)) request.reply('unexpected')
    await pending
  }
  return { ...attempts, reads: e.detailRequests.length - reads }
}

const noWrites = { disconnect: [], deploy: [], rename: [], reads: 0 }

for (const id of ['B', 'A']) {
  test('P0-1 新宿主 ' + id + ' 接管后旧 A 不能断开、启停或改名，新宿主仍可操作', async t => {
    const e = createEnvironment(t, { realAi: true })
    const first = await loadView(e, 'A', 'first')
    await completeAgent(e, 0)
    const next = await loadView(e, id, 'next')
    await completeAgent(e, 1)
    assert.equal(first.state.instanceStore, next.state.instanceStore)
    const attempts = await tryUnavailableWrites(e, first.state)
    const before = e.deployRequests.length
    const action = next.state.handleAction()
    assert.equal(e.deployRequests.length, before + 1)
    assert.equal(e.deployRequests.at(-1).id, id)
    resolveWrite(e.deployRequests.at(-1))
    await flush()
    assert.equal(e.detailRequests.at(-1).id, id)
    e.detailRequests.at(-1).reply('updated')
    await action
    assert.equal(e.instanceStore.current.name, 'updated')
    assert.deepEqual(attempts, noWrites)
  })
}

test('P0-1 离开详情路由后保留的公开方法不再向 A 写入', async t => {
  const e = createEnvironment(t)
  const { state } = await loadView(e)
  e.route.matched = []
  await flush()
  assert.equal(state.resolvedDeviceId.value, '')
  assert.deepEqual(await tryUnavailableWrites(e, state), noWrites)
})

async function readModel(handler) {
  const result = await handler({
    id: 'read-model', toolName: 'device_model_get', arguments: { section: 'properties', format: 'json' },
  })
  assert.equal(result.success, true)
  return result.__clientToolOutputs.output0
}

for (const transition of ['嵌入 B 接管', '停用 A']) {
  test('P0-2 ' + transition + '，真实 device_model_get 拒绝 A 的存量工具调用', async t => {
    const e = createEnvironment(t, { realAi: true, realTools: await loadDetailClientTools() })
    const first = await loadView(e, 'A', 'A', { metadata: modelWith('onlyA') })
    await completeAgent(e, 0)
    const handler = e.aiStore.parameters.clientToolHandler
    assert.deepEqual(await readModel(handler), ['onlyA'])
    if (transition === '嵌入 B 接管') {
      const second = await loadView(e, { deviceId: 'B', contentOnly: true }, 'B', { metadata: modelWith('onlyB') })
      assert.equal(second.state.instanceStore, first.state.instanceStore)
      assert.equal(e.instanceStore.current.metadata, modelWith('onlyB'))
      assert.equal(e.aiStore.parameters.subjectId, 'A')
      assert.equal(e.aiStore.parameters.clientToolHandler, handler)
      assert.equal(e.agentRequests.length, 1)
    } else {
      e.instanceStore.setCurrent({ ...e.instanceStore.current, metadata: modelWith('updatedA') })
      await flush()
      assert.deepEqual(await readModel(handler), ['updatedA'])
      await first.show(false)
    }
    const outcome = await readModel(handler).then(ids => ({ ids }), error => ({ error: error.name }))
    assert.deepEqual(outcome, { error: 'AbortError' })
  })
}

for (const transition of ['切到 B', '停用', '嵌入 B 接管']) {
  test('P0-2 ' + transition + '，A 的旧 Markdown 处理器不消费链接、不导航', async t => {
    const e = createEnvironment(t, { realAi: true })
    const view = await loadView(e)
    await completeAgent(e, 0)
    const handler = e.aiStore.parameters.markdownLinkHandler
    const runtime = e.runtimes[0]
    assert.equal(runtime.toolCallbacks.length, 1)
    runtime.toolCallbacks[0](2)
    assert.equal(e.aiStore.parameters.clientToolsVersion, 2)
    if (transition === '停用') await view.show(false)
    else if (transition === '切到 B') {
      e.route.params.id = 'B'
      await flush()
      e.detailRequests[1].reply()
      await flush()
      await completeAgent(e, 1)
      assert.equal(e.aiStore.parameters.subjectId, 'B')
    } else await loadView(e, { deviceId: 'B', contentOnly: true })
    const event = { preventDefault: t.mock.fn() }
    const consumed = handler({ href: '#tab=Running', event })
    assert.deepEqual({ consumed, prevented: event.preventDefault.mock.callCount(), route: e.routerReplaces, tab: e.instanceStore.tabActiveKey },
      { consumed: false, prevented: 0, route: [], tab: 'Diagnose' })
  })
}

for (const source of ['refresh', 'setCurrent']) {
  test('P1-1 子页 ' + source + ' 替换 A 后当前订阅继续生效，旧宿主推送无效，卸载清空详情', async t => {
    const e = createEnvironment(t)
    const old = await loadView(e, 'A', 'A1')
    const view = await loadView(e, 'A', 'A2')
    const store = e.instanceStore
    const previous = store.current
    if (source === 'refresh') {
      const refresh = store.refresh('A', previous)
      e.detailRequests[2].reply('refreshed')
      assert.equal(await refresh, true)
    } else {
      store.setCurrent({ ...previous, metadata: modelWith('updatedA') })
    }
    await flush()
    assert.notEqual(store.current, previous)
    assert.equal(store.current, store.detail)
    e.subscriptions[0].push('online')
    assert.equal(store.current.state.value, 'offline')
    old.unmount()
    e.subscriptions[1].push('online')
    const status = store.current.state.value
    view.unmount()
    // setCurrent 的展开对象仍含嵌套代理，只记录残留键，避免 Node 序列化断言时丢失堆栈。
    assert.deepEqual({ status, currentKeys: Object.keys(store.current), detailKeys: Object.keys(store.detail) },
      { status: 'online', currentKeys: [], detailKeys: [] })
  })
}

for (const phase of ['就绪', '首查在途', '首查失败']) {
  test('P1-2 同 ID 旧宿主 A1 ' + phase + '时刷新不能重置或覆盖 A2', async t => {
    const e = createEnvironment(t)
    const first = e.mount('A')
    if (phase === '就绪') e.detailRequests[0].reply('A1')
    if (phase === '首查失败') e.detailRequests[0].reject(new Error('initial failure'))
    await flush()
    assert.equal(first.state.detailPageLoading.value, phase === '首查在途')
    assert.equal(Boolean(first.state.detailError.value), phase === '首查失败')
    await loadView(e, 'A', 'A2')
    const current = e.instanceStore.current
    const reset = t.mock.method(e.instanceStore, '$reset')
    const refresh = first.state.handleRefresh()
    const retained = e.instanceStore.current === current
    e.detailRequests[2]?.reply('stale')
    await refresh
    if (phase === '首查在途') e.detailRequests[0].reply('late')
    await flush()
    first.unmount()
    e.subscriptions[phase === '就绪' ? 1 : 0].push('online')
    assert.deepEqual({
      resets: reset.mock.callCount(), retained, reads: e.detailRequests.length,
      current: e.instanceStore.current.name, status: e.instanceStore.current.state?.value,
    }, { resets: 0, retained: true, reads: 2, current: 'A2', status: 'online' })
  })
}

test('P1-2 旧 A 首查迟到结束不能把离线 MQTT 设备 B 的 Diagnose 改为 Running', async t => {
  const e = createEnvironment(t)
  e.mount('A')
  await loadView(e, 'B')
  assert.equal(e.instanceStore.tabActiveKey, 'Diagnose')
  e.detailRequests[0].reply()
  await flush()
  assert.equal(e.instanceStore.current.id, 'B')
  assert.equal(e.instanceStore.tabActiveKey, 'Diagnose')
})

test('P1-2 手动刷新期间外部先发布 B 再发布同一个 A 代理，迟到结果和成功提示均失效', async t => {
  const e = createEnvironment(t)
  const view = await loadView(e, 'A')
  const original = e.instanceStore.current
  const refresh = view.state.handleRefresh()
  e.instanceStore.setCurrent(device('B'))
  e.instanceStore.setCurrent(original)
  assert.equal(e.instanceStore.current, original)
  e.detailRequests[1].reply('stale')
  await refresh
  assert.deepEqual({ same: e.instanceStore.current === original, name: e.instanceStore.current.name, messages: e.messages },
    { same: true, name: 'A', messages: [] })
})

const writeCases = [
  ['改名', startRename, 'modifyRequests', 'Save.index.902471-16'],
  ['启停', state => state.handleAction(), 'deployRequests', 'Detail.index.957187-27'],
  ['断开', state => state.handleDisconnect(), 'disconnectRequests', 'Detail.index.957187-27'],
]

for (const [label, invoke, requests, success] of writeCases) {
  test('P1-3 ' + label + '在途时手动刷新先返回旧名称，写成功仍提示、回读并通知一次', async t => {
    const changed = []
    const e = createEnvironment(t, { onChanged: id => changed.push(id) })
    const { state } = await loadView(e, 'A')
    const write = invoke(state)
    assert.equal(e[requests][0].id, 'A')
    const refresh = state.handleRefresh()
    e.detailRequests[1].reply('A')
    await refresh
    if (label === '改名') assert.equal(state.isEditingName.value, true)
    assert.deepEqual(changed, [])
    resolveWrite(e[requests][0])
    await flush()
    assert.deepEqual(changed, [])
    e.detailRequests[2]?.reply('updated')
    await write
    assert.deepEqual({
      reads: e.detailRequests.map(item => item.id), name: e.instanceStore.current.name, changed,
      editing: state.isEditingName.value, success: e.messages.filter(item => item.message === success).length,
    }, { reads: ['A', 'A', 'A'], name: 'updated', changed: ['A'], editing: false, success: 1 })
  })
}

test('P1-3 更晚的同设备手动刷新先完成，取代写后回读仍只通知一次 changed', async t => {
  const changed = []
  const e = createEnvironment(t, { onChanged: id => changed.push(id) })
  const { state } = await loadView(e, 'A')
  const saving = startRename(state)
  resolveWrite(e.modifyRequests[0])
  await flush()
  assert.equal(e.detailRequests[1].id, 'A')
  assert.deepEqual(changed, [])
  const refresh = state.handleRefresh()
  e.detailRequests[2].reply('latest')
  await refresh
  e.detailRequests[1].reply('stale')
  await saving
  assert.equal(e.instanceStore.current.name, 'latest')
  assert.deepEqual(changed, ['A'])
})

test('P1-4 非详情路由无 ID 不准备助手、不隐藏外层会话、不残留 pending', async t => {
  const e = createEnvironment(t, { realAi: true })
  e.route.matched = []
  e.aiStore.openAgentConversation([{}], { clientId: 'outer', subjectId: 'outer' })
  const view = e.mount()
  await flush()
  assert.equal(view.state.resolvedDeviceId.value, '')
  const snapshot = () => [e.aiStore.activeClientId, e.aiStore.showAiButton, e.aiStore.pendingClientId]
  const mounted = snapshot()
  view.unmount()
  assert.deepEqual({ prepares: e.prepares.length, reads: e.detailRequests.length, mounted, unmounted: snapshot() },
    { prepares: 0, reads: 0, mounted: ['outer', true, ''], unmounted: ['outer', true, ''] })
})

test('P1-4 A 失去路由 ID 时清空自己的详情和 AI，再次失去 ID 时保留接管者 B', async t => {
  const e = createEnvironment(t, { realAi: true })
  const first = await loadView(e)
  await completeAgent(e, 0)
  e.route.matched = []
  await flush()
  assert.equal(first.state.resolvedDeviceId.value, '')
  const cleared = {
    current: vue.toRaw(e.instanceStore.current), detail: vue.toRaw(e.instanceStore.detail), active: e.aiStore.activeClientId,
    pending: e.aiStore.pendingClientId, visible: e.aiStore.showAiButton, subject: e.aiStore.parameters.subjectId,
    unsubscribed: e.subscriptions[0].unsubscriptions,
  }
  e.route.matched = [{ name: 'device/Instance/Detail' }]
  await flush()
  e.detailRequests[1].reply()
  await flush()
  await completeAgent(e, 1)
  await loadView(e, 'B')
  await completeAgent(e, 2)
  const current = e.instanceStore.current
  const handler = e.aiStore.parameters.clientToolHandler
  e.route.matched = []
  await flush()
  assert.equal(first.state.resolvedDeviceId.value, '')
  assert.equal(e.instanceStore.current, current)
  assert.equal(e.instanceStore.detail, current)
  assert.equal(e.aiStore.parameters.clientToolHandler, handler)
  assert.equal(e.aiStore.parameters.subjectId, 'B')
  assert.equal(e.aiStore.showAiButton, true)
  assert.deepEqual(cleared, {
    current: {}, detail: {}, active: '', pending: '', visible: false, subject: undefined, unsubscribed: 1,
  })
})

test('P1-4 嵌入 A 首查占位时切独立模式不提前查询助手，随后首查失败不显示气泡', async t => {
  const e = createEnvironment(t, { realAi: true })
  const props = vue.reactive({ deviceId: 'A', contentOnly: true })
  const view = e.mount(props)
  await flush()
  assert.deepEqual(e.instanceStore.current, { id: 'A' })
  props.contentOnly = false
  await flush()
  const early = e.queries.length
  e.agentRequests[0]?.resolve({ success: true, result: [{}] })
  await flush()
  e.detailRequests[0].reject(new Error('initial failure'))
  await flush()
  assert.equal(view.state.detailError.value, 'initial failure')
  assert.deepEqual({ early, total: e.queries.length, visible: e.aiStore.showAiButton }, { early: 0, total: 0, visible: false })
})

for (const failed of [false, true]) {
  test('P1-4 首查' + (failed ? '失败' : '占位') + '时公开动作与改名不写入、不淘汰首查', async t => {
    const e = createEnvironment(t)
    const { state } = e.mount('A')
    if (failed) e.detailRequests[0].reject(new Error('initial failure'))
    await flush()
    assert.equal(state.detailPageLoading.value, !failed)
    assert.equal(Boolean(state.detailError.value), failed)
    const attempts = await tryUnavailableWrites(e, state)
    if (!failed) e.detailRequests[0].reply('initial')
    await flush()
    assert.deepEqual({
      attempts, name: e.instanceStore.current.name, error: state.detailError.value, loading: state.detailPageLoading.value,
      subscriptions: e.subscriptions.length, queries: e.queries.length,
    }, {
      attempts: noWrites, name: failed ? undefined : 'initial', error: failed ? 'initial failure' : '', loading: false,
      subscriptions: failed ? 0 : 1, queries: failed ? 0 : 1,
    })
  })
}

test('P1-4 手动刷新 A 返回错配 B 时拒绝请求、保留 A 且不提示成功', async t => {
  const e = createEnvironment(t)
  const { state } = await loadView(e, 'A')
  const original = e.instanceStore.current
  const refresh = state.handleRefresh()
  e.detailRequests[1].resolve({ status: 200, result: device('B') })
  const failed = await refresh.then(() => false, error => error instanceof Error)
  assert.deepEqual({ failed, id: e.instanceStore.current.id, retained: e.instanceStore.current === original, messages: e.messages },
    { failed: true, id: 'A', retained: true, messages: [] })
})

test('P1-5 真实 AI 在停用期被外部隐藏后，恢复 A 重新查询并显示气泡', async t => {
  const e = createEnvironment(t, { realAi: true })
  const view = await loadView(e, 'A')
  await completeAgent(e, 0)
  await view.show(false)
  e.aiStore.hideAiButton()
  assert.equal(e.aiStore.activeClientId, '')
  assert.equal(e.aiStore.parameters.subjectId, 'A')
  assert.equal(e.aiStore.agentList.length, 1)
  await view.show(true)
  if (e.agentRequests[1]) await completeAgent(e, 1)
  assert.deepEqual({
    queries: e.agentRequests.length, active: e.aiStore.activeClientId,
    visible: e.aiStore.showAiButton, subject: e.aiStore.parameters.subjectId,
  }, { queries: 2, active: 'deviceDetailChat', visible: true, subject: 'A' })
})

test('P1-5 A 切 B 后 post watch 已发布空引用，停用仍应取消 B 的准备期会话', async t => {
  const e = createEnvironment(t, { realAi: true })
  const view = await loadView(e, {}, 'A', { metadata: modelWith('onlyA') })
  await completeAgent(e, 0)
  const candidates = () => e.aiStore.parameters.referenceProviders[0].candidates.map(item => item.value)
  assert.deepEqual(candidates(), ['properties:onlyA'])
  e.route.params.id = 'B'
  await flush()
  assert.equal(e.detailRequests[1].id, 'B')
  assert.equal(view.state.detailPageLoading.value, true)
  assert.equal(e.aiStore.pendingClientId, 'deviceDetailChat')
  assert.equal(e.aiStore.parameters.subjectId, 'B')
  assert.deepEqual(candidates(), [])
  await view.show(false)
  e.detailRequests[1].reply()
  await flush()
  assert.deepEqual({
    active: e.aiStore.activeClientId, pending: e.aiStore.pendingClientId, visible: e.aiStore.showAiButton,
    queries: e.queries.length,
  }, { active: '', pending: '', visible: false, queries: 1 })
})

const gateway = { deviceType: { value: 'gateway' }, accessProvider: 'agent-device-gateway' }

for (const source of ['Metadata', 'Child']) {
  test('P1-6 ' + source + ' 连选 Log、Running 后只有最新确认生效一次', async t => {
    const e = createEnvironment(t)
    e.route.query.tab = source
    const { state } = await loadView(e, {}, 'A', gateway)
    assert.equal(e.instanceStore.tabActiveKey, source)
    state.onTabChange('Log')
    state.onTabChange('Running')
    const callbacks = e.eventCallbacks.get(source + 'Tabs')
    assert.equal(callbacks.length, 2)
    assert.equal(e.instanceStore.tabActiveKey, source)
    const [older, latest] = callbacks
    latest()
    assert.equal(e.instanceStore.tabActiveKey, 'Running')
    latest()
    older()
    older()
    assert.deepEqual({ tab: e.instanceStore.tabActiveKey, routes: e.routerReplaces },
      { tab: 'Running', routes: [{ query: { tab: 'Running' } }] })
  })

  for (const transition of ['停用恢复', 'A→B→A']) {
    test('P1-6 ' + source + ' 经历' + transition + '，同设备同页签的旧确认也失效', async t => {
      const e = createEnvironment(t)
      e.route.query.tab = source
      const view = await loadView(e, {}, 'A', gateway)
      assert.equal(e.instanceStore.tabActiveKey, source)
      view.state.onTabChange('Log')
      const [apply] = e.eventCallbacks.get(source + 'Tabs')
      if (transition === '停用恢复') {
        await view.show(false)
        await view.show(true)
      } else {
        for (const id of ['B', 'A']) {
          e.route.params.id = id
          await flush()
          assert.equal(e.detailRequests.at(-1).id, id)
          e.detailRequests.at(-1).reply(id, gateway)
          await flush()
        }
      }
      assert.equal(e.instanceStore.current.id, 'A')
      assert.equal(e.instanceStore.tabActiveKey, source)
      apply()
      assert.deepEqual({ tab: e.instanceStore.tabActiveKey, routes: e.routerReplaces }, { tab: source, routes: [] })
    })
  }
}

test('P1-6 停用 AlarmConfig 时保留的 onTabChange 和 Markdown 入口都不能请求路由切换', async t => {
  const e = createEnvironment(t, { system: { showThreshold: true }, realAi: true })
  e.route.query.tab = 'AlarmConfig'
  const view = await loadView(e)
  await completeAgent(e, 0)
  assert.equal(e.instanceStore.tabActiveKey, 'AlarmConfig')
  const { onTabChange } = view.state
  const { markdownLinkHandler } = e.aiStore.parameters
  await view.show(false)
  onTabChange('Running')
  const afterDirect = e.routerReplaces.length
  const consumed = markdownLinkHandler({ href: '#tab=Running', event: { preventDefault() {} } })
  assert.deepEqual({ afterDirect, consumed, routes: e.routerReplaces, tab: e.instanceStore.tabActiveKey },
    { afterDirect: 0, consumed: false, routes: [], tab: 'AlarmConfig' })
})

test('P1-6 同设备 KeepAlive 停用期间路由切到 Log，恢复后同步且不重复写路由', async t => {
  const e = createEnvironment(t)
  const view = await loadView(e, 'A')
  assert.equal(e.instanceStore.tabActiveKey, 'Diagnose')
  await view.show(false)
  e.route.query.tab = 'Log'
  await flush()
  assert.equal(e.instanceStore.tabActiveKey, 'Diagnose')
  await view.show(true)
  assert.equal(e.instanceStore.tabActiveKey, 'Log')
  assert.deepEqual(e.routerReplaces, [])
})

for (const [label, invoke, requests] of [...writeCases, ['子组件刷新', state => state.handleRefresh()]]) {
  test('P2-2 ' + label + '失败在当前设备正常拒绝，切到 B 后不传播 A 的迟到异常', async t => {
    const e = createEnvironment(t, { extensions: [{ key: 'ext', label: () => '扩展' }] })
    e.route.query.tab = 'ext'
    const { state } = await loadView(e)
    for (const stale of [false, true]) {
      const child = deferred()
      const handleRefresh = t.mock.fn(() => child.promise)
      state.componentRef.value = { handleRefresh }
      const before = requests ? e[requests].length : e.detailRequests.length
      const pending = invoke(state)
      assert.equal(requests ? e[requests].length : e.detailRequests.length, before + 1)
      if (!requests) {
        e.detailRequests.at(-1).reply()
        await flush()
        assert.equal(handleRefresh.mock.callCount(), 1)
      }
      const request = requests ? e[requests].at(-1) : child
      if (requests) assert.equal(request.id, 'A')
      if (stale) {
        e.route.params.id = 'B'
        await flush()
        e.detailRequests.at(-1).reply()
        await flush()
        assert.equal(e.instanceStore.current.id, 'B')
      }
      const error = new Error(stale ? 'stale A' : 'current A')
      request.reject(error)
      if (stale) await assert.doesNotReject(pending)
      else await assert.rejects(pending, reason => reason === error)
    }
    assert.deepEqual(e.messages, [])
  })
}

for (const available of [true, false]) {
  test('P2-3 剪贴板不可用且 execCommand ' + (available ? '返回 false' : '缺失') + '，移除 textarea 且不报成功', async t => {
    const e = createEnvironment(t)
    const { state } = await loadView(e, 'A')
    const attached = new Set()
    const execCommand = t.mock.fn(() => false)
    replaceGlobal(t, 'navigator', {})
    replaceGlobal(t, 'document', {
      createElement(tag) {
        assert.equal(tag, 'textarea')
        return { style: {}, focus() {}, select() {}, remove() { attached.delete(this) } }
      },
      body: {
        appendChild(node) { attached.add(node) },
        removeChild(node) { attached.delete(node) },
      },
      ...(available ? { execCommand } : {}),
    })
    // 先等待失败路径完成，再一起核验 DOM 清理和成功提示，避免异常掩盖节点泄漏。
    const [copy] = await Promise.allSettled([state.handleCopyId()])
    if (available) assert.equal(execCommand.mock.callCount(), 1)
    assert.deepEqual({
      remaining: attached.size, success: e.messages.some(item => item.message === 'Detail.index.957187-36'),
      error: copy.reason?.name,
    }, { remaining: 0, success: false, error: undefined })
  })
}

test('P2-4 缺值不匹配未声明值的布尔或枚举项，并保留 0 与 false', () => {
  const boolean = { type: 'boolean', trueText: 'YES', falseText: 'NO' }
  const enumeration = { type: 'enum', elements: [{ text: 'missing' }] }
  assert.deepEqual([
    presentation.formatTagValue({ value: undefined, dataType: boolean }),
    presentation.formatTagValue({ value: undefined, dataType: enumeration }),
    presentation.formatTagValue({ value: 0, dataType: boolean }),
    presentation.formatTagValue({ value: false, dataType: boolean }),
  ], [undefined, undefined, 0, false])
})
