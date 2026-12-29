import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

function setup(accessResponse) {
  const calls = []
  const modules = runtimeModules({
    '../../../../api/product': {
      getConfigView: async (...args) => {
        calls.push(['protocol', ...args])
        return { status: 200, result: { document: 'Protocol document' } }
      },
    },
    '../../../../api/instance': {
      queryDeviceAccessDetail: async id => {
        calls.push(['device-access', id])
        return accessResponse
      },
      queryDeviceAccessProviders: async () => ({ status: 200, result: [{ id: 'composite-device-gateway', name: 'Composite' }] }),
      existsDevicePrincipalSupport: async () => ({ status: 200, result: false }),
      getConfigMetadata: async () => ({ status: 200, result: [] }),
    },
  })
  const { createDeviceAccessClientTools } = modules.load('views/device/Instance/Detail/accessTool.ts')
  const tool = createDeviceAccessClientTools({
    t: key => key,
    clampNumber: (_, _min, _max, fallback) => fallback,
    responseResult: response => response.result,
    compactInlineValue: value => value,
    stringifyToolResult: JSON.stringify,
    withWriteToPathInput: inputs => inputs,
    writeToolResultToSessionFile: (_args, _call, result) => result,
    getDeviceId: context => context.device.id,
  }).find(item => item.id === 'device_access_summary')
  return { calls, execute: device => tool.execute({ includeSessions: false }, { device }, {}) }
}

test('device access tool consumes the associated gateway, child and protocol summaries', async () => {
  const env = setup({ status: 200, result: {
    id: 'gateway', name: 'Gateway', provider: 'composite-device-gateway', enabled: true,
    protocolId: 'protocol', transport: 'MQTT',
    transportDetail: { document: '${device.id} ${access.name}', routes: [{ topic: '/device/report' }] },
    gateways: [{ id: 'child', name: 'Child', channelInfo: { addresses: [{ address: 'mqtt://example.invalid', health: 1 }] } }],
  } })
  const result = await env.execute({ id: 'device', accessId: 'gateway' })
  assert.deepEqual(env.calls, [['device-access', 'device']])
  assert.equal(result.accessInfo.access.protocol, 'protocol')
  assert.equal(result.accessInfo.access.providerName, 'Composite')
  assert.equal(result.accessInfo.access.enabled, true)
  assert.equal(result.accessInfo.access.compositeGateways[0].id, 'child')
  assert.equal(result.accessInfo.protocolView.routes[0].topic, '/device/report')
  assert.equal(result.accessInfo.protocolDocumentMarkdown, 'device Gateway')
  assert.equal(result.partial, false)
})

test('denied device access detail does not fall back to gateway or protocol management queries', async () => {
  const env = setup({ status: 403 })
  const result = await env.execute({ id: 'denied-device', accessId: 'gateway' })
  assert.deepEqual(env.calls, [['device-access', 'denied-device']])
  assert.equal(result.accessInfo, undefined)
  assert.equal(result.partial, true)
  assert.equal(result.errors.accessInfo.status, 403)
})
