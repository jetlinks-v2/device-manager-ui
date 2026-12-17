import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { computed, ref, shallowRef } from 'vue'
import { transform } from 'esbuild'

// 直接加载生产纯函数，node --test 即可运行，无需预生成 work 目录产物。
const source = await readFile(new URL('../views/device/list/hooks/deviceDetailTabs.ts', import.meta.url), 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'esm' })
const { normalizeDeviceDetailTab, selectDeviceDetailTabs } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

const processingSource = await readFile(new URL('../views/device/components/deviceProcessingTabs.ts', import.meta.url), 'utf8')
const { code: processingCode } = await transform(processingSource, { loader: 'ts', format: 'esm' })
const { deviceProcessingEntry, deviceProcessingEntryKey, getDeviceProcessingSections, resolveDeviceProcessingEntry } =
  await import(`data:text/javascript;base64,${Buffer.from(processingCode).toString('base64')}`)

// 执行实际注册的映射页签配置，隔离其余模块初始化与 Vue 异步页面加载。
const registerSource = await readFile(new URL('../register.ts', import.meta.url), 'utf8')
const registerAst = ts.createSourceFile('register.ts', registerSource, ts.ScriptTarget.Latest, true)
const registration = registerAst.statements.find(ts.isExportAssignment).expression
const mappingConfig = registration.properties.find(property => property.name?.getText(registerAst) === 'deviceDetailTabs')
const { code: mappingCode } = await transform(`module.exports = ${mappingConfig.initializer.getText(registerAst)}`, { loader: 'ts', format: 'cjs' })
const mappingModule = { exports: {} }
vm.runInNewContext(mappingCode, {
  module: mappingModule,
  i18n: { global: { t: key => key } },
  defineAsyncComponent: loader => ({ loader }),
})
const mappingProviders = Object.values(mappingModule.exports)

const deviceOf = accessProvider => ({ id: 'camera-1', accessProvider })
const channels = {
  key: 'channels', label: () => 'Channels', icon: 'VideoCameraOutlined', component: {},
  matches: device => device.accessProvider === 'fixed-media',
}

test('channel deep link restores after device and module resolve without rewriting query', () => {
  const device = ref(null)
  const registered = shallowRef([])
  const query = ref('channels')
  const tabs = computed(() => selectDeviceDetailTabs(device.value, registered.value))
  const active = computed(() => normalizeDeviceDetailTab(query.value, tabs.value))
  assert.equal(active.value, 'overview')
  device.value = deviceOf('fixed-media')
  assert.equal(active.value, 'overview')
  registered.value = [channels]
  assert.equal(active.value, 'channels')
  registered.value = []
  assert.equal(active.value, 'overview')
  registered.value = [channels]
  assert.equal(active.value, 'channels')
  assert.equal(query.value, 'channels')
})

test('device capability governs tabs when switching from a camera to an ordinary device', () => {
  assert.deepEqual(selectDeviceDetailTabs(null, [channels]), [])
  assert.equal(selectDeviceDetailTabs(deviceOf('fixed-media'), [channels]).length, 1)
  const ordinaryTabs = selectDeviceDetailTabs(deviceOf('mqtt'), [channels])
  assert.deepEqual(ordinaryTabs, [])
  assert.equal(normalizeDeviceDetailTab('channels', ordinaryTabs), 'overview')
})

test('built-in tabs and legacy deep links retain their destinations', () => {
  for (const tab of ['overview', 'access', 'thing-model', 'commands', 'data', 'alarm', 'invalid', 'logs']) {
    assert.equal(normalizeDeviceDetailTab(tab, [channels]), tab)
  }
  assert.equal(normalizeDeviceDetailTab('advanced', [channels]), 'access')
  assert.equal(normalizeDeviceDetailTab('realtime', [channels]), 'data')
  assert.equal(normalizeDeviceDetailTab('records', [channels]), 'logs')
  assert.equal(normalizeDeviceDetailTab('simulator', [channels]), 'commands')
  assert.equal(normalizeDeviceDetailTab('Invalid', [channels]), 'invalid')
  assert.equal(normalizeDeviceDetailTab(['channels'], [channels]), 'overview')
  assert.equal(normalizeDeviceDetailTab('missing', [channels]), 'overview')
  assert.equal(normalizeDeviceDetailTab('__proto__', [channels]), 'overview')
})

