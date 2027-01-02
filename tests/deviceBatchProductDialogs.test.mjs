import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentRenderer, flush, textContent, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import { detailComponents, shell } from './helpers/detailComponents.mjs'

const plugin = id => ({ id, name: '同名', accessProvider: 'plugin_gateway', accessId: 'access-' + id })
const guided = { initialProductId: 'A', autoAdvanceInitialProduct: true }
function wizard(t, initial = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const props = vue.reactive({ initialProductId: '', autoAdvanceInitialProduct: false, ...initial })
  const active = vue.ref(true), details = [], submissions = [], events = []
  const { load } = runtimeModules({
    vue, '../../../../assets': { device: {} }, '@jetlinks-web/utils': { onlyMessage() {} },
    '../../../../../api/product': { detail(id) {
      const task = Promise.withResolvers()
      details.push({ id, ...task })
      return task.promise
    } },
    '../../../../api/instance': { importDeviceByPlugin(id, rows) {
      const task = Promise.withResolvers()
      submissions.push({ id, rows, ...task })
      return task.promise
    } },
  })
  const { useDeviceImportWizard } = load('views/device/Instance/Import/useDeviceImportWizard.ts')
  const { renderer, root } = createComponentRenderer()
  let state
  const Host = { setup() {
    state = useDeviceImportWizard(props, event => events.push(event))
    return () => vue.h('div')
  } }
  const app = renderer.createApp(() => vue.h(vue.KeepAlive, null, () => active.value ? vue.h(Host) : null))
  app.mount(root)
  t.after(() => app.unmount())
  const tick = async ms => { t.mock.timers.tick(ms); await flush() }
  return { state, props, details, submissions, events, active, tick }
}

test('manual next during guided import cannot push file step beyond 2', async t => {
  const { state, tick, details } = wizard(t, guided)
  await tick(249)
  assert.equal(details.length, 0)
  await tick(1)
  details[0].resolve({ result: { id: 'A' } })
  await flush()
  state.next()
  assert.equal(state.steps.value, 2)
  await tick(450)
  assert.equal(state.steps.value, 2)
  state.next()
  assert.equal(state.steps.value, 2)
})

test('changing the guided product replaces the previous preselection and restarts the delay', async t => {
  const { state, props, tick, details } = wizard(t, guided)
  await tick(250)
  details[0].resolve({ result: plugin('A') })
  await flush()
  props.initialProductId = 'B'
  await flush()
  await tick(250)
  details[1].resolve({ result: plugin('B') })
  await flush()
  assert.equal(state.importData.productId, 'B')
  await tick(449)
  assert.equal(state.steps.value, 0)
  await tick(1)
  assert.equal(state.steps.value, 1)
})

for (const manual of ['A', 'B']) {
  test('manual product ' + manual + ' takes precedence over a pending A detail', async t => {
    const { state, tick, details } = wizard(t, guided)
    await tick(250)
    state.productChange(plugin(manual))
    details[0].resolve({ result: { id: 'A', accessId: 'late' } })
    await flush()
    await tick(450)
    assert.equal(state.productDetail.value.accessId, 'access-' + manual)
    assert.equal(state.importData.productId, manual)
    assert.equal(state.steps.value, 0)
  })
}

test('deactivation invalidates guided details and activation does not replay onboarding', async t => {
  const { state, active, tick, details } = wizard(t, guided)
  await tick(250)
  active.value = false
  await flush()
  details[0].resolve({ result: plugin('A') })
  await flush()
  active.value = true
  await flush()
  await tick(700)
  assert.equal(state.importData.productId, undefined)
  assert.equal(details.length, 1)
  assert.equal(state.steps.value, 0)
})

test('plugin rows disappear on back, including switching from A to B', async t => {
  const { state, submissions } = wizard(t)
  function enter(id) {
    state.productChange(plugin(id))
    assert.equal(state.importData.type, undefined)
    state.next()
    state.typeChange('plugin')
    state.next()
  }
  enter('A')
  state.pluginChange([{ id: 'A-device' }])
  state.prev()
  state.prev()
  enter('B')
  const pending = state.save()
  assert.deepEqual(submissions.map(({ id, rows }) => ({ id, rows })), [])
  await pending
  state.pluginChange([{ id: 'B-device' }])
  state.prev()
  state.next()
  await state.save()
  assert.equal(submissions.length, 0)
})

