import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import * as routing from 'vue-router'

const require = createRequire(import.meta.url)
const root = new URL('../views/device/Product/Detail/', import.meta.url)
function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(new URL(file, root), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  new Function('require', 'exports', code)(id => mocks[id] || require(id), exports)
  return exports
}
const detail = load('detailTabs.ts', { '@jetlinks-web-core/components/DetailMetaItem': { detailMetaIcons: { access: 'ApiOutlined' } } })
const product = { id: 'p', features: ['transparentCodec', 'diffMetadataSameProduct', 'supportFirmware'].map(id => ({ id })) }
const flags = { showMetrics: true, showRules: true, showAlarm: true, showFirmware: true, showDashboard: true, isNoCommunity: true }
function navigation(store, routerModule, { metricSupported = vue.ref(true), hasPermission = () => true, confirm } = {}) {
  return load('hooks/useProductDetailNavigation.ts', {
    'vue-router': routerModule, 'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { Modal: { confirm } },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission }), useSystemStore: () => ({ showThreshold: true }) },
    '@device-manager-ui/hooks/useMetricSupport': { useMetricSupport: () => metricSupported },
    '@jetlinks-web-core/utils/utils': { isNoCommunity: true },
    '../../../../../utils/dashboardProject': { isApplyDashboard: () => true },
    '../../../../../store/product': { useProductStore: () => store }, '../detailTabs': detail,
  })
}

test('each leaf belongs to one group, with documents as a first-level tab', () => {
  const tabs = detail.buildProductDetailTabs(product, flags)
  assert.deepEqual(detail.buildProductDetailGroups(tabs).map(group => group.key), ['Access', 'Model', 'Processing', 'Operations', 'Documents'])
  const keys = group => tabs.filter(tab => tab.group === group).map(tab => tab.key)
  assert.deepEqual(keys('Access'), ['Device', 'DataAnalysis'])
  assert.deepEqual(keys('Model'), ['Metadata', 'MetadataMap'])
  assert.deepEqual(keys('Processing'), ['AlarmConfig', 'Metrics'])
  assert.deepEqual(keys('Operations'), ['Dashboard', 'AlarmRecord', 'Invalid', 'Firmware'])
  assert.deepEqual(keys('Documents'), ['Documents'])
  assert.equal(detail.buildProductDetailGroups(tabs).at(-1).labelKey, 'DeviceDocuments.tab')
  assert.equal(new Set(tabs.map(tab => tab.key)).size, 11)
})

test('documents remain available while empty operations and processing groups are hidden', () => {
  const tabs = detail.buildProductDetailTabs({}, { showMetrics: false, showRules: false, showAlarm: false, showFirmware: false, showDashboard: false, isNoCommunity: false })
  assert.deepEqual(tabs.map(tab => tab.key), ['Device', 'Metadata', 'Documents'])
  assert.deepEqual(detail.buildProductDetailGroups(tabs).map(group => group.key), ['Access', 'Model', 'Documents'])
  assert.equal(detail.resolveProductDetailTab('DataAnalysis', tabs), 'Device')
  assert.equal(detail.resolveProductDetailTab('MetadataMap', tabs), 'Device')
  assert.equal(detail.resolveProductDetailTab('Firmware', tabs), 'Device')
})

test('selecting the documents group keeps the existing route and resolves its only pane', () => {
  const requests = [], store = vue.reactive({ current: structuredClone(product) })
  const route = { query: { tab: 'Device', q: 'keep' } }
  const { useProductDetailNavigation } = navigation(store, { useRoute: () => route, useRouter: () => ({ replace: value => requests.push(value) }) })
  const state = useProductDetailNavigation()
  state.handleGroupChange('Documents')
  assert.deepEqual(requests[0].query, { tab: 'Documents', q: 'keep', ruleProperty: undefined, modelTab: undefined })
  state.syncActiveTab(requests[0].query.tab)
  assert.equal(state.activeGroup.value, 'Documents')
  assert.deepEqual(state.sectionTabs.value.map(tab => tab.key), ['Documents'])
})

