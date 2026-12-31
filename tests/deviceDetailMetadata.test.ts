import assert from 'node:assert/strict'
import test from 'node:test'
import { createDeviceMetadataResolver, getRawDevice } from '../agentCapabilities/deviceAnalysis/deviceAnalysis.shared.ts'
import { devicePropertyService } from '../agentCapabilities/deviceAnalysis/deviceProperty.service'
import { createDeviceDetailAgentService } from '../views/device/list/agent/deviceDetailAgent.service.ts'
import { mapApiDevice } from '../views/device/list/services/adapters/iotDeviceApiAdapter.ts'
import { iotDeviceDetailRealApi } from '../views/device/list/services/iotDeviceDetailReal.service.ts'

const metadata = (id: string) => ({
  properties: [{ id, name: id, valueType: { type: 'double' } }],
  events: [], functions: [], tags: [],
})

test('schema lookup searches before limiting and preserves the legacy candidate reader', async () => {
  const model = metadata('first')
  model.properties.push(...metadata('target').properties)
  const device = mapApiDevice({ id: 'device-1', metadata: JSON.stringify(model) }, 'project-1')
  const service = createDeviceDetailAgentService(device, { getDevice: () => device })
  try {
    const args = { keyword: 'target', limit: 1 }
    const result = await service.modelGet({ ...args, section: 'properties' })
    const legacy = await service.modelSearch({ ...args, types: ['properties'] })
    assert.equal(legacy.data[0].id, 'target')
    assert.deepEqual((result.data.properties as { id: string }[]).map(item => item.id), ['target'])
  } finally {
    service.dispose()
  }
})

test('detail tools reuse page metadata and observe replacement after a model refresh', async () => {
  let device = mapApiDevice({ id: 'device-1', metadata: JSON.stringify(metadata('temperature')) }, 'project-1')
  const service = createDeviceDetailAgentService(device, { getDevice: () => device })
  const originalDetail = iotDeviceDetailRealApi.getStoredDeviceModel
  const originalAggregate = iotDeviceDetailRealApi.queryPropertyAggregation
  let detailCalls = 0
  let aggregateCalls = 0
  iotDeviceDetailRealApi.getStoredDeviceModel = async () => {
    detailCalls += 1
    throw new Error('Page metadata must be reused')
  }
  iotDeviceDetailRealApi.queryPropertyAggregation = (async () => {
    aggregateCalls += 1
    return { result: [] }
  }) as typeof originalAggregate
  try {
    const args = { propertyIds: ['temperature'], aggregates: ['AVG', 'MAX'], analysisMode: 'statistics', timeRange: '24h' }
    const [search, model, ...aggregates] = await Promise.all([
      service.modelSearch({}), service.modelGet({}),
      service.propertyAggregate(args), service.propertyAggregate(args), service.propertyAggregate(args),
    ])
    assert.equal(search.success, true)
    assert.equal(model.success, true)
    assert.equal(aggregates.every(result => result.success), true)
    assert.equal(aggregateCalls, 3)
    assert.equal(detailCalls, 0)

    device = mapApiDevice({ id: 'device-1', metadata: JSON.stringify(metadata('humidity')) }, 'project-1')
    const refreshed = await service.modelSearch({})
    assert.deepEqual(refreshed.data.map(item => item.id), ['humidity'])
    assert.equal((await service.propertyAggregate({ ...args, propertyIds: ['humidity'] })).success, true)
    await assert.rejects(() => service.propertyAggregate(args), /propertyNotFound/)
    assert.equal(detailCalls, 0)
  } finally {
    service.dispose()
    iotDeviceDetailRealApi.getStoredDeviceModel = originalDetail
    iotDeviceDetailRealApi.queryPropertyAggregation = originalAggregate
  }
})

