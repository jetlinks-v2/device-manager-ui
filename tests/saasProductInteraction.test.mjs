import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { createReusableTemplate } from '@vueuse/core'
import { cloneDeep, omit } from 'lodash-es'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import { canManageMetadataGroup, isInheritedMetadataGroup, renameMetadataGroup, removeMetadataGroup } from '../components/Metadata/groupPolicy.ts'

const require = createRequire(import.meta.url)
const root = new URL('../', import.meta.url)
const productFile = 'views/device/Product/index.vue'
const productHook = 'views/device/Product/hooks/useProductPage.ts'
const productActionHook = 'views/device/Product/hooks/useProductListActions.ts'
const metadataHook = 'views/device/components/Metadata/useMetadataNavigation.ts'
const metadataFile = 'views/device/components/Metadata/index.vue'
const baseFile = 'views/device/components/Metadata/Base/Base.vue'
const read = file => readFileSync(new URL(file, root), 'utf8')
const descriptor = file => parse(read(file), { filename: fileURLToPath(new URL(file, root)) }).descriptor
const t = key => key

// 从真实页面读取环境判断和操作集合；渲染模板时只替换网络、路由和外围组件。
function binding(file, name, scope) {
  const source = file.endsWith('.ts') ? read(file) : descriptor(file).scriptSetup.content
  const ast = ts.createSourceFile(file + '.ts', source, ts.ScriptTarget.Latest, true)
  let declaration
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) declaration ??= node
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.ok(declaration, name)
  const code = ts.transpileModule(declaration.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(...Object.keys(scope), `const ${code}; return ${name}`)(...Object.values(scope))
}

const pass = vue.defineComponent({ setup: (_, { slots }) => () => vue.h('div', slots.default?.()) })
const button = vue.defineComponent({ inheritAttrs: false, setup: (_, { attrs, slots }) => () => vue.h('button', attrs, slots.default?.()) })
const columns = ['id', 'name', 'valueType', 'other'].map(dataIndex => ({ dataIndex }))
const row = { id: 'temperature', name: 'Temperature', valueType: { type: 'float' }, expands: {}, state: 1, deviceCount: 2 }

function templateComponent(file, context, components = {}) {
  const compiled = compileTemplate({ source: descriptor(file).template.content, filename: file, id: file })
  assert.deepEqual(compiled.errors, [])
  const code = ts.transpileModule(compiled.code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports = {}
  new Function('require', 'exports', code)(require, exports)
  const resolved = Object.fromEntries([...compiled.code.matchAll(/resolveComponent\("([^"]+)"\)/g)].map(([, name]) => [name,
    components[name] || (name === 'CodecDebugPanel' ? vue.defineComponent({ props: ['state','topic','url','payload'], setup: props => () => vue.h(templateComponent('views/device/components/CodecDebugPanel.vue', props)) }) : name === 'a-input' ? { render: () => vue.h('input') }
      : /button/i.test(name) ? button : pass),
  ]))
  return vue.defineComponent({
    components: resolved,
    setup: () => context,
    render: exports.render,
  })
}

async function render(file, context, components = {}, slots) {
  if (file.endsWith('DataAnalysis/index.vue')) {
    const provider = context.codecProvider || context.codec?.provider
    const options = context.codecProviders || (provider ? [{ id: provider, name: context.providerLabel?.(provider) || provider }] : [])
    context = { codec: provider ? { provider } : undefined, codecMenuItems: options.map(item => ({ value: item.id, label: item.name || item.id })),
      providerAvailable: context.canUseCodec !== false, supportsFailed: false, modbusMode: false, saveDisabled: context.canWriteCodec === false,
      ...context }
  }
  const component = templateComponent(file, context, components)
  const app = vue.createSSRApp({ render: () => vue.h(component, {}, slots) })
  app.config.globalProperties.$t = t
  // 只提供当前分支会读取的状态；不让未定义的旁支字段掩盖渲染错误。
  app.config.warnHandler = () => {}
  return renderToString(app)
}

function productState(isProject) {
  const scope = { isProject, computed: vue.computed, authStore: { hasPermission: () => true } }
  const getActions = binding(productActionHook, 'getActions', { isProject, parentGetActions: undefined, $t: t })
  const state = { isProject, getActions, showEmptyCreate: true, hasSearch: false, batchActions: [],
    columns: [], columnLayout: { tableWidth: 1340 }, queryProductList: async () => ({}), tableParams: {}, categoryTree: [], categoryLoading: false, totalProductCount: 1,
    unclassifiedProductCount: 1, selectedCategoryId: undefined, filterFields: [], commonFilterFields: [], filterTerms: [],
    syncCacheVisible: false, isAdd: 0, title: '', categoryTitle: '', categoryModalMode: 0, categoryModalChildMode: 0,
    exportVisible: false, exporting: false, canViewDevices: true, getI18nText: item => item.name,
  }
  for (const name of ['canAddCategory', 'canUpdateCategory', 'canDeleteCategory', 'canImportBasic', 'canImportResourcePackage']) {
    state[name] = binding(productHook, name, scope).value
  }
  return state
}

const productTable = vue.defineComponent({ setup: (_, { slots }) => () => vue.h('section', [
  slots.headerLeftRender?.(), slots.emptyText?.(), slots.name?.(row), slots.deviceCount?.(row), slots.action?.(row),
]) })
const marker = name => ({ render: () => vue.h('button', { 'data-component': name }, name) })

