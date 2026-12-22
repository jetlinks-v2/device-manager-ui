import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const tree = JSON.parse(readFileSync(new URL('../baseMenu.json', import.meta.url), 'utf8'))
const flatten = menus => menus.flatMap(menu => [menu, ...flatten(menu.children ?? [])])
const menus = new Map(flatten(tree).map(menu => [menu.id, menu]))
const actions = (entry, resource) => entry.permissions.find(p => p.permission === resource)?.actions

for (const id of ['access-center-device-list', 'iot-device-alarm', 'alarm-center-device-alarm']) {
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
