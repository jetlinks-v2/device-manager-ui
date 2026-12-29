import assert from 'node:assert/strict'
import test from 'node:test'
import i18n from '@jetlinks-web-core/locales'
import zh from '../locales/lang/zh.json'
import { createDomainAgentToolResult, bindDomainAgentTimeRange } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { createDeviceDetailAgentTools } from '../views/device/list/agent/deviceDetailAgent.tools.ts'
import { toAiClientToolSessionDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { createDeviceDetailLogService } from '../views/device/list/agent/deviceDetailLog.service.ts'
import { createDeviceDomainTools } from '../views/device/Domain/agentDeviceDomainTools.ts'
import { pageCoverage } from '../views/device/list/agent/deviceDetailAgent.shared.ts'
import { createDeviceDetailAlarmService } from '../views/device/list/agent/deviceDetailAlarm.service.ts'
import { iotDeviceDetailRealApi } from '../views/device/list/services/iotDeviceDetailReal.service.ts'
import { readLogPage, createLogPageReader, redactLogContent, legacyDeviceLogRecord, logPreview } from '../views/device/agentTools/deviceLogRecords.ts'
import { LOG_TYPES_BY_DIRECTION } from '../views/device/deviceLogTypes.ts'
import { resolveLogTypes, resolveLegacyLogTypes, normalizeOnlineOfflineTypes } from '../views/device/agentTools/deviceLogFilters.ts'

test('connection aliases remain limited to the legacy contract and connection state summary', () => {
  assert.deepEqual(normalizeOnlineOfflineTypes('disconnect'), ['offline'])
  assert.deepEqual(resolveLegacyLogTypes({ type: 'up,disconnect' }), ['online', 'offline'])
  assert.deepEqual(resolveLogTypes({ type: 'disconnect' }), ['disconnect'])
  assert.deepEqual(resolveLegacyLogTypes({ type: 'disconnect', direction: 'down' }), ['disconnect'])
  assert.throws(() => resolveLogTypes({ type: 'up' }), { code: 'ENUM_UNSUPPORTED' })
})

const service = createDeviceDetailLogService({ id: 'asset-1' })
const range = { timeRange: 'custom', startTime: 1797157799361, endTime: 1797244199361 }

const connectionTool = 'device_online_offline_summary'
const home = createDeviceDomainTools().find(tool => tool.id === connectionTool)
const deviceContext = { currentRoute: {}, findMenu: code => code === 'device/Instance' ? { code } : undefined }
const readConnection = (userMessage) => home.execute({ ...range, deviceId: 'asset-1' }, deviceContext, {
  environment: { timeZone: 'Asia/Tokyo', turnStartedAt: range.endTime + 60000 },
  executionContext: { locale: 'zh', userMessage },
})

function storedDevice(t, device) {
  t.mock.method(i18n.global, 't', (key, args) => String(zh[key] ?? key).replace(/\{(\d+)\}/g, (_, i) => args[i]))
  return t.mock.method(iotDeviceDetailRealApi, 'getStoredDeviceModel', async id => {
    assert.equal(id, 'asset-1')
    return { success: true, status: 200, result: device }
  })
}

test('only the home tool requires a single authorized device and it rechecks the menu before reading', async t => {
  const model = storedDevice(t, {})
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => assert.fail('unexpected query'))
  assert.equal(createDeviceDomainTools({ includeDeviceTools: false }).some(tool => tool.id === connectionTool), false)
  const detail = createDeviceDetailAgentTools(service).find(tool => tool.id === connectionTool)
  assert.equal(detail.inputs.some(input => input.id === 'deviceId'), false)
  assert.equal(home.inputs.find(input => input.id === 'deviceId').required, true)
  assert.equal(home.annotations.readOnlyHint, true)
  for (const deviceId of [undefined, ['asset-1', 'asset-2']]) {
    await assert.rejects(home.execute({ ...range, deviceId }, deviceContext), { code: 'device.device_id_required' })
  }
  await assert.rejects(home.execute({ ...range, deviceId: 'asset-1' }, { findMenu: () => undefined }))
  assert.equal(model.mock.callCount(), 0)
  assert.equal(query.mock.callCount(), 0)
})