const importPath = 'views/device/Instance/Import/modal.vue'
const exportPath = 'views/device/Instance/Export/index.vue'
const categories = { categories: [{ id: 'p', name: '父', children: [{ id: 'c', name: '子' }] }], total: 15, unclassified: 3 }
const page = (data, pageIndex = 0, pageSize = 6) => ({ data, total: data.length ? 15 : 0, pageIndex, pageSize })
const all = (root, type) => walk(root, node => node.type === type)
const button = (root, key) => all(root, 'a-button').find(node => textContent(node) === key)
const action = (root, number) => button(root, 'Import.modal.422832-' + number).props.onClick()

/** 用同一应用同时挂两个入口，保留生产步骤、搜索、分类、卡片与 Vue 事件，只替换外部控件和传输。 */
function dialogs(t, entries, inklingApi) {
  const pages = [], trees = [], details = [], submissions = [], events = [], urls = []
  const requests = list => input => {
    const task = Promise.withResolvers()
    list.push({ input, ...task })
    return task.promise
  }
  const previous = globalThis.window
  globalThis.window = { location: { origin: 'https://example.test' }, open: url => urls.push(new URL(url)) }
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous })
  const selector = inklingApi ? detailComponents(t, {
    '@jetlinks-web-core/components/ConditionFilter': shell('filter'),
    '../../../../api/inklingDevice': { loadInklingCommands: async () => [{ id: 'QueryDevicePage' }] },
    '../../../../services/inklingDevice': { loadInklingDevices: inklingApi },
  }).component('views/device/components/InklingDevice/index.vue') : shell('inkling')
  const { component } = detailComponents(t, {
    'vue-router': { useRoute: () => ({ path: '/resources/devices/list' }) },
    '../hooks/useIotDeviceRouting': { getIotDeviceListMenuCode: () => 'iot-user-device-list' },
    '../../../../agentCapabilities/deviceGuidance/useDeviceCreationFields': { useDeviceCreationFields() {} },
    '@jetlinks-web-core/components': { CardSummary: shell('card'), CorePagination: shell('a-pagination') },
    '@jetlinks-web-core/components/ConditionFilter': shell('filter'),
    '@jetlinks-web-core/components/DocumentHelp': shell('help'),
    '@jetlinks-web-core/store': { useMenuStore: () => ({ siderMenus: [] }) },
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: {} },
    '@jetlinks-web-core/utils': { getBaseApi: () => '/api', getUploadHeaders: () => ({}), accessConfigTypeFilter: values => values },
    '@jetlinks-web-core/api/comm': { FileStaticPath: () => '/files', getFileReadUrl: url => url },
    '@jetlinks-web-core/services/file-address': { getFileDownloadUrl: url => url },
    '@jetlinks-web/constants': { TOKEN_KEY_URL: 'token' },
    '@jetlinks-web/utils': { onlyMessage() {}, getToken: () => 'test' },
    '@device-manager-ui/api/product': { queryProductAccessProviders: async () => ({ result: [] }) },
    '@device-manager-ui/api/device': {
      queryDeviceProductCategoryTree_api: requests(trees), queryDeviceProductPage_api: requests(pages),
    },
    '@device-manager-ui/api/deviceGroup': {}, '@device-manager-ui/api/spaceArea': {}, '@device-manager-ui/api/instance': {},
    '@device-manager-ui/api/device-library': { DEVICE_LIBRARY_TEMPLATE_PAGE_SIZE: 6 },
    '../../../../assets': { device: {} }, '../../../../../api/product': { detail: requests(details) },
    '../../../../api/instance': { importDeviceByPlugin: (id, rows) => requests(submissions)({ id, rows }) },
    'event-source-polyfill': {},
    '../../components/InklingDevice/index.vue': selector,
  }, ['IotAddDeviceProductStep', 'ProductCategoryTree', 'IotDeviceAssetSearchBar', 'IotAddDeviceLibraryCard', 'plugin', 'file'])
  const { renderer, root } = createComponentRenderer()
  const open = vue.ref(entries.map(() => true))
  const hosts = entries.map(([path, props = {}], i) => {
    const entry = component(path)
    const close = event => { events.push(event); open.value[i] = false }
    return () => open.value[i] ? vue.h(entry, {
      ...props,
      ...(path === importPath ? { onCancel: () => close('cancel'), onSave: () => events.push('save') } : {}),
      ...(path === exportPath ? { onClose: () => close('close') } : {}),
    }) : null
  })
  const active = vue.ref(true), modals = new Set()
  const Host = { setup: () => () => hosts.map((render, i) => vue.h('host', { key: i }, [render()])) }
  const app = renderer.createApp(() => vue.h(vue.KeepAlive, null, () => active.value ? vue.h(Host) : null))
  // 缓存宿主被移出根节点时仍需核对传给 Portal 的 open，不能用根节点查询代替。
  app.component('a-modal', { inheritAttrs: false, setup(_, { attrs, slots }) {
    modals.add(attrs)
    vue.onUnmounted(() => modals.delete(attrs))
    // 真实 Ant 会缓存已打开的主窗内容，成功后若未卸载插件，下一次激活会在后台重查。
    let rendered = false
    return () => {
      if (attrs.open) rendered = true
      return attrs.open || (inklingApi && rendered)
        ? vue.h('modal', { ...attrs }, [slots.title?.(), slots.default?.(), slots.footer?.()]) : null
    }
  } })
  app.component('j-permission-button', shell('a-button'))
  app.config.globalProperties.$t = key => key
  for (const name of ['a-button', 'a-space', 'a-alert', 'a-spin', 'a-input', 'a-tree', 'a-pagination', 'a-radio-group',
    'a-radio-button', 'a-form', 'a-form-item', 'j-card-select', 'a-checkbox', 'a-upload-dragger', 'AIcon', 'CloudEmpty',
    'j-scrollbar', 'j-ellipsis', 'j-empty', 'a-segmented', 'a-skeleton', 'RegistryComponent', 'a-tooltip', 'a-tag', 'a-menu-item']) app.component(name, shell(name))
  app.component('AutoTree', shell('a-tree'))
  app.mount(root)
  t.after(() => app.unmount())
  return { hosts: all(root, 'host'), active, modalStates: () => [...modals].map(m => m.open), pages, trees, details, events, submissions, urls, open }
}

