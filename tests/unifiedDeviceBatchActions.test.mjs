import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = (await Promise.all(['index.vue', 'useUnifiedDeviceWorkspace.ts', 'UnifiedDeviceResults.vue'].map(file => readFile(new URL('../views/device/list/unified/' + file, import.meta.url), 'utf8')))).join('\n')
const actionsSource = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceActions.ts', import.meta.url), 'utf8')
const listSource = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceList.ts', import.meta.url), 'utf8')

const permissionCheck = source.match(/function canDeviceBatchAction[\s\S]*?\n}/)[0]
const makePermissionCheck = (grants, code = 'iot-user-device-list', context) => {
  const js = ts.transpileModule(permissionCheck, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function('deviceMenuCode', 'authStore', 'getDeviceListRouteContext', 'route', `${js}; return canDeviceBatchAction`)(
    { value: code }, { hasPermission: permission => grants.includes(permission) }, () => context, {},
  )
}

test('独立业务列表批量操作不继承普通设备菜单的写授权', () => {
  const context = { menuCode: 'video/devices', path: '/resources/video/devices', type: 'video' }
  const can = makePermissionCheck(['iot-user-device-list:delete', 'device/Instance:export'], 'video/devices', context)
  assert.equal(can('delete'), false)
  assert.equal(can('export'), false)
  const allowed = makePermissionCheck(['video/devices:delete', 'video/devices:action'], 'video/devices', context)
  assert.equal(allowed('delete'), true)
  assert.equal(allowed('enable'), true)
  assert.equal(allowed('import'), false)
})

test('query-only users cannot use the create or batch operations', () => {
  const can = makePermissionCheck(['iot-user-device-list:view'])
  for (const action of ['add', 'delete', 'export', 'import', 'enable', 'syncStatus']) {
    assert.equal(can(action), false, action)
  }
  assert.ok(source.includes(`:disabled="busy" :has-permission="canDeviceBatchAction('add')"`))
  for (const [key, action] of Object.entries({ export: 'export', import: 'import', activateAll: 'enable', syncStatus: 'syncStatus' })) {
    const guard = key === 'import' ? '' : 'bulkDisabled || '
    assert.ok(source.includes(`:disabled="${guard}!canDeviceBatchAction('${action}')" key="${key}"`))
  }
  assert.match(source, /:disabled="!canConfigureGatewayPlugins" key="plugins"/)
  assert.match(actionsSource, /provider.id !== 'gateway' \|\| canDeviceAction\('add'\)/)
  for (const action of ['enable', 'disable']) {
    assert.ok(source.includes(`:has-permission="canDeviceBatchAction('enable')" :disabled="!selectedIds.length || busy || selected.some(device => !device.connectionStatus)" @click="batchToggle('${action}')"`))
  }
})

test('explicit grants keep their individual operations across menu aliases', () => {
  const can = makePermissionCheck(['device/Instance:export', 'iot-user/device/list:action'])
  assert.equal(can('export'), true)
  assert.equal(can('enable'), true)
  assert.equal(can('syncStatus'), true)
  assert.equal(can('import'), false)
  assert.equal(can('add'), false)
  assert.equal(makePermissionCheck(['iot-user-device-list:enable'])('syncStatus'), false)
})

test('状态标签和行操作共享启停授权与禁用态', () => {
  assert.match(source, /useUnifiedDeviceActions\(rows, selectedIds, clearBatchSelection, providerOf, refresh, activeProvider, canDeviceBatchAction,\s*\{\s*deviceMenuCode, batchMode, rememberList: list\.rememberList,?\s*\}\)/)
  assert.match(source, /stateAction: \{ allowed: canToggle\.value, disabled: rowActions\.value\.disabled \}/)
  assert.match(source, /:has-permission="model.stateAction.allowed"/)
  assert.match(source, /@toggle="toggle"/)
})

test('状态统计继承当前页面的范围，不再请求分类计数', () => {
  assert.doesNotMatch(listSource, /countDevice_api|loadCounts|tabProviders/)
  assert.match(listSource, /const fixedTerms = baseTerms.value[\s\S]*?aggregateDevices_api\([\s\S]*?fixedTerms, controller.signal/)
})

// Execute the production hook to verify that opening a dialog does not bypass a revoked grant.
async function actionFixture(initialGrants = [], query = {}, provider, routeContext) {
  const vue = await import('vue')
  const grants = vue.ref(initialGrants), calls = [], confirmations = []
  const deviceMenuCode = vue.ref(provider?.id === 'gateway' ? 'iot-user-edge-node-list' : 'iot-user-device-list'), batchMode = vue.ref(false), legacyVisible = vue.ref(false)
  const providers = {
    device: { id: 'device', get menuCode() { return deviceMenuCode.value } },
    gateway: { id: 'gateway', menuCode: 'iot-user-edge-node-list', detailRoute: 'iot-user-edge-node-list/GatewayDetail', detailParam: 'gatewayId', editComponent: {} },
    video: { id: 'video', menuCode: 'video/resources', detailRoute: 'iot-user-device-list/Detail', detailParam: 'id', editRoute: 'video/resources/Save',
      canDelete: device => device.connectionStatus === 'disabled', remove: async device => calls.push(['media-delete', device.id]) },
  }
  const imports = {
    vue,
    'vue-router': {useRoute: () => ({query, path: '/resources/devices/list'}), useRouter: () => ({ replace: target => calls.push(['replace', target]), push: target => calls.push(['push', target]) })},
    'vue-i18n': {useI18n: () => ({t: key => key})},
    'ant-design-vue': {Modal: {confirm: options => confirmations.push(options)}},
    '@jetlinks-web-core/store': {
      useMenuStore: () => ({
        hasMenu: code => code === 'iot-user/device/list' && legacyVisible.value,
        jumpPage: (...args) => calls.push(['jump', ...args]),
      }),
      useAuthStore: () => ({hasPermission: key => grants.value.includes(key)}),
    },
    '@jetlinks-web/utils': {onlyMessage() {}},
    '../../../../api/device': {
      deployDevice_api: async id => calls.push(['enable', id]),
      undeployDevice_api: async id => calls.push(['disable', id]),
      deleteDevice_api: async id => calls.push(['delete', id]),
    },
    '../../../../api/deviceGroup': {bindDeviceGroupDevices_api: async (...args) => calls.push(['group', ...args])},
    '../hooks/iotDeviceAreaGroupBindings': {reassignIotDevicesToArea: async (...args) => calls.push(['area', ...args])},
    '../hooks/useDeviceBatchOperation': {useDeviceBatchOperation: () => ({})},
    '../hooks/useIotDeviceRouting': {resolveIotProjectId: () => 'project', getDeviceListRouteContext: () => routeContext},
    '@jetlinks-web-core/utils/consts': {isSaaS: false},
  }
  const js = ts.transpileModule(actionsSource, {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS}}).outputText
  const module = {exports: {}}
  new Function('require', 'module', 'exports', js)(id => {
    if (!(id in imports)) throw new Error(`Unexpected dependency ${id}`)
    return imports[id]
  }, module, module.exports)
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.useUnifiedDeviceActions(
    vue.ref([{id: 'device', name: 'Device'}]), vue.ref(['device']), () => calls.push(['clear']), device => providers[device.category],
    () => calls.push(['refresh']), vue.ref(provider), action => makePermissionCheck(grants.value, deviceMenuCode.value)(action),
    {deviceMenuCode, batchMode, rememberList: () => calls.push(['remember'])},
  ))
  return {grants, calls, state, confirmations, deviceMenuCode, batchMode, legacyVisible, nextTick: vue.nextTick, stop: () => scope.stop()}
}