test('home compares the two latest stored events, including reconnection, without exposing log content', async t => {
  const model = storedDevice(t, { id: 'asset-1', name: '一号泵', state: { value: 'online' } })
  let onlineAt = range.endTime
  const offlineAt = range.startTime
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async (deviceId, params) => {
    assert.equal(deviceId, 'asset-1')
    assert.equal(params.pageSize, 1)
    assert.equal(params.pageIndex, 0)
    assert.deepEqual(params.sorts, [{ name: 'timestamp', order: 'desc' }, { name: 'id', order: 'asc' }])
    assert.deepEqual(params.terms[0].value, [range.startTime, range.endTime])
    const type = params.terms[1].value
    const timestamp = type === 'online' ? onlineAt : offlineAt
    return { result: { total: 3, data: [{ deviceId, timestamp, type: { value: type }, content: 'private payload' }] } }
  })
  const result = await readConnection()
  assert.equal(model.mock.callCount(), 1)
  assert.equal(query.mock.callCount(), 2)
  assert.deepEqual(result.summary, {
    description: result.evidence.claims[0].value, queriedAt: result.summary.queriedAt,
    deviceId: 'asset-1', deviceName: '一号泵', storedState: 'online', onlineCount: 3, offlineCount: 3,
    onlineAt, offlineAt, lastStoredEvent: 'online', sinceOfflineMs: 86400000,
  })
  const [binding] = result.outputBindings
  assert.equal(binding.label, '一号泵')
  assert.deepEqual(binding.requestedRange, { start: offlineAt, end: onlineAt, zoneId: 'Asia/Tokyo', label: 'custom' })
  const [claim] = result.evidence.claims
  assert.equal(claim.binding, binding.name)
  assert.equal(claim.role, 'summary')
  assert.equal(claim.visibility, 'user')
  assert.match(claim.value, /一号泵.*19:29:59\.361.*Asia\/Tokyo.*上线 3 次.*离线 3 次/)
  assert.match(claim.value, /最近已存事件为上线.*24:00:00\.000.*不代表持续离线.*已存连接状态为在线/)
  assert.match(result.summary.queriedAt, /GMT\+09:00/)
  assert.ok(claim.value.includes(result.summary.queriedAt))
  assert.doesNotMatch(claim.value, /asset-1/)
  assert.equal(JSON.stringify(result).includes('private payload'), false)
  onlineAt = offlineAt
  const tie = await readConnection()
  assert.equal(tie.summary.lastStoredEvent, undefined)
  assert.match(tie.evidence.claims[0].value, /同刻.*无法判定先后/)
})

test('empty stored logs do not establish an outage and incomplete, denied or misbound pages cannot prove zero', async t => {
  storedDevice(t, { id: 'asset-1', name: '一号泵', state: 'offline' })
  let offline = { total: 0, data: [] }
  t.mock.method(iotDeviceDetailRealApi, 'queryLog', async (_, params) =>
    params.terms[1].value === 'offline' ? offline : { total: 0, data: [] })
  const empty = await readConnection()
  assert.equal(empty.summary.offlineCount, 0)
  assert.equal(empty.summary.lastStoredEvent, undefined)
  assert.equal(empty.summary.sinceOfflineMs, undefined)
  assert.match(empty.evidence.claims[0].value, /上线 0 次.*未记录.*离线 0 次.*未记录.*已存连接状态为离线/)
  assert.doesNotMatch(empty.evidence.claims[0].value, /同刻|相隔|最近已存事件为/)
  assert.equal(empty.evidence.supportsAbsenceClaim, false)
  const row = { deviceId: 'asset-1', type: 'offline', timestamp: range.endTime }
  offline = { total: 1, data: [row] }
  const atEnd = await readConnection()
  assert.equal(atEnd.summary.sinceOfflineMs, 0)
  assert.equal(atEnd.summary.description, atEnd.evidence.claims[0].value)
  assert.match(atEnd.evidence.claims[0].value, /最近已存事件为离线.*00:00:00\.000/)
  for (offline of [
    { data: [] }, { total: 1, data: [] }, { success: false, status: 403, result: { total: 0, data: [] } },
    ...[{ deviceId: 'other' }, { timestamp: range.endTime + 1 }, { type: 'online' }].map(change => ({ total: 1, data: [{ ...row, ...change }] })),
  ]) await assert.rejects(readConnection())
})