test('KeepAlive hides both import portals and export while retaining drafts and never replaying submissions', async t => {
  const { hosts: [imp, exp], active, modalStates, pages, trees, details, submissions, events, urls } =
    dialogs(t, [[importPath], [exportPath]])
  for (const task of trees) task.resolve(categories)
  for (const task of pages) task.resolve(page([plugin('A')]))
  await flush()
  all(exp, 'card')[0].props.onClick()
  all(exp, 'a-radio-group')[0].props['onUpdate:value']('csv')
  all(imp, 'card')[0].props.onClick()
  action(imp, 4)
  await flush()
  all(imp, 'j-card-select')[0].props.onChange('plugin')
  action(imp, 4)
  await flush()
  all(imp, 'inkling')[0].props.onChange([{ id: 'chosen' }])
  const resume = async expected => {
    assert.deepEqual(modalStates(), expected)
    active.value = false
    await flush()
    assert.deepEqual(modalStates(), expected.map(() => false))
    active.value = true
    await flush()
    assert.deepEqual(modalStates(), expected)
    assert.deepEqual(details, [])
  }
  await resume([true, false, true])
  assert.equal(all(imp, 'inkling')[0].props.accessId, 'access-A')
  assert.equal(all(exp, 'a-radio-group')[0].props.value, 'csv')
  assert.ok(textContent(exp).includes('同名'))
  // 仅可见的导出选品会话按既有契约恢复一次分类和分页，不重新查询导入产品。
  assert.deepEqual(pages.map(task => task.input.enabledOnly), [true, false, false])
  assert.equal(trees.length, 3)
  assert.deepEqual(submissions, [])
  button(exp, 'Export.index.225315-0').props.onClick()
  assert.equal(urls[0].pathname, '/api/device-instance/A/export.csv')
  action(imp, 5)
  assert.deepEqual(submissions[0].input, { id: 'A', rows: [{ id: 'chosen' }] })
  submissions[0].resolve({ success: true, result: [{ result: { updated: 7 } }] })
  await flush()
  await resume([false, true])
  assert.deepEqual([pages.length, trees.length, submissions.length], [3, 3, 1])
  assert.ok(textContent(imp).includes('7'))
  all(imp, 'modal')[0].props.onOk()
  assert.deepEqual(events, ['close', 'save', 'cancel'])
})