test('接入直链分别触发普通设备抽屉、边缘节点引导或私有化产品抽屉', async () => {
  const restricted = { productOnly: true, accessProviders: ['agent-device-gateway'] }
  for (const [type, create] of [['all'], ['device'], ['gateway', { component: {} }], ['gateway', { drawer: restricted }]]) {
    const provider = { id: type === 'gateway' ? 'gateway' : 'device', create, listGuide: create && {} }
    const query = type === 'gateway' ? {} : { type }
    const f = await actionFixture([type === 'gateway' ? 'iot-user-edge-node-list:add' : 'iot-user-device-list:add'], { ...query, action: 'create' }, provider)
    try {
      assert.equal(f.state.editOpen.value, !create?.component)
      assert.equal(f.state.guideRequest.value, create?.component ? 1 : 0)
      assert.deepEqual(f.state.createDrawerOptions.value, create?.drawer)
      assert.deepEqual(f.calls, [['replace', { query }]])
    } finally { f.stop() }
  }
})

test('batch area/group assignment requires update; unrelated grants cannot submit', async () => {
  for (const grant of ['view', 'add', 'delete', 'enable', 'action', 'export', 'import']) {
    const f = await actionFixture([`iot-user-device-list:${grant}`])
    try {
      f.state.assignAreaOpen.value = true
      f.state.assignGroupOpen.value = true
      await f.state.assignArea('area')
      await f.state.assignGroup({id: 'group'})
      assert.deepEqual(f.calls, [], grant)
    } finally {f.stop()}
  }
})