test('only the authorized subject or an explicit matching identifier may label the stored event summary', async t => {
  const device = { id: 'asset-1', name: 'asset-1' }
  storedDevice(t, device)
  t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({ total: 0, data: [] }))
  assert.equal((await readConnection('asset-10')).evidence.claims, undefined)
  assert.equal((await readConnection('asset-1')).evidence.claims[0].label, 'asset-1')
  device.id = 'other'
  await assert.rejects(readConnection('asset-1'), /ID mismatch/)
})

const getStream = async () => {
  const result = await service.logsQuery({ ...range, mode: 'all', order: 'asc', direction: 'up' })
  assert.equal(result.success, true)
  assert.deepEqual(result.scope.subject, { type: 'device', id: 'asset-1' })
  if (Array.isArray(result.data)) throw new Error('Expected a resource')
  return result.data
}

test('time-scoped tools publish the same typed range binding and keep page reads', () => {
  const tools = createDeviceDetailAgentTools(new Proxy({}, { get: () => async () => ({}) }))
  for (const id of ['device_logs_query', 'device_logs_summary', 'device_event_query', 'device_property_raw_records']) {
    const tool = tools.find(item => item.id === id)
    assert.equal(tool.routing?.temporalArgumentBinding?.startArgument, 'startTime')
    assert.equal(tool.routing?.temporalArgumentBinding?.endArgument, 'endTime')
  }
  const logs = tools.find(item => item.id === 'device_logs_query')
  const args = logs.inputs?.map(item => item.id)
  const [preview, source] = logs.routing.producerPorts
  assert.equal(preview.mediaType, 'application/json')
  assert.equal(source.audience, 'reusable-source')
  assert.equal(source.mediaType, 'application/x-ndjson')
  const [pageOutput, fullOutput] = logs._meta.clientToolContract.outputs
  assert.equal(pageOutput.recordPath, '$')
  assert.equal(pageOutput.audience, 'model-evidence')
  assert.deepEqual(pageOutput.fields.map(field => field.name), ['timestamp', 'typeText'])
  assert.equal(pageOutput.fields[1].role, 'state')
  assert.equal(fullOutput.fields.some(field => field.name === 'typeText'), false)
  assert.equal(pageOutput.fields[0].encoding, 'epoch-millis')
  assert.equal(logs._meta.clientToolContract.outputs[1].recordPath, '$')
  for (const arg of ['type', 'pageIndex', 'pageSize', 'order', 'mode', 'direction']) assert.ok(args?.includes(arg))
})

test('invalid log filters fail before a request, while empty evidence can explicitly disclaim coverage', async t => {
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({ total: 0, data: [] }))
  await assert.rejects(service.logsQuery({ ...range, type: 'not-a-log-type' }), { code: 'ENUM_UNSUPPORTED' })
  await assert.rejects(service.logsSummary({ ...range, direction: 'up', type: 'writeProperty' }), { code: 'ENUM_UNSUPPORTED' })
  await assert.rejects(service.logsQuery({ ...range, direction: 'invalid', mode: 'all' }), { code: 'ENUM_UNSUPPORTED' })
  assert.equal(query.mock.callCount(), 0)
  const result = await service.logsQuery({ ...range, direction: 'down', pageSize: 10 })
  assert.deepEqual(result.data, [])
  assert.equal(result.outputBindings[0].recordCount, 0)
  assert.equal(result.evidence?.supportsAbsenceClaim, true)
  assert.deepEqual(query.mock.calls[0].arguments[1].terms[1].value, LOG_TYPES_BY_DIRECTION.down)
  const empty = createDomainAgentToolResult({ domain: 'device', summary: {}, data: [], supportsAbsenceClaim: false })
  assert.equal(empty.success, true)
  assert.equal(empty.complete, false)
  assert.equal(empty.evidence?.requestSatisfied, false)
  assert.equal(empty.evidence?.exhaustive, false)
})

