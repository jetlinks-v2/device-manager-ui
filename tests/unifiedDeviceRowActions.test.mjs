import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createReusableTemplate } from '@vueuse/core'

const empty = () => null
const content = (_, { slots }) => slots.default?.()
const t = key => key

// 用实际 SFC 编译出的 render 执行分支和事件，只替换宿主、虚拟容器与子组件。
function compile(filename) {
  const source = readFileSync(new URL('../views/device/list/unified/' + filename, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: 'row-actions', inlineTemplate: true })
  const { code } = transformSync(script.content, { loader: 'ts', format: 'cjs' })
  return (imports, props) => {
    const module = { exports: {} }
    const dependencies = {
      vue, 'vue-i18n': { useI18n: () => ({ t, locale: vue.ref('zh') }) },
      '@vueuse/core': { createReusableTemplate, useNow: () => vue.ref(new Date()) }, ...imports,
    }
    new Function('module', 'require', code)(module, id => dependencies[id] ?? empty)
    const app = vue.createSSRApp(module.exports.default, props)
    for (const name of ['a-tooltip', 'a-config-provider', 'a-button', 'a-checkbox', 'a-tag', 'a-alert', 'a-result',
      'a-skeleton', 'a-segmented', 'a-menu-item', 'a-menu', 'a-badge', 'a-dropdown', 'a-space', 'a-flex',
      'PageChrome', 'RegistryComponent', 'AIcon', 'CloudEmpty', 'j-ellipsis']) app.component(name, name === 'a-config-provider' ? content : empty)
    app.component('j-permission-button', empty)
    app.directive('has-menu', {})
    return renderToString(app)
  }
}
const renderResults = compile('UnifiedDeviceResults.vue')
const renderPage = compile('index.vue')

async function buttonsFor({ compact = false, status = 'online', statusText, disabled = false, permission = true } = {}) {
  const record = { id: 'd', connectionStatus: status, connectionStatusText: statusText }
  const buttons = [], events = [], items = []
  const allowed = device => device === record && permission
  const model = {
    rows: [record], selectedIds: [], categoryLabels: {}, runtime: {}, stateAction: { allowed: permission, disabled }, scopeEditor: {},
    rowActions: { disabled, canEdit: allowed, canToggle: allowed, canDeletePermission: allowed, canDelete: row => row.connectionStatus === 'disabled' },
  }
  await renderResults({
    'ant-design-vue': { Checkbox: empty },
    '@jetlinks-web-core/components': {
      SplitterPane: content,
      VirtualTable: (_, { slots }) => slots.bodyCell({ column: { key: 'action' }, record }),
      VirtualScroll: (_, { slots }) => slots.renderItem(record),
    },
    '@jetlinks-web-core/components/TableActions': {
      __esModule: true, default: content,
      TableActionsItem: (props, ctx) => { items.push({ ...props }); return content(props, ctx) },
    },
    '@jetlinks-web-core/components/PermissionButton': (props, { slots }) => {
      const children = slots.default()
      buttons.push({ ...props, label: children.map(node => node.children).join('').trim(),
        inlineIcon: children[0].props?.type, icon: slots.icon?.()[0].props?.type })
    },
    './deviceListPresentation': {
      deviceListColumns: () => [], deviceListTableWidth: () => 904, deviceListSelectionWidth: 40,
      deviceTime: empty, deviceConnectionTime: empty, deviceBrandModel: empty,
      deviceScopeIds: () => [], deviceGroup: empty, deviceAccess: () => ({}),
    },
    './useDeviceListViewport': { useDeviceListViewport: () => ({ compact: vue.ref(compact), availableWidth: vue.ref(1200), captureReading: () => events.push(['reading']) }) },
  }, { model, onEdit: row => events.push(['edit', row]), onToggle: row => events.push(['toggle', row]), onRemove: row => events.push(['remove', row]) })
  const chip = compact ? buttons.shift() : undefined
  if (compact) {
    assert.equal(chip.class, 'device-results__state-trigger')
    assert.equal(chip['has-permission'], permission)
    assert.equal(chip.disabled, disabled || !status)
  }
  assert.deepEqual(items, [{ common: '' }, {}, { separated: '' }])
  assert.deepEqual(buttons.map(button => button.type), ['link', 'text', 'text'])
  assert.ok(buttons.every(button => button['has-permission'] === permission))
  assert.equal(buttons[0].inlineIcon, 'EditOutlined')
  assert.equal(buttons[0].label, '')
  assert.equal(buttons[0]['aria-label'], 'IotDeviceList.action.editShort')
  assert.deepEqual(buttons[0].tooltip, { title: 'IotDeviceList.action.editShort' })
  assert.equal(buttons[1].icon, status === 'disabled' ? 'CheckCircleOutlined' : 'StopOutlined')
  assert.equal(buttons[2].icon, 'DeleteOutlined')
  assert.equal(buttons[2].danger, '')
  return { record, buttons, events, chip }
}

