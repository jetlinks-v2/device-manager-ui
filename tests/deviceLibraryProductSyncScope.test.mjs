import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

function setup(targetGateway, deviceCount) {
  const calls = []
  const product = {
    id: 'installed-product', name: 'Installed', templateId: 'template',
    accessId: 'current-gateway', deviceType: 'device', accessProvider: 'mqtt-server',
    messageProtocol: 'official', transportProtocol: 'MQTT',
  }
  const template = {
    id: 'template', installed: true, deviceType: 'device',
    accessProvider: 'mqtt-server', gatewayBizKey: 'library-mqtt',
  }
  const modules = runtimeModules({
    '@device-manager-ui/api/device': {
      queryDeviceCountByProductId_api: async id => {
        calls.push(['count', id])
        return deviceCount
      },
    },
    '@device-manager-ui/api/device-library': {
      queryDeviceLibraryTemplateGateway_api: async (id, selected) => {
        calls.push(['preview', id, selected.accessProvider, selected.gatewayBizKey])
        return targetGateway
      },
    },
  })
  const { useIotDeviceLibraryProductSync } = modules.load('views/device/list/hooks/useIotDeviceLibraryProductSync.ts')
  return { calls, sync: useIotDeviceLibraryProductSync({
    projectId: () => 'project', projectProducts: ref([product]), templateProducts: ref([template]),
    selectedTemplateKey: ref('template'), selectedProductKey: ref(''),
    loadProducts: async () => {}, t: key => key,
  }) }
}

const summary = id => ({ id, provider: 'mqtt-server', protocol: 'official', transport: 'MQTT' })

test('device library sync looks up a binding for the installed product, not its gateway management record', async () => {
  const { calls, sync } = setup(summary('target-gateway'), 1)
  await sync.prepare()
  assert.deepEqual(calls, [['preview', 'installed-product', 'mqtt-server', 'library-mqtt'], ['count', 'installed-product']])
  assert.deepEqual(sync.state.value.restrictedFields, ['accessId'])
  assert.equal(sync.state.value.updateDisabled, true)
})

test('device library sync allows an unchanged binding or a product with no devices', async () => {
  for (const [id, count] of [['current-gateway', 1], ['target-gateway', 0]]) {
    const { sync } = setup(summary(id), count)
    await sync.prepare()
    assert.equal(sync.state.value.updateDisabled, false)
  }
})
