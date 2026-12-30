import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import * as vue from 'vue'
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const flatten = menus => menus.flatMap(menu => [menu, ...flatten(menu.children ?? [])])
const menuTree = () => JSON.parse(read('../baseMenu.json'))
const listMenu = menus => flatten(menus).find(menu => menu.code === 'iot-user-device-list')

const hookSource = read('../views/device/list/hooks/useIotDeviceGroupManagement.ts')
const routingSource = read('../views/device/list/hooks/useIotDeviceRouting.ts')
const workspaceSource = read('../views/device/list/unified/useUnifiedDeviceWorkspace.ts')
const groupMenuSource = read('../views/device/list/components/IotDeviceGroupNodeMenu.vue')
const groupInteractions = runtimeModules().load('views/device/list/hooks/iotDeviceGroupTreeInteractions.ts')
const sidebarSource = read('../views/device/list/components/IotDeviceScopeSidebar.vue')
const unifiedPageSource = read('../views/device/list/unified/index.vue')
const legacyWorkspaceSource = read('../views/device/list/components/useIotDeviceAssetListView.ts')
const legacyPageSource = read('../views/device/list/components/IotDeviceAssetListView.vue')

function transpileCjs(source) {
  return ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
}

function loadRoutingModule() {
  const imports = {
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => '' },
  }
  const module = { exports: {} }
  new Function('require', 'module', 'exports', transpileCjs(routingSource))(id => {
    assert.ok(id in imports, `Unexpected routing dependency: ${id}`)
    return imports[id]
  }, module, module.exports)
  return module.exports
}

const routingModule = loadRoutingModule()

function createGroupManagementFixture(initialGrants = [], path = '/resources/devices/list') {
  const grants = vue.ref(initialGrants)
  const route = vue.reactive({ path, query: {}, params: {} })
  const calls = []
  const imports = {
    vue,
    'vue-router': { useRoute: () => route },
    '@jetlinks-web/utils': { onlyMessage: (...args) => calls.push(['message', ...args]) },
    '@jetlinks-web-core/locales': { default: { global: { t: key => key } } },
    '@jetlinks-web-core/store': {
      useAuthStore: () => ({ hasPermission: code => grants.value.includes(code) }),
    },
    '@device-manager-ui/api/deviceGroup': {
      createDeviceGroup_api: async input => {
        calls.push(['create', input])
        return { id: 'created-group', key: input.code, name: input.name, parentId: input.parentId, sortIndex: 0, deviceCount: 0 }
      },
      updateDeviceGroup_api: async input => {
        calls.push(['update', input])
        return { id: input.id, key: input.code, name: input.name, parentId: input.parentId, sortIndex: 0, deviceCount: 0 }
      },
      saveDeviceGroupTree_api: async input => { calls.push(['tree', input]) },
      deleteDeviceGroup_api: async groupId => {
        calls.push(['delete', groupId])
      },
    },
    './useIotDeviceRouting': routingModule,
    './iotDeviceGroupTreeInteractions': groupInteractions,
  }
  const module = { exports: {} }
  new Function('require', 'module', 'exports', transpileCjs(hookSource))(id => {
    assert.ok(id in imports, `Unexpected hook dependency: ${id}`)
    return imports[id]
  }, module, module.exports)

  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.useIotDeviceGroupManagement({
    getActiveScope: () => ({ type: 'group', id: 'group-1' }),
    getGroups: () => [{ id: 'group-1', key: 'g1', name: 'Group 1', parentId: '', sortIndex: 0, deviceCount: 1 }],
    reloadGroups: async () => { calls.push(['reload']) },
    changeScope: next => { calls.push(['scope', next]) },
  }))
  return { grants, route, calls, state, stop: () => scope.stop() }
}