test('SaaS product menu is included in runtime synchronization without changing its identity', () => {
  const walk = menus => menus.flatMap(menu => [menu, ...walk(menu.children || [])])
  const menu = walk(JSON.parse(read('baseMenu.json'))).find(menu => menu.code === 'device/Product')
  assert.equal(menu.runtime, true)
  assert.equal(menu.owner, 'iot')
  assert.equal(menu.url, '/resources/devices/products')
})

test('legacy SaaS product aliases resolve to the shared pages and no longer register a creation route', () => {
  const source = process.env.JETLINKS_RUNTIME_UI_ROOT
    ? readFileSync(process.env.JETLINKS_RUNTIME_UI_ROOT + '/modules/saas-runtime-ui/index.ts', 'utf8') : read('../saas-runtime-ui/index.ts')
  const ast = ts.createSourceFile('module.ts', source, ts.ScriptTarget.Latest, true)
  const resolve = name => {
    const declaration = ast.statements.flatMap(node => ts.isVariableStatement(node) ? [...node.declarationList.declarations] : [])
      .find(node => node.name.getText(ast) === name)
    const code = ts.transpileModule(declaration.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
    return new Function('routerModules', `const ${code}; return ${name}`)({})()
  }
  const routes = resolve('getAsyncRoutesMap')
  assert.equal(routes['device/Product'], routes['device/product'])
  assert.equal(routes['device/Product/Detail'], routes['device/product/Detail'])
  assert.match(String(routes['device/Product']), /@device-manager-ui\/views\/device\/Product\/index.vue/)
  assert.match(String(routes['device/Product/Detail']), /@device-manager-ui\/views\/device\/Product\/Detail\/index.vue/)
  assert.equal(resolve('getExtraRoutesMap')['device/Product'], undefined)
})

test('project product list hides creation and transfer while keeping editing, lifecycle and classification', async () => {
  const state = productState(true)
  assert.deepEqual(state.getActions(row).map(action => action.key), ['update', 'action', 'delete'])
  for (const name of ['canAddCategory', 'canUpdateCategory', 'canDeleteCategory']) assert.equal(state[name], true)
  const html = await render(productFile, state, {
    DefineEmptyCreate: { render: () => null }, EmptyCreateButton: marker('create'), JProTable: productTable,
    ProductDirectoryResults: { render: () => vue.h('div', row.name) },
    EqualHeightColumns: { setup: (_, { slots }) => () => vue.h('main', [slots.left?.(), slots.right?.()]) },
    BatchDropdown: marker('batch'), Save: marker('edit'), ResourcePackage: marker('import'),
    ProductExportModal: marker('export'), ModifyModal: marker('classification'),
  })
  assert.doesNotMatch(html, /data-component="(?:create|import|export|batch)"/)
  assert.doesNotMatch(html, /product-page__actions/)
  assert.match(html, /data-component="edit"/)
  assert.match(html, /data-component="classification"/)
  assert.match(html, /Temperature/)
})

test('product state pills distinguish zero from unavailable counts and repeated activation clears the filter', async () => {
  const stateFilter = vue.ref()
  const selectState = binding(productHook, 'selectState', { stateFilter })
  const stateOptions = binding(productHook, 'stateOptions', {})
  selectState(0)
  assert.equal(stateFilter.value, 0)
  const html = await render(productFile, {
    ...productState(true), stateOptions, stateFilter, selectState, number: String,
    stateCounts: { all: 8, 0: 0 }, stateCountsLoading: false,
  }, {
    ResponsiveToolbar: { setup: (_, { slots }) => () => vue.h('div', slots.leading()) },
    DefineEmptyCreate: { render: () => null },
  })
  assert.match(html, /class="product-page__state-count is-zero"[^>]*>0<\/span>/)
  assert.match(html, /class="product-page__state-count"[^>]*>8<\/span>/)
  assert.equal((html.match(/product-page__state-count/g) || []).length, 2)
  assert.match(html, /class="selected"[^>]*aria-pressed="true"/)
  selectState(0)
  assert.equal(stateFilter.value, undefined)
  selectState(1)
  selectState('all')
  assert.equal(stateFilter.value, undefined)
})

test('private product list retains its editing, transfer, lifecycle and category permissions', () => {
  const state = productState(false)
  assert.deepEqual(state.getActions(row).map(action => action.key), ['update', 'export', 'action', 'delete'])
  for (const name of ['canAddCategory', 'canUpdateCategory', 'canDeleteCategory', 'canImportBasic', 'canImportResourcePackage']) {
    assert.equal(state[name], true)
  }
})

test('product entry policy distinguishes admin, project and private deployment', () => {
  for (const [projectRuntime, privateDeployment, expected] of [[false, false, false], [true, false, true], [true, true, false]]) {
    for (const file of [productHook, 'views/device/Product/Save/useProductSave.ts']) {
      const isProject = binding(file, 'isProject', { isProjectRuntime: () => projectRuntime, isPrivateDeployment: () => privateDeployment })
      assert.equal(isProject, expected, file)
    }
  }
})

test('restored product editing still respects existing permissions', () => {
  for (const isProject of [true, false]) {
    const scope = { isProject, computed: vue.computed, authStore: { hasPermission: () => false } }
    for (const name of ['canAddCategory', 'canUpdateCategory', 'canDeleteCategory', 'canImportBasic', 'canImportResourcePackage']) {
      assert.equal(binding(productHook, name, scope).value, false)
    }
    const updatePermission = binding(metadataHook, 'updatePermission', { props: { type: 'product' }, permission: vue.ref('device/Product'), ...scope })
    assert.equal(updatePermission.value, false)
    assert.equal(binding(metadataHook, 'readonly', { updatePermission, computed: vue.computed }).value, true)
    assert.equal(binding('views/device/Product/Detail/DataAnalysis/useProductDataAnalysis.ts', 'canUpdate', {
      computed: vue.computed, permissionStore: { hasPermission: () => false },
    }).value, false)
  }
})

test('metadata editing follows permission for all four partitions in project and admin', async () => {
  for (const [isProject, type] of [[true, 'product'], [true, 'device'], [false, 'product'], [false, 'device']]) {
    for (const permission of [true, false]) for (const kind of ['properties', 'functions', 'events', 'tags']) {
      const readonly = binding(metadataHook, 'readonly', { updatePermission: vue.ref(permission), computed: vue.computed }).value
      assert.equal(readonly, !permission)
      const html = await render(metadataFile, { type, readonly, tabActiveKey: kind, updatePermission: permission, showReset: type === 'device',
        visible: false, cat: false, sections: binding(metadataHook, 'sections', {}),
      }, {
        DeviceDetailTabs: { setup: (_, { slots }) => () => vue.h('div', slots.default?.()) },
        BaseMetadata: { props: ['readonly', 'type'], setup: (props, { slots }) => () => vue.h('div', [vue.h('span', { 'data-readonly': String(props.readonly), 'data-kind': props.type }), slots['import-options']?.(), slots['more-options']?.()]) },
      })
      assert.equal(html.includes('ThingModelEditor.importModel'), permission && type === 'product')
      assert.equal(html.includes('Metadata.index.838029-4'), permission)
      assert.equal((html.match(/data-readonly="true"/g) || []).length, readonly ? 1 : 0)
      assert.equal((html.match(/data-kind=/g) || []).length, 1, 'only the confirmed partition owns an editor')
      assert.match(html, new RegExp(`data-kind="${kind}"`))
    }
  }
})

test('readonly metadata reuses the configuration cell without editable fields, save or import buttons', async () => {
  const html = await render(baseFile, {
    dataSource: [row], columns, type: 'properties', target: 'product', context: { readonly: true, canAdd: false },
    permission: false, loading: false, saveError: '', authorized: false,
  }, {
    ThingModelEditor: { props: ['dataSource', 'context'], setup: (props, {slots}) => () => vue.h('section', [
      ...props.dataSource.map(record => [vue.h('span', record.name), vue.h('span', record.valueType.type), slots['extension-settings']?.({ record, editable: false })]),
      slots['primary-action']?.(), slots['import-options']?.(),
    ]) },
    Import: marker('import'),
    OtherSetting: { props: ['readonly', 'disabled'], setup: props => () => vue.h('button', { 'data-readonly': String(props.readonly), disabled: props.disabled }, 'Properties.OtherSetting.237457-18') },
  })
  assert.match(html, /Temperature/)
  assert.match(html, /float/)
  assert.match(html, /Properties.OtherSetting.237457-18/)
  assert.match(html, /data-readonly="true"/)
  assert.doesNotMatch(html, /Product.index.660348-12|disabled=""/)
  assert.doesNotMatch(html, /<input|key="update"|data-component="import"/)
})

test('readonly body slots replace input cells and readonly groups hide action dropdowns', async () => {
  const state = {
    dataSource: [row], virtualData: [row], columns, readonly: true, height: 300, cellHeight: 50,
    style: {}, tableStyle: {}, containerStyle: {}, centerStyle: {}, rowIdentity: record => record.id, virtualRang: { start: 0 }, selectedRowKeys: [], rowKey: 'id',
  }
  const html = await render('components/Metadata/body.vue', state)
  assert.match(html, /readonly-mask/)
  const text = await render('components/Metadata/body.vue', state, {}, {
    readonly: ({ record }) => vue.h('span', record.name),
    name: () => vue.h('input'),
  })
  assert.match(text, /Temperature/)
  assert.doesNotMatch(text, /readonly-mask|<input/)
  const groups = await render('components/Metadata/group.vue', {
    canManageMetadataGroup,
    readonly: true, target: 'product', myActiveKey: 'default', options: [{ value: 'default', label: 'Default', effective: 1 }],
    errorMap: {}, visible: false,
  }, {
    'a-tabs': pass, 'a-tab-pane': { setup: (_, { slots }) => () => vue.h('section', slots.tab?.()) },
    'a-dropdown': marker('group-actions'), 'a-modal': { render: () => null },
  })
  assert.match(groups, /Default/)
  assert.doesNotMatch(groups, /data-component="group-actions"/)
})

test('device metadata group commands preserve inherited definitions and mark local group changes unsaved', async () => {
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t }) },
    '@vueuse/core': { useElementSize: () => ({ width: vue.ref(1200) }), useFullscreen: () => ({ isFullscreen: vue.ref(false), toggle() {} }) },
  })
  const { useThingModelEditor } = load(fileURLToPath(new URL('../../../jetlinks-web-core/src/components/Metadata/SectionEditor/useThingModelEditor.ts', import.meta.url)))
  const rows = [
    { id: 'product', expands: { groupId: 'product-group', groupName: 'Product', isProduct: true } },
    { id: 'device', expands: { groupId: 'device-group', groupName: 'Device' } },
  ]
  const props = vue.reactive({ dataSource: rows, context: { kind: 'properties', scope: 'device:test', readonly: false, canAdd: true, canEditExisting: true, immutableIds: ['product', 'device'], isInherited: item => !!item.expands?.isProduct } })
  let editor
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { editor = useThingModelEditor(props, { update: value => { props.dataSource = value }, change() {} }); return () => vue.h('div') } })
  app.mount(view.root)
  try {
    const inherited = structuredClone(rows[0]), group = id => editor.groups.value.find(item => item.id === id)
    editor.renameGroup(group('product-group'), 'Changed', {})
    editor.removeGroup(group('product-group'))
    assert.deepEqual(vue.toRaw(editor.rows.value[0]), inherited)
    assert.equal(editor.dirty.value, false)
    editor.renameGroup(group('device-group'), 'Custom', {})
    assert.equal(editor.rows.value[1].expands.groupName, 'Custom')
    assert.equal(editor.dirty.value, true)
    editor.accept(); assert.equal(editor.dirty.value, false)
    editor.removeGroup(group('device-group')); await flush()
    assert.equal(editor.rows.value.length, 1)
    assert.equal(editor.rows.value[0].id, 'product')
    assert.equal(editor.dirty.value, true)
  } finally { app.unmount() }
})