test('missing page metadata shares an in-flight load, retries failures and keeps devices separate', async () => {
  const original = iotDeviceDetailRealApi.getStoredDeviceModel
  const calls: string[] = []
  let fail = true
  iotDeviceDetailRealApi.getStoredDeviceModel = (async (id: string) => {
    calls.push(id)
    if (fail) throw new Error('Unavailable')
    return { result: { id, metadata: metadata(id) } }
  }) as typeof original
  try {
    const resolve = createDeviceMetadataResolver(() => undefined)
    await assert.rejects(() => resolve('one'), /Unavailable/)
    fail = false
    const [first, second] = await Promise.all([resolve('one'), resolve('one')])
    assert.deepEqual(first, second)
    await resolve('one')
    assert.deepEqual(calls, ['one', 'one'])
    assert.equal((await resolve('two')).metadata.properties[0].id, 'two')
    assert.deepEqual(calls, ['one', 'one', 'two'])
    const independent = createDeviceMetadataResolver(() => undefined)
    await independent('two')
    assert.deepEqual(calls, ['one', 'one', 'two', 'two'])
  } finally {
    iotDeviceDetailRealApi.getStoredDeviceModel = original
  }
})

type NodeTestContext = {
  after: (fn: () => void) => void
  mock: {
    method: <T extends object, K extends keyof T, F extends (...args: never[]) => unknown>(
      target: T,
      name: K,
      impl: F,
    ) => { mock: { callCount: () => number } }
  }
}

const emptyModel = { properties: [], functions: [], events: [], tags: [] }

for (const [label, source] of Object.entries({
  missing: {}, malformed: { metadata: '{' }, array: { deriveMetadata: [] },
  scalar: { productMetadata: '42' }, null: { metadata: 'null' },
})) {
  test(`mapped ${label} metadata shares one fallback across detail tools`, async (t: NodeTestContext) => {
    const device = mapApiDevice({ id: 'one', ...source }, 'project')
    const service = createDeviceDetailAgentService(device)
    t.after(() => service.dispose())
    const detail = t.mock.method(iotDeviceDetailRealApi, 'getStoredDeviceModel', async (id: string) => ({
      result: { id, productMetadata: { properties: metadata('real').properties } },
    }))
    assert.deepEqual(device.thingModelMetadata, emptyModel)
    const [search, model] = await Promise.all([service.modelSearch({}), service.modelGet({})])
    assert.equal(detail.mock.callCount(), 1)
    assert.deepEqual(search.data.map(item => item.id), ['real'])
    assert.equal(model.success, true)
    assert.deepEqual((model.data.properties as { id: string }[]).map(item => item.id), ['real'])
    assert.equal(model.evidence?.supportsAbsenceClaim, false)
    assert.equal((await service.modelGet({})).total, 1)
    assert.equal(detail.mock.callCount(), 1)
  })
}

test('mapped empty and partial models keep all four sections without a fallback', async (t: NodeTestContext) => {
  const detail = t.mock.method(iotDeviceDetailRealApi, 'getStoredDeviceModel', async () => {
    throw new Error('Unexpected fallback')
  })
  const partial = { properties: metadata('local').properties }
  for (const [source, expected] of [
    [{ metadata: '{}' }, emptyModel],
    [{ productMetadata: { properties: [] } }, emptyModel],
    [{ metadata: partial }, metadata('local')],
    [{ deriveMetadata: JSON.stringify(partial) }, metadata('local')],
  ] as const) {
    const device = mapApiDevice({ id: 'one', ...source }, 'project')
    const service = createDeviceDetailAgentService(device)
    t.after(() => service.dispose())
    const [search, model] = await Promise.all([service.modelSearch({}), service.modelGet({})])
    assert.equal(model.success, true)
    assert.deepEqual(device.thingModelMetadata, expected)
    assert.deepEqual(search.data.map(item => item.id), expected.properties.map(item => item.id))
    assert.equal(model.total, expected.properties.length)
    for (const section of Object.keys(emptyModel)) assert.ok(Array.isArray(model.data[section]))
  }
  assert.equal(detail.mock.callCount(), 0)
})