test('registration order is stable and extensions cannot shadow built-in or duplicate tabs', () => {
  const late = { ...channels, order: 20 }
  const early = { ...channels, key: 'recording', order: 10 }
  const duplicate = { ...channels, order: 30 }
  const shadow = { ...channels, key: 'overview', order: 0 }
  const selected = selectDeviceDetailTabs(deviceOf('fixed-media'), [late, early, duplicate, shadow])
  assert.deepEqual(selected.map(tab => tab.key), ['recording', 'channels'])
  assert.equal(selected[1], late)
})

test('metrics coexist with capability-based mapping and collector gateway tabs', () => {
  const ordinary = { id: 'ordinary', protocol: 'mqtt' }
  const supported = { ...ordinary, features: [{ id: 'diffMetadataSameProduct' }] }
  const collector = { ...ordinary, protocol: 'collector-gateway' }
  const keys = device => selectDeviceDetailTabs(device, mappingProviders).map(tab => tab.key)
  assert.deepEqual(keys(null), [])
  assert.deepEqual(keys(ordinary), ['metrics'])
  assert.deepEqual(keys({ ...ordinary, features: [{ id: 'transparentCodec' }] }), ['metrics'])
  assert.deepEqual(keys(supported), ['MetadataMap', 'metrics'])
  assert.deepEqual(keys(collector), ['metrics'])
  const local = { ...collector, features: [{ id: 'collectorReportMapping' }] }
  assert.deepEqual(keys(local), ['GateWay', 'metrics'])
  assert.equal(mappingProviders.find(tab => tab.key === 'GateWay').props(local).local, true)
  assert.deepEqual(keys({ ...local, features: [...supported.features, ...local.features] }), ['MetadataMap', 'GateWay', 'metrics'])
})

test('only an Agent child using the collector report feature exposes the source mapping workspace', () => {
  const tab = mappingProviders.find((item) => item.key === 'metadata-mapping')
  const child = { id: 'child', accessProvider: 'edge-child-device', features: [{ id: 'collectorReportMapping' }] }
  assert.equal(tab.matches(child), true)
  assert.equal(tab.props(child).device, child)
  assert.equal(tab.matches({ ...child, accessProvider: 'agent-device-gateway' }), false)
  assert.equal(tab.matches({ ...child, features: [] }), false)
  assert.equal(normalizeDeviceDetailTab(tab.key, selectDeviceDetailTabs(child, mappingProviders)), tab.key)
})

test('mapping deep links restore on load and fall back after switching to an unsupported device', () => {
  const device = ref(null)
  const tabs = computed(() => selectDeviceDetailTabs(device.value, mappingProviders))
  for (const key of ['MetadataMap', 'GateWay']) {
    assert.equal(normalizeDeviceDetailTab(key, tabs.value), 'overview')
    device.value = { id: 'supported', protocol: 'collector-gateway', features: [{ id: 'diffMetadataSameProduct' }, { id: 'collectorReportMapping' }] }
    assert.equal(normalizeDeviceDetailTab(key, tabs.value), key)
    device.value = { id: 'ordinary', protocol: 'mqtt', features: [] }
    assert.equal(normalizeDeviceDetailTab(key, tabs.value), 'overview')
  }
})

test('documents can be opened by direct links and remain a reserved built-in tab', () => {
  assert.equal(normalizeDeviceDetailTab('documents', []), 'documents')
  assert.equal(normalizeDeviceDetailTab('DeviceDocument', []), 'documents')
  assert.deepEqual(selectDeviceDetailTabs({ id: 'd1' }, [{ key: 'documents', matches: () => true }]), [])
})


test('metrics and rules share one primary entry without changing either host’s leaf keys', () => {
  const metrics = mappingModule.exports.metrics
  for (const ruleKey of ['property-rules', 'AlarmConfig']) {
    const sections = getDeviceProcessingSections(ruleKey, true, true)
    assert.deepEqual(sections.map(section => section.labelKey), ['PropertyRules.title', 'Product.detail.metricCalculation'])
    assert.deepEqual(sections.map(section => section.key), [ruleKey, 'metrics'])
    for (const key of [ruleKey, 'metrics']) {
      assert.equal(deviceProcessingEntryKey(key, sections), deviceProcessingEntry.key)
      assert.equal(resolveDeviceProcessingEntry(key, sections), key)
    }
    assert.equal(resolveDeviceProcessingEntry(deviceProcessingEntry.key, sections), ruleKey)
    assert.equal(deviceProcessingEntryKey('MetadataMap', sections), 'MetadataMap')
  }
  assert.equal(normalizeDeviceDetailTab('metrics', [metrics]), 'metrics')
  assert.equal(normalizeDeviceDetailTab('AlarmConfig', [metrics]), 'property-rules')
})