test('project and admin detail keep basic editing, deletion and lifecycle controls', async () => {
  for (const isProject of [true, false]) {
    const html = await render('views/device/Product/Detail/index.vue', {
      isProject, productStore: { current: row }, permissionStore: { hasPermission: () => true },
      canViewDevices: true, activeTab: 'Device', tabOptions: [], tabs: {}, detailStatus: 'ready',
    }, {
      DetailWorkspace: { setup: (_, { slots }) => () => vue.h('div', [slots.header?.(), slots.default?.(), slots.overlays?.()]) },
      Save: marker('edit'),
      ProductDetailSummary: {
        props: ['canUpdate', 'canDelete', 'canAction', 'showLifecycle'],
        setup: props => () => vue.h('div', {
          'data-edit': String(props.canUpdate), 'data-delete': String(props.canDelete), 'data-lifecycle': String(props.showLifecycle !== false),
        }),
      },
    })
    assert.match(html, /data-edit="true"/)
    assert.match(html, /data-delete="true"/)
    assert.match(html, /data-lifecycle="true"/)
    assert.equal(html.includes('data-component="edit"'), false, 'fields own their nearby editing; the old whole-product dialog is retired')
  }
})

test('device access permissions remain owned by deployment mode and update permission', () => {
  for (const isProject of [true, false]) {
    const { useProductAccessOverview } = loadHook('views/device/Product/Detail/DeviceAccess/hooks/useProductAccessOverview.ts', {
      '@jetlinks-web-core/layout/components/AiChat/useAgentPageFields': { useAgentPageFields() {} },
      vue: { ...vue, useId: () => 'access-test' }, 'vue-i18n': { useI18n: () => ({ t }) },
      '@vueuse/core': { useElementSize: () => ({ width: vue.ref(1000) }) },
      '@jetlinks-web-core/components/Splitter/useResponsivePanel': { useResponsivePanel: () => ({ collapsed: vue.ref(false), setCollapsed() {} }) },
      '@jetlinks-web-core/store/menu': { useMenuStore: () => ({ hasMenu: () => true }) },
      '@jetlinks-web-core/utils/project-runtime': { isProjectRuntime: () => true },
      '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => !isProject },
      '../../../../../../deviceListProvider': { getProductDeviceListMenuCode: () => 'iot-user-device-list' },
      '../../../../../../utils/i18n': { getI18nText: item => item?.name },
    })
    for (const allowed of [false, true]) {
      const scope = vue.effectScope()
      const state = scope.run(() => useProductAccessOverview({
        permissionStore: { hasPermission: () => allowed }, submitLoading: vue.ref(false), accessLoading: vue.ref(false),
        metadataVisible: vue.ref(false), metadata: vue.ref([]), productTypes: vue.ref([]), access: vue.ref({}), productStore: { current: {} },
      }))
      assert.equal(state.canEdit.value, !isProject && allowed)
      assert.equal(state.editingDisabled.value, isProject || !allowed)
      scope.stop()
    }
  }
})

