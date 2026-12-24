import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const tree = JSON.parse(readFileSync(new URL('../baseMenu.json', import.meta.url), 'utf8'))
const flatten = menus => menus.flatMap(menu => [menu, ...flatten(menu.children ?? [])])
const menus = new Map(flatten(tree).map(menu => [menu.id, menu]))
const actions = (entry, resource) => entry.permissions.find(p => p.permission === resource)?.actions

for (const id of ['access-center-device-list', 'access-center-edge-node-list', 'iot-device-alarm', 'alarm-center-device-alarm']) {
  test(`${id} grants only query on devices and products at menu level`, () => {
    const menu = menus.get(id)
    assert.deepEqual(actions(menu, 'device-instance'), ['query'])
    assert.deepEqual(actions(menu, 'device-product'), ['query'])
    if (id === 'access-center-device-list') {
      assert.deepEqual(actions(menu, 'device-group'), ['query'])
    }
  })
}

test('device mutation and import/export permissions remain on operation buttons', () => {
  const list = menus.get('access-center-device-list')
  const expected = {
    view: ['query'],
    add: ['query', 'save'],
    update: ['save'],
    delete: ['query', 'delete'],
    enable: ['query', 'enable', 'save'],
    action: ['query', 'save', 'enable', 'disable'],
    import: ['query', 'import'],
    export: ['query', 'export'],
  }
  for (const [id, expectedActions] of Object.entries(expected)) {
    const button = list.buttons.find(button => button.id === id)
    assert.deepEqual(actions(button, 'device-instance'), expectedActions, id)
    assert.ok(!actions(button, 'device-product')?.includes('save'), id)
  }
})

const menusByCode = new Map([...menus.values()].map(menu => [menu.code, menu]))
for (const code of ['link/Type', 'link/AccessConfig', 'link/Protocol', 'link/Certificate', 'link/DashBoard']) {
  test(`${code} does not declare data scopes`, () => {
    const menu = menusByCode.get(code)
    assert.equal(menu.accessSupport.value, 'unsupported')
    assert.equal(menu.supportDataAccess, false)
    assert.equal(menu.assetType, undefined)
    assert.equal(menu.assetTypes, undefined)
  })
}

test('product and device lists preserve their own scopes and query-only gateway access', () => {
  for (const [code, ownType] of [['device/Product', 'product'], ['iot-user-device-list', 'device']]) {
    const menu = menusByCode.get(code)
    assert.equal(menu.accessSupport.value, 'support', code)
    assert.equal(menu.supportDataAccess, true, code)
    assert.equal(menu.assetType, ownType, code)
    for (const type of ['deviceGateway', 'network', 'protocol', 'certificate']) {
      assert.ok(!menu.assetTypes.includes(type), `${code}: ${type}`)
    }
    assert.deepEqual(actions(menu, 'device-gateway'), ['query'], code)
  }
  assert.deepEqual(menusByCode.get('device/Product').assetTypes, ['product', 'deviceCategory', 'device'])
})

test('device list keeps its existing asset scopes for device creation and installed products', () => {
  const list = menus.get('access-center-device-list')
  assert.deepEqual([...list.assetTypes].sort(), [
    'aiScene', 'alarmConfig', 'device', 'deviceCategory', 'deviceGroup', 'product', 'space',
  ])
  for (const resource of ['network-config', 'protocol-supports', 'certificate']) {
    assert.ok(![list, ...list.buttons].some(entry => actions(entry, resource)?.includes('query')), resource)
  }
})

test('plugin and access grouping menus do not declare asset scopes', () => {
  for (const code of ['link/plugin', 'link-Access']) {
    const menu = menusByCode.get(code)
    assert.notEqual(menu.supportDataAccess, true, code)
    assert.ok(!menu.assetType && !menu.assetTypes?.length, code)
  }
})


test('product detail view uses only the product query action, not access maintenance grants', () => {
  const view = menusByCode.get('device/Product').buttons.find(button => button.id === 'view')
  assert.deepEqual(view.permissions, [{ permission: 'device-product', actions: ['query'] }])
})

test('product deploy and delete buttons need only their own product actions', () => {
  const buttons = menusByCode.get('device/Product').buttons
  for (const [id, actions] of [['action', ['query', 'save']], ['delete', ['delete']]]) {
    assert.deepEqual(buttons.find(button => button.id === id).permissions, [{ permission: 'device-product', actions }])
  }
})

test('节点独立继承设备资产范围，详情和批量操作无需额外勾选设备菜单', () => {
  const edge = menusByCode.get('iot-user-edge-node-list')
  const device = menusByCode.get('iot-user-device-list')
  assert.equal(edge.url, '/resources/devices/edge-nodes')
  assert.equal(edge.assetType, 'device')
  assert.equal(edge.supportDataAccess, true)
  assert.deepEqual(edge.assetTypes, device.assetTypes)
  assert.deepEqual(edge.accessSupport, device.accessSupport)
  const button = id => edge.buttons.find(item => item.id === id)
  for (const id of ['remote', 'algorithms']) {
    assert.ok(button(id))
    assert.ok(!device.buttons.some(item => item.id === id))
  }
  for (const resource of ['edge-manager', 'agent-job', 'edge-action-sync', 'ai-edge-task', 'ai-edge-task-operation-execution']) {
    assert.ok(![device, ...device.buttons].some(item => actions(item, resource)))
  }
  for (const resource of ['device-instance', 'device-product', 'device-group', 'device-gateway-manager',
    'space-data-bind', 'space-management', 'media-device', 'media-channel', 'alarm-record', 'alarm-config']) {
    assert.ok(actions(edge, resource)?.includes('query'), resource)
  }
  assert.deepEqual(actions(edge, 'edge-manager'), ['proxy', 'proxy_request'])
  assert.deepEqual(actions(button('remote'), 'edge-manager'), ['proxy', 'proxy_request'])
  assert.deepEqual(actions(button('algorithms'), 'ai_scene'), ['query'])
  assert.deepEqual(actions(edge, 'edge-action-sync'), ['save'])
  assert.deepEqual(actions(button('delete'), 'edge-action-sync'), ['delete'])
  assert.ok(actions(edge, 'firmware-upgrade-task-manager').includes('deploy'))
  for (const id of ['agent-job', 'entity-template']) {
    assert.deepEqual(actions(button('view'), id), ['query'])
    assert.deepEqual(actions(button('update'), id), ['query', 'save'])
  }
  for (const id of ['add', 'update', 'delete', 'enable', 'action', 'import', 'export', 'view']) {
    assert.deepEqual(actions(button(id), 'device-instance'), actions(device.buttons.find(item => item.id === id), 'device-instance'), id)
  }
  for (const id of ['group-add', 'group-update', 'group-delete']) {
    assert.deepEqual(actions(button(id), 'device-group'), ['query', id === 'group-delete' ? 'delete' : 'save'])
  }
})
