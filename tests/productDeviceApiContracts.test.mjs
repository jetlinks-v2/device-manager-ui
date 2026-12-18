import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

function adapterFixture() {
  const calls = []
  const instance = {
    id: 'device/A', name: 'Device', productId: 'product',
    metadata: JSON.stringify({ functions: [{ id: 'restart', name: 'Restart', inputs: [] }] }),
  }
  const request = {
    get: async (...args) => { calls.push(['get', ...args]); return { status: 200, success: true, result: instance } },
    post: async (...args) => { calls.push(['post', ...args]); return { status: 200, success: true, result: args[0] === '/device-instance/_query' ? { data: [instance] } : { requestId: 'request-1' } } },
    remove: async (...args) => { calls.push(['remove', ...args]); return { status: 200, success: true, result: true } },
  }
  const modules = runtimeModules({
    '@jetlinks-web/core': { request },
    '@jetlinks-web/utils': { getToken: () => '' },
    '@jetlinks-web/constants': {},
    '@jetlinks-web-core/utils': {},
    '@jetlinks-web-core/utils/json': { parseJsonResponseWithPrecision: value => value },
    '@device-manager-ui/api/deviceGroup': { queryDeviceBoundGroups_api: async () => ({}) },
    '@device-manager-ui/api/spaceArea': { queryDeviceSpaceAreaBindings_api: async () => [] },
    './iotDeviceMockAdapter': { createIotDeviceMockAdapter: () => ({
      getDevice: async () => ({ ok: false }),
      getWorkbench: async () => ({ ok: true, data: { devices: [], insights: [], todos: [] } }),
    }) },
  })
  return { calls, adapter: modules.load('views/device/list/services/adapters/iotDeviceApiAdapter.ts').createIotDeviceApiAdapter() }
}

test('device adapter reuses API detail, list and function contracts with their original instance URLs', async () => {
  const { calls, adapter } = adapterFixture()
  assert.equal((await adapter.getDevice('project', 'device/A')).ok, true)
  assert.deepEqual(calls.shift(), ['get', '/device-instance/device/A/detail'])

  assert.equal((await adapter.getWorkbench({ projectId: 'project', keyword: 'meter', deviceIds: ['device/A'] })).ok, true)
  assert.deepEqual(calls.shift(), ['post', '/device-instance/_query', {
    pageIndex: 0, pageSize: 1000,
    terms: [
      { terms: [{ column: 'name', termType: 'like', value: 'meter' }, { column: 'id', termType: 'like', value: 'meter', type: 'or' }] },
      { column: 'id', termType: 'in', value: ['device/A'] },
    ],
  }])

  const input = { projectId: 'project', deviceId: 'device/A', commandId: 'restart', params: { zero: 0, enabled: false } }
  const executed = await adapter.executeDeviceCommand(input)
  assert.equal(executed.ok, true)
  assert.equal(executed.data.requestId, 'request-1')
  assert.deepEqual(calls, [
    ['get', '/device-instance/device/A/detail'],
    ['post', '/device/invoked/device/A/function/restart', input.params],
  ])
})

test('device adapter lifecycle actions retain the deployment request body and deletion URL', async () => {
  const { calls, adapter } = adapterFixture()
  assert.equal((await adapter.setDeviceEnabled('project', 'device/A', true)).ok, true)
  assert.deepEqual(calls.shift(), ['post', '/device-instance/device/A/deploy', undefined])
  assert.deepEqual(calls.shift(), ['get', '/device-instance/device/A/detail'])
  assert.equal((await adapter.setDeviceEnabled('project', 'device/A', false)).ok, true)
  assert.deepEqual(calls.shift(), ['post', '/device-instance/device/A/undeploy'])
  assert.deepEqual(calls.shift(), ['get', '/device-instance/device/A/detail'])
  assert.equal((await adapter.deleteDevice('project', 'device/A')).ok, true)
  assert.deepEqual(calls.shift(), ['remove', '/device-instance/device/A'])
  assert.deepEqual(calls, [])
})