test('normalizing object metadata preserves UI extensions without changing the source', () => {
  const source = Object.freeze({ properties: [], expands: { version: 1 } })
  const device = mapApiDevice({ id: 'one', metadata: source }, 'project')
  assert.deepEqual(device.thingModelMetadata, { ...emptyModel, expands: source.expands })
  assert.deepEqual(device.deviceThingModelMetadata, device.thingModelMetadata)
})

test('failed and unusable detail loads are evicted, and page replacement and new sessions reload', async (t: NodeTestContext) => {
  let device = mapApiDevice({ id: 'one' }, 'project')
  const service = createDeviceDetailAgentService(device, { getDevice: () => device })
  t.after(() => service.dispose())
  let calls = 0
  t.mock.method(iotDeviceDetailRealApi, 'getStoredDeviceModel', async (id: string) => {
    calls += 1
    if (calls === 1) throw new Error('Unavailable')
    if (calls === 2) return { result: { id, metadata: 'broken' } }
    return { result: { id, metadata: metadata(String(calls)) } }
  })
  const failed = await Promise.all([service.modelSearch({}), service.modelGet({})])
  assert.deepEqual(failed.map(result => result.status), ['unavailable', 'unavailable'])
  assert.equal(calls, 1)
  assert.equal((await service.modelGet({})).status, 'unavailable')
  assert.equal((await service.modelSearch({})).data[0].id, '3')
  device = mapApiDevice({ id: 'one' }, 'project')
  assert.equal((await service.modelSearch({})).data[0].id, '4')
  const independent = createDeviceDetailAgentService(device)
  t.after(() => independent.dispose())
  assert.equal((await independent.modelSearch({})).data[0].id, '5')
})

const rejectedDevice = { id: 'one', metadata: metadata('denied') }
for (const [label, response, status] of [
  ['403 without result', { status: 403, success: false }, 'forbidden'],
  ['403 with rejected result', { status: 403, success: false, result: rejectedDevice }, 'forbidden'],
  ['403 with result', { status: 403, result: rejectedDevice }, 'forbidden'],
  ['500 with result', { status: 500, success: true, result: rejectedDevice }, 'unavailable'],
  ['business rejection', { status: 200, success: false, result: rejectedDevice }, 'unavailable'],
  ['different device', { result: { ...rejectedDevice, id: 'two' } }, 'unavailable'],
] as const) {
  test(`model loader rejects ${label} before aggregation or session caching`, async (t: NodeTestContext) => {
    const device = mapApiDevice({ id: 'one' }, 'project')
    const service = createDeviceDetailAgentService(device)
    t.after(() => service.dispose())
    let calls = 0
    t.mock.method(iotDeviceDetailRealApi, 'getStoredDeviceModel', async () => (
      ++calls <= 2 ? response : { status: 200, result: { id: 'one', metadata: metadata('allowed') } }
    ))
    const aggregate = t.mock.method(iotDeviceDetailRealApi, 'queryPropertyAggregation', async () => ({ result: [] }))
    const result = await devicePropertyService.propertyAggregate({
      deviceId: 'one', propertyIds: ['denied'], aggregates: ['AVG'], analysisMode: 'statistics', timeRange: '24h',
    })
    assert.equal(aggregate.mock.callCount(), 0)
    assert.equal(result.status, status)
    const model = await service.modelGet({})
    assert.equal(model.status, status)
    assert.deepEqual(model.data, {})
    assert.equal((await service.modelSearch({})).data[0].id, 'allowed')
    assert.equal(calls, 3)
  })
}

test('successful detail responses still distinguish a missing device from a normalized matching ID', async (t: NodeTestContext) => {
  t.mock.method(iotDeviceDetailRealApi, 'getStoredDeviceModel', async (id: string) => (
    id === 'missing' ? { status: 200 } : { status: 200, result: { id: ' one ' } }
  ))
  await assert.rejects(() => getRawDevice('missing'), { code: 'DEVICE_NOT_FOUND' })
  assert.equal((await getRawDevice(' one ')).id, 'one')
})
