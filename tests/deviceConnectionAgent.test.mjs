import assert from 'node:assert/strict'
import test from 'node:test'
import { request } from '@jetlinks-web/core'
import { deviceConnectionService, queryDeviceConnectionSessions } from '../agentCapabilities/deviceAnalysis/deviceConnection.service'
import { devicePropertyService } from '../agentCapabilities/deviceAnalysis/deviceProperty.service'
import { iotDeviceDetailRealApi } from '../views/device/list/services/iotDeviceDetailReal.service'
import { mapApiDevice } from '../views/device/list/services/adapters/iotDeviceApiAdapter'
import { createDeviceDetailAgentService } from '../views/device/list/agent/deviceDetailAgent.service'
import { createDeviceDetailAgentTools } from '../views/device/list/agent/deviceDetailAgent.tools'
import { createDeviceAnalysisTools } from '../agentCapabilities/deviceAnalysis/tools'
import { toAiClientToolSessionDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import zh from '../locales/lang/zh.json'
import en from '../locales/lang/en.json'
import tw from '../locales/lang/zh-TW.json'
import ja from '../locales/lang/ja.json'

test('onboarding reads scoped stored samples with their own timestamps, units and zero values', async t => {
  const api = iotDeviceDetailRealApi
  const { getStoredDeviceModel, queryDashboard } = api
  t.after(() => Object.assign(api, { getStoredDeviceModel, queryDashboard }))
  api.getStoredDeviceModel = async id => ({
    result: { id, metadata: { properties: [{ id: 'value', valueType: { unit: 'm' } }] } },
  })
  const receipts = []
  const read = () => devicePropertyService.latestProperties({ deviceId: 'a', propertyIds: ['value'] }, {
    environment: { timeZone: 'Asia/Tokyo' }, reportProgress: item => receipts.push(item),
  })
  const sample = { group: 'a', data: { value: { property: 'value', value: 0 }, timestamp: 1000 } }
  api.queryDashboard = async ([query]) => {
    assert.deepEqual(query.params, { deviceId: 'a', history: 1, properties: ['value'] })
    return { result: [sample] }
  }
  const point = await read()
  assert.equal(point.data[0].value, 0)
  assert.equal(point.summary.timeZone, 'Asia/Tokyo')
  assert.match(point.summary.queriedAtText, /GMT\+09:00/)
  assert.ok(point.summary.description)
  assert.equal(point.evidence.supportsAbsenceClaim, false)
  for (const messages of [zh, tw, en, ja]) {
    assert.ok(messages['IotGeneralAgent.snapshotCoverage'])
    assert.ok(messages['IotGeneralAgent.historyTotalCoverage'])
  }
  assert.equal(point.data[0].unit, 'm')
  assert.equal(point.data[0].timestamp, 1000)
  assert.ok(point.summary.queriedAt > point.data[0].timestamp)
  assert.match(receipts[0].label, /09:00:01.*GMT\+09:00/)
  api.queryDashboard = async () => ({ result: [] })
  assert.equal((await read()).evidence.supportsAbsenceClaim, false)
  for (const response of [
    { result: [{ ...sample, group: 'b' }] },
    { success: false, status: 403, result: [sample] },
  ]) {
    api.queryDashboard = async () => response
    const failed = await read()
    assert.equal(failed.success, false)
    assert.deepEqual(failed.data, [])
  }
  assert.equal(receipts.length, 2)
  assert.ok(receipts.every(item => item.stepId === 'receipt' && item.status === 'completed'))
})

test('a history stream without a total does not establish absence', async () => {
  const result = await devicePropertyService.propertyHistoryRecords(
    { deviceId: 'sensor', propertyId: 'load', timeRange: 'custom', startTime: 1704067200000, endTime: 1704070800000 },
    async () => ({ metadata: { properties: [{ id: 'load', valueType: { type: 'double' } }] } }),
    'ja', 'Asia/Tokyo',
  )
  assert.equal(result.data.kind, 'ai-client-tool-record-stream/v1')
  assert.equal(result.evidence.requestedRange.zoneId, 'Asia/Tokyo')
  assert.equal(result.evidence.requestedRange.start, 1704067200000)
  assert.equal(result.evidence.requestedRange.end, 1704070800000)
  assert.equal(result.evidence.supportsAbsenceClaim, false)
})

test('general and detail aggregates distinguish absent buckets, missing values and an explicit zero', async t => {
  const api = iotDeviceDetailRealApi
  const { getStoredDeviceModel, queryPropertyAggregation } = api
  t.after(() => Object.assign(api, { getStoredDeviceModel, queryPropertyAggregation }))
  const device = { id: 'sensor', metadata: { properties: [{ id: 'load', valueType: { type: 'double' } }] } }
  api.getStoredDeviceModel = async () => ({ result: device })
  const service = createDeviceDetailAgentService(mapApiDevice(device, 'project'))
  t.after(() => service.dispose())
  const id = 'device_property_aggregate'
  const detail = createDeviceDetailAgentTools(service).find(tool => tool.id === id)
  const general = createDeviceAnalysisTools().find(factory => factory.id === id).build()
  const startTime = Date.parse('2031-02-03T00:00:00+08:00')
  const args = {
    deviceId: device.id, propertyId: 'load', analysisMode: 'statistics', agg: 'COUNT',
    timeRange: 'custom', startTime, endTime: startTime + 60000, interval: '1m',
  }
  for (const messages of [zh, tw, en, ja]) assert.ok(messages['IotGeneralAgent.propertyAggregate.bucketCoverage'])
  for (const tool of [general, detail]) {
    const read = result => {
      api.queryPropertyAggregation = async () => ({ result })
      return tool.execute(args, {}, {
        id: 'aggregate', toolName: id, executionContext: { locale: 'ja' }, environment: { timeZone: 'Asia/Tokyo' },
      })
    }
    for (const rows of [[], [{ time: startTime, load: null }]]) {
      const empty = await read(rows)
      assert.equal(empty.status, 'empty')
      assert.equal(empty.evidence.supportsAbsenceClaim, false)
      assert.equal(empty.evidence.exhaustive, false)
      assert.equal(empty.evidence.complete, false)
      assert.equal(empty.summary.bucketCount, rows.length)
      assert.equal(empty.summary.missingBucketCount, rows.length)
      assert.equal(empty.summary.aggregateValueCount, 0)
      assert.ok(empty.summary.description)
    }
    const zero = await read([{ time: startTime, load: 0 }])
    assert.equal(zero.evidence.requestedRange.start, startTime)
    assert.equal(zero.evidence.requestedRange.end, startTime + 60000)
    assert.equal(zero.evidence.requestedRange.zoneId, 'Asia/Tokyo')
    assert.equal(zero.evidence.observedRange.zoneId, 'Asia/Tokyo')
    assert.ok(zero.summary.queriedAt)
    assert.equal(zero.complete, true)
    assert.equal(zero.summary.aggregateValueCount, 1)
    assert.equal(zero.__clientToolOutputs.output0[0].load, 0)
  }
})

test('state and connection APIs use independent authorized device routes', async () => {
  const original = request.get
  const paths = []
  request.get = async path => { paths.push(path); return { result: [] } }
  try {
    await iotDeviceDetailRealApi.getDeviceState('device/id')
    await iotDeviceDetailRealApi.getDeviceSessions('device/id')
    assert.deepEqual(paths, ['/device-instance/device%2Fid/state', '/device/instance/device%2Fid/sessions'])
  } finally {
    request.get = original
  }
})

test('agent reads only the authorized stored state of the selected ID, never the live check', async () => {
  const originalPost = request.post
  const originalGet = request.get
  const requests = []
  try {
    request.get = async () => { throw new Error('Unexpected live device request') }
    request.post = async (path, body) => {
      requests.push([path, body])
      return { result: [{ id: 'device/id', state: { value: 'notActive', text: 'Not activated' } }] }
    }
    const start = Date.now()
    const result = await deviceConnectionService.stateGet({ deviceId: ' device/id ' }, { environment: { timeZone: 'Asia/Tokyo' } })
    assert.deepEqual(requests, [['/device-instance/_query/no-paging?paging=false', {
      paging: false, includes: ['id', 'state'], terms: [{ column: 'id', termType: 'in', value: ['device/id'] }],
    }]])
    assert.equal(result.success, true)
    assert.equal(result.data.status.value, 'notActive')
    assert.equal(result.data.status.text, 'Not activated')
    assert.match(result.summary.description, /GMT\+09:00/)
    const receipts = []
    const signal = AbortSignal.abort()
    await deviceConnectionService.stateGet({ deviceId: 'device/id' }, { reportProgress: item => receipts.push(item) })
    await deviceConnectionService.stateGet({ deviceId: 'device/id' }, { signal, reportProgress: item => receipts.push(item) })
    assert.equal(receipts.length, 1)
    assert.doesNotMatch(receipts[0].label, /device\/id/)
    assert.ok(result.data.status.checkedAt >= start && result.data.status.checkedAt <= Date.now())
    const row = { id: 'device/id', state: 'online' }
    for (const response of [
      { result: [] }, { result: [{ ...row, id: 'other' }] }, { result: [row, row] },
      { result: [row, {}] }, { result: [{ ...row, state: { text: 'Online' } }] },
      { result: [{ ...row, state: 'unknown' }] }, { result: { total: 2, data: [row] } },
      { success: false, status: 403, result: [row] },
    ]) {
      request.post = async () => response
      const failed = await deviceConnectionService.stateGet({ deviceId: 'device/id' })
      assert.equal(failed.success, false)
      assert.equal(failed.data.status, undefined)
      assert.equal(failed.status, response.status === 403 ? 'forbidden' : 'unavailable')
    }
  } finally {
    request.post = originalPost
    request.get = originalGet
  }
})

test('detail context reads stored state and current host facts without fetching sessions or metadata', async () => {
  const originalPost = request.post
  const originalSessions = iotDeviceDetailRealApi.getDeviceSessions
  const originalDetail = iotDeviceDetailRealApi.getDeviceDetail
  const calls = []
  let state = 'offline'
  request.post = async (_path, body) => {
    const [id] = body.terms[0].value
    calls.push(id)
    return { result: [{ id, state }] }
  }
  iotDeviceDetailRealApi.getDeviceSessions = async () => { throw new Error('Session query is not part of state/context') }
  iotDeviceDetailRealApi.getDeviceDetail = async () => { throw new Error('Metadata query is not part of state/context') }
  let current = mapApiDevice({ id: 'one', name: 'Original', orgName: 'Org', state: { value: 'online' }, onlineTime: 1000 }, 'project')
  const service = createDeviceDetailAgentService(current, { getDevice: () => current })
  try {
    const first = await service.contextGet()
    assert.equal(first.success, true)
    assert.equal(first.data.status.value, 'offline')
    assert.ok(first.data.status.checkedAt > 0)
    assert.equal('lastSeen' in first.data, false)
    assert.equal(first.data.area, undefined)
    assert.equal(first.data.groupName, undefined)
    assert.equal(first.evidence.supportsAbsenceClaim, false)
    current = {
      ...current, name: 'Refreshed', lastReportAt: 3000,
      areaBindings: [{ areaId: 'a', area: 'Area' }],
      groupBindings: [{ id: 'g', name: 'Group' }],
    }
    state = 'online'
    const refreshed = await service.contextGet()
    assert.equal(refreshed.data.name, 'Refreshed')
    assert.equal(refreshed.data.area, 'Area')
    assert.equal(refreshed.data.groupName, 'Group')
    assert.equal(refreshed.data.lastReportAt, 3000)
    assert.equal(refreshed.data.status.value, 'online')
    current = {
      ...current,
      areaBindings: [...current.areaBindings, { areaId: 'b', area: 'Second area' }],
      groupBindings: [...current.groupBindings, { id: 'h', name: 'Second group' }],
    }
    const multiple = await service.contextGet()
    assert.equal(multiple.data.area, undefined)
    assert.equal(multiple.data.groupName, undefined)
    assert.equal(multiple.evidence.supportsAbsenceClaim, false)
    current = { ...current, id: 'another', name: 'Other device' }
    const isolated = await service.contextGet()
    assert.equal(isolated.data.id, 'one')
    assert.equal(isolated.data.name, 'Original')
    assert.equal(isolated.data.area, undefined)
    assert.deepEqual(calls, ['one', 'one', 'one', 'one'])
  } finally {
    service.dispose()
    request.post = originalPost
    iotDeviceDetailRealApi.getDeviceSessions = originalSessions
    iotDeviceDetailRealApi.getDeviceDetail = originalDetail
  }
})

test('session facts preserve multiple connections, exact communication times and a strict field whitelist', async () => {
  const original = iotDeviceDetailRealApi.getDeviceSessions
  const originalState = iotDeviceDetailRealApi.getDeviceState
  const calls = []
  iotDeviceDetailRealApi.getDeviceSessions = async id => {
    calls.push(id)
    return { result: [
      { serverId: 'private-node', id: 'internal-session', transport: 'TCP', connectTime: 1000, lastCommTime: 3000,
        connections: [{ address: 'remote:1000', metrics: { connectTime: '2000', lastCommTime: '5000', secret: 'hidden' } }] },
      { serverId: 'another-node', transport: 'MQTT', connectTime: 4000, lastCommTime: 6000,
        connections: [{ address: 'remote:2000', metrics: { lastCommTime: 0 } }, { metrics: { lastCommTime: 'invalid' } }] },
    ] }
  }
  iotDeviceDetailRealApi.getDeviceState = async () => { throw new Error('Sessions do not query state') }
  try {
    const result = await deviceConnectionService.connectionSessions({ deviceId: ' one ' }, { environment: { timeZone: 'Asia/Tokyo' } })
    assert.equal(result.success, true)
    assert.equal(result.summary.sessionCount, 2)
    assert.equal(result.summary.connectionCount, 3)
    assert.equal(result.summary.lastCommunicationAt, 6000)
    assert.match(result.summary.lastCommunicationAtText, /09:00:06\.000 GMT\+09:00/)
    assert.match(result.data[0].connectedAtText, /09:00:01\.000 GMT\+09:00/)
    assert.ok(result.summary.queriedAt > 0)
    assert.equal(result.data[0].connections[0].connectedAt, 2000)
    assert.equal(result.data[0].connections[0].lastCommunicationAt, 5000)
    assert.equal(result.data[1].connections[0].lastCommunicationAt, undefined)
    assert.equal('state' in result.summary, false)
    assert.doesNotMatch(JSON.stringify(result), /private-node|internal-session|another-node|hidden|serverId/)
    assert.deepEqual(calls, ['one'])
    const device = mapApiDevice({ id: 'bound' }, 'project')
    const service = createDeviceDetailAgentService(device)
    try {
      await service.connectionSessions({ deviceId: 'another' })
      assert.deepEqual(calls, ['one', 'bound'])
    } finally { service.dispose() }
  } finally {
    iotDeviceDetailRealApi.getDeviceSessions = original
    iotDeviceDetailRealApi.getDeviceState = originalState
  }
})

test('the same device can have a stored online state without a visible live session', async t => {
  const deviceId = 'registered'
  t.mock.method(request, 'post', async () => ({ result: [{ id: deviceId, state: 'online' }] }))
  const sessions = t.mock.method(iotDeviceDetailRealApi, 'getDeviceSessions', async () => ({ result: [] }))
  const stored = await deviceConnectionService.stateGet({ deviceId })
  assert.equal(stored.summary.status, 'online')
  assert.equal(sessions.mock.callCount(), 0)
  const live = await deviceConnectionService.connectionSessions({ deviceId })
  assert.deepEqual(sessions.mock.calls[0].arguments, [deviceId])
  assert.equal(live.summary.deviceId, stored.summary.deviceId)
  assert.equal(live.summary.sessionCount, 0)
  assert.equal(live.evidence.supportsAbsenceClaim, false)
  assert.equal(live.summary.status, undefined)
})

test('empty or missing connection information never establishes offline state or absent reports', async () => {
  const original = iotDeviceDetailRealApi.getDeviceSessions
  try {
    iotDeviceDetailRealApi.getDeviceSessions = async () => ({ result: [] })
    const empty = await queryDeviceConnectionSessions('one')
    assert.equal(empty.success, true)
    assert.equal(empty.status, 'empty')
    assert.equal(empty.evidence.supportsAbsenceClaim, false)
    assert.equal(empty.summary.lastCommunicationAt, undefined)
    iotDeviceDetailRealApi.getDeviceSessions = async () => ({ result: [{ connectTime: 1000, connections: null }] })
    const unknown = await queryDeviceConnectionSessions('one')
    assert.equal(unknown.summary.sessionCount, 1)
    assert.equal(unknown.summary.connectionCount, undefined)
    assert.equal(unknown.summary.lastCommunicationAt, undefined)
    assert.equal(unknown.data[0].lastCommunicationAt, undefined)
    assert.equal(unknown.evidence.supportsAbsenceClaim, false)
  } finally { iotDeviceDetailRealApi.getDeviceSessions = original }
})

test('session output is bounded while counts and latest communication cover the full returned source', async () => {
  const original = iotDeviceDetailRealApi.getDeviceSessions
  iotDeviceDetailRealApi.getDeviceSessions = async () => ({ result: Array.from({ length: 21 }, (_, index) => ({
    connections: Array.from({ length: 21 }, (_, connection) => ({ metrics: { lastCommTime: 1000 + index * 100 + connection } })),
  })) })
  try {
    const result = await queryDeviceConnectionSessions('one')
    assert.equal(result.data.length, 20)
    assert.equal(result.data[0].connections.length, 20)
    assert.equal(result.summary.sessionCount, 21)
    assert.equal(result.summary.connectionCount, 441)
    assert.equal(result.summary.lastCommunicationAt, 3020)
    assert.equal(result.truncated, true)
    assert.equal(result.data[0].truncated, true)
  } finally { iotDeviceDetailRealApi.getDeviceSessions = original }
})

test('permission, state and malformed session failures remain errors instead of stale state or empty sessions', async () => {
  const originalPost = request.post
  const originalSessions = iotDeviceDetailRealApi.getDeviceSessions
  const device = mapApiDevice({ id: 'one', state: { value: 'online' } }, 'project')
  const service = createDeviceDetailAgentService(device)
  try {
    request.post = async () => { throw { status: 403, message: 'Forbidden' } }
    const denied = await service.contextGet()
    assert.equal(denied.success, false)
    assert.equal(denied.status, 'forbidden')
    assert.equal(denied.data.status, undefined)
    iotDeviceDetailRealApi.getDeviceSessions = async () => { throw { status: 403, message: 'Forbidden' } }
    const failed = await queryDeviceConnectionSessions('one')
    assert.equal(failed.success, false)
    assert.notEqual(failed.evidence?.supportsAbsenceClaim, true)
    assert.notEqual(failed.status, 'empty')
    iotDeviceDetailRealApi.getDeviceSessions = async () => ({ success: false, status: 403, result: [{ connectTime: 1000 }] })
    const stale = await queryDeviceConnectionSessions('one')
    assert.equal(stale.status, 'forbidden')
    assert.deepEqual(stale.data, [])
    iotDeviceDetailRealApi.getDeviceSessions = async () => ({ result: {} })
    assert.equal((await queryDeviceConnectionSessions('one')).success, false)
    request.post = async () => ({ result: {} })
    assert.equal((await deviceConnectionService.stateGet({ deviceId: 'one' })).success, false)
    await assert.rejects(() => deviceConnectionService.stateGet({}), /deviceIdRequired/)
    await assert.rejects(() => deviceConnectionService.connectionSessions({}), /deviceIdRequired/)
  } finally {
    service.dispose()
    request.post = originalPost
    iotDeviceDetailRealApi.getDeviceSessions = originalSessions
  }
})

test('general and detail tools expose the same live session scope with separate subject bindings', () => {
  const global = createDeviceAnalysisTools().map(factory => factory.build())
  for (const id of ['device_state_get', 'device_connection_sessions_get']) {
    const serialized = toAiClientToolSessionDefinition(global.find(tool => tool.id === id))
    assert.equal(serialized.inputs.find(input => input.name === 'deviceId').required, true)
  }
  const service = createDeviceDetailAgentService(mapApiDevice({ id: 'one' }, 'project'))
  try {
    const local = createDeviceDetailAgentTools(service).find(tool => tool.id === 'device_connection_sessions_get')
    assert.deepEqual(local.inputs, [])
    assert.ok(local.routing.capabilities.includes('subject.connection.sessions.read'))
    const byId = global.find(tool => tool.id === local.id)
    const routing = tool => toAiClientToolSessionDefinition(tool).expands['x-ai-routing']
    assert.deepEqual(routing(local).intents, routing(byId).intents)
    assert.deepEqual(routing(local).notFor, routing(byId).notFor)
  } finally { service.dispose() }
  const keys = Object.keys(zh).filter(key => key.startsWith('DeviceConnectionAgent.') || key.includes('tools.device_connection_sessions_get.') || key.includes('tools.device_state_get.'))
  for (const key of keys) {
    assert.ok(zh[key], key)
    assert.ok(en[key], key)
  }
  for (const messages of [zh, tw, en, ja]) {
    for (const scope of ['IotGeneralAgent', 'IotDeviceDetailAgent']) {
      assert.ok(messages[scope + '.tools.device_connection_sessions_get.description'])
      assert.ok(messages[scope + '.tools.device_latest_properties.description'])
    }
    assert.ok(messages['IotGeneralAgent.tools.device_search.description'])
    assert.match(messages['IotGeneralAgent.tools.device_state_get.description'], /checkedAt/)
    assert.match(messages['IotDeviceDetailAgent.tools.device_context_get.description'], /checkedAt/)
  }
})

test('access summary uses authorized access data without a live detail lookup or fallback on denial', async t => {
  const device = mapApiDevice({ id: 'one', name: 'Original', accessName: 'Cached' }, 'project')
  const service = createDeviceDetailAgentService(device)
  const detail = t.mock.method(iotDeviceDetailRealApi, 'getDeviceDetail', async () => { throw new Error('live detail') })
  const access = t.mock.method(iotDeviceDetailRealApi, 'getDeviceAccessDetail', async id => ({
    status: 200, success: true, result: { name: 'Gateway ' + id },
  }))
  const config = t.mock.method(iotDeviceDetailRealApi, 'queryDeviceConfig', async () => ({ result: [] }))
  t.mock.method(iotDeviceDetailRealApi, 'existsDevicePrincipalSupport', async () => ({ result: false }))
  const result = await service.accessSummary()
  assert.equal(result.data.access.name, 'Gateway one')
  access.mock.mockImplementation(async () => ({ status: 403, success: false, result: { name: 'Denied' } }))
  const denied = await service.accessSummary()
  assert.equal(denied.success, false)
  assert.doesNotMatch(JSON.stringify(denied), /Cached|Gateway one|Denied/)
  assert.equal(config.mock.callCount(), 1)
  assert.equal(detail.mock.callCount(), 0)
})