test('changed Vue components compile their scripts and templates', () => {
  for (const file of [productFile, metadataFile, baseFile, 'views/device/Product/Detail/index.vue', 'views/device/Product/Detail/DeviceAccess/index.vue', 'components/Metadata/body.vue', 'components/Metadata/group.vue', 'components/Metadata/components/Popover/index.vue',
    'views/device/components/Metadata/Base/components/Properties/OtherSetting.vue',
    'views/device/components/Metadata/Base/components/Properties/Metrics/Metrics.vue',
    'views/device/Product/Detail/DataAnalysis/index.vue',
    'views/device/Product/Detail/index.vue',
    'views/device/Instance/Detail/Parsing/ModbusMapping.vue',
    'views/device/Product/Detail/DeviceAccess/ProductAccessFields.vue',
    'views/device/Product/Detail/components/ProductDetailSummary.vue',
    'views/device/Product/Detail/components/ProductAlarmConfigTab.vue',
    'views/device/Product/Detail/MetadataMap/index.vue']) {
    const current = descriptor(file)
    assert.ok(compileScript(current, { id: file }).content)
    assert.deepEqual(compileTemplate({ source: current.template.content, filename: file, id: file }).errors, [])
  }
})


function loadHook(file, dependencies) {
  const code = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  new Function('require', 'exports', code)(name => {
    assert.ok(name in dependencies, `Missing dependency: ${name}`)
    return dependencies[name]
  }, exports)
  return exports
}