test('a product metric deep link falls back while unsupported and resolves when supported', () => {
  const supported = vue.ref(false), store = vue.reactive({ current: structuredClone(product) })
  const route = { query: { tab: 'Metrics' } }
  const { useProductDetailNavigation } = navigation(store, { useRoute: () => route, useRouter: () => ({}) }, { metricSupported: supported })
  const state = useProductDetailNavigation()
  state.syncActiveTab(route.query.tab)
  assert.equal(state.activeTab.value, 'Device')
  assert.equal(state.visibleTabs.value.some(tab => tab.key === 'Metrics'), false)
  supported.value = true
  state.syncActiveTab(route.query.tab)
  assert.equal(state.activeTab.value, 'Metrics')
})

test('the parsing entry is hidden when the backend has no registered providers', () => {
  const tabs = detail.buildProductDetailTabs(product, { ...flags, hasProductCodecProvider: false })
  assert.equal(tabs.some(tab => tab.key === 'DataAnalysis'), false)
  assert.equal(detail.resolveProductDetailTab('DataAnalysis', tabs), 'Device')
})

test('all existing deep links retain their actual function and legacy aliases remain valid', () => {
  const tabs = detail.buildProductDetailTabs(product, flags)
  for (const tab of tabs) assert.equal(detail.resolveProductDetailTab(tab.key, tabs), tab.key)
  assert.equal(detail.resolveProductDetailTab('Info', tabs), 'Device')
  assert.equal(detail.resolveProductDetailTab('Threshold', tabs), 'AlarmConfig')
  assert.equal(detail.resolveProductDetailTab('documents', tabs), 'Documents')
  assert.equal(detail.resolveProductDetailTab('unknown', tabs), 'Device')
})

test('model subnavigation preserves context and resolves mapping without an extra navigation row', async () => {
  const route = vue.reactive({ query: { tab: 'MetadataMap', q: 'keep', modelTab: 'functions' } })
  const requests = [], store = vue.reactive({ current: structuredClone(product) })
  const hook = navigation(store, { useRoute: () => route, useRouter: () => ({ replace: value => requests.push(value) }) })
  const model = hook.useProductModelNavigation()
  assert.equal(model.activeKey.value, 'mapping')
  model.change('events')
  assert.deepEqual(requests[0], { query: { tab: 'Metadata', q: 'keep', modelTab: 'events', ruleProperty: undefined } })
  assert.equal(model.activeKey.value, 'mapping', 'selection waits for the route to accept')
  route.query = requests[0].query
  assert.equal(model.activeKey.value, 'events')
  model.change('mapping')
  assert.equal(requests[1].query.tab, 'MetadataMap')
  assert.equal(requests[1].query.modelTab, undefined)
  store.current.features = []
  assert.equal(model.canMap.value, false)
  model.change('mapping'); model.change('unknown')
  assert.equal(requests.length, 2)
})

test('facility mappings stay under Metadata, independent of codec support and guarded on direct entry', () => {
  const route = vue.reactive({ query: { tab: 'Metadata', modelTab: 'facilityMapping', q: 'keep' } })
  const requests = [], store = vue.reactive({ current: { id: 'meter', features: [] } })
  const granted = vue.reactive(new Set(['device/Product:update']))
  const hook = navigation(store, { useRoute: () => route, useRouter: () => ({ replace: value => requests.push(value) }) },
    { hasPermission: code => [code].flat().some(permission => granted.has(permission)) })
  const model = hook.useProductModelNavigation()
  assert.equal(model.activeKey.value, 'properties')
  model.change('facilityMapping')
  assert.equal(requests.length, 0)
  granted.add('project/space/Situation:registerFacility')
  assert.equal(model.activeKey.value, 'facilityMapping')
  assert.equal(model.canMap.value, false)
  assert.equal(hook.useProductModelNavigation(() => false).canMapFacility.value, false)
  model.change('facilityMapping')
  assert.deepEqual(requests[0].query, { tab: 'Metadata', modelTab: 'facilityMapping', q: 'keep', ruleProperty: undefined })
  granted.delete('device/Product:update')
  assert.equal(model.activeKey.value, 'properties')
})