test('records stream consumes pages in source order without clipping or exposing credentials', async t => {
  const payload = 'a'.repeat(1800)
  const signal = new AbortController().signal
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async (id, params, abort) => {
    assert.equal(id, 'asset-1')
    assert.deepEqual(params.terms[0].value, [range.startTime, range.endTime])
    assert.deepEqual(params.terms[1].value, LOG_TYPES_BY_DIRECTION.up)
    assert.deepEqual(params.sorts, [{ name: 'timestamp', order: 'asc' }, { name: 'id', order: 'asc' }])
    assert.equal(abort, signal)
    const start = params.pageIndex * params.pageSize
    return { result: { total: 502, data: Array.from({ length: Math.min(params.pageSize, 502 - start) },
      (_, i) => ({ id: String(start + i), timestamp: range.startTime + start + i,
        type: { value: 'reportProperty' }, content: { payload, token: 'private' } })) } }
  })
  const stream = await getStream()
  assert.equal(query.mock.callCount(), 0)
  const ids = []
  await stream.source.consume(async (item) => {
    ids.push(item.id)
    assert.equal(item.type, 'reportProperty')
    assert.deepEqual(JSON.parse(item.content), { payload, token: '***' })
  }, { signal })
  assert.deepEqual(ids, Array.from({ length: 502 }, (_, i) => String(i)))
  assert.equal(query.mock.callCount(), 2)
})

test('unstable or aborted reads cannot become an exhaustive record source', async t => {
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({
    total: 2, data: [{ id: 'dup' }, { id: 'dup' }],
  }))
  const stream = await getStream()
  await assert.rejects(stream.source.consume(async () => {}, { signal: new AbortController().signal }), /incompleteLogRecords/)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(stream.source.consume(async () => {}, { signal: controller.signal }), { name: 'AbortError' })
  assert.equal(query.mock.callCount(), 1)
})

test('a turn clock freezes relative ranges but does not overwrite explicit or legacy windows', () => {
  const args = { timeRange: '24h', keyword: 'example' }
  assert.deepEqual(bindDomainAgentTimeRange(args, range.endTime), { ...range, keyword: 'example' })
  for (const [timeRange, days] of [['7d', 7], ['30d', 30]]) {
    const result = bindDomainAgentTimeRange({ timeRange }, range.endTime)
    assert.equal(result.endTime, range.endTime)
    assert.equal(result.startTime, range.endTime - days * 86400000)
  }
  assert.equal(bindDomainAgentTimeRange(range, range.endTime + 5000), range)
  assert.equal(bindDomainAgentTimeRange(args), args)
  assert.throws(() => bindDomainAgentTimeRange({ ...args, startTime: range.startTime }, range.endTime))
})

