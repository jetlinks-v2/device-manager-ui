import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { request } from '@jetlinks-web/core'
import i18n from '@jetlinks-web-core/locales'
import { toAiClientToolSessionDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import type { AiClientToolOutputField, ClientToolExecutionResult } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'
import zh from '../locales/lang/zh.json'
import en from '../locales/lang/en.json'
import ja from '../locales/lang/ja.json'
import { deviceDashboardHomeAgentProvider } from '../views/device/DashBoard/homeAgentProvider'
import { getIotDeviceScopeTerms } from '../deviceListProvider'

import {
  createDomainAgentAggregateCardinality,
  createDomainAgentToolResult,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'

import { deviceMetricsService } from '../agentCapabilities/deviceAnalysis/deviceMetrics.service.ts'
import { createDeviceAnalysisTools } from '../agentCapabilities/deviceAnalysis/tools.ts'
import { adaptDeviceSearchPage, deviceRecordSet, resolveSearchPage, withDeviceDisplayValues } from '../agentCapabilities/deviceSearchResult'
import tw from '../locales/lang/zh-TW.json'

test('device display values respect the execution locale without rewriting the source dictionary', t => {
  const catalogs: Record<string, Record<string, string>> = { zh, en, ja, 'zh-TW': tw }
  t.mock.method(i18n.global, 't', (key: string, _params: unknown, options?: { locale?: string }) =>
    catalogs[options?.locale ?? 'zh']?.[key] ?? key)
  for (const value of ['disabled', 'offline', 'online']) {
    const state = { value, text: 'from device' }
    for (const [locale, messages] of Object.entries(catalogs)) {
      const record = withDeviceDisplayValues({ state }, locale)
      const key = `IotDeviceDetail.connection.status.${value}`
      assert.ok(messages[key])
      assert.equal(record.stateText, messages[key])
      assert.equal(record.state, state)
      assert.equal(state.text, 'from device')
    }
  }
  assert.equal(withDeviceDisplayValues({ state: { value: 'other', text: 'unmapped' } }, 'ja').stateText, 'unmapped')
  for (const value of ['device', 'gateway', 'childrenDevice']) {
    const deviceType = { value, text: 'from source' }
    for (const [locale, messages] of Object.entries(catalogs)) {
      const result = withDeviceDisplayValues({ deviceType }, locale)
      const key = `IotDeviceList.deviceType.${value}`
      assert.ok(messages[key])
      assert.equal(result.deviceTypeText, messages[key])
      assert.equal(result.deviceType, deviceType)
      assert.equal(deviceType.text, 'from source')
    }
  }
  const custom = { value: 'custom', text: 'vendor type' }
  assert.equal(withDeviceDisplayValues({ deviceType: custom }, 'ja').deviceTypeText, custom.text)
  assert.equal('deviceTypeText' in withDeviceDisplayValues({ deviceType: {} }, 'ja'), false)
})

test('device record counts use the producer label independently of the selected fields', () => {
  const records = deviceRecordSet(() => [])
  assert.equal(records.resolveLabel?.({}, [], [], 'en'), 'UnifiedDeviceList.title')
})

test('search columns translate their declared labels using the execution locale', t => {
  const records = deviceRecordSet(() => [])
  const columns = records.fields ?? []
  assert.deepEqual(columns.map(field => field.name), ['name', 'id', 'stateText', 'productName', 'deviceTypeText'])
  assert.equal(columns[2].label, 'IotGeneralAgent.columns.storedState')
  assert.equal(zh['IotGeneralAgent.columns.storedState'], '已存连接状态（不含变更时间）')
  const translate = t.mock.method(i18n.global, 't')
  for (const [locale, messages] of Object.entries({ zh, 'zh-TW': tw, en, ja })) {
    for (const field of columns) {
      const key = field.label
      assert.ok(key && Object.hasOwn(messages, key), `${locale}: ${field.name}`)
      assert.deepEqual(records.fieldLabels?.(field, locale), { label: key })
      assert.deepEqual(translate.mock.calls.at(-1)?.arguments.slice(-1), [{ locale }])
    }
  }
  assert.equal(records.fieldLabels?.({ ...columns[0], name: 'unknown' }, 'ja'), undefined)
})

const expectPage = <T>(result: ClientToolExecutionResult<T>, outcome: 'success' | 'partial') => {
  if (result.outcome === 'failure') throw new Error(result.failure.message)
  assert.equal(result.outcome, outcome)
  return result
}

test('search retains an authorized page separately from its compact candidates and population', () => {
  const items = ['one', 'two'].map(id => ({
    id, reference: { type: 'device', id }, state: { value: 'offline', text: 'Offline' },
    detailRoute: { params: { id } }, detailLink: '#' + id, markdownLink: '[' + id + '](#' + id + ')',
  }))
  for (const [pageIndex, rows, more] of [[0, items, true], [1, items, true], [2, items.slice(0, 1), false]] as const) {
    const { list, total } = resolveSearchPage({ result: { records: rows, count: '5' } })
    const result = expectPage(adaptDeviceSearchPage({ ok: true, items: list, pageIndex, pageSize: 2, total }), 'success')
    assert.equal(result.requestSatisfied, true)
    assert.equal(result.exhaustive, false)
    assert.equal(result.displayTruncated, true)
    assert.equal(result.supportsAbsenceClaim, false)
    assert.deepEqual(result.facts, { hasMore: more })
    assert.equal(result.summary?.hasMore, more)
    assert.equal(result.summary?.nextPage, more ? pageIndex + 1 : undefined)
    assert.equal(result.data.items, rows)
    assert.deepEqual(result.summary?.items, rows.map(({ detailRoute, detailLink, ...facts }) => facts))
    assert.deepEqual(result.cardinality, { kind: 'record-set', returnedCount: rows.length, recordCount: 5, totalCount: 5 })
  }
})

test('unknown counts, gaps, out-of-range pages and pending organization selection never prove absence', () => {
  const rows = [{ id: 'one' }, { id: 'two' }]
  for (const payload of [rows, { data: [] }, { data: rows, total: '' }, { records: rows, total: 1 },
    { result: { data: rows, total: -1 } }, { data: { records: rows, count: 1.5 } }]) {
    const { list, total } = resolveSearchPage(payload)
    assert.equal(total, undefined)
    const result = expectPage(adaptDeviceSearchPage({ ok: true, items: list, total, pageSize: 2 }), 'partial')
    assert.equal(result.requestSatisfied, false)
    assert.equal(result.exhaustive, false)
    assert.equal(result.supportsAbsenceClaim, false)
    assert.equal(result.facts?.hasMore, undefined)
    assert.equal(result.summary?.total, undefined)
    assert.deepEqual(result.cardinality, { kind: 'preview', displayedCount: list.length })
  }
  for (const [pageIndex, total, items] of [[0, 5, rows.slice(0, 1)], [3, 5, []], [1, 0, []]] as const) {
    const page = expectPage(adaptDeviceSearchPage({ ok: true, pageIndex, pageSize: 2, total, items: [...items] }), 'partial')
    assert.equal(page.requestSatisfied, false)
    assert.equal(page.exhaustive, false)
    assert.equal(page.supportsAbsenceClaim, false)
  }
  const selection = expectPage(adaptDeviceSearchPage({ ok: true, needsOrganizationSelection: true, items: [], total: 0 }), 'partial')
  assert.equal(selection.status, 'needs-selection')
  assert.equal(selection.supportsAbsenceClaim, false)
  assert.equal(selection.cardinality, undefined)
  assert.equal(selection.summary?.total, undefined)
  assert.equal(selection.facts?.hasMore, undefined)
  assert.throws(() => resolveSearchPage({ status: 403, message: 'denied', result: { total: 0, data: [] } }), /denied/)
  assert.throws(() => resolveSearchPage({ success: false, message: 'failed', result: { total: 0, data: [] } }), /failed/)
  assert.throws(() => resolveSearchPage({ result: { total: 0 } }))
})

const stateSummary = {
  total: 500015,
  online: 2,
  nonOnline: 500013,
  offline: 1301,
  disabled: 498712,
  onlineRate: 0,
}

const stateSummaryFields = Object.keys(stateSummary)

const dictionaries: Record<string, Record<string, unknown>> = { zh, 'zh-TW': tw, en, ja }
const checkStateUnits = async (
  t: TestContext,
  fields: AiClientToolOutputField[],
  execute: (locale: string) => Promise<AiClientToolOutputField[]>,
) => {
  const key = 'IotDeviceGroups.unit.device'
  for (const field of fields) assert.equal(field.unitLabel, field.unit === 'count' ? key : undefined)
  t.mock.method(i18n.global, 't', (id: string, _params: unknown, options?: { locale?: string }) =>
    options?.locale ? String(dictionaries[options.locale][id] ?? id) : id)
  for (const [locale, messages] of Object.entries(dictionaries)) {
    assert.ok(messages[key])
    assert.deepEqual(await execute(locale), fields.map(field => ({
      ...field, label: messages[field.label!], ...(field.unit === 'count' ? { unitLabel: messages[key] } : {}),
    })))
  }
}

const deviceContext = (): HomeAgentCapabilityContext => {
  const menu = { code: 'device/Instance', name: 'Devices', title: 'Devices', breadcrumb: [], keywords: [] }
  return {
    currentRoute: {}, menus: [menu], capabilities: [],
    findMenu: value => value === menu.code ? menu : undefined,
    navigateToMenu: () => false, navigateToRoute: () => false,
  }
}

test('dashboard summaries bind the visible population and time buckets to their own output', async t => {
  const context = deviceContext()
  context.findMenu = code => code === 'device/DashBoard' ? { ...context.menus[0], code } : undefined
  const tools = deviceDashboardHomeAgentProvider.getClientTools?.(context)
  t.mock.method(i18n.global, 't', (key: string, args: any, options?: { locale?: string }) =>
    String(dictionaries[options?.locale ?? 'en']?.[key] ?? key).replace(/\{(\d+)\}/g, (_, index) => args[index]))
  let empty = false
  let online: unknown[] = [8]
  const ranges = new Map<string, { from: number, to: number, time: string }>()
  const originalPost = request.post
  request.post = (async (url: string, body: any[]) => {
    if (url === '/device-product/_count') return { status: 200, result: 0 }
    if (url === '/device/instance/_aggregation') return { status: 200, result: [{ state: 'online', total: 3 }] }
    assert.equal(url, '/dashboard/_multi')
    const [{ group, params }] = body
    assert.equal(params.deviceId, undefined)
    ranges.set(group, params)
    return { status: 200, result: empty ? [] : body.flatMap(entry =>
      (entry.group === 'onlineTrend' ? online : [entry.group === 'yesterday' ? 17 : 8]).map((value, i) => ({
        group: entry.group, data: { timeString: `2026-05-01 11:0${i}:00`, value },
      }))) }
  }) as typeof request.post
  try {
    for (const [id, binding, key] of [
      ['device_dashboard_analyze_message_aggregation', 'device-message-trend', 'messageAggregation'],
      ['device_dashboard_get_online_trend', 'device-online-trend', 'onlineTrend'],
      ['device_dashboard_get_overview', 'dashboard-statistics', 'overview'],
    ]) {
      const tool = Array.isArray(tools) && tools.find(item => item.id === id)
      if (!tool || !('execute' in tool)) throw new Error(id)
      const overview = key === 'overview'
      const args = overview ? {} : {
        timeRange: 'custom', startTime: new Date(2026, 4, 1, 11).getTime(), endTime: new Date(2026, 4, 1, 12).getTime(),
      }
      const read = () => tool.execute(args, context, { id, toolName: id, executionContext: { locale: 'zh' } })
      empty = false
      const result = await read()
      const stats = overview ? result.summary.message : result.summary
      assert.equal(stats.deviceScope, 'all')
      assert.deepEqual(stats.groupBy, ['time'])
      assert.equal(result.outputBindings[0].name, binding)
      assert.deepEqual(result.evidence.claims, [{
        id: 'summary', role: 'summary', visibility: 'user', binding,
        label: dictionaries.zh[`DashBoard.homeAgent.tool.${key}.displayName`], value: result.summary.description,
      }])
      assert.match(result.summary.description, /全部可见设备.*(?:时段|分组).*8/)
      if (!overview) {
        assert.match(result.summary.description, /2026-05-01 11:00:00 – 2026-05-01 12:00:00/)
        assert.equal(result.evidence.cardinality.bucketCount, 1)
        if (key === 'onlineTrend') {
          const today = await tool.execute({ timeRange: 'today' }, context, { id, toolName: id })
          assert.equal(today.summary.currentOnline, 8)
          assert.equal(today.summary.yesterdayOnline, 17)
        }
      } else {
        const { device, online, message, description } = result.summary
        assert.match(description, /按当前保存的状态统计，在线 3 台/)
        assert.equal(device.online, 3)
        assert.equal('range' in device, false)
        assert.ok(result.summary.queriedAt)
        assert.ok(description.includes(result.summary.queriedAt))
        assert.equal('current' in online, false)
        assert.equal('yesterday' in online, false)
        for (const [group, range] of [['onlineTrend', online.range], ['messageAggregation', message.todayRange]]) {
          const { from, to, time } = ranges.get(group)!
          assert.deepEqual([range.from, range.to, range.time], [from, to, time])
        }
      }
      empty = true
      const missing = await read()
      assert.match(missing.evidence.claims[0].value, /未返回分时段/)
      if (overview) assert.match(missing.evidence.claims[0].value, /在线 3 台/)
      if (key !== 'messageAggregation') {
        empty = false
        online = [4, null, 0, '4', false]
        const mixed = await read()
        assert.match(mixed.summary.description, /11:02:00 \(0\) · 2026-05-01 11:03:00 \(4\)/)
        assert.doesNotMatch(mixed.summary.description, /11:01:00|11:04:00/)
        assert.deepEqual((overview ? mixed.summary.online : mixed.summary).distribution, { 0: 1, 4: 2 })
        assert.match(mixed.evidence.claims[0].value, /3 个有效分组中，2 个分组有 4 台在线/)
        if (!overview) {
          assert.equal(mixed.evidence.cardinality.bucketCount, 5)
          assert.equal(mixed.evidence.cardinality.populatedBucketCount, 3)
        }
        online = [0, 4]
        assert.match((await read()).summary.description, /没有一种在线台数占比过半/)
        online = [null, 0]
        assert.match((await read()).summary.description, /1 个有效分组中，1 个分组有 0 台在线/)
        online = [null, false]
        const unmeasured = await read()
        assert.match(unmeasured.summary.description, /未返回分时段在线统计的有效值/)
        assert.equal(overview ? unmeasured.summary.online.peak : unmeasured.summary.currentOnline, undefined)
        online = [8]
      }
    }
  } finally {
    request.post = originalPost
  }
})

test('dashboard binds the same device scope to all state measures and the source label', async (t: TestContext) => {
  const context = deviceContext()
  const tools = deviceDashboardHomeAgentProvider.getClientTools?.(context)
  const tool = Array.isArray(tools) && tools.find(item => item.id === 'device_dashboard_get_device_stats')
  if (!tool || !('execute' in tool)) throw new Error('Device statistics tool unavailable')
  const output = tool._meta?.clientToolContract?.outputs[0]
  const general = createDeviceAnalysisTools().find(item => item.id === 'device_get_state_summary')!.build()
  const fields: AiClientToolOutputField[] = output?.fields
  const commonFields: AiClientToolOutputField[] = general._meta?.clientToolContract.outputs[0].fields
  const device = { total: 3, online: 1, nonOnline: 2, offline: 2, disabled: 0, onlineRate: 33.33 }
  assert.equal(output?.shape, 'device.dashboard.statistics')
  assert.equal(output?.recordPath, '$.device')
  assert.deepEqual(fields.map(field => field.name), Object.keys(device))
  const scope = 'DashBoard.homeAgent.tool.deviceStats'
  const [input] = toAiClientToolSessionDefinition(tool).inputs as any[]
  assert.equal(input.id, 'deviceScope')
  assert.equal(input.description, 'IotGeneralAgent.deviceScope')
  assert.equal(input.expands.required, true)
  assert.deepEqual(input.valueType.elements.map((item: any) => item.value), ['iot', 'all'])
  assert.equal(output?.label, 'DashBoard.homeAgent.capability.deviceStats.name')
  assert.deepEqual(fields, commonFields.filter(field => Object.hasOwn(device, field.name)).map(field =>
    field.name === 'total' || field.name === 'offline' ? { ...field, label: `${scope}.${field.name}` } : field))
  assert.equal(commonFields.find(field => field.name === 'offline')?.label, 'IotGeneralAgent.metrics.offlineDevices')
  for (const [locale, messages] of Object.entries(dictionaries)) {
    assert.match(String(messages[input.description]), /\ball\b.*\biot\b/, locale)
    for (const key of [output.label, ...fields.map(field => field.label), `${scope}.description`, `${scope}.help`, `${scope}.scope`, 'UnifiedDeviceList.iotScope']) {
      const message = key && messages[key]
      assert.ok(typeof message === 'string' && message.trim(), `${locale}: ${key}`)
    }
    assert.notEqual(messages[`${scope}.offline`], messages['IotGeneralAgent.metrics.offlineDevices'])
  }
  const originalPost = request.post
  let calls = 0
  let expectedScope = 'all'
  let rows: Array<{ state: string | null; total: number }> = [
    { state: 'offline', total: device.offline }, { state: 'online', total: device.online },
  ]
  request.post = (async (url: string, body: any) => {
    calls++
    assert.equal(url, '/device/instance/_aggregation')
    assert.deepEqual(body.groupBy, [{ column: 'state' }])
    assert.deepEqual(body.columns, [{ column: 'id', alias: 'total', aggregation: 'COUNT' }])
    assert.deepEqual(body.filter.terms.flatMap((item: any) => item.terms),
      expectedScope === 'iot' ? getIotDeviceScopeTerms() : [])
    return { status: 200, result: rows }
  }) as typeof request.post
  try {
    const result = await tool.execute({}, context, { id: 'dashboard-stats-call', toolName: tool.id })
    assert.equal(calls, 1)
    assert.deepEqual(result.__clientToolOutputs.output0, { ok: true, deviceScope: 'all', queriedAt: result.summary.queriedAt, device })
    assert.match(result.summary.queriedAt, /GMT/)
    assert.deepEqual(result.summary.device, device)
    assert.equal(result.evidence.claims, undefined)
    assert.equal(result.outputBindings[0].recordPath, '$.device')
    assert.equal(result.outputBindings[0].label, `${scope}.scope · IotGeneralAgent.queriedAt ${result.summary.queriedAt}`)
    assert.deepEqual(result.outputBindings[0].fields, output?.fields)
    const visible = [
      { accessProvider: 'mqtt-server-gateway', state: 'online' },
      { accessProvider: 'mqtt-server-gateway', state: 'offline' },
      { accessProvider: 'mqtt-server-gateway', state: 'notActive' },
      { accessProvider: 'agent-device-gateway', state: 'online' },
      { accessProvider: 'fixed-media', state: 'offline' },
    ]
    rows = Array.from(Map.groupBy(visible, item => item.state), ([state, items]) => ({ state, total: items.length }))
    const all = await tool.execute({ deviceScope: 'all' }, context, { id: 'all-devices', toolName: tool.id })
    assert.deepEqual(all.summary.device, { total: 5, online: 2, nonOnline: 3, offline: 2, disabled: 1, onlineRate: 40 })
    assert.equal(all.outputBindings[0].label, `${scope}.scope · IotGeneralAgent.queriedAt ${all.summary.queriedAt}`)
    expectedScope = 'iot'
    rows = rows.map(row => ({
      ...row,
      total: visible.filter(item => item.state === row.state && item.accessProvider === 'mqtt-server-gateway').length,
    }))
    const iot = await tool.execute({ deviceScope: 'iot' }, context, { id: 'iot-devices', toolName: tool.id })
    assert.equal(calls, 3)
    assert.equal(iot.summary.deviceScope, 'iot')
    assert.deepEqual(iot.summary.device, { total: 3, online: 1, nonOnline: 2, offline: 1, disabled: 1, onlineRate: 33.33 })
    assert.equal(iot.outputBindings[0].label, `UnifiedDeviceList.iotScope · IotGeneralAgent.queriedAt ${iot.summary.queriedAt}`)
    assert.deepEqual(iot.outputBindings[0].fields, fields)
    await assert.rejects(async () => tool.execute({ deviceScope: 'unknown' }, context, { id: 'bad-scope', toolName: tool.id }))
    assert.equal(calls, 3)
    expectedScope = 'all'
    rows = [{ state: 'online', total: 2 }, { state: 'notActive', total: 1 }, { state: null, total: 2 }]
    const mixed = await tool.execute({}, context, { id: 'mixed', toolName: tool.id })
    assert.deepEqual(mixed.summary.device, { total: 5, online: 2, nonOnline: 3, offline: 0, disabled: 1, onlineRate: 40 })
    rows = []
    await checkStateUnits(t, fields, async locale => {
      const empty = await tool.execute({}, context, { id: 'empty', toolName: tool.id, executionContext: { locale } })
      assert.deepEqual(empty.summary.device, { total: 0, online: 0, nonOnline: 0, offline: 0, disabled: 0, onlineRate: 0 })
      assert.equal(empty.summary.description, dictionaries[locale][`${scope}.help`])
      return empty.outputBindings[0].fields
    })
    assert.equal(calls, 4 + Object.keys(dictionaries).length)
    rows = [{ state: 'online', total: -1 }]
    await assert.rejects(async () => tool.execute({}, context, { id: 'invalid-count', toolName: tool.id }))
    request.post = (async () => ({ status: 403, result: [], message: 'denied' })) as typeof request.post
    await assert.rejects(async () => tool.execute({}, context, { id: 'denied', toolName: tool.id }), /denied/)
    await assert.rejects(async () => tool.execute({ deviceScope: 'iot' }, context, { id: 'iot-denied', toolName: tool.id }), /denied/)
  } finally {
    request.post = originalPost
  }
})

test('device state summary declares exact user-visible fields for terminal narrative evidence', () => {
  const factory = createDeviceAnalysisTools().find(item => item.id === 'device_get_state_summary')
  assert.ok(factory)
  const tool = factory.build()
  assert.ok(!Array.isArray(tool.output))
  const output = tool._meta?.clientToolContract.outputs[0]
  assert.equal(output?.recordPath, '$')

  assert.deepEqual(output?.fields?.map(field => ({
    name: field.name,
    role: field.role,
    type: field.type,
    unit: field.unit,
  })), [
    { name: 'total', role: 'measure', type: 'integer', unit: 'count' },
    { name: 'online', role: 'measure', type: 'integer', unit: 'count' },
    { name: 'nonOnline', role: 'measure', type: 'integer', unit: 'count' },
    { name: 'offline', role: 'measure', type: 'integer', unit: 'count' },
    { name: 'disabled', role: 'measure', type: 'integer', unit: 'count' },
    { name: 'onlineRate', role: 'measure', type: 'number', unit: 'percent' },
  ])
  assert.ok(output?.fields?.every(field => field.label))

  const onlineRate = output?.fields?.find(field => field.name === 'onlineRate')
  assert.equal(onlineRate?.label, 'IotGeneralAgent.metrics.onlineRate')
  assert.equal(onlineRate?.format, 'percent')
  assert.equal(onlineRate?.unit, 'percent')
  assert.equal(onlineRate?.label?.includes('%'), false)

  const trendFactory = createDeviceAnalysisTools().find(item => item.id === 'device_query_online_rate_trend')
  assert.ok(trendFactory)
  const trend = trendFactory.build()
  assert.ok(!Array.isArray(trend.output))
  assert.deepEqual(trend.routing?.resultDeliveries, ['auto'])
  assert.equal(trend.routing?.analyticalCapability?.output?.fieldSet?.mode, 'execution-authored')
  assert.deepEqual(
    trend._meta?.clientToolContract.outputs[0]?.fields?.map(field => field.name),
    ['timestamp'],
  )
})

test('device state summary exposes only authoritative metrics to the model', async (t: TestContext) => {
  const originalPost = request.post
  let calls = 0
  request.post = (async (url: string, body: any) => {
    calls++
    assert.equal(url, '/device/group/device/_summary')
    assert.deepEqual(body.terms, [{ column: 'productId', termType: 'eq', value: 'product-a' }])
    return { status: 200, result: { total: 500015, online: 2, offline: 1301, notActive: 498712, noData: 0, onlineRate: 0 } }
  }) as typeof request.post

  try {
    const factory = createDeviceAnalysisTools().find(item => item.id === 'device_get_state_summary')
    assert.ok(factory)
    const tool = factory.build()
    const execute = async (locale?: string) => tool.execute({ productId: 'product-a', productName: 'ignored' }, deviceContext(), {
      id: 'state-summary-call', toolName: tool.id, executionContext: { locale }, environment: { timeZone: 'Asia/Tokyo' },
    }) as any
    const result = await execute()
    const { queriedAt, description, deviceScope, filters, ...metrics } = result.summary
    assert.match(queriedAt, /GMT\+09:00/)
    assert.equal(description, 'DashBoard.homeAgent.tool.deviceStats.help')
    assert.equal(deviceScope, 'all')
    assert.deepEqual(filters, { productId: 'product-a' })
    assert.equal(result.outputBindings[0].label, `IotGeneralAgent.tools.device_get_state_summary.name · IotGeneralAgent.queriedAt ${queriedAt}`)
    const modelVisibleValues = [
      metrics,
      result.__clientToolOutputs?.output0,
      result.evidence?.facts,
    ]

    assert.equal(result.success, true)
    assert.equal(calls, 1)
    for (const value of modelVisibleValues) {
      assert.deepEqual(Object.keys(value || {}), stateSummaryFields)
      assert.equal(Object.hasOwn(value || {}, 'snapshotAt'), false)
      assert.deepEqual(value, stateSummary)
    }
    assert.deepEqual(result.outputBindings?.[0]?.fields?.map((field: any) => field.name), stateSummaryFields)
    await checkStateUnits(t, result.outputBindings[0].fields, async locale => (await execute(locale)).outputBindings[0].fields)
  } finally {
    request.post = originalPost
  }
})

test('older state summaries do not mix a second count into the current observation', async t => {
  let result: Record<string, unknown> = { deviceCount: 17, online: 8, offline: 3 }
  const calls = t.mock.method(request, 'post', async () => ({ status: 200, result }))
  const summary = await deviceMetricsService.stateSummary({})
  assert.equal(summary.data.nonOnline, 9)
  assert.equal(summary.data.disabled, undefined)
  assert.equal(calls.mock.callCount(), 1)
  for (const invalid of [{ total: 17, offline: 3 }, { total: 17, online: 16, offline: 3 }]) {
    result = invalid
    assert.equal((await deviceMetricsService.stateSummary({})).success, false)
  }
})

test('device trend tools compile as execution-authored and emit exhaustive series bindings', async t => {
  t.mock.method(i18n.global, 't', (key: string, _params: unknown, options?: { locale?: string }) =>
    options?.locale === 'en' ? dictionaries.en[key] ?? key : key)
  const points = [
    { label: '09-08', value: 80, timestamp: 1_700_000_000_000 },
    { label: '09-09', value: 81, timestamp: 1_700_086_400_000 },
  ]
  const originalOnlineRateTrend = deviceMetricsService.onlineRateTrend
  const originalMessageTrend = deviceMetricsService.messageTrend
  const completeSeries = async (metric: string) => createDomainAgentToolResult({
    domain: 'device',
    timeRange: { start: 1_700_000_000_000, end: 1_700_086_400_000 },
    summary: { metric },
    data: { metric, points },
    cardinality: createDomainAgentAggregateCardinality({
      bucketCount: 2,
      populatedBucketCount: 2,
      measurementCount: 2,
    }),
    requestSatisfied: true,
    exhaustive: true,
  })
  deviceMetricsService.onlineRateTrend = async () => completeSeries('onlineRate')
  deviceMetricsService.messageTrend = async () => completeSeries('uplinkMessages')
  try {
    for (const id of ['device_query_online_rate_trend', 'device_query_message_trend'] as const) {
      const factory = createDeviceAnalysisTools().find(item => item.id === id)
      assert.ok(factory, `${id} missing from device analysis tools`)
      const tool = factory.build()
      assert.equal(tool.routing?.analyticalCapability?.output?.fieldSet?.mode, 'execution-authored')
      const result = await tool.execute(
        { timeRange: '7d' },
        {},
        { id: `${id}-contract`, toolName: id, executionContext: { locale: 'en' } },
      ) as {
        outputBindings?: Array<{
          recordCount?: number
          exhaustive?: boolean
          fields?: Array<{ name?: string; label?: string; format?: string; unit?: string; unitLabel?: string }>
        }>
        evidence?: { exhaustive?: boolean }
      }
      const binding = result.outputBindings?.[0]
      const valueField = binding?.fields?.find(field => field.name === 'value')
      assert.equal(binding?.recordCount, 2, `${id} binding.recordCount`)
      assert.equal(binding?.exhaustive, true, `${id} binding.exhaustive`)
      assert.equal(result.evidence?.exhaustive, true, `${id} evidence.exhaustive`)
      assert.equal(binding?.fields?.find(field => field.name === 'timestamp')?.label, 'Time')
      if (id === 'device_query_online_rate_trend') {
        assert.equal(valueField?.label, 'Online rate')
        assert.equal(valueField?.format, 'percent')
        assert.equal(valueField?.unit, 'percent')
        assert.equal(valueField?.label?.includes('%'), false)
      } else {
        assert.equal(valueField?.label, 'Uplink messages')
        assert.equal(valueField?.unitLabel, 'messages')
      }
    }
  } finally {
    deviceMetricsService.onlineRateTrend = originalOnlineRateTrend
    deviceMetricsService.messageTrend = originalMessageTrend
  }
})

test('health counts and the separately read offline page retain their own scope and coverage', async t => {
  const tool = createDeviceAnalysisTools().find(item => item.id === 'device_health_summary')!.build()
  t.mock.method(i18n.global, 't', (key: string, _args: unknown, options?: { locale?: string }) =>
    String(dictionaries[options?.locale ?? 'zh']?.[key] ?? key))
  let page: Record<string, unknown> = { data: [{ id: 'a', state: 'offline' }], total: 3 }
  t.mock.method(request, 'post', async (url: string, body: any) => {
    const filter = { column: 'productId', termType: 'eq', value: 'p' }
    if (url === '/device/group/device/_summary') {
      assert.deepEqual(body.terms, [filter])
      return { status: 200, result: { total: 10, online: 3, offline: 2, notActive: 5, noData: 0, watch: 2, normal: 8 } }
    }
    assert.equal(url, '/device/instance/_directory')
    assert.deepEqual(body.terms, [filter, { column: 'state', termType: 'eq', value: 'offline' }])
    return page
  })
  const read = () => tool.execute({ productId: 'p', limit: 1 }, deviceContext(), {
    id: 'health', toolName: tool.id, executionContext: { locale: 'ja' }, environment: { timeZone: 'Asia/Tokyo' },
  }) as any
  const result = await read()
  assert.equal(result.success, true)
  assert.match(result.summary.queriedAt, /GMT\+09:00/)
  assert.deepEqual(result.summary.filters, { productId: 'p' })
  assert.equal(result.summary.offline, 2)
  assert.equal(result.summary.nonOnline, 7)
  assert.equal(result.summary.disabled, 5)
  assert.deepEqual(result.summary.offlinePreview, { returned: 1, total: 3 })
  assert.equal(result.exhaustive, false)
  assert.equal(result.__clientToolOutputs.output0.offlineDevices[0].id, 'a')
  for (const key of ['noData', 'watch', 'normal']) {
    assert.equal(key in result.summary || key in result.__clientToolOutputs.output0, false)
  }
  assert.deepEqual(result.evidence.warnings, [ja['IotGeneralAgent.warnings.healthSnapshot']])
  page = { data: [] }
  const unknown = await read()
  assert.equal(unknown.summary.offlinePreview.total, undefined)
  assert.equal(unknown.evidence.supportsAbsenceClaim, false)
  assert.equal(unknown.exhaustive, false)
  page = { status: 403, message: 'denied', result: { data: [], total: 0 } }
  const denied = await read()
  assert.equal(denied.failureDisposition, 'permission/user')
  assert.equal(denied.retryable, false)
})

test('device health summary exposes the offline event without inventing recent activity', () => {
  const factory = createDeviceAnalysisTools().find(item => item.id === 'device_health_summary')
  assert.ok(factory)
  const tool = factory.build()
  assert.ok(!Array.isArray(tool.output))
  const output = tool._meta?.clientToolContract.outputs[0]
  assert.equal(output?.recordPath, '$.offlineDevices')

  assert.deepEqual(output?.fields?.filter((field: { name?: string }) => field.name === 'lastSeen' || field.name === 'lastSeenTimestamp'), [])
  assert.deepEqual(output?.fields?.filter((field: { name?: string }) => field.name === 'offlineAt'), [
    {
      name: 'offlineAt', type: 'timestamp', role: 'temporal_dimension',
      label: 'IotDeviceDetail.connection.field.lastOffline', encoding: 'epoch-millis',
    },
  ])
})