test('facility types use one source catalog, count compatible targets once, and put configured types first', async () => {
  const flow = { id: 'flowRate', valueType: { type: 'double', unit: 'm³/h' } }
  const model = JSON.stringify({ properties: [flow] })
  const providers = [{ providerId: 'product', metadata: { properties: ['flow1', 'flow2'].map(id => ({
    ...flow, id, expands: { templateMemberSource: { objectType: 'device', providerId: 'device', kind: 'property', memberId: id } },
  })) } }]
  const { signal } = new AbortController()
  let reads = 0
  const definition = { revision: 4, metadata: model, objectTypes: ['device'], classificationScheme: 'space-facility' }
  const catalog = {
    businessTypes: async () => [{ ...definition, id: 'unrelated', classificationScheme: 'other', others: { facilityType: true } },
      { ...definition, id: 'extension', classificationScheme: 'other' }],
    businessTypeDeclarations: async () => [
      { ...definition, id: 'water' },
      { ...definition, id: 'power', metadata: JSON.stringify({ properties: [{ id: 'power', valueType: { type: 'double', unit: 'kW' } }] }) },
      { ...definition, id: 'dual-flow', metadata: JSON.stringify({ properties: [flow, { ...flow, id: 'return' }] }) },
      { ...definition, id: 'no-model', metadata: '{}' },
      { ...definition, id: 'removed-model', metadata: undefined },
      { ...definition, id: 'unavailable', available: false },
      { ...definition, id: 'no-device', bindingSources: ['facility'] },
      { ...definition, id: 'query-only', metadata: '{"functions":[{"expands":{"functionKind":"query"}}]}' },
    ],
    usageTypes: async (usage, cursor) => {
      assert.equal(usage, 'space-facility')
      return cursor ? { data: [{ id: 'extension' }] } : { data: [], nextCursor: 'second' }
    },
    models: async (type, id, abort) => {
      reads++
      assert.equal(type, 'product')
      assert.equal(id, 'meter/a')
      assert.equal(abort, signal)
      return providers
    },
  }
  const { loadProductFacilities } = load('../../../../api/productFacilityMapping.ts', {
    '@jetlinks-web-core/object-capability/api': { objectCapabilitiesApi: () => catalog },
    '@jetlinks-web-core/object-capability/sourceMapping': {
      templateTargets: (model, type) => { assert.equal(type, 'product'); return model.properties ?? [] },
      templateChoices: models => models.flatMap(provider => provider.metadata.properties),
      compatible: (target, source) => target.valueType.unit === source.valueType.unit,
    },
    '@jetlinks-web-core/utils/json': { parseJsonWithPrecision: JSON.parse },
  })
  const http = { get: async (path, params, config) => {
    assert.equal(path, '/relation/type-bindings/product/meter%2Fa/_templates')
    assert.equal(config.signal, signal)
    return { status: 200, result: [{ businessTypeId: 'water', productMappings: [{ memberId: 'flowRate' }] }] }
  } }
  const result = await loadProductFacilities(http, 'meter/a', signal)
  assert.equal(reads, 1)
  assert.equal(result.providers, providers)
  assert.equal(result.hasChoices, true)
  assert.deepEqual(result.entries.map(({ type, count, selectable }) => [type.id, count, selectable]),
    [['water', 1, 1], ['dual-flow', 0, 2], ['extension', 0, 1], ['power', 0, 0]])
  const old = ['water', 'no-model', 'removed-model', 'unavailable', 'no-device', 'unrelated']
    .map(businessTypeId => ({ businessTypeId, modelRevision: 3, productMappings: [{ memberId: 'old' }] }))
  const pinned = await loadProductFacilities({ get: async path => {
    assert.ok(path.endsWith('/_templates'))
    return { status: 200, result: old }
  } }, 'meter/a', signal)
  assert.deepEqual(pinned.entries.filter(item => item.count).map(({ type, selectable }) => [type.id, selectable]),
    [['water', undefined], ['no-model', undefined], ['removed-model', undefined]])
  providers[0].metadata.properties = []
  const blank = await loadProductFacilities(http, 'meter/a', signal)
  assert.equal(blank.hasChoices, false)
  assert.equal(blank.entries.every(item => item.selectable === 0), true)
  catalog.usageTypes = async () => ({ data: [], nextCursor: 'stale' })
  await assert.rejects(loadProductFacilities(http, 'meter/a', signal), /cursor/)
})