for (const refresh of [false, true]) {
  test('saving freezes plugin selection and retries exactly the visible rows, pending refresh=' + refresh, async t => {
    const pending = Promise.withResolvers()
    const data = { devices: [{ id: 'A' }, { id: 'B' }], disabledKeys: [], total: 11 }
    const queries = []
    const { hosts: [imp], pages, trees, submissions, active, modalStates } = dialogs(t, [[importPath]], (_, query) => {
      queries.push(query)
      return queries.length === 1 ? data : pending.promise
    })
    trees[0].resolve(categories)
    pages[0].resolve(page([plugin('P')]))
    await flush()
    all(imp, 'card')[0].props.onClick()
    action(imp, 4)
    await flush()
    all(imp, 'j-card-select')[0].props.onChange('plugin')
    action(imp, 4)
    await flush()
    const rows = () => walk(imp, node => node.props.class?.split(' ').includes('device-list-item'))
    const checked = () => rows().filter(row => row.props.class.includes('active')).map(textContent)
    rows()[0].props.onClick()
    if (refresh) {
      rows()[1].props.onClick()
      all(imp, 'a-pagination')[0].props.onChange(2, 10)
    }
    await flush()
    const before = checked()
    action(imp, 5)
    await flush()
    assert.ok(walk(imp, node => node.props.inert === true).some(node => node.contains(rows()[0])))
    rows()[0].props.onClick()
    rows()[1].props.onClick()
    all(imp, 'a-checkbox')[0].props.onChange({ target: { checked: false } })
    all(imp, 'a-pagination')[0].props.onChange(3, 10)
    all(imp, 'filter')[0].props.onSearch({ terms: [] })
    await flush()
    assert.deepEqual(checked(), before)
    assert.equal(queries.length, refresh ? 2 : 1)
    if (refresh) {
      pending.resolve({ ...data, devices: [{ id: 'A' }, { id: 'B', rev: 2 }], disabledKeys: ['A'] })
      await flush()
    }
    submissions[0].resolve({ success: false })
    await flush()
    const expected = refresh ? [{ id: 'B', rev: 2 }] : [{ id: 'A' }]
    assert.deepEqual(checked(), expected.map(row => '(' + row.id + ')'))
    assert.equal(walk(imp, node => node.props.inert === true).length, 0)
    action(imp, 5)
    assert.deepEqual(submissions[1].input.rows, expected)
    submissions[1].resolve({ success: true })
    await flush()
    assert.deepEqual(modalStates(), [false, true])
    assert.equal(rows().length, 0)
    active.value = false
    await flush()
    active.value = true
    await flush()
    assert.equal(queries.length, refresh ? 2 : 1)
    assert.equal(submissions.length, 2)
  })
}

test('export rechecks permission and disabled state on both confirmation paths', async t => {
  const { hosts, pages, trees, urls, events } = dialogs(t, [
    [exportPath, { allowed: false }], [exportPath, { disabled: true }],
  ])
  for (const task of trees) task.resolve(categories)
  for (const task of pages) task.resolve(page([plugin('A')]))
  await flush()
  for (const host of hosts) {
    button(host, 'Export.index.225315-0').props.onClick()
    all(host, 'modal')[0].props.onOk()
  }
  assert.deepEqual(urls, [])
  assert.deepEqual(events, [])
})