test('独立视频目录分组只认自身按钮授权', () => {
  const f = createGroupManagementFixture(['iot-user-device-list:group-add'])
  f.route.meta = { deviceList: { menuCode: 'video/devices', path: '/resources/video/devices', type: 'video' } }
  assert.equal(f.state.canAddGroup.value, false)
  f.grants.value = ['video/devices:group-add']
  assert.equal(f.state.canAddGroup.value, true)
  assert.equal(f.state.canDeleteGroup.value, false)
  f.stop()
})

const initPage = read('../../../jetlinks-web-core/src/views/init-home/Menu/index.vue')
const { descriptor: initDescriptor } = parse(initPage)
const initScript = ts.createSourceFile('init-menu.ts', initDescriptor.scriptSetup.content, ts.ScriptTarget.Latest, true)
const filterDecl = initScript.statements.find(statement => ts.isVariableStatement(statement)
  && statement.declarationList.declarations.some(item => item.name.getText(initScript) === 'filterMenuByPermission'))
assert.ok(filterDecl)
const filterMenuByPermission = new Function(`${ts.transpileModule(filterDecl.getText(initScript), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText}; return filterMenuByPermission`)()

test('device list menu narrows menu-level device-group to query and declares independent group buttons', () => {
  const menu = listMenu(menuTree())
  assert.ok(menu)
  assert.deepEqual(
    menu.permissions.find(item => item.permission === 'device-group')?.actions,
    ['query'],
  )

  const expectedButtons = {
    'group-add': { name: '新增分组', actions: ['query', 'save'] },
    'group-update': { name: '编辑分组', actions: ['query', 'save'] },
    'group-delete': { name: '删除分组', actions: ['query', 'delete'] },
  }
  for (const [id, expected] of Object.entries(expectedButtons)) {
    const matches = menu.buttons.filter(button => button.id === id)
    assert.equal(matches.length, 1, id)
    assert.equal(matches[0].name, expected.name, id)
    for (const locale of ['zh_CN', 'en_US', 'en', 'ja', 'ja_JP']) {
      assert.ok(matches[0].i18nMessages?.[locale], `${id}:${locale}`)
    }
    assert.deepEqual(matches[0].permissions, [{ permission: 'device-group', actions: expected.actions }], id)
  }

  // 设备自身新增、编辑与批量分配分组仍需要 device-group 绑定权限。
  for (const id of ['add', 'update']) {
    const button = menu.buttons.find(item => item.id === id)
    assert.deepEqual(button?.permissions.find(item => item.permission === 'device-group')?.actions, ['query', 'save'], id)
  }
})

test('runtime menu initialization retains group buttons only when device-group resource is supported', () => {
  for (const supported of [true, false]) {
    const resources = ['device-instance', ...(supported ? ['device-group'] : [])]
    const menu = listMenu(filterMenuByPermission(resources, menuTree(), true))
    assert.ok(menu)
    for (const id of ['group-add', 'group-update', 'group-delete']) {
      assert.equal(menu.buttons.some(button => button.id === id), supported, `${id}:${supported}`)
    }
  }
})

test('unrelated device permissions or menu aliases cannot perform group mutations on unified list', async () => {
  const sampleGroup = { id: 'group-1', key: 'g1', name: 'Group 1', sortIndex: 0, deviceCount: 1 }
  const deniedGrantSets = [
    [],
    ['iot-user-device-list:view'],
    ['iot-user-device-list:add'],
    ['iot-user-device-list:update'],
    ['iot-user-device-list:delete'],
    ['iot-user-device-list:action'],
    ['device/Instance:group-add', 'device/Instance:group-update', 'device/Instance:group-delete'],
    ['iot-user/device/list:group-add', 'iot-user/device/list:group-update', 'iot-user/device/list:group-delete'],
  ]

  for (const grants of deniedGrantSets) {
    const f = createGroupManagementFixture(grants, '/resources/devices/list')
    try {
      assert.equal(f.state.canAddGroup.value, false, JSON.stringify(grants))
      assert.equal(f.state.canUpdateGroup.value, false, JSON.stringify(grants))
      assert.equal(f.state.canDeleteGroup.value, false, JSON.stringify(grants))

      f.state.openCreateGroup()
      assert.equal(f.state.groupDialogOpen.value, false)
      f.state.openCreateChildGroup(sampleGroup)
      assert.equal(f.state.groupDialogOpen.value, false)
      f.state.openEditGroup(sampleGroup)
      assert.equal(f.state.groupDialogOpen.value, false)

      // 即使外部手动改写弹窗状态，提交与删除仍会被权限守卫拦截。
      f.state.groupDialogOpen.value = true
      f.state.groupDialogMode.value = 'create'
      await f.state.saveGroup({ name: 'New Group', parentId: '' })
      f.state.groupDialogMode.value = 'edit'
      f.state.groupEditing.value = sampleGroup
      await f.state.saveGroup({ name: 'Renamed Group', parentId: '' })
      await f.state.deleteGroup(sampleGroup)
      assert.equal(await f.state.moveGroup({ id: 'group-1', parentId: '' }), false)

      assert.deepEqual(f.calls, [], JSON.stringify(grants))
    } finally {
      f.stop()
    }
  }
})