test('facility leave, type switch and cancel only discard on an explicit decision and share the safe default', async () => {
  const dialogs = []
  let update, leave
  const hooks = navigation({}, {
    onBeforeRouteUpdate: guard => { update = guard },
    onBeforeRouteLeave: guard => { leave = guard },
  }, {
    confirm(config) {
      const dialog = { config, destroy() { this.closed = true } }
      dialogs.push(dialog)
      return dialog
    },
  })
  const dirty = vue.ref(false), saving = vue.ref(false)
  const scope = vue.effectScope()
  const confirm = scope.run(() => hooks.useProductFacilityLeave(dirty, saving))
  assert.equal(await leave(), true)
  saving.value = true
  assert.equal(await update(), false)
  assert.equal(dialogs.length, 0)
  saving.value = false
  dirty.value = true
  const switching = confirm()
  assert.equal(update(), switching)
  assert.equal(dialogs.length, 1)
  const first = dialogs[0].config
  assert.equal(first.autoFocusButton, 'cancel')
  assert.equal(first.cancelText, 'Product.facilityMapping.keep')
  assert.equal(first.okText, 'Product.facilityMapping.discard')
  first.onCancel()
  assert.equal(await switching, false)
  const leaving = leave()
  first.afterClose()
  dialogs[1].config.onOk()
  assert.equal(await leaving, true)
  assert.equal(dirty.value, true, 'an accepted guard alone must not mutate a draft before navigation succeeds')
  const last = confirm()
  scope.stop()
  assert.equal(await last, false)
  assert.equal(dialogs[2].closed, true)
})

function renderer() {
  const node = type => ({ type, children: [], parent: null })
  return vue.createRenderer({
    createElement: node, createText: () => node('text'), createComment: () => node('comment'),
    setText() {}, setElementText() {}, patchProp() {},
    parentNode: target => target.parent,
    nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] || null,
    insert(target, parent, anchor) {
      if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, target); target.parent = parent
    },
    remove(target) { target.parent?.children.splice(target.parent.children.indexOf(target), 1); target.parent = null },
  })
}
const tick = () => new Promise(resolve => setImmediate(resolve))

test('group and leaf transitions use real router guards; cancellation and failed saves retain the editor', async t => {
  const router = routing.createRouter({ history: routing.createMemoryHistory(), routes: [] })
  const store = vue.reactive({ current: structuredClone(product), tabActiveKey: 'DataAnalysis' })
  const hook = navigation(store, routing)
  const opened = [], dirty = vue.ref(true)
  const guard = load('../../components/useCodecLeaveGuard.ts', {
    'vue-router': routing, 'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { Modal: { confirm(config) { const dialog = { config, update() {}, destroy() {} }; opened.push(dialog); return dialog } } },
  })
  const Editor = vue.defineComponent({ setup() {
    guard.useCodecLeaveGuard({ dirty: () => dirty.value, busy: () => false, save: async () => false, discard: () => { dirty.value = false } })
    return () => vue.h('editor')
  } })
  let state
  const Details = vue.defineComponent({ setup() {
    state = hook.useProductDetailNavigation()
    const route = routing.useRoute()
    vue.watch(() => route.query.tab, tab => state.syncActiveTab(tab), { immediate: true })
    return () => state.activeTab.value === 'DataAnalysis' ? vue.h(Editor) : vue.h('content')
  } })
  router.addRoute({ path: '/products/:id', component: Details })
  await router.push('/products/p?tab=DataAnalysis&q=keep&type=product')
  const app = renderer().createApp({ render: () => vue.h(routing.RouterView) })
  app.use(router); await router.isReady(); app.mount({ children: [] })
  t.after(() => app.unmount())
  assert.equal(state.activeGroup.value, 'Access')
  assert.equal(state.handleGroupChange('Access'), undefined)
  const first = state.handleTabChange('Device')
  await tick()
  assert.equal(opened.length, 1)
  assert.equal(state.activeTab.value, 'DataAnalysis')
  opened[0].config.onCancel({ triggerCancel: true })
  await first
  assert.equal(router.currentRoute.value.query.tab, 'DataAnalysis')
  const second = state.handleGroupChange('Processing')
  await tick()
  assert.equal(opened.length, 2)
  opened[1].config.onOk(() => {})
  await tick()
  assert.equal(state.activeTab.value, 'DataAnalysis', 'a failed save leaves the old route and editor intact')
  opened[1].config.onCancel()
  await second; await vue.nextTick()
  assert.equal(state.activeTab.value, 'AlarmConfig')
  assert.equal(state.activeGroup.value, 'Processing')
  assert.equal(router.currentRoute.value.query.q, 'keep')
  assert.equal(router.currentRoute.value.query.type, 'product')
  await state.handleTabChange('Metrics')
  assert.equal(router.currentRoute.value.query.tab, 'Metrics')
  assert.equal(opened.length, 2)
})