test('readonly metadata configuration cannot emit changes or save metrics, and opens an isolated copy', async () => {
  const calls = []
  const original = { nested: { value: 1 }, isKeyMetric: true }
  const { usePropertyOtherSettings } = loadHook('views/device/components/Metadata/Base/components/Properties/usePropertyOtherSettings.ts', {
    vue: { ...vue, inject: () => 'product' },
    'vue-i18n': { useI18n: () => ({ t }) },
    'lodash-es': { cloneDeep, omit },
    '../../../../../../../store/product': { useProductStore: () => ({ current: { id: 'product' } }) },
    '../../../../../../../store/instance': { useInstanceStore: () => ({ current: {} }) },
    '../../../../../../../api/product': { getMetadataConfig: async () => ({ success: true, result: [] }) },
    '../../../../../../../components/Metadata/context': { useTableWrapper: () => null },
    './hooks': { useMetrics: () => ({ metrics: vue.ref([]), metricsQuery: () => calls.push('query'), metricsUpdate: () => calls.push('write') }) },
  })
  const scope = vue.effectScope()
  const settings = scope.run(() => usePropertyOtherSettings({ readonly: true, target: 'product', id: 'temperature', type: 'float',
    metadataType: 'properties', value: original, record: row }, (...args) => calls.push(args)))
  settings.metricsRef.value = { getData: () => { calls.push('validate'); return [] } }
  assert.equal(await settings.confirm(), false)
  assert.deepEqual(calls, [])
  settings.modalVisible.value = true
  await vue.nextTick()
  settings.configValue.value.nested.value = 2
  assert.equal(original.nested.value, 1)
  assert.equal(original.isKeyMetric, true)
  assert.deepEqual(calls, ['query'])
  calls.length = 0
  const deviceSettings = scope.run(() => usePropertyOtherSettings({ readonly: true, target: 'device', id: 'temperature', type: 'float',
    metadataType: 'properties', value: original, record: row }, (...args) => calls.push(args)))
  deviceSettings.metricsRef.value = { getData: () => { calls.push('device-validate'); return [{ id: 'unsaved' }] } }
  deviceSettings.modalVisible.value = true
  await flush()
  assert.equal(deviceSettings.ready.value, true)
  assert.equal(deviceSettings.showMetrics.value, true)
  assert.equal(deviceSettings.showKeyProperty.value, true)
  assert.deepEqual(calls, ['query'])
  assert.equal(await deviceSettings.confirm(), false)
  assert.equal(await deviceSettings.apply(), false)
  assert.deepEqual(calls, ['query'], 'opening may read device metrics, while readonly confirmation cannot validate, write or emit')
  assert.equal(deviceSettings.modalVisible.value, true)

  calls.length = 0
  const objectSettings = scope.run(() => usePropertyOtherSettings({ readonly: true, target: 'device', id: 'payload', type: 'object',
    metadataType: 'properties', value: original, record: { ...row, id: 'payload', valueType: { type: 'object' } } }, (...args) => calls.push(args)))
  objectSettings.metricsRef.value = { getData: () => { calls.push('object-validate'); return [] } }
  objectSettings.modalVisible.value = true
  await flush()
  assert.equal(objectSettings.ready.value, true)
  assert.equal(objectSettings.showMetrics.value, false)
  assert.deepEqual(calls, [], 'object properties do not query unsupported metrics')
  assert.equal(await objectSettings.confirm(), false)
  assert.equal(await objectSettings.apply(), false)
  assert.deepEqual(calls, [])
  scope.stop()
})

test('metadata configuration popup keeps the existing button and hides confirmation and editable content in readonly mode', async () => {
  const file = 'views/device/components/Metadata/Base/components/Properties/OtherSetting.vue'
  for (const readonly of [true, false]) {
    const html = await render(file, { readonly, inline: false, Modal: { setup: (_, { slots }) => () => vue.h('div', [slots.default?.(), slots.footer ? slots.footer() : [vue.h('button', { 'data-confirm': true }), vue.h('button', { 'data-cancel': true }, 'Popover.index.047673-0')]]) }, disabled: false, props: { isProduct: false }, target: 'product',
      modalVisible: true, showContent: true, visible: true, activeKey: [], config: [{ properties: [{ property: 'precision', type: { type: 'int' } }] }],
      columns: [], configValue: { precision: 2, isKeyMetric: true }, showMetrics: true, metrics: [], booleanOptions: [], showKeyProperty: true,
      _disabled: () => false, getOptions: () => [], settingValue: () => '2',
    }, {
      'a-modal': { setup: (_, { slots }) => () => vue.h('div', [slots.default?.(), slots.footer ? slots.footer() : [vue.h('button', { 'data-confirm': true }), vue.h('button', { 'data-cancel': true }, 'Popover.index.047673-0')]]) },
      'a-table': { setup: (_, { slots }) => () => slots.bodyCell?.({ column: { dataIndex: 'value' }, record: { property: 'precision' }, index: 0 }) },
      'j-value-item': marker('editable-value'), CardItem: marker('editable-key-property'),
      Metrics: { props: ['readonly'], setup: props => () => vue.h('span', { 'data-readonly-metrics': String(props.readonly) }) },
    })
    assert.match(html, /Properties.OtherSetting.237457-18/)
    assert.equal(html.includes('data-confirm'), !readonly)
    assert.equal(html.includes('data-cancel'), !readonly)
    assert.match(html, readonly ? /IotDeviceDetail.common.close/ : /Popover.index.047673-0/)
    assert.equal(html.includes('editable-value'), !readonly)
    assert.equal(html.includes('editable-key-property'), !readonly)
    assert.match(html, new RegExp(`data-readonly-metrics="${readonly}"`))
  }
})