test('import and export isolate their cards, filters, paging, clearing and single synchronous download', async t => {
  const { hosts: [imp, exp], pages, trees, events, urls, open } = dialogs(t, [
    [importPath], [exportPath, { data: { current: 0 } }],
  ])
  assert.deepEqual(pages.map(task => task.input.enabledOnly), [true, false])
  assert.deepEqual(pages.map(task => task.input.pageSize), [6, 6])
  assert.equal(trees.length, 2)
  assert.equal(all(exp, 'modal')[0].props.width, 960)
  assert.deepEqual(all(exp, 'a-alert').map(n => n.props.message), ['Export.index.225315-1'])
  assert.deepEqual(all(imp, 'a-alert').map(n => n.props.message), ['Import.product.411796-0'])
  await vue.nextTick()
  assert.deepEqual(all(imp, 'a-spin').map(spin => spin.props.spinning), [true, true])
  for (const task of trees) task.resolve(categories)
  for (const task of pages) task.resolve(page([plugin('A'), plugin('B/x')]))
  await flush()
  all(imp, 'card')[0].props.onClick()
  all(exp, 'card')[1].props.onClick()
  await flush()
  assert.deepEqual(all(imp, 'card').map(n => n.props.active), [true, false])
  assert.deepEqual(all(exp, 'card').map(n => n.props.active), [false, true])
  assert.ok(textContent(exp).includes('同名'))
  button(exp, 'IotDeviceExport.clearProduct').props.onClick()
  await flush()
  assert.deepEqual(all(exp, 'card').map(n => n.props.active), [false, false])
  assert.equal(button(exp, 'IotDeviceExport.clearProduct'), undefined)
  assert.equal(all(exp, 'a-radio-group')[0].props.value, 'xlsx')
  all(exp, 'card')[1].props.onClick()
  all(exp, 'a-radio-group')[0].props['onUpdate:value']('csv')
  const confirm = button(exp, 'Export.index.225315-0').props.onClick
  confirm()
  confirm()
  assert.deepEqual(events, ['close'])
  assert.deepEqual(urls.map(url => url.pathname), ['/api/device-instance/B%2Fx/export.csv'])
  assert.equal(urls[0].searchParams.get('current'), '0')
  await flush()
  open.value[1] = true
  await flush()
  assert.equal(all(exp, 'a-radio-group')[0].props.value, 'xlsx')
  assert.equal(button(exp, 'IotDeviceExport.clearProduct'), undefined)
  const tree = all(imp, 'a-tree')[0]
  tree.props.onSelect(['p'], { node: { key: 'p' } })
  assert.deepEqual(pages.at(-1).input.classifiedIds, ['p', 'c'])
  tree.props.onSelect([], { node: { key: '__product-unclassified__' } })
  assert.equal(pages.at(-1).input.unclassified, true)
  const filter = all(imp, 'filter')[0]
  filter.props['onUpdate:modelValue']([{ column: 'name', termType: 'like', value: 'MQTT' }])
  filter.props.onChange({ terms: [{ column: 'name', termType: 'like', value: '%MQTT%' }] })
  assert.equal(pages.at(-1).input.terms[0].terms[0].value, 'MQTT')
  pages.at(-1).resolve(page([plugin('A')]))
  await flush()
  all(imp, 'a-pagination')[0].props.onChange(2)
  assert.equal(pages.at(-1).input.pageIndex, 1)
  assert.equal(pages.filter(task => !task.input.enabledOnly).length, 2)
})

test('retry only reloads failed requests and closed sessions cannot replace reopened data', async t => {
  const { hosts: [imp], open, trees, pages } = dialogs(t, [[importPath]])
  trees[0].reject(new Error('tree'))
  pages[0].resolve(page([]))
  await flush()
  assert.ok(all(imp, 'CloudEmpty').length)
  button(imp, 'UnifiedDeviceList.retry').props.onClick()
  assert.deepEqual([trees.length, pages.length], [2, 1])
  trees[1].resolve(categories)
  all(imp, 'filter')[0].props.onChange()
  pages[1].reject(new Error('page'))
  await flush()
  assert.ok(textContent(imp).includes('IotDeviceList.add.productLoadFailed'))
  button(imp, 'UnifiedDeviceList.retry').props.onClick()
  assert.deepEqual([trees.length, pages.length], [2, 3])
  action(imp, 2)
  await flush()
  open.value[0] = true
  await flush()
  pages[2].resolve(page([plugin('old')]))
  await flush()
  assert.equal(all(imp, 'card').length, 0)
  pages[3].resolve(page([]))
  trees[2].resolve(categories)
  await flush()
  assert.equal(button(imp, 'UnifiedDeviceList.retry'), undefined)
  assert.ok(all(imp, 'CloudEmpty').length)
  assert.ok(all(imp, 'a-spin').every(spin => !spin.props.spinning))
})