function modelFixture() {
  const calls = []
  const modules = runtimeModules({ '@jetlinks-web/core': { request: { post: async (...args) => {
    calls.push(args)
    return { result: args[0].startsWith('/edge/command') ? [{ success: true, result: '2' }] : [] }
  } } } })
  const root = 'views/device/Instance/Detail/VisionModel/services/'
  return { calls, service: modules.load(root + 'gatewayCvModel.service.ts'), usage: modules.load(root + 'gatewayCvModelUsage.service.ts') }
}

test('vision model API preserves edge proxy encoding, state bodies and upgrade timeout configuration', async () => {
  const { calls, service } = modelFixture(), gateway = { id: ' gateway/A ' }
  await service.queryCvModels(gateway)
  await service.enableCvModel(gateway, 'model/A')
  await service.disableCvModel(gateway, 'model/A')
  await service.checkCvModelUpgrade(gateway, 'model/A')
  await service.upgradeCvModel(gateway, 'model/A')
  assert.deepEqual(calls, [
    ['/edge/device/gateway%2FA/_/ai/model/detail/_query', { paging: false, pageIndex: 0, pageSize: 200, sorts: [{ name: 'createTime', order: 'desc' }] }],
    ['/edge/device/gateway%2FA/_/ai/model/model%2FA/enable', {}, { timeout: 120_000 }],
    ['/edge/device/gateway%2FA/_/ai/model/model%2FA/disable', {}, { timeout: 120_000 }],
    ['/ai/edge/gateway/gateway%2FA/model/model%2FA/_check-upgrade', {}, { timeout: 120_000 }],
    ['/ai/edge/gateway/gateway%2FA/model/model%2FA/_upgrade', {}, { timeout: 120_000 }],
  ])
})

test('vision model commands preserve the gateway service, streaming mode and command parameters', async () => {
  const { calls, service } = modelFixture(), gateway = { id: ' gateway/A ' }
  await service.queryModelVersions(gateway, 'model/A')
  await service.rollbackModelVersion(gateway, 'model/A', 2)
  await service.cleanModelVersion(gateway, 'model/A', 1)
  assert.deepEqual(calls, [
    ['/edge/command/_batch?stream=true', [{ thingType: 'device', thingId: 'gateway/A', requestId: 'aiService:modelManager', commandId: 'QueryModelVersionDiff', params: { modelId: 'model/A' } }]],
    ['/edge/command/_batch?stream=false', [{ thingType: 'device', thingId: 'gateway/A', requestId: 'aiService:modelManager', commandId: 'RollbackModel', params: { modelId: 'model/A', version: 2 } }]],
    ['/edge/command/_batch?stream=false', [{ thingType: 'device', thingId: 'gateway/A', requestId: 'aiService:modelManager', commandId: 'CleanModelVersion', params: { modelId: 'model/A', version: 1 } }]],
  ])
})

test('vision model task queries keep single and multiple model scopes on the edge proxy', async () => {
  const { calls, usage } = modelFixture(), gateway = { id: ' gateway/A ' }
  await usage.queryGatewayCvModelUsage(gateway, 'model/A')
  await usage.queryModelUsedSourceCounts(gateway, ['model/A', ' model/B ', 'model/A'])
  const path = '/edge/device/gateway%2FA/_/ai/task/detail/_query/no-paging'
  assert.deepEqual(calls, [
    [path, { paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ column: 'modelId', termType: 'eq', value: 'model/A' }] }],
    [path, { paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ column: 'modelId', termType: 'in', value: ['model/A', 'model/B'] }] }],
  ])
})

test('vision model services keep absent gateway or model guards before the API boundary', async () => {
  const { calls, usage, service } = modelFixture()
  await service.queryCvModels({})
  await service.enableCvModel({ id: 'gateway' }, '')
  await service.checkCvModelUpgrade({}, 'model')
  await service.upgradeCvModel({}, 'model')
  await service.queryModelVersions({}, 'model')
  await usage.queryGatewayCvModelUsage({}, 'model')
  await usage.queryModelUsedSourceCounts({ id: 'gateway' }, [])
  assert.deepEqual(calls, [])
})