test('桌面和卡片仅常驻编辑图标，更多菜单可启用和删除已禁用设备，事件携带当前记录', async () => {
  for (const compact of [false, true]) {
    const { record, buttons, events } = await buttonsFor({ compact, status: 'disabled' })
    assert.deepEqual(buttons.slice(1).map(button => button.label), ['IotDeviceList.action.enableShort', 'IotDeviceList.action.deleteShort'])
    assert.equal(buttons[2].tooltip, undefined)
    for (const button of buttons) {
      assert.equal(button.disabled, false)
      button.onClick()
    }
    assert.deepEqual(events, [['reading'], ['edit', record], ['toggle', record], ['remove', record]])
  }
})

test('仅在有权限且未禁用设备时解释删除限制，全局禁用和无权限不覆盖权限按钮提示', async () => {
  const { buttons } = await buttonsFor()
  assert.equal(buttons[1].label, 'IotDeviceList.action.disableShort')
  assert.deepEqual(buttons.map(button => button.disabled), [false, false, true])
  assert.deepEqual(buttons[2].tooltip, { title: 'IotDeviceList.message.deleteDisabledOnly', placement: 'bottomRight' })
  const busy = await buttonsFor({ disabled: true })
  assert.ok(busy.buttons.every(button => button.disabled))
  assert.equal(busy.buttons[2].tooltip, undefined)
  assert.equal((await buttonsFor({ permission: false })).buttons[2].tooltip, undefined)
})

test('普通设备与网关编辑组件互斥且不受导入、导出弹窗开关影响', async () => {
  for (const category of ['device', 'gateway']) for (const open of [true, false]) {
    const editing = { id: 'd', category }
    const drawers = [], events = []
    const drawer = kind => props => {
      if (kind === 'device') assert.equal(props['initial-template-id'], 'template-a')
      drawers.push([kind, props.device, props.open]) }
    const workspace = {
      t, tabs: [], providers: [], selectedIds: [], list: { failures: vue.ref([]), productsLoading: vue.ref(false) }, initialTemplateId: 'template-a', canDeviceBatchAction: () => false, sidebarProps: {}, batchOperation: {}, editing, editOpen: true,
      edit: row => events.push(['edit', row]), toggle: row => events.push(['toggle', row]), remove: row => events.push(['remove', row]),
      deviceExportOpen: open, deviceImportOpen: open, providerOf: () => ({ editComponent: drawer('gateway') }),
    }
    await renderPage({
      './useUnifiedDeviceWorkspace': { useUnifiedDeviceWorkspace: () => workspace },
      '@jetlinks-web-core/components': { ResponsiveSplitter: (_, { slots }) => slots.end({}), PanelCollapseButton: empty },
      '../components/IotAddDeviceDrawer.vue': drawer('device'),
      './UnifiedDeviceResults.vue': props => {
        props.onEdit(editing)
        props.onToggle(editing)
        props.onRemove(editing)
      },
    })
    assert.deepEqual(events, [['edit', editing], ['toggle', editing], ['remove', editing]])
    assert.deepEqual(drawers, [[category, editing, true]])
  }
})

test('未知状态保留服务端文案并禁用状态操作，权限不足时仍显示胶囊', async () => {
  const { chip, buttons } = await buttonsFor({ compact: true, status: null, statusText: 'メンテナンス中' })
  assert.match(chip['aria-label'], /メンテナンス中/)
  assert.equal(chip.disabled, true)
  assert.ok(buttons.slice(1).every(button => button.disabled))
  const denied = await buttonsFor({ compact: true, permission: false })
  assert.equal(denied.chip['has-permission'], false)
})

test('目录状态按 value 映射，展示 text，未知枚举和缺失值不推断为禁用', () => {
  const source = readFileSync(new URL('../api/device.ts', import.meta.url), 'utf8')
  const module = { exports: {} }
  new Function('module', 'require', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(module, () => ({}))
  const map = state => module.exports.toDevice({ id: 'example', state })
  const offline = map({ value: 'offline', text: 'オフライン' })
  assert.equal(offline.connectionStatus, 'offline')
  assert.equal(offline.connectionStatusText, 'オフライン')
  assert.equal(map('notActive').connectionStatus, 'disabled')
  for (const state of [null, undefined, { name: 'online', text: '未知' }, { value: 'future', text: 'Disabled' }]) {
    assert.equal(map(state).connectionStatus, undefined)
    assert.equal(map(state).status, 'no-data')
  }
})