test('independent group grants isolate add, update, and delete and reject revoked grants before submission', async () => {
  const sampleGroup = { id: 'group-1', key: 'g1', name: 'Group 1', sortIndex: 0, deviceCount: 1 }

  const addFixture = createGroupManagementFixture(['iot-user-device-list:group-add'])
  try {
    assert.equal(addFixture.state.canAddGroup.value, true)
    assert.equal(addFixture.state.canUpdateGroup.value, false)
    assert.equal(addFixture.state.canDeleteGroup.value, false)

    addFixture.state.openCreateGroup()
    assert.equal(addFixture.state.groupDialogOpen.value, true)
    assert.equal(addFixture.state.groupDialogMode.value, 'create')
    await addFixture.state.saveGroup({ name: 'Root Group', parentId: '' })
    assert.equal(addFixture.calls.filter(([type]) => type === 'create').length, 1)

    addFixture.state.openCreateChildGroup(sampleGroup)
    assert.equal(addFixture.state.groupDialogOpen.value, true)
    assert.equal(addFixture.state.groupDialogMode.value, 'createChild')
    // 打开弹窗后撤销权限，提交应立即被拒绝。
    addFixture.grants.value = []
    await addFixture.state.saveGroup({ name: 'Child Group', parentId: '' })
    assert.equal(addFixture.calls.filter(([type]) => type === 'create').length, 1)

    addFixture.state.openEditGroup(sampleGroup)
    assert.equal(addFixture.state.groupDialogMode.value, 'createChild')
    await addFixture.state.deleteGroup(sampleGroup)
    assert.equal(addFixture.calls.filter(([type]) => type === 'delete').length, 0)
  } finally {
    addFixture.stop()
  }

  const updateFixture = createGroupManagementFixture(['iot-user-device-list:group-update'])
  try {
    assert.equal(updateFixture.state.canAddGroup.value, false)
    assert.equal(updateFixture.state.canUpdateGroup.value, true)
    assert.equal(updateFixture.state.canDeleteGroup.value, false)

    updateFixture.state.openEditGroup(sampleGroup)
    assert.equal(updateFixture.state.groupDialogOpen.value, true)
    await updateFixture.state.saveGroup({ name: 'Renamed Group', parentId: '' })
    assert.equal(updateFixture.calls.filter(([type]) => type === 'update').length, 1)

    // 撤销编辑权限后无法再次提交编辑。
    updateFixture.state.groupDialogMode.value = 'edit'
    updateFixture.state.groupEditing.value = sampleGroup
    updateFixture.grants.value = []
    await updateFixture.state.saveGroup({ name: 'Blocked Rename', parentId: '' })
    assert.equal(updateFixture.calls.filter(([type]) => type === 'update').length, 1)
  } finally {
    updateFixture.stop()
  }

  const deleteFixture = createGroupManagementFixture(['iot-user-device-list:group-delete'])
  try {
    assert.equal(deleteFixture.state.canAddGroup.value, false)
    assert.equal(deleteFixture.state.canUpdateGroup.value, false)
    assert.equal(deleteFixture.state.canDeleteGroup.value, true)

    await deleteFixture.state.deleteGroup(sampleGroup)
    assert.deepEqual(deleteFixture.calls.filter(([type]) => type === 'delete'), [['delete', 'group-1']])

    deleteFixture.grants.value = []
    await deleteFixture.state.deleteGroup(sampleGroup)
    assert.equal(deleteFixture.calls.filter(([type]) => type === 'delete').length, 1)
  } finally {
    deleteFixture.stop()
  }
})