test('product parsing keeps registered providers and preserves saved JSON and script configuration', async () => {
  let result = { provider: 'modbus', configuration: { mapping: { properties: [] } } }
  const { useProductCodec, createProductCodecSupport } = loadHook('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', {
    vue, '../../../../../api/instance': {
      productCode: async () => ({ status: 200, result }),
      getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'modbus' }, { id: 'jsr223' }, { id: 'custom' }] }),
    },
  })
  const support = createProductCodecSupport()
  assert.deepEqual((await support.load()).map(item => item.id), ['modbus', 'jsr223', 'custom'])
  const scope = vue.effectScope(), state = scope.run(() => useProductCodec(() => 'product', 'default-template'))
  await state.getProductCode()
  assert.deepEqual(state.buildProductCode(), result)
  result = { provider: 'custom', configuration: { format: 'csv' } }
  await state.getProductCode()
  assert.equal(state.editorLanguage.value, 'json')
  assert.deepEqual(state.buildProductCode(), result)
  result = { provider: 'jsr223', configuration: { script: 'saved', custom: true } }
  await state.getProductCode()
  assert.equal(state.editorValue.value, 'saved')
  assert.deepEqual(state.buildProductCode().configuration, { ...result.configuration, lang: 'javascript' })
  scope.stop()
})

test('product parsing navigation follows shared backend capabilities without classifying providers by name', async () => {
  const deps = { vue, '../../../../../api/instance': { getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'modbus' }] }) } }
  const { createProductCodecSupport } = loadHook('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', deps)
  const { buildProductDetailTabs } = loadHook('views/device/Product/Detail/detailTabs.ts', {
    '@jetlinks-web-core/components/DetailMetaItem': { detailMetaIcons: { access: 'ApiOutlined' } },
  })
  const support = createProductCodecSupport(), product = { features: [{ id: 'transparentCodec' }] }
  const tabs = () => buildProductDetailTabs(product, { hasProductCodecProvider: Boolean(support.providers.value?.length), showMetrics: false, showAlarm: false, showFirmware: false, showDashboard: false, isNoCommunity: true })
  assert.equal(tabs().some(tab => tab.key === 'DataAnalysis'), false)
  await support.load()
  assert.equal(tabs().some(tab => tab.key === 'DataAnalysis'), true)
})

const supportedScriptCodec = {
  isScript: true, editorLanguage: 'javascript', canUseCodec: true,
  codecProvider: 'jsr223', configuredProvider: 'jsr223', codecProviders: [{ id: 'jsr223', name: 'JavaScript' }],
  providerLabel: () => 'JavaScript',
}

test('product parsing editor and test/save actions are available in project and admin', async () => {
  const file = 'views/device/Product/Detail/DataAnalysis/index.vue'
  const debugPanel = vue.defineComponent({
    props: ['state', 'topic', 'url', 'payload'],
    setup: props => () => vue.h(templateComponent('views/device/components/CodecDebugPanel.vue', props)),
  })
  for (const isProject of [true, false]) {
    const canUpdate = binding('views/device/Product/Detail/DataAnalysis/useProductDataAnalysis.ts', 'canUpdate', { isProject, computed: vue.computed, permissionStore: { hasPermission: () => true } }).value
    const html = await render(file, { ...supportedScriptCodec, isProject, canUpdate, canWriteCodec: canUpdate, codecFailed: false, codecLoading: false,
      editorValue: 'library-script', typescriptTip: {}, loading: false, saving: false, isDisabled: false,
      productStore: { current: { transportProtocol: 'MQTT' } }, topicList: [], resStyle: {}, result: '', simulation: '', topic: '',
    }, { CodecDebugPanel: debugPanel, 'a-select': { props: ['value'], setup: (props, { slots }) => () => vue.h('select', { 'data-codec-type': props.value }, slots.default?.()) }, 'monaco-editor': { props: ['readOnly', 'modelValue'], setup: props => () => vue.h('pre', { 'data-readonly-editor': String(props.readOnly) }, props.modelValue) } })
    assert.match(html, /library-script/)
    assert.match(html, /JavaScript \(ECMAScript 5\)/)
    assert.match(html, /data-readonly-editor="false"/)
    assert.equal(html.includes('IotDeviceDetail.scriptCodec.debug'), true)
    assert.equal(html.includes('IotDeviceDetail.parsing.saveConfig'), true)
    assert.equal(html.includes('codec-debug'), true)
    const saveButton = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].find(([, , body]) => body.includes('IotDeviceDetail.parsing.saveConfig'))
    assert.ok(saveButton)
    assert.doesNotMatch(saveButton[1], /\bdisabled\b/)
    assert.equal(html.includes('product-codec__type'), true)
    assert.equal(html.includes('Modbus'), false)
  }
})