test('authorized assignments preserve selected device IDs and reject revoked grants', async () => {
  const f = await actionFixture(['iot-user-device-list:update'])
  try {
    await f.state.assignArea('area')
    await f.state.assignGroup({id: 'group'})
    assert.deepEqual(f.calls.filter(([action]) => ['area', 'group'].includes(action)), [
      ['area', 'area', [{id: 'device', name: 'Device', productName: undefined, state: undefined}]],
      ['group', 'group', ['device']],
    ])
    f.calls.length = 0
    f.state.assignAreaOpen.value = true
    f.state.assignGroupOpen.value = true
    f.grants.value = []
    await f.state.assignArea('other-area')
    await f.state.assignGroup({id: 'other-group'})
    assert.deepEqual(f.calls, [])
  } finally {f.stop()}
})

const device = {id: 'd', category: 'device', connectionStatus: 'disabled'}
const gateway = {id: 'g', category: 'gateway', connectionStatus: 'disabled'}
const video = {id: 'v', category: 'video', connectionStatus: 'disabled'}
const writeGrants = ['iot-user-device-list:update', 'iot-user-device-list:delete', 'iot-user-device-list:action']

test('启停兼容设备菜单别名与旧物联入口，媒体菜单不能授予设备写权限', async t => {
  const f = await actionFixture(['video/resources:update', 'video/resources:delete', 'video/resources:action'])
  t.after(f.stop)
  const actions = f.state.rowActions.value
  assert.equal(f.state.canToggle.value, false)
  assert.equal(actions.canEdit(video), false)
  assert.equal(actions.canDeletePermission(video), false)
  assert.equal(actions.canToggle(video), false)
  for (const menu of ['iot-user-device-list', 'device/Instance']) {
    for (const action of ['action', 'enable']) {
      f.grants.value = [`${menu}:${action}`]
      assert.equal(f.state.canToggle.value, true)
      for (const row of [device, gateway, video]) assert.equal(actions.canToggle(row), true)
    }
  }
  f.grants.value = []
  f.legacyVisible.value = true
  assert.equal(actions.canToggle(device), false)
  f.deviceMenuCode.value = 'iot-user/device/list'
  assert.equal(actions.canToggle(video), true)
  assert.equal(actions.canEdit(device), true)
  assert.equal(actions.canDeletePermission(device), true)
  assert.equal(actions.canEdit(gateway), false)
  assert.equal(actions.canDeletePermission(video), false)
  f.legacyVisible.value = false
  assert.equal(actions.canToggle(device), false)
  f.grants.value = ['iot-user/device/list:action']
  assert.equal(actions.canToggle(device), true)
})

test('普通设备和网关编辑抽屉关闭后清空目标，视频路由跳转前记忆列表', async t => {
  const f = await actionFixture(writeGrants)
  t.after(f.stop)
  for (const row of [device, gateway]) {
    f.deviceMenuCode.value = row === gateway ? 'iot-user-edge-node-list' : 'iot-user-device-list'
    f.grants.value = [f.deviceMenuCode.value + ':update']
    f.state.edit(row)
    await f.nextTick()
    assert.equal(f.state.editOpen.value, true)
    assert.equal(f.state.editing.value.id, row.id)
    f.state.editOpen.value = false
    await f.nextTick()
    assert.equal(f.state.editing.value, null)
  }
  f.deviceMenuCode.value = 'iot-user-device-list'
  f.grants.value = writeGrants
  f.state.edit(video)
  f.state.remove(video)
  assert.deepEqual(f.calls, [])
  assert.deepEqual(f.confirmations, [])
  f.grants.value = ['device/Instance:update', 'video/resources:update']
  assert.equal(f.state.rowActions.value.canEdit(device), true)
  assert.equal(f.state.rowActions.value.canEdit(gateway), false)
  assert.equal(f.state.rowActions.value.canDeletePermission(video), false)
  f.state.edit(video)
  assert.deepEqual(f.calls, [['remember'], ['jump', 'video/resources/Save', {params: {id: 'v'}, query: {id: 'v', from: 'iot-user-device-list'}}]])
  assert.equal(f.state.editOpen.value, false)
})