test('the full output binds a typed record stream to the current user turn', async () => {
  const tools = createDeviceDetailAgentTools(new Proxy(service, { get: (target, key) => target[key] || (async () => ({})) }))
  const tool = tools.find(item => item.id === 'device_logs_query')
  const result = await tool.execute({ mode: 'all', direction: 'up', order: 'asc', timeRange: '24h' }, {},
    { id: 'records-call', toolName: tool.id, environment: { turnStartedAt: range.endTime } })
  assert.equal(result.evidence.warnings.length, 1)
  assert.equal(result.summary.coverage, result.evidence.warnings[0])
  assert.equal(result.data.limits.previewLimit, 0)
  assert.equal(result.data.schema.properties.type['x-ai-role'], 'state')
  assert.equal(result.data.schema.properties.content['x-ai-role'], undefined)
  assert.equal(result.data.bindingName, 'log-source')
  assert.equal(result.data.recordPath, '$')
  assert.equal(result.data.timeRange.start, range.startTime)
  assert.equal(result.data.timeRange.end, range.endTime)
  assert.equal(result.data.fields.find(item => item.name === 'timestamp').encoding, 'epoch-millis')
  assert.equal(result.data.ordering.keys[0].direction, 'asc')
})

test('a fulfilled page and an exhaustive result are separate facts for every paged reader', () => {
  for (const [total, index, count, satisfied, next] of [
    [5, 0, 2, true, 1], [5, 1, 2, true, 2], [5, 2, 1, true, undefined],
    [5, 1, 1, false, 2], [5, 2, 0, false, undefined], [5, 3, 0, false, undefined],
    [0, 0, 0, true, undefined], [0, 1, 0, false, undefined], [undefined, 0, 2, false, 1],
  ]) {
    const data = Array.from({ length: count }, (_, n) => ({ n }))
    const result = createDomainAgentToolResult({
      domain: 'sample', data, summary: {}, ...pageCoverage({ data, total }, index, 2),
    })
    assert.equal(result.evidence.requestSatisfied, satisfied, JSON.stringify({ total, index, count }))
    assert.equal(result.complete, satisfied)
    assert.equal(result.nextPage, next)
    assert.equal(result.evidence.facts?.hasMore, total === undefined ? undefined : next !== undefined)
    assert.equal(result.evidence.exhaustive, index === 0 && count === total)
    if (total > count) assert.equal(result.truncated, true)
  }
})

test('page mode keeps the original envelope, selected binding and current turn', async t => {
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({
    result: { total: '2', data: [{ id: '1', type: { value: 'online', text: 'Connected' }, content: 'a'.repeat(1500) }] },
  }))
  const tools = createDeviceDetailAgentTools(new Proxy(service, { get: (target, key) => target[key] || (async () => ({})) }))
  const tool = tools.find(item => item.id === 'device_logs_query')
  const page = await tool.execute({ timeRange: '24h', pageSize: 1, direction: 'up' }, {},
    { environment: { turnStartedAt: range.endTime } })
  assert.deepEqual(query.mock.calls[0].arguments[1].terms[0].value, [range.startTime, range.endTime])
  assert.deepEqual(page.scope.subject, { type: 'device', id: 'asset-1' })
  assert.equal(page.domain, 'device')
  assert.equal(page.filters.direction, 'up')
  assert.equal(page.total, 2)
  assert.equal(page.nextPage, 1)
  assert.equal(page.data[0].type.value, 'online')
  assert.equal(page.data[0].typeText, 'Connected')
  assert.equal(page.evidence.requestSatisfied, true)
  assert.equal(page.evidence.exhaustive, false)
  assert.equal(page.data[0].content.length, 1203)
  assert.equal(page.complete, page.requestSatisfied)
  assert.equal(page.completeness, 'partial')
  assert.equal(page.outputBindings[0].complete, false)
  assert.deepEqual(page.outputBindings.map(item => [item.name, item.path]), [['log-records', '$.data']])
  assert.equal(page.outputBindings[0].fields[0].role, 'temporal_dimension')
  assert.equal(page.outputBindings[0].truncated, true)
})

test('schema discovery accepts a keyword on the primary reader and keeps the old candidate entry', () => {
  const tools = createDeviceDetailAgentTools(new Proxy({}, { get: () => async () => ({}) }))
  const get = tools.find(tool => tool.id === 'device_model_get')
  const search = tools.find(tool => tool.id === 'device_model_search')
  assert.ok(get.inputs.some(input => input.id === 'keyword'))
  assert.deepEqual(toAiClientToolSessionDefinition(search).expands['x-model-compatibility'], { replacementTool: get.id })
})

