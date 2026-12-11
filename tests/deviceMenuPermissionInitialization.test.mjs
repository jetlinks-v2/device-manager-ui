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
const accessScopes = {
  'device/Product': ['product', 'deviceCategory', 'deviceGateway', 'network', 'protocol', 'certificate', 'device'],
  'link/Type': ['network', 'certificate'],
  'link/AccessConfig': ['deviceGateway', 'network', 'protocol', 'certificate', 'opc_ua_client', 'gbCascade'],
  'link/Protocol': ['protocol'],
  'link/Certificate': ['certificate'],
  'link/DashBoard': ['network'],
}

for (const [code, assetTypes] of Object.entries(accessScopes)) {
  test(`${code} declares data scopes for its existing menu and button permissions`, () => {
    const menu = menusByCode.get(code)
    assert.equal(menu.accessSupport.value, 'support')
    assert.equal(menu.supportDataAccess, true)
    assert.equal(menu.assetType, assetTypes[0])
    assert.deepEqual([...menu.assetTypes].sort(), [...assetTypes].sort())
  })
}

test('product and device lists grant query-only gateway access without gateway management', () => {
  for (const code of ['device/Product', 'iot-user-device-list']) {
    const menu = menusByCode.get(code)
    assert.equal(menu.accessSupport.value, 'support', code)
    assert.equal(menu.supportDataAccess, true, code)
    assert.ok(menu.assetTypes.includes('deviceGateway'), code)
    assert.deepEqual(actions(menu, 'device-gateway'), ['query'], code)
  }
  assert.ok(menusByCode.get('link/AccessConfig').assetTypes.includes('deviceGateway'))
})

test('device list keeps its existing asset scopes for device creation and installed products', () => {
  const list = menus.get('access-center-device-list')
  assert.deepEqual([...list.assetTypes].sort(), [
    'aiScene', 'alarmConfig', 'device', 'deviceCategory', 'deviceGateway', 'deviceGroup', 'product', 'space',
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