test('mounted import discards hidden plugin rows and finishes only after confirmation', async t => {
  const { hosts: [imp], pages, trees, events, submissions } = dialogs(t, [[importPath]])
  const products = [plugin('A'), plugin('B')]
  async function enter(index) {
    trees.at(-1).resolve(categories)
    pages.at(-1).resolve(page(products))
    await flush()
    if (index === 1) assert.equal(all(imp, 'card')[0].props.active, true)
    all(imp, 'card')[index].props.onClick()
    action(imp, 4)
    await flush()
    const type = all(imp, 'j-card-select')[0]
    assert.equal(type.props.value, undefined)
    type.props.onChange('plugin')
    action(imp, 4)
    await flush()
    return all(imp, 'inkling')[0]
  }
  const first = await enter(0)
  first.props.onChange({ id: 'old' })
  action(imp, 3)
  await flush()
  action(imp, 3)
  await flush()
  assert.equal(pages.length, 2)
  const second = await enter(1)
  assert.equal(second.props.accessId, 'access-B')
  action(imp, 5)
  assert.equal(submissions.length, 0)
  second.props.onChange([{ id: 'new' }])
  action(imp, 5)
  action(imp, 5)
  assert.deepEqual(submissions.map(task => task.input), [{ id: 'B', rows: [{ id: 'new' }] }])
  submissions[0].resolve({ success: true, result: [{ result: { updated: 23 } }] })
  await flush()
  assert.deepEqual(events, [])
  assert.ok(textContent(imp).includes('23'))
  all(imp, 'modal')[0].props.onOk()
  assert.deepEqual(events, ['save', 'cancel'])
})

test('a card click cancels a matching automatic selection and the file branch preserves event order', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hosts: [imp], pages, details, events } = dialogs(t, [[importPath, guided]])
  pages[0].resolve(page([{ id: 'A', name: '手选' }]))
  t.mock.timers.tick(250)
  await flush()
  details[0].resolve({ result: plugin('A') })
  await flush()
  all(imp, 'card')[0].props.onClick()
  t.mock.timers.tick(450)
  await flush()
  assert.equal(all(imp, 'card').length, 1)
  action(imp, 4)
  await flush()
  assert.equal(all(imp, 'a-upload-dragger').length, 1)
  action(imp, 5)
  assert.deepEqual(events, ['cancel', 'save'])
})

test('registered picker retains its three events and add drawer keeps one restricted eight-row query', async t => {
  const updates = []
  const { hosts: [picker, drawer], pages, trees } = dialogs(t, [
    ['components/DeviceProductPicker.vue', {
      'onUpdate:rowKey': key => updates.push(key), 'onUpdate:detail': row => updates.push(row), onChange: row => updates.push(row),
    }],
    ['views/device/list/components/IotAddDeviceDrawer.vue', {
      open: true, projectId: 'project', deviceType: 'gateway', productFilter: { productOnly: true, accessProviders: ['plugin_gateway'] },
    }],
  ])
  assert.equal(trees.length, 2)
  assert.deepEqual(pages.map(task => task.input.pageSize), [6, 8])
  assert.equal(pages[1].input.deviceType, 'gateway')
  assert.deepEqual(pages[1].input.accessProviders, ['plugin_gateway'])
  const row = plugin('shared')
  for (const task of trees) task.resolve(categories)
  for (const task of pages) task.resolve(page([row], 0, task.input.pageSize))
  await flush()
  all(picker, 'card')[0].props.onClick()
  all(drawer, 'card')[0].props.onClick()
  await flush()
  assert.deepEqual(updates, ['shared', row, row])
  assert.equal(all(drawer, 'card')[0].props.active, true)
  assert.equal(pages.length, 2)
})