test('iot-center entry honors its own menu code and resource-center fallback without accepting legacy instance alias', () => {
  const iotFixture = createGroupManagementFixture(['iot-user/device/list:group-add'], '/iot-center/device/list')
  try {
    assert.equal(iotFixture.state.canAddGroup.value, true)
    assert.equal(iotFixture.state.canUpdateGroup.value, false)
  } finally {
    iotFixture.stop()
  }

  const legacyFixture = createGroupManagementFixture(['device/Instance:group-add'], '/iot-center/device/list')
  try {
    assert.equal(legacyFixture.state.canAddGroup.value, false)
  } finally {
    legacyFixture.stop()
  }
})

test('sidebar and device list hosts wire group permission props and compile cleanly', () => {
  for (const [filename, content] of [
    ['IotDeviceScopeSidebar.vue', sidebarSource],
    ['IotDeviceGroupNodeMenu.vue', groupMenuSource],
    ['unified/index.vue', unifiedPageSource],
    ['IotDeviceAssetListView.vue', legacyPageSource],
  ]) {
    const { descriptor, errors } = parse(content, { filename })
    assert.deepEqual(errors, [], filename)
    const script = compileScript(descriptor, { id: filename })
    assert.ok(script.content.length > 0, filename)
    const template = compileTemplate({
      id: filename,
      filename,
      source: descriptor.template.content,
      compilerOptions: { bindingMetadata: script.bindings },
    })
    assert.deepEqual(template.errors, [], filename)
  }

  assert.match(sidebarSource, /canAddGroup:\s*false/)
  assert.match(sidebarSource, /canUpdateGroup:\s*false/)
  assert.match(sidebarSource, /canDeleteGroup:\s*false/)
  assert.match(sidebarSource, /:permissions="groupPermissions"/)
  assert.match(sidebarSource, /groupPermissions\.value\.update && !props\.actionBusy/)
  for (const permission of ['add', 'update', 'delete']) {
    assert.ok(groupMenuSource.includes(`:disabled="disabled || !permissions.${permission}"`))
  }
  assert.match(sidebarSource, /j-permission-button[^>]*:has-permission="groupPermissions\.add"/)

  for (const host of [unifiedPageSource, legacyPageSource]) {
    assert.match(host, /:can-add-group="canAddGroup"/)
    assert.match(host, /:can-update-group="canUpdateGroup"/)
    assert.match(host, /:can-delete-group="canDeleteGroup"/)
    assert.match(host === unifiedPageSource ? workspaceSource : legacyWorkspaceSource, /function confirmDeleteGroup\([\s\S]*?if \(!canDeleteGroup\.value\) return/)
  }
})

test('设备与节点各自检查分组授权，不能跨菜单复用', t => {
  const f = createGroupManagementFixture(['iot-user-device-list:group-add'], '/resources/devices/edge-nodes')
  t.after(f.stop)
  assert.equal(f.state.canAddGroup.value, false)
  f.grants.value = ['iot-user-edge-node-list:group-update']
  assert.equal(f.state.canAddGroup.value, false)
  assert.equal(f.state.canUpdateGroup.value, true)
  assert.equal(f.state.canDeleteGroup.value, false)
  f.route.path = '/resources/devices/list'
  assert.equal(f.state.canUpdateGroup.value, false)
})