test('product script editing respects permission without a blocking provider warning', async () => {
  const file = 'views/device/Product/Detail/DataAnalysis/index.vue'
  for (const canUpdate of [true, false]) {
    const html = await render(file, {
      ...supportedScriptCodec, canUpdate, canWriteCodec: canUpdate, editorValue: 'default-script', codecLoading: false, codecFailed: false, loading: false, saving: false,
      isDisabled: true, typescriptTip: {}, topicList: [], resStyle: {},
      productStore: { current: { transportProtocol: 'MQTT' } },
    }, { 'monaco-editor': { props: ['readOnly', 'language'], setup: props => () => vue.h('pre', {
      'data-readonly': String(props.readOnly), 'data-language': props.language,
    }) } })
    assert.match(html, new RegExp(`data-readonly="${!canUpdate}"`))
    assert.match(html, /data-language="javascript"/)
    assert.equal(html.includes('product-codec__script'), true)
    assert.equal(html.includes('codec-debug'), true)
    assert.equal(html.includes('Product.codec.scriptOnly'), false)
    assert.equal(html.includes('IotDeviceDetail.parsing.saveConfig'), true)
    const saveBtn = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].find(([, , body]) => body.includes('IotDeviceDetail.parsing.saveConfig'))
    assert.ok(saveBtn)
    assert.match(saveBtn[1], /has-permission="device\/Product:update"/)
  }
})

test('product-specific non-script configuration keeps the JSON editor and unavailable providers remain read-only', async () => {
  const file = 'views/device/Product/Detail/DataAnalysis/index.vue'
  for (const supported of [true, false]) {
    const html = await render(file, {
      canUpdate: true, canWriteCodec: supported, canUseCodec: supported, codecProvider: 'custom', configuredProvider: 'custom',
      isScript: false, editorLanguage: 'json', editorValue: '{"format":"csv"}', providerLabel: () => 'Custom',
      codecLoading: false, codecFailed: false, loading: false, saving: false, isDisabled: true,
      topicList: [], resStyle: {}, productStore: { current: { transportProtocol: 'MQTT' } },
    }, { 'monaco-editor': { props: ['readOnly', 'language', 'modelValue'], setup: props => () => vue.h('pre', {
      'data-readonly': String(props.readOnly), 'data-language': props.language,
    }, props.modelValue) } })
    assert.match(html, /Custom/)
    assert.match(html, /data-language="json"/)
    assert.match(html, /format/)
    assert.doesNotMatch(html, /JavaScript/)
    assert.match(html, new RegExp(`data-readonly="${!supported}"`))
    assert.equal(html.includes('Product.codec.providerUnavailable'), !supported)
    assert.equal(html.includes('IotDeviceDetail.parsing.saveConfig'), true)
    const hasDebugAction = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].some(([, , body]) => body.replace(/<[^>]*>/g, '').trim() === 'IotDeviceDetail.scriptCodec.debug')
    assert.equal(hasDebugAction, supported)
  }
})

test('product parsing shows a safe empty state when no provider is available', async () => {
  const html = await render('views/device/Product/Detail/DataAnalysis/index.vue', {
    canUpdate: true, codecProvider: '', codecProviders: [], codecLoading: false, codecFailed: false, loading: false, saving: false,
  }, { CloudEmpty: { props: ['description'], setup: props => () => vue.h('div', props.description) } })
  assert.match(html, /Product.codec.noProviders/)
  assert.doesNotMatch(html, /Modbus|JavaScript|product-codec__script|scriptCodec\.debug|parsing\.saveConfig/)
})

test('SaaS and private product rules use product edit permission and retain product-wide scope', () => {
  for (const isProject of [true, false]) {
    const scope = binding('views/device/Product/Detail/components/ProductAlarmConfigTab.vue', 'scope', {
      isProject, computed: vue.computed, store: { current: { id: 'product', name: 'Product' } },
    }).value
    assert.equal(scope.productId, 'product')
    assert.equal(scope.canUpdate, undefined)
    assert.equal(scope.deviceId, undefined)
    for (const allowed of [true, false]) {
      const permission = { hasPermission: code => allowed && code === 'device/Product:update' }
      for (const file of ['views/device/components/PropertyRules/usePropertyRules.ts', 'views/device/components/PropertyRules/usePropertyRuleEditor.ts']) {
        const canSave = binding(file, 'canSave', { props: { scope }, permission, computed: vue.computed })
        assert.equal(canSave.value, allowed, `${file} preserves product permission checks`)
      }
    }
  }
})


test('SaaS mapping inspection neither saves changes nor auto-saves defaults when leaving', async () => {
  for (const isProject of [true, false]) {
    const writes = []
    const modules = runtimeModules({
      '../../../../../store/product': { useProductStore: () => ({ current: { id: 'product', messageProtocol: 'protocol', transportProtocol: 'MQTT', metadata: JSON.stringify({ properties: [{ id: 'temperature', name: 'Temperature' }] }) } }) },
      '@jetlinks-web-core/utils/project-runtime': { isProjectRuntime: () => isProject },
      '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => false },
      '@jetlinks-web-core/utils/comm': { onlyMessage() {} },
      '../../../../api/instance': {
        getMetadataMapById: async () => ({ success: true, result: [] }),
        getProtocolMetadata: async () => ({ success: true, result: JSON.stringify({ properties: [{ id: 'temperature' }] }) }),
        metadataMapById: async (...args) => { writes.push(args); return { success: true } },
      },
    })
    const scope = vue.effectScope()
    const state = scope.run(() => modules.load('views/device/Product/Detail/MetadataMap/useProductMetadataMap.ts').useProductMetadataMap())
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(state.dataSourceCache.value.length, 1)
    await state.pluginChange(state.dataSourceCache.value[0], 'original-temperature')
    assert.equal(writes.length, isProject ? 0 : 1)
    scope.stop()
    assert.equal(writes.length, isProject ? 0 : 2)
    if (!isProject) assert.equal(writes[1][2][0].originalId, 'original-temperature')
  }
})