test('only valid matching detail responses can select or advance and failure leaves the picker usable', async t => {
  const { state, props, tick, details } = wizard(t, guided)
  await tick(250)
  props.initialProductId = 'B'
  await tick(250)
  details[0].resolve({ result: plugin('A') })
  details[1].resolve({ result: plugin('other') })
  await flush()
  assert.equal(state.importData.productId, undefined)
  for (const id of ['empty', 'refused', 'failed']) {
    props.initialProductId = id
    await tick(250)
    const task = details.at(-1)
    if (id === 'failed') task.reject(new Error('unavailable'))
    else task.resolve(id === 'empty' ? { result: {} } : { success: false, result: plugin(id) })
    await flush()
    await tick(450)
    assert.equal(state.importData.productId, undefined)
    assert.equal(state.steps.value, 0)
  }
  state.productChange(plugin('manual'))
  state.next()
  assert.equal(state.steps.value, 1)
})

test('close, manual selection and changing IDs cancel the first timer before any detail request', async t => {
  const { state, props, tick, details, events } = wizard(t, guided)
  await tick(249)
  props.initialProductId = 'B'
  await tick(249)
  state.productChange(plugin('B'))
  await tick(700)
  assert.deepEqual(details, [])
  assert.equal(state.steps.value, 0)
  state.cancel()
  assert.deepEqual(events, ['cancel'])
  props.initialProductId = 'C'
  await tick(700)
  assert.deepEqual(details, [])
})

test('cancel while waiting for an initial product prevents fetching after close', async t => {
  const { state, tick, details } = wizard(t, guided)
  state.cancel()
  await tick(250)
  assert.deepEqual(details, [])
})

test('a changed access binding resets type and failed plugin submission without closing the wizard', async t => {
  const { state, submissions, events } = wizard(t)
  state.productChange(plugin('A'))
  state.next()
  state.typeChange('plugin')
  state.next()
  state.pluginChange([{ id: 'old' }])
  const save = state.save()
  submissions[0].reject(new Error('failed'))
  await save
  assert.equal(state.error.value, 'failed')
  assert.deepEqual(events, [])
  state.prev()
  state.prev()
  state.productChange({ ...plugin('A'), accessId: 'new' })
  assert.equal(state.importData.type, undefined)
  assert.equal(state.error.value, '')
  assert.equal(state.count.value, 0)
  assert.equal(state.importVisible.value, false)
})

test('pending plugin saves reject edits, release on deactivation, and ignore stale completion after resume or close', async t => {
  const { state, active, submissions, events } = wizard(t)
  state.productChange(plugin('A'))
  state.next()
  state.typeChange('plugin')
  state.next()
  state.pluginChange([{ id: 'row' }])
  const pending = state.save()
  state.prev()
  state.productChange(plugin('B'))
  state.pluginChange([{ id: 'wrong' }])
  state.typeChange('file')
  await state.save()
  assert.equal(state.importData.productId, 'A')
  assert.equal(state.importData.type, 'plugin')
  assert.equal(state.steps.value, 2)
  assert.equal(submissions.length, 1)
  active.value = false
  await flush()
  assert.equal(state.saving.value, false)
  active.value = true
  await flush()
  assert.equal(submissions.length, 1)
  const retry = state.save()
  assert.deepEqual(submissions[1].rows, [{ id: 'row' }])
  submissions[0].resolve({ success: true })
  await pending
  assert.equal(state.saving.value, true)
  assert.equal(state.importVisible.value, false)
  state.cancel()
  submissions[1].reject(new Error('late'))
  await retry
  assert.equal(state.saving.value, false)
  assert.equal(state.error.value, '')
  assert.deepEqual(events, ['cancel'])
})

test('unmount after preselection cancels the remaining delay without replay on a new dialog', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const props = vue.reactive({ ...guided })
  const { hosts: [imp], details, open, pages } = dialogs(t, [[importPath, props]])
  t.mock.timers.tick(250)
  await flush()
  details[0].resolve({ result: plugin('A') })
  await flush()
  assert.equal(button(imp, 'Import.modal.422832-4').props.disabled, false)
  open.value[0] = false
  await flush()
  props.initialProductId = ''
  open.value[0] = true
  await flush()
  t.mock.timers.tick(450)
  await flush()
  assert.equal(details.length, 1)
  assert.equal(pages.length, 2)
  assert.equal(button(imp, 'Import.modal.422832-4').props.disabled, true)
  assert.equal(all(imp, 'j-card-select').length, 0)
})