test('controlled model changes leave selection to the route; existing uncontrolled pages keep their confirmation event', () => {
  const source = readFileSync(new URL('../../components/Metadata/useMetadataNavigation.ts', root), 'utf8')
  const ast = ts.createSourceFile('metadata.ts', source, ts.ScriptTarget.Latest, true)
  let statement
  function find(node) {
    if (ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => declaration.name.getText(ast) === 'tabsChange')) statement = node
    ts.forEachChild(node, find)
  }
  find(ast)
  const code = ts.transpileModule(statement.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  function mount(activeKey) {
    const localTabKey = { value: 'properties' }, events = [], updates = []
    const change = new Function('props', 'emit', 'EventEmitter', 'localTabKey', code + '; return tabsChange;')(
      { activeKey }, (...args) => updates.push(args), { emit: (...args) => events.push(args) }, localTabKey)
    return { change, localTabKey, events, updates }
  }
  const controlled = mount('properties')
  controlled.change('mapping')
  assert.deepEqual(controlled.updates, [['update:activeKey', 'mapping']])
  assert.equal(controlled.events.length, 0)
  assert.equal(controlled.localTabKey.value, 'properties')
  const legacy = mount(undefined)
  legacy.change('functions')
  assert.equal(legacy.localTabKey.value, 'properties')
  assert.equal(legacy.events[0][0], 'MetadataTabs')
  legacy.events[0][1]()
  assert.equal(legacy.localTabKey.value, 'functions')
})

test('secondary navigation moves actions below full labels only when their actual widths do not fit', () => {
  const source = readFileSync(new URL('../../components/DeviceDetailTabs.vue', root), 'utf8').split('<script setup lang="ts">')[1].split('</script>')[0]
  const ast = ts.createSourceFile('tabs.ts', source, ts.ScriptTarget.Latest, true)
  const measure = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'measureExtra')
  const code = ts.transpileModule(measure.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const list = { scrollWidth: 380 }, extra = { scrollWidth: 180 }
  const element = { clientWidth: 600, querySelector: selector => selector.includes('nav-list') ? list : extra }
  const nav = { value: element }, props = { variant: 'line' }, stacked = { value: false }
  const run = new Function('nav', 'props', 'stackExtra', 'getComputedStyle', code + '; return measureExtra;')(
    nav, props, stacked, () => ({ paddingLeft: '16px', paddingRight: '16px' }))
  run(); assert.equal(stacked.value, false)
  element.clientWidth = 580
  run(); assert.equal(stacked.value, true)
  list.scrollWidth = 330
  run(); assert.equal(stacked.value, false, 'shorter translated labels fit without a fixed breakpoint')
  list.scrollWidth = 500
  run(); assert.equal(stacked.value, true)
  element.clientWidth = 900
  run(); assert.equal(stacked.value, false, 'growing the container restores one row')
  props.variant = 'surface'; element.clientWidth = 300
  run(); assert.equal(stacked.value, false, 'existing surface tabs retain their layout')
})