test('the page reader covers count and samples while old summary calls retain their envelope', async t => {
  const row = { id: 'item', timestamp: 1700000000123, type: 'online' }
  t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({ total: 7, data: [row] }))
  const tools = createDeviceDetailAgentTools(service)
  const summary = tools.find(item => item.id === 'device_logs_summary')
  const reader = tools.find(item => item.id === 'device_logs_query')
  assert.equal(toAiClientToolSessionDefinition(summary).expands['x-model-compatibility'].replacementTool, reader.id)
  const old = await summary.execute({ ...range, direction: 'up', sampleLimit: 1 })
  const page = await reader.execute({ ...range, direction: 'up', pageSize: 1 })
  assert.equal(page.total, 7)
  assert.equal(page.total, old.data.total)
  assert.equal(page.data[0].timestamp, row.timestamp)
  assert.deepEqual(page.data, old.data.samples)
  assert.equal(page.complete, true)
  assert.equal(page.truncated, true)
  assert.equal(page.exhaustive, false)
})

test('invalid totals, missing pages and changing totals cannot certify a log source', async () => {
  for (const total of [null, undefined, -1, 1.5, false, '', 'invalid', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => readLogPage({ data: [], total }), /incompleteLogRecords/)
  }
  assert.deepEqual(readLogPage({ count: '0', result: [] }), { total: 0, data: [] })
  const read = createLogPageReader(async index => ({ total: index ? 3 : 2, data: [{ id: index }] }))
  await read(0, 1)
  await assert.rejects(read(1, 1), /incompleteLogRecords/)
  await assert.rejects(createLogPageReader(async () => ({ total: 1, data: [] }))(0, 5), /incompleteLogRecords/)
})

test('raw records redact structured secrets before serialization and retain nonsecret content', () => {
  const value = { a: [{ password: 789, ok: true }], authorization: ['private'], token: { nested: 'value' } }
  for (const input of [value, JSON.stringify(value)]) {
    assert.deepEqual(JSON.parse(redactLogContent(input)), {
      a: [{ password: '***', ok: true }], authorization: '***', token: '***',
    })
  }
})

test('page reads preserve the reported total and sort without a second count request', async t => {
  const query = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({
    result: { total: 9, data: [{ id: 'a' }, { id: 'b' }] },
  }))
  const result = await service.logsQuery({ ...range, order: 'asc', pageSize: 2 })
  assert.equal(query.mock.callCount(), 1)
  assert.deepEqual(query.mock.calls[0].arguments[1].sorts, [{ name: 'timestamp', order: 'asc' }, { name: 'id', order: 'asc' }])
  assert.equal(result.total, 9)
  assert.equal(result.summary.returned, 2)
  assert.equal(result.data[0].typeText, undefined)
  assert.equal(result.nextPage, 1)
  assert.equal(result.complete, true)
  assert.equal(result.truncated, true)
  assert.equal(result.exhaustive, false)
  assert.equal(result.evidence.cardinality.totalCount, 9)
})

test('event and alarm pages distinguish a missing total from a confirmed zero', async t => {
  const events = createDeviceDetailLogService({ id: 'asset-1', thingModelMetadata: { events: [{ id: 'start' }] } })
  const alarms = createDeviceDetailAlarmService({ id: 'asset-1' })
  let result = { records: [{ id: 'item' }] }
  t.mock.method(iotDeviceDetailRealApi, 'queryEvent', async () => ({ result }))
  t.mock.method(iotDeviceDetailRealApi, 'queryAlarmByDevice', async () => ({ result }))
  const read = () => Promise.all([
    events.eventQuery({ ...range, eventId: 'start', pageSize: 1 }),
    alarms.alarmRecords({ ...range, pageSize: 1 }),
  ])
  for (const page of await read()) {
    assert.equal(page.data.length, 1)
    assert.equal(page.status, 'partial')
    assert.equal(page.total, undefined)
    assert.equal(page.nextPage, 1)
    assert.equal(page.evidence.cardinality.kind, 'preview')
  }
  for (const total of [undefined, null, false, -1, '', 0.25, '0']) {
    result = { total, data: [] }
    for (const page of await read()) {
      assert.equal(page.total, total === '0' ? 0 : undefined)
      assert.equal(page.evidence.supportsAbsenceClaim, total === '0')
      assert.equal(page.complete, total === '0')
    }
  }
})