test('详情与视频编辑跳转携带真实列表来源，不污染全量列表的视频类型参数', async t => {
  const fromDeviceList = await actionFixture([...writeGrants, 'video/resources:update'], { q: 'kw', status: 'online' })
  t.after(fromDeviceList.stop)
  fromDeviceList.state.openDetail(gateway)
  fromDeviceList.state.openDetail(video)
  fromDeviceList.state.edit(video)
  assert.deepEqual(fromDeviceList.calls, [
    ['jump', 'iot-user-edge-node-list/GatewayDetail', { params: { gatewayId: 'g' }, query: { q: 'kw', status: 'online', type: undefined, from: 'iot-user-device-list' } }],
    ['jump', 'iot-user-device-list/Detail', { params: { id: 'v' }, query: { q: 'kw', status: 'online' } }],
    ['remember'],
    ['jump', 'video/resources/Save', { params: { id: 'v' }, query: { q: 'kw', status: 'online', id: 'v', from: 'iot-user-device-list' } }],
  ])

  const fromEdgeList = await actionFixture(['iot-user-edge-node-list:update'], { q: 'edge' }, { id: 'gateway', menuCode: 'iot-user-edge-node-list' })
  t.after(fromEdgeList.stop)
  fromEdgeList.state.openDetail(gateway)
  assert.deepEqual(fromEdgeList.calls, [
    ['jump', 'iot-user-edge-node-list/GatewayDetail', { params: { gatewayId: 'g' }, query: { q: 'edge', type: undefined } }],
  ])

  const fromVideoList = await actionFixture([...writeGrants, 'video/resources:update'], { type: 'video', q: 'cam' })
  t.after(fromVideoList.stop)
  fromVideoList.state.openDetail(video)
  fromVideoList.state.edit(video)
  assert.deepEqual(fromVideoList.calls, [
    ['jump', 'iot-user-device-list/Detail', { params: { id: 'v' }, query: { type: 'video', q: 'cam' } }],
    ['remember'],
    ['jump', 'video/resources/Save', { params: { id: 'v' }, query: { type: 'video', q: 'cam', id: 'v' } }],
  ])
})

test('无权限、忙碌和批量模式均阻止直接调用，弹窗确认前重新校验操作', async t => {
  const f = await actionFixture()
  t.after(f.stop)
  const {state, confirmations, calls} = f
  for (const lock of [null, state.busy, f.batchMode]) {
    if (lock) lock.value = true
    assert.equal(state.rowActions.value.disabled, !!lock)
    for (const row of [device, gateway, video]) {
      state.edit(row)
      state.toggle(row)
      state.remove(row)
    }
    assert.equal(state.editOpen.value, false)
    assert.deepEqual(confirmations, [])
    assert.deepEqual(calls, [])
    if (lock) lock.value = false
    f.grants.value = [...writeGrants, 'video/resources:update', 'video/resources:delete']
  }
  state.remove({...device, connectionStatus: 'online'})
  state.remove({...video, category: 'missing-provider'})
  assert.deepEqual(confirmations, [])
  state.toggle(gateway)
  state.remove(video)
  f.grants.value = []
  for (const dialog of confirmations) await dialog.onOk()
  assert.deepEqual(calls, [])
})