test('readonly metric rows hide add/delete and render values without editors', async () => {
  const file = 'views/device/components/Metadata/Base/components/Properties/Metrics/Metrics.vue'
  const html = await render(file, {
    readonly: true, draft: { items: [{ id: 'normal', name: 'Normal', range: false, value: 0 }] },
    keyFor: item => item.id, nameRules: [], idRules: () => [], validateValue() {}, numeric: true,
    displayValue: value => String(value), emptyMessage: 'empty',
  })
  assert.match(html, /normal/)
  assert.match(html, /0/)
  assert.doesNotMatch(html, /<button|<input/)
})

test('product summary management uses DetailActionMenu with explicit permissions and never offers a whole-product edit dialog', async () => {
  for (const [canAction, canDelete, state] of [[false, false, 1], [true, true, 1], [true, true, 0]]) {
    const manageMenuItems = [
      { key: 'toggle-state', label: 'Detail.index.478940-3', permission: 'device/Product:action' },
      { key: 'delete', label: 'Product.index.660348-20', permission: 'device/Product:delete', danger: true, separated: true, disabled: state !== 0 },
    ]
    const html = await render('views/device/Product/Detail/components/ProductDetailSummary.vue', {
      product: { ...row, state }, canUpdate: true, canAction, canDelete, canExport: false,
      name: row.name, hasDevices: true, canViewDevices: false, busy: false, locale: 'en', stateConfirm: {}, manageMenuItems,
    }, {
      DetailHeader: { setup: (_, { slots }) => () => vue.h('header', slots.actions?.()) },
      DetailActionMenu: {
        props: ['items', 'triggerLabel'],
        setup: props => () => vue.h('div', [
          vue.h('button', props.triggerLabel),
          ...(props.items || []).filter(i => !i.hidden).map(i => vue.h('button', { disabled: i.disabled, 'data-perm': i.permission }, i.label)),
        ]),
      },
    })
    assert.equal(html.includes('Product.directory.manage'), true)
    assert.equal(html.includes('Product.index.660348-20'), true)
    assert.equal(html.includes('Product.index.660348-13'), false)
    const remove = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].find(([, , body]) => body.includes('Product.index.660348-20'))
    assert.ok(remove)
    assert.match(remove[1], /data-perm="device\/Product:delete"/)
    assert.equal(/\bdisabled\b/.test(remove[1]), state !== 0)
  }
})


test('product summary keeps status, device navigation and permission-gated manage menu when lifecycle permission is denied', async () => {
  const manageMenuItems = [
    { key: 'toggle-state', label: 'Detail.index.478940-3', permission: 'device/Product:action' },
    { key: 'delete', label: 'Product.index.660348-20', permission: 'device/Product:delete', disabled: true },
  ]
  const html = await render('views/device/Product/Detail/components/ProductDetailSummary.vue', {
    product: row, name: 'Temperature', canAction: false, canUpdate: false, canDelete: false, canExport: false,
    hasDevices: true, canViewDevices: true, busy: false, locale: 'en', manageMenuItems,
  }, {
    DetailHeader: { setup: (_, { slots }) => () => vue.h('header', [slots.titleExtra?.(), slots.actions?.()]) },
    DetailActionMenu: {
      props: ['items', 'triggerLabel'],
      setup: props => () => vue.h('div', { 'data-manage-items': String((props.items || []).length) }, props.triggerLabel),
    },
    StatusTag: marker('status'),
  })
  assert.match(html, /data-component="status"/)
  assert.match(html, /Product.directory.deviceCount/)
  assert.match(html, /Product.directory.manage/)
})


test('readonly configuration close button invokes the existing cancel path and hides the mask without confirming', async () => {
  const file = 'components/Metadata/components/Popover/index.vue'
  const events = [], visibility = [], clicks = []
  const state = { visible: true, showCancel: true, showOk: false, cancelText: 'Close', placement: 'bottomRight', warpClassNames: 'test' }
  state.cancel = binding('components/Metadata/components/Popover/useMetadataPopover.ts', 'cancel', { emit: event => events.push(event), visibleChange: visible => { visibility.push(visible); state.visible = visible } })
  state.submit = () => events.push('ok')
  const html = await render(file, state, {
    'a-popover': { setup: (_, { slots }) => () => vue.h('section', slots.content?.()) },
    'a-button': { setup: (_, { attrs, slots }) => { clicks.push(attrs.onClick); return () => vue.h('button', slots.default?.()) } },
  })
  assert.match(html, /Close/)
  assert.equal(clicks.length, 1)
  clicks[0]()
  assert.deepEqual(events, ['cancel'])
  assert.deepEqual(visibility, [false])
  assert.equal(state.visible, false)
})
