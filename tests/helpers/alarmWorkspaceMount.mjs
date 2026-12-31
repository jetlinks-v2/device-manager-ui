import { readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import { compileScript, parse } from 'vue/compiler-sfc'
import * as vue from 'vue'
import { createComponentRenderer, textContent, walk } from '../../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailHostDependencies } from './detailComponents.mjs'
import { runtimeModules } from './runtimeModules.mjs'

const root = fileURLToPath(new URL('../../views/device/', import.meta.url))
const t = (key, values) => values?.count == null ? key : key + ':' + values.count
const { h, ref, reactive } = vue

// 真实编译入口和编辑链。外部 UI 仅承接公开插槽、属性和事件，所有通知状态和请求竞态由生产 Hook 驱动。
export function alarmFixture(test, { keepAlive = false, metricCapability = false } = {}) {
  const { renderer, root: tree } = createComponentRenderer()
  const requests = [], navigation = [], configured = [], mounted = [], focused = []
  const product = reactive({ current: {} })
  const record = reactive({ id: 'r1', alarmConfigId: 'config', alarmTime: 1, state: 'warning', sourceId: 'd1', sourceName: 'Sensor' })
  const canHandle = ref(false), canConfigure = ref(true)
  const response = { users: async body => ({ result: { data: (body.terms?.[0]?.value ?? []).map(id => ({ id, name: 'Name-' + id })) } }) }
  const request = async (url, body) => {
    requests.push({ url, body })
    if (response.route) {
      const result = response.route(url, body)
      if (result !== undefined) return result
    }
    if (url === '/user/detail/_query') return response.users(body)
    if (url === '/notify/channel/providers') return { result: [{ id: 'inside-mail', name: 'Inbox' }] }
    if (url === '/notify/channel/all') return { result: [{ provider: 'alarm-device', channels: [] }] }
    if (url.endsWith('/_query')) return { result: { data: [], total: 0 } }
    return { success: true, result: [] }
  }
  const previous = globalThis.HTMLElement
  globalThis.HTMLElement = class { static [Symbol.hasInstance](value) { return value?.type === 'section' } }
  let app
  test.after(() => { app?.unmount(); globalThis.HTMLElement = previous })
  const shell = name => ({
    name, inheritAttrs: false,
    setup(_, { attrs, slots, expose }) {
      expose({ focus: () => focused.push(name) })
      return () => h(name, { ...attrs }, [
        ...['title', 'trigger', 'start', 'end', 'left', 'right', 'leading', 'search', 'actions', 'utilities', 'selection', 'context', 'default', 'content', 'bottom-tool', 'overlay', 'action', 'footer'].flatMap(slot => {
          if (slot === 'action' && name === 'JProTable') return []
          if (slot === 'trigger') return slots.trigger?.({ open: false }) ?? []
          if (slot === 'start') return slots.start?.({ compact: false, close() {} }) ?? []
          if (slot === 'end') return slots.end?.({ collapsed: false, toggle() {}, compact: false, overlayOpen: false, startId: 'start-pane' }) ?? []
          return slots[slot]?.() ?? []
        }),
        ...(name === 'a-card' ? slots.extra?.() ?? [] : []),
        ...(name === 'a-select' && attrs.id?.startsWith('metric-alarm-') ? attrs.options.flatMap(item => slots.option?.(item) ?? []) : []),
        ...(name === 'a-segmented' ? (attrs.options ?? []).flatMap(item => slots.label?.(item) ?? []) : []),
        ...(name === 'JProTable'
          ? attrs.mode === 'TABLE'
            ? (attrs.columns ?? []).flatMap(col => slots[col.key || col.dataIndex]?.(record) ?? [])
            : slots.card?.(record) ?? []
          : []),
      ])
    },
  })
  const filter = { __esModule: true, default: shell('filter'), ConditionOptionPanel: shell('options'),
    escapeLikeValue: String, isSameTerms: () => true, buildQueryFilter: () => ({ terms: [] }) }
  const route = { query: {}, params: { projectId: 'p' } }
  const deps = {
    '@jetlinks-web-core/locales': { __esModule: true, default: { global: { t, locale: ref('zh') } } },
    vue, 'vue-i18n': { useI18n: () => ({ t, locale: ref('zh') }) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ push: path => navigation.push(path) }), onBeforeRouteLeave() {}, onBeforeRouteUpdate() {} },
    'ant-design-vue': { Modal: {}, message: { success() {}, warning() {}, error() {} } },
    '@vueuse/core': {
      useNow: (options) => options?.controls ? { now: ref(new Date()), pause() {}, resume() {} } : ref(new Date()),
      useResizeObserver() {},
    },
    '@jetlinks-web-core/components': {
      ResponsiveSplitter: shell('ResponsiveSplitter'),
      PanelCollapseButton: shell('PanelCollapseButton'),
      TableActions: shell('TableActions'),
      TableActionsItem: shell('TableActionsItem'),
    },
    '@jetlinks-web-core/components/ResponsiveToolbar': { __esModule: true, default: shell('ResponsiveToolbar') },
    '@jetlinks-web-core/components/SkeletonText': { __esModule: true, default: shell('SkeletonText') },
    '../../Instance/Detail/DeviceDocument/useDeviceDiagnosticsPanel': { useDeviceDiagnosticsPanel: () => ({ open() {} }) },
    '../../Instance/Detail/DeviceDocument/useDeviceDocuments': { knowledgePreviewEnabled: false },
    '@jetlinks-web/core': { request: { get: request, post: request, put: request, remove: request } },
    './views/device/metrics/navigation/MetricObjectNavigator.vue': shell('navigator'), './api/metricNavigation': {},
    '@device-manager-ui/api/device-library': { restoreDeviceLibraryAlarms_api: data => request('restore-library', data) }, '@device-manager-ui/api/instance': { getUnit: () => request('/protocol/units') },
    '@device-manager-ui/store/product': { useProductStore: () => product },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: key => !key.endsWith(':handle') || canHandle.value }) },
    '@jetlinks-web-core/utils/components-registry': { componentsRegistry: { getRegistry: () => [] } },
    '@jetlinks-web-core/components/StatusTag/index.vue': shell('status-tag'),
    '@jetlinks-web-core/assets/notice': {}, '@jetlinks-web-core/utils/json': {},
    '@jetlinks-web-core/components/ConditionFilter': filter,
    '@jetlinks-web-core/components/SelectOption/index.vue': shell('SelectOption'),
    '@jetlinks-web-core/components/SelectionSummary': shell('names'),
    '@jetlinks-web-core/components/DocumentHelp': shell('help'),
    '@jetlinks-web-core/hooks/useNotificationConfigNavigation': {
      useNotificationConfigNavigation: () => ({ available: canConfigure, open: (...args) => configured.push(args) }),
    },
    '../list/hooks/useIotDeviceRouting': { resolveIotProjectId: r => r.params.projectId, buildIotDeviceDetailPath: (...args) => args },
    '../../list/services/iotDeviceDetailReal.service': { formatApiTime: String },
    '../../../../../visDashboard/DeviceDetail/hooks/useOverviewConfiguration': { useOverviewConfiguration: () => ({ canConfigureAlarms: false }) },
    '../../../api/rule-engine/log': {
      queryByDevice: body => request('records/_query', body),
      queryLogList: (id, body) => request('logs/' + id + '/_query', body),
      queryPreHandleHistory: (id, body) => request('handles/' + id + '/_query', body),
    },
  }
  const { load } = runtimeModules(deps)
  // 发布开关保持默认关闭。只在验证已有指标插槽的用例里为工作区提供可用环境。
  if (metricCapability) deps['../metricAlarm'] = { ...load(resolve(root, 'alarm/metricAlarm')), metricAlarmEnabled: true }
  const cache = new Map()
  function compile(filename) {
    if (cache.has(filename)) return cache.get(filename)
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
    const script = compileScript(descriptor, { id: filename, inlineTemplate: true })
    const { code } = transformSync(script.content, { loader: 'ts', format: 'cjs', supported: { 'dynamic-import': false } })
    const mod = { exports: {} }
    new Function('require', 'module', 'exports', code)(id => {
      if (Object.hasOwn(deps, id)) return deps[id]
      const target = resolve(dirname(filename), id)
      if (id.endsWith('.vue')) {
        const name = basename(id, '.vue')
        if (id.startsWith('.') && /^(DeviceAlarm(Workspace|EditorModal|Notification.*|Recipient.*|SelectionSummary|TargetForm|TriggerForm|RecordCard|RecordTable|RuleCard)|IotDeviceAlarm.*|PropertyAlarm.*|MetricAlarmTargetForm)$/.test(name)
          && name !== 'DeviceAlarmNotificationHelp') return compile(target)
        return shell(name)
      }
      return load(target)
    }, mod, mod.exports)
    cache.set(filename, mod.exports.default)
    return mod.exports.default
  }
  function mountDetail(state) {
    Object.assign(deps, detailHostDependencies(() => state))
    mount('list/components/IotDeviceDetailView.vue', {
      embedded: { deviceId: state.device.id, panel: state.activeTab, updatePermission: state.deviceUpdatePermission },
    }, [], true)
  }
  function mount(path, props = {}, providers = [], asyncSetup = false) {
    const component = compile(resolve(root, path))
    const instance = ref()
    const active = ref(true)
    const render = () => h(component, { ...props, ref: instance })
    app = renderer.createApp({ render: keepAlive
      ? () => h(vue.KeepAlive, null, { default: () => active.value ? render() : null })
      : asyncSetup ? () => h(vue.Suspense, null, { default: render }) : render })
    app.mixin({ mounted() { mounted.push(this.$options.__name ?? this.$options.name) } })
    for (const [key, value] of providers) app.provide(key, value)
    app.config.globalProperties.$t = t
    for (const name of ['a-drawer', 'a-pagination', 'a-popconfirm', 'a-card', 'a-badge', 'a-popover', 'a-alert', 'a-tag', 'a-button', 'j-permission-button', 'a-tooltip', 'a-checkbox', 'a-select', 'a-segmented', 'a-radio-group',
      'a-radio-button', 'a-spin', 'a-input', 'a-input-number', 'a-modal', 'a-form', 'a-form-item', 'a-empty', 'a-dropdown',
      'a-menu', 'a-menu-item', 'j-ellipsis', 'j-card-select', 'j-page-container', 'AIcon', 'FullPage', 'PageChrome', 'ContentPanel',
      'EqualHeightColumns', 'ResponsiveSplitter', 'PanelCollapseButton', 'CloudEmpty', 'RegistryComponent', 'JProTable']) app.component(name, shell(name))
    app.mount(tree)
    return { app, instance, active }
  }
  const all = type => walk(tree, node => node.type === type)
  const byClass = name => walk(tree, node => node.props.class?.split(' ').includes(name))
  const button = key => [...all('a-button'), ...all('j-permission-button')].find(node => textContent(node).trim() === key)
  return { mount, mountDetail, tree, all, byClass, button, mounted, requests, navigation, configured, focused, canHandle, canConfigure,
    response, product, record, route, load: file => load(resolve(root, file)) }
}