test('filtered history never borrows the broader device count', async t => {
  const alarms = createDeviceDetailAlarmService({ id: 'asset-1' })
  t.mock.method(iotDeviceDetailRealApi, 'queryAlarmByDevice', async () => ({ result: { data: [{ id: 'a' }] } }))
  t.mock.method(iotDeviceDetailRealApi, 'queryAlarmRecordLogs', async () => ({ result: { total: 3, data: [{ id: 'b' }] } }))
  const count = t.mock.method(iotDeviceDetailRealApi, 'countAlarmHistoryByDevice', async () => ({ result: 99 }))
  const filtered = await alarms.alarmHistorySummary({ ...range, level: 0 })
  assert.equal(count.mock.callCount(), 0)
  assert.equal(filtered.data.total, undefined)
  assert.equal(filtered.data.records[0].total, 3)
  assert.equal(filtered.complete, false)
  assert.equal((await alarms.alarmHistorySummary(range)).data.total, 99)
  assert.equal(count.mock.callCount(), 1)
})

test('legacy pages with unknown totals keep the rows without certifying coverage', async t => {
  t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({ result: { data: [{ id: 'a' }] } }))
  const page = await service.logsQuery({ ...range, mode: 'page' })
  assert.equal(page.data.length, 1)
  assert.equal(page.total, undefined)
  assert.equal(page.status, 'partial')
  assert.equal(page.complete, false)
  assert.equal(page.outputBindings[0].complete, false)
  await assert.rejects((await getStream()).source.consume(async () => {}, { signal: new AbortController().signal }))
  for (const content of [null, false, 0, undefined]) {
    assert.equal(logPreview(legacyDeviceLogRecord({ content }), 20).content, content)
  }
})

test('full source masks embedded credentials and preserves numeric tokens', async t => {
  const body = '{"id":2056924084996218880,"password":"private","detail":"{\\"token\\":\\"private\\"}"}'
  const contents = ['log ' + body, 'Authorization: Basic private', body, '{"password":"private']
  t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({
    result: { total: contents.length, data: contents.map((content, id) => ({ id, content })) },
  }))
  const rows = []
  await (await getStream()).source.consume(row => rows.push(row), { signal: new AbortController().signal })
  assert.equal(rows.length, contents.length)
  assert.doesNotMatch(JSON.stringify(rows), /private/)
  assert.match(rows[0].content, /"id":2056924084996218880,/)
  assert.match(rows[2].content, /"id":2056924084996218880,/)
})

test('direction uses the published dictionary once and summary cardinality counts the response', async t => {
  const dictionary = t.mock.method(iotDeviceDetailRealApi, 'queryLogsType', async () => ({
    result: [{ value: 'newKind', direction: 'up' }, { value: 'writeProperty', direction: 'down' }],
  }))
  const request = t.mock.method(iotDeviceDetailRealApi, 'queryLog', async () => ({
    result: { total: 100, data: [{ id: 'a' }, { id: 'b' }] },
  }))
  const result = await service.logsSummary({ ...range, direction: 'up' })
  assert.equal(dictionary.mock.callCount(), 1)
  assert.equal(request.mock.calls[0].arguments[1].terms[1].value, 'newKind')
  assert.equal(result.data.total, 100)
  assert.equal(result.evidence.cardinality.returnedCount, 1)
  assert.equal(result.evidence.modelSample.count, 2)
  assert.equal(result.complete, true)
})
