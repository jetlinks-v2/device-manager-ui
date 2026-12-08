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

for (const id of ['8ddbb67de5f65514105d47b448bfd70e', 'access-center-device-list']) {
  test(`${menus.get(id).code} exposes gateway data scope and grants only gateway query at menu level`, () => {
    const menu = menus.get(id)
    assert.equal(menu.accessSupport.value, 'support')
    assert.ok(menu.assetTypes.includes('deviceGateway'))
    assert.deepEqual(actions(menu, 'device-gateway'), ['query'])
  })
}

test('gateway data scope can be configured without the gateway management menu', () => {
  const gatewayManagement = [...menus.values()].find(menu => menu.code === 'link/AccessConfig')
  assert.equal(gatewayManagement.accessSupport.value, 'unsupported')
  assert.ok(!gatewayManagement.assetTypes?.includes('deviceGateway'))
})