test('processing stays available when only metrics or only rules are visible', () => {
  const metricsOnly = getDeviceProcessingSections('property-rules', false, true)
  assert.equal(metricsOnly.length, 1)
  assert.equal(resolveDeviceProcessingEntry(deviceProcessingEntry.key, metricsOnly), 'metrics')
  const rulesOnly = getDeviceProcessingSections('property-rules', true, false)
  assert.equal(rulesOnly.length, 1)
  assert.equal(resolveDeviceProcessingEntry(deviceProcessingEntry.key, rulesOnly), 'property-rules')
  assert.equal(resolveDeviceProcessingEntry(deviceProcessingEntry.key, getDeviceProcessingSections('property-rules', false, false)), undefined)
})

async function loadNavigation(relative, hookName, names) {
  const source = ts.createSourceFile(relative, await readFile(new URL(relative, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
  const hook = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === hookName)
  const statements = hook.body.statements.filter(node =>
    ts.isFunctionDeclaration(node) && names.includes(node.name?.text)
    || ts.isVariableStatement(node) && node.declarationList.declarations.some(item => names.includes(item.name.getText(source))),
  )
  const { code } = await transform(statements.map(node => node.getText(source)).join('\n'), { loader: 'ts' })
  return context => vm.runInNewContext(`(() => { ${code}; return { ${names.join(',')} } })()`, {
    ...context, computed, $t: key => key, deviceProcessingEntry, deviceProcessingEntryKey, getDeviceProcessingSections, resolveDeviceProcessingEntry,
  })
}

test('unified device detail keeps one top-level entry while routes record the selected section', async () => {
  const load = await loadNavigation('../views/device/list/hooks/useIotDeviceDetailView.ts', 'useIotDeviceDetailView', [
    'activeTab', 'processingSections', 'primaryActiveTab', 'setPrimaryTab', 'setActiveTab', 'tabOptions',
  ])
  const route = ref({ query: { tab: 'metrics', from: 'list' } }).value
  const system = ref({ showThreshold: true }).value
  const state = load({
    route, system, props: {}, normalizeDeviceDetailTab, canViewInvalidData: ref(false),
    router: { replace: ({ query }) => { route.query = query } },
    extensionTabs: ref([mappingModule.exports.metrics, mappingModule.exports.MetadataMap]),
  })
  const top = Array.from(state.tabOptions.value, tab => tab.key)
  assert.ok(top.includes('data-processing') && top.includes('MetadataMap'))
  assert.ok(!top.includes('property-rules') && !top.includes('metrics'))
  assert.equal(state.primaryActiveTab.value, 'data-processing')
  state.setActiveTab('property-rules')
  assert.deepEqual({ ...route.query }, { tab: 'property-rules', from: 'list' })
  assert.equal(state.primaryActiveTab.value, 'data-processing')
  state.setPrimaryTab('overview')
  system.showThreshold = false
  state.setPrimaryTab('data-processing')
  assert.equal(route.query.tab, 'metrics')
  assert.equal(state.processingSections.value.length, 1)
})

test('legacy device detail preserves the rule editor until the existing router guard accepts the switch', async () => {
  const load = await loadNavigation('../views/device/Instance/Detail/useDeviceInstanceDetail.ts', 'useDeviceInstanceDetail', [
    'orderedOptions', 'processingSections', 'pageContainerTabList', 'pageContainerTabActiveKey', 'onTabChange',
  ])
  const instanceStore = ref({ tabActiveKey: 'AlarmConfig' }).value
  const calls = []
  const state = load({
    builtinOrderedOptions: ref([{ key: 'Metadata', tab: 'Metadata' }, { key: 'AlarmConfig', tab: 'Rules' }]),
    extensionTabs: ref([mappingModule.exports.metrics]), detailPageLoading: ref(false), instanceStore, disposed: false,
    resolvedDeviceId: ref('d1'), route: { query: { tab: 'AlarmConfig', from: 'list' } }, router: { replace: value => calls.push(value) },
  })
  assert.deepEqual(Array.from(state.pageContainerTabList.value, tab => tab.key), ['Metadata', 'data-processing'])
  state.onTabChange('metrics')
  assert.equal(instanceStore.tabActiveKey, 'AlarmConfig', 'before the route commits, the rule editor stays mounted')
  assert.deepEqual({ ...calls[0].query }, { tab: 'metrics', from: 'list' })
  state.onTabChange('metrics', false)
  assert.equal(instanceStore.tabActiveKey, 'metrics')
  assert.equal(state.pageContainerTabActiveKey.value, 'data-processing')
})