test('启停与删除确认后仅执行目标设备的操作，视频删除使用专属接口', async t => {
  const f = await actionFixture([...writeGrants, 'video/resources:delete'])
  t.after(f.stop)
  for (const [method, row, action] of [
    ['toggle', video, 'enable'], ['toggle', {...gateway, connectionStatus: 'offline'}, 'disable'],
    ['remove', device, 'delete'], ['remove', gateway, 'delete'], ['remove', video, 'media-delete'],
  ]) {
    f.deviceMenuCode.value = row.category === 'gateway' ? 'iot-user-edge-node-list' : 'iot-user-device-list'
    f.grants.value = row.category === 'gateway' ? ['iot-user-edge-node-list:action', 'iot-user-edge-node-list:delete'] : [...writeGrants, 'video/resources:delete']
    f.state[method](row)
    assert.deepEqual(f.calls, [])
    const dialog = f.confirmations.shift()
    assert.equal(dialog.title, `IotDeviceList.confirm.${method === 'remove' ? 'delete' : action}One`)
    if (method === 'remove') assert.equal(dialog.okButtonProps.danger, true)
    const pending = dialog.onOk()
    assert.equal(f.state.rowActions.value.disabled, true)
    await pending
    assert.deepEqual(f.calls.splice(0), [[action, row.id], ['refresh']])
    assert.equal(f.state.rowActions.value.disabled, false)
  }
})

test('筛选批量动作等待有效范围，拒绝失效授权或已变化的查询，导出保存独立快照', async () => {
  const { computed, ref } = await import('vue')
  const { cloneDeep } = await import('lodash-es')
  const fragment = source.slice(source.indexOf('const scopeReady ='), source.indexOf('function syncGatewayStatus'))
  const code = ts.transpileModule(fragment, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const calls = []
  let granted = true
  const context = {
    computed, cloneDeep, list: { providersPending: ref(false) }, scopeLoading: ref(true), scopeLoadError: ref(false), spaceAreaSupported: ref(),
    scope: { scopeType: ref('area'), scopeId: ref('park'), ensureReady: async () => {} },
    busy: ref(false), syncVisible: ref(false), filterTerms: ref([]), baseTerms: ref([{ column: 'kind', value: 'video' }]),
    projectId: ref('p'), scopeTitle: ref('park'), t: key => key, canDeviceBatchAction: () => granted,
    batchOperation: { open: target => calls.push(target) }, deviceExportOpen: ref(false), bulkQuery: ref(),
  }
  const open = new Function(...Object.keys(context), code + '; return openFilteredAction')(...Object.values(context))
  for (const action of ['export', 'syncStatus', 'enable']) await open(action)
  context.scopeLoading.value = false
  await open('enable')
  context.spaceAreaSupported.value = true
  context.scopeLoadError.value = true
  await open('syncStatus')
  context.scopeLoadError.value = false
  context.list.providersPending.value = true
  await open('enable')
  context.list.providersPending.value = false
  const stale = open('enable')
  const term = { column: 'id', termType: 'space-bind$device', value: 'park' }
  context.filterTerms.value = [term]
  await stale
  const revoked = open('export')
  granted = false
  await revoked
  assert.deepEqual(calls, [])
  assert.equal(context.deviceExportOpen.value, false)
  granted = true
  await open('syncStatus')
  assert.deepEqual(calls[0].terms, [...context.baseTerms.value, term])
  await open('export')
  context.filterTerms.value[0].value = 'other'
  assert.equal(context.bulkQuery.value.terms.at(-1).value, 'park')
})

test('节点的新增、行操作与批量授权均不能借用设备权限', async t => {
  const code = 'iot-user-edge-node-list'
  const grants = ['iot-user-device-list', 'iot-user/device/list', 'device/Instance'].flatMap(menu =>
    ['add', 'update', 'delete', 'enable', 'action', 'export', 'import'].map(action => menu + ':' + action))
  const f = await actionFixture(grants, { action: 'create' }, { id: 'gateway', menuCode: code, create: { component: {} }, listGuide: {} })
  t.after(f.stop)
  assert.equal(f.state.guideRequest.value, 0)
  assert.equal(f.state.rowActions.value.canEdit(gateway), false)
  assert.equal(f.state.canToggle.value, false)
  for (const action of ['add', 'update', 'delete', 'enable', 'syncStatus', 'export', 'import']) {
    assert.equal(makePermissionCheck(grants, code)(action), false)
  }
  f.grants.value = [code + ':enable']
  assert.equal(f.state.canToggle.value, false)
  f.grants.value = [code + ':action', code + ':update']
  assert.equal(f.state.canToggle.value, true)
  assert.equal(f.state.rowActions.value.canEdit(gateway), true)
  assert.equal(f.state.rowActions.value.canDeletePermission(gateway), false)
})
