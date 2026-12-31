import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test, { type TestContext } from 'node:test'

import { request } from '@jetlinks-web/core'
import i18n from '@jetlinks-web-core/locales'
import router from '@jetlinks-web-core/router'
import { toAiClientToolSessionDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { createAiClientToolRuntime } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import type { HomeAgentCapabilityContext } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'

import {
  createDeviceDomainTools,
  DEVICE_DOMAIN_TOOL_IDS,
} from '../views/device/Domain/agentDeviceDomainTools.ts'
import { deviceInstanceHomeAgentProvider } from '../views/device/Instance/homeAgentProvider'
import { getIotDeviceScopeTerms } from '../deviceListProvider'
import { createDeviceDetailClientToolRuntime } from '../views/device/Instance/Detail/clientTools'
import {
  createDeviceSubjectRequiredError,
  DEVICE_DEVICE_ID_REQUIRED_CODE,
  DEVICE_SUBJECT_REQUIRED_CODE,
} from '../views/device/agentTools/deviceSubjectContract.ts'
import {
  createDevicePropertyAggregateTool,
  type DevicePropertyAggregateCopy,
} from '../views/device/agentTools/propertyAggregateTool.ts'

const createContext = (menuCodes = ['device/Instance', 'device/Product']): HomeAgentCapabilityContext => {
  const menus = menuCodes.map(code => ({
    code, name: code, title: code, breadcrumb: [], keywords: [],
  }))
  return {
    currentRoute: {},
    menus,
    capabilities: [],
    findMenu: value => menus.find(menu => menu.code === value),
    navigateToMenu: () => { throw new Error('Unexpected navigation') },
    navigateToRoute: () => { throw new Error('Unexpected navigation') },
  }
}

const tools = createDeviceDomainTools()
const callTool = (id: string, args: Record<string, unknown>, context = createContext(), turnStartedAt?: number) => {
  const tool = tools.find(candidate => candidate.id === id)
  assert.ok(tool, `Missing tool ${id}`)
  return tool.execute(args, context, { id: `${id}-call`, toolName: id, environment: { turnStartedAt } })
}

const isRequiredFailure = (code: string, message: string) => (error: unknown) => {
  assert.ok(error instanceof Error)
  assert.equal(error.message, message)
  assert.equal((error as any).code, code)
  assert.equal((error as any).failureDisposition, 'request')
  assert.equal((error as any).recoveryAction, 'repair')
  assert.equal((error as any).retryable, false)
  assert.equal((error as any).repair.maxAttempts, 1)
  assert.equal((error as any).details, undefined)
  return true
}

test('missing subjects declare an inclusive device-or-product repair schema without workflow instructions', () => {
  const error = createDeviceSubjectRequiredError('subject', 'Subject required')
  assert.ok(isRequiredFailure(DEVICE_SUBJECT_REQUIRED_CODE, 'Subject required')(error))
  assert.deepEqual(error.repair, {
    maxAttempts: 1,
    requiredInput: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', minLength: 1, pattern: '\\S' },
        productId: { type: 'string', minLength: 1, pattern: '\\S' },
      },
      anyOf: [{ required: ['deviceId'] }, { required: ['productId'] }],
    },
  })
})

test('device-only failures retain caller copy and require a nonblank device ID', () => {
  const message = 'Missing device identifier'
  const error = createDeviceSubjectRequiredError('deviceId', message)
  assert.ok(isRequiredFailure(DEVICE_DEVICE_ID_REQUIRED_CODE, message)(error))
  assert.equal(error.repair.field, 'deviceId')
  const schema = error.repair.requiredInput
  assert.ok('required' in schema)
  assert.deepEqual(schema.required, ['deviceId'])
  assert.deepEqual(Object.keys(schema.properties), ['deviceId'])
  const pattern = new RegExp(schema.properties.deviceId.pattern)
  assert.equal(pattern.test(' \t\n'), false)
  assert.equal(pattern.test(' device-1 '), true)
})

test('home model discovery requires one subject and keeps dual IDs valid', () => {
  for (const id of [DEVICE_DOMAIN_TOOL_IDS.modelGet, DEVICE_DOMAIN_TOOL_IDS.metadataSearch]) {
    const tool = tools.find(item => item.id === id)!
    const wire: Pick<typeof tool, 'expands'> = JSON.parse(JSON.stringify(toAiClientToolSessionDefinition(tool)))
    const schema = wire.expands?._schema as typeof tool.parameterSchema
    assert.deepEqual(schema?.oneOf?.map(({ required, not }) => ({ required, not })), [
      { required: ['deviceId'], not: undefined },
      { required: ['productId'], not: { anyOf: [{ required: ['deviceId'] }] } },
    ])
  }
})

test('both model tools classify absent and blank device/product identifiers consistently', async () => {
  for (const id of [DEVICE_DOMAIN_TOOL_IDS.modelGet, DEVICE_DOMAIN_TOOL_IDS.metadataSearch]) {
    for (const args of [{}, { deviceId: ' \t', productId: '\n' }, { subjectType: 'product' }]) {
      await assert.rejects(
        () => callTool(id, args),
        isRequiredFailure(DEVICE_SUBJECT_REQUIRED_CODE, 'Domain.homeAgent.tool.common.subjectIdRequired'),
      )
    }
  }
})

test('property counts advertise integer bounds that match the existing read limits', () => {
  for (const [id, input, max] of [
    [DEVICE_DOMAIN_TOOL_IDS.modelGet, 'limit', 120],
    [DEVICE_DOMAIN_TOOL_IDS.metadataSearch, 'limit', 100],
    [DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, 'limit', 30],
    [DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, 'sampleLimit', 10],
    [DEVICE_DOMAIN_TOOL_IDS.propertyHistory, 'limit', 50],
  ] as const) {
    const field = tools.find(tool => tool.id === id)?.inputs?.find(field => field.id === input)
    assert.deepEqual(field?.valueType, { type: 'int', min: input === 'sampleLimit' ? 0 : 1, max }, id)
  }
})

const dataToolIds = [
  DEVICE_DOMAIN_TOOL_IDS.propertySnapshot,
  DEVICE_DOMAIN_TOOL_IDS.latestProperties,
  DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary,
  DEVICE_DOMAIN_TOOL_IDS.propertyHistory,
  DEVICE_DOMAIN_TOOL_IDS.propertyAggregate,
]

test('device data tools classify unresolved device identifiers before property/time queries', async () => {
  for (const id of dataToolIds) {
    for (const args of [{}, { deviceId: ' \n', propertyId: 'temperature' }]) {
      await assert.rejects(
        () => callTool(id, args),
        isRequiredFailure(DEVICE_DEVICE_ID_REQUIRED_CODE, 'Domain.homeAgent.tool.common.deviceIdMissing'),
      )
    }
  }
})

test('device data tools keep permission failures ahead of missing-argument repair', async () => {
  for (const id of dataToolIds) {
    await assert.rejects(() => callTool(id, {}, createContext([])), (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal(error.message, 'Domain.homeAgent.tool.common.noDevicePermission')
      assert.equal((error as any).repair, undefined)
      return true
    })
  }
})

test('model tools still select device or product permissions independently for nonblank IDs', async () => {
  for (const id of [DEVICE_DOMAIN_TOOL_IDS.modelGet, DEVICE_DOMAIN_TOOL_IDS.metadataSearch]) {
    await assert.rejects(
      () => callTool(id, { productId: ' product-1 ' }, createContext(['device/Instance'])),
      { message: 'Domain.homeAgent.tool.common.noProductPermission' },
    )
    await assert.rejects(
      () => callTool(id, { deviceId: ' device-1 ' }, createContext(['device/Product'])),
      { message: 'Domain.homeAgent.tool.common.noDevicePermission' },
    )
    // A valid ID reaches the existing HTTP boundary, not the missing-subject branch.
    await assert.rejects(
      () => callTool(id, { productId: ' product-1 ' }),
      { message: 'Node declaration test transport is unavailable' },
    )
  }
})

test('model tools trim accepted identifiers without changing successful model results', async () => {
  const originalGet = request.get
  const paths: string[] = []
  const metadata = { properties: [{ id: 'temperature', valueType: { type: 'double' } }] }
  request.get = (async (url: string) => {
    paths.push(url)
    return { success: true, result: { id: url.startsWith('/device-product/') ? 'product-1' : 'device-1', metadata } }
  }) as typeof request.get
  try {
    for (const [args, expectedPath, expectedType] of [
      [{ deviceId: ' device-1 ' }, '/device-instance/device-1/stored-model', 'device'],
      [{ productId: ' product-1 ' }, '/device-product/product-1', 'product'],
      [{ deviceId: ' device-1 ', productId: ' product-1 ' }, '/device-instance/device-1/stored-model', 'device'],
      [{ subjectType: 'product', deviceId: ' device-1 ', productId: ' product-1 ' }, '/device-product/product-1', 'product'],
    ] as const) {
      const result = await callTool(DEVICE_DOMAIN_TOOL_IDS.modelGet, { ...args, format: 'json' }) as any
      assert.equal(paths.at(-1), expectedPath)
      assert.equal(result.success, true)
      assert.equal(result.summary.subjectType, expectedType)
      assert.equal(result.__clientToolOutputs.output5, undefined)
      const search = await callTool(DEVICE_DOMAIN_TOOL_IDS.metadataSearch, args) as any
      assert.equal(paths.at(-1), expectedPath)
      assert.equal(search.summary.subjectType, expectedType)
      assert.deepEqual(result.__clientToolOutputs.output4, {
        ...metadata, functions: [], events: [], tags: [],
      })
    }
  } finally {
    request.get = originalGet
  }
})

test('model reads and member search share authorized field evidence and filter declared modes before limiting', async () => {
  const originalGet = request.get
  const properties = [
    { id: 'missing', name: 'Unknown' },
    { id: 'readOnly', name: 'Read only', expands: { type: ['read'] } },
    { id: 'formatted', name: 'Display text', expands: { type: 'read/report' } },
    { id: 'one', name: 'Sensor A', valueType: { type: 'double' }, expands: { type: ['read', 'report'] } },
    { id: 'two', name: 'Sensor B', valueType: { type: 'int' }, expands: { type: 'read, report' } },
  ]
  const paths: string[] = []
  request.get = (async (url: string) => {
    paths.push(url)
    return { success: true, result: { id: 'p', name: 'Cold Room', metadata: { properties, events: [{ id: 'e' }] } } }
  }) as typeof request.get
  try {
    const subject = { productId: 'p', access: 'report' }
    for (const toolId of [DEVICE_DOMAIN_TOOL_IDS.modelGet, DEVICE_DOMAIN_TOOL_IDS.metadataSearch]) {
      const page = await callTool(toolId, { ...subject, limit: 1 }) as any
      assert.deepEqual(page.__clientToolOutputs.output0, ['one'])
      assert.equal(page.__clientToolOutputs.output1, undefined)
      const binding = page.outputBindings.find((b: any) => b.shape === 'schema.field-descriptors')
      assert.equal(binding.totalCount, 2)
      assert.equal(binding.recordCount, 1)
      assert.equal(page.evidence.exhaustive, false)
      assert.equal(page.truncated, true)
      assert.equal(page.outputBindings.find((b: any) => b.name === 'subject-property-id').totalCount, undefined)
      const all = await callTool(toolId, subject) as any
      assert.deepEqual(all.__clientToolOutputs.output0, ['one', 'two'])
      assert.equal(all.complete, true)
      assert.equal(all.truncated, false)
      assert.equal(all.summary.subjectId, 'p')
      assert.equal(all.summary.access, 'report')
      const member = all.outputBindings.find((b: any) => b.shape === 'schema.field-descriptors')
      assert.equal(member.totalCount, 2)
      assert.equal(member.label, 'Domain.homeAgent.subject.product · Cold Room · Domain.homeAgent.metadata.properties')
      assert.equal(all.evidence.outputBindings.find((b: any) => b.name === member.name).label, member.label)
      const rows = all.__clientToolOutputs[member.path.split('.').at(-1)]
      assert.deepEqual(rows.map((row: any) => [row.id, row.name, row.valueType, row.access]), [
        ['one', 'Sensor A', 'double', 'read/report'], ['two', 'Sensor B', 'int', 'read, report'],
      ])
      assert.deepEqual(member.fields.map((f: any) => [f.name, f.role]), [
        ['id', 'identifier'], ['name', 'label'], ['valueType', 'label'], ['access', 'label'],
        ['typeName', 'label'], ['description', 'label'], ['unit', 'label'],
      ])
      assert.ok(rows.every((row: any) => row.unit === undefined))
      assert.ok(member.fields.every((f: any) => f.label))
      const empty = await callTool(toolId, { productId: 'p', access: 'write' }) as any
      assert.equal(empty.__clientToolOutputs.output0, undefined)
      assert.equal(empty.evidence.totalCount, 0)
    }
    assert.deepEqual(paths, Array(6).fill('/device-product/p'))
    const exact = await callTool(DEVICE_DOMAIN_TOOL_IDS.metadataSearch, { ...subject, keyword: 'Sensor B', limit: 1 }) as any
    assert.deepEqual(exact.__clientToolOutputs.output0, ['two'])
    assert.equal(exact.evidence.totalCount, 1)
    const legacy = await callTool(DEVICE_DOMAIN_TOOL_IDS.modelGet, { productId: 'p', section: 'properties', format: 'json' }) as any
    assert.deepEqual(legacy.__clientToolOutputs.output4, { properties })
    assert.equal(legacy.__clientToolOutputs.output5[0].access, '')
    const omitted = await callTool(DEVICE_DOMAIN_TOOL_IDS.modelGet, { productId: 'p', access: ' ' }) as any
    assert.equal(omitted.summary.section, 'all')
    assert.deepEqual(omitted.__clientToolOutputs.output0, properties.map(item => item.id))
    assert.deepEqual(omitted.__clientToolOutputs.output1, ['e'])
    assert.equal(omitted.__clientToolOutputs.output5, undefined)
    await assert.rejects(() => callTool(DEVICE_DOMAIN_TOOL_IDS.modelGet, { ...subject, section: 'events' }),
      { code: 'ACCESS_REQUIRES_PROPERTIES' })
    await assert.rejects(() => callTool(DEVICE_DOMAIN_TOOL_IDS.metadataSearch, { productId: 'p', access: 'unsupported' }),
      { code: 'ENUM_UNSUPPORTED' })
  } finally {
    request.get = originalGet
  }
})

test('member binding preserves row order and separates a bounded first read from full coverage', async () => {
  const originalGet = request.get
  const properties = Array.from({ length: 51 }, (_, i) => ({
    id: 'p' + i, name: 'Sample ' + i, valueType: { type: 'double' }, expands: { type: ['report'] },
  }))
  request.get = (async () => ({ success: true, result: { id: 'unit', metadata: { properties } } })) as typeof request.get
  try {
    const args = { deviceId: 'unit', section: 'properties' }
    for (const limit of [undefined, 8, 9, 51, 120]) {
      const result = await callTool(DEVICE_DOMAIN_TOOL_IDS.modelGet, { ...args, limit }) as any
      const count = Math.min(properties.length, limit ?? 40)
      const full = count === properties.length
      const member = result.outputBindings.find((b: any) => b.shape === 'schema.field-descriptors')
      assert.equal(member.label, 'Domain.homeAgent.subject.device · Domain.homeAgent.metadata.properties')
      assert.equal(member.totalCount, properties.length)
      assert.equal(member.recordCount, count)
      assert.equal(result.truncated, !full)
      assert.equal(result.evidence.exhaustive, full)
      assert.equal(result.evidence.facts.hasMore, !full)
      assert.deepEqual(result.__clientToolOutputs.output5.map((item: any) => item.id), properties.slice(0, count).map(item => item.id))
    }
  } finally {
    request.get = originalGet
  }
})

test('latest property coverage follows observed values, not the number of attempted reads', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const latest = (propertyIds?: string[]) => callTool(DEVICE_DOMAIN_TOOL_IDS.latestProperties,
    { deviceId: 'device-1', propertyIds }) as Promise<any>
  try {
    request.get = (async (url: string) => {
      if (url.endsWith('/stored-model')) return { success: true, result: { id: 'device-1', metadata: { properties: [{ id: 'unseen' }] } } }
      if (url.endsWith('/zero')) return { success: true, result: 0 }
      if (url.endsWith('/flag')) return { success: true, result: false }
      throw new Error('no live reading')
    }) as typeof request.get
    request.post = (async (url: string) => {
      if (url.includes('/failed/')) throw new Error('history unavailable')
      const data = url.includes('/saved/') ? [{ timestamp: 42, value: 3 }] : []
      return { success: true, result: { data, total: data.length } }
    }) as typeof request.post

    const unknown = await latest(['guess-a', 'guess-b'])
    assert.equal(unknown.status, 'partial')
    assert.equal(unknown.complete, false)
    assert.equal(unknown.truncated, false)
    assert.deepEqual(unknown.summary, { deviceId: 'device-1', count: 2, successCount: 0 })
    const failed = await latest(['failed'])
    assert.equal(failed.complete, false)
    assert.equal(failed.__clientToolOutputs.output0.data[0].error.message, 'history unavailable')
    const mixed = await latest(['zero', 'failed'])
    assert.equal(mixed.complete, false)
    assert.equal(mixed.summary.successCount, 1)
    assert.equal(mixed.__clientToolOutputs.output0.data[0].value, 0)
    const valid = await latest(['zero', 'flag', 'saved'])
    assert.equal(valid.complete, true)
    assert.equal(valid.summary.successCount, 3)
    assert.deepEqual(valid.__clientToolOutputs.output0.data.map((item: any) => item.value), [0, false, 3])
    assert.equal(valid.__clientToolOutputs.output0.data[2].source, 'history')
    const empty = await latest()
    assert.equal(empty.status, 'empty')
    assert.equal(empty.complete, true)
    assert.equal(empty.summary.count, 1)
    assert.equal(empty.summary.successCount, 0)
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('latest reads honor declared access modes for the selected fields only', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const active: string[] = []
  const history: string[] = []
  const modes = {
    energy: ['report'], switch: ['read', 'report'], counter: ['read'],
    legacy: 'report', unused: ['report'], missing: ['report'], denied: ['report'], unknown: ['report'],
  }
  const properties = Object.entries(modes).map(([id, type]) => ({ id, expands: { type } }))
  Object.assign(properties[0], { valueType: { unit: 'kWh', unitName: '千瓦时' } })
  const latest = (propertyIds: string[]) => callTool(DEVICE_DOMAIN_TOOL_IDS.latestProperties,
    { deviceId: 'device-1', propertyIds }) as Promise<any>
  try {
    request.get = (async (url: string) => {
      if (url.endsWith('/stored-model')) return { success: true, result: { id: 'device-1', metadata: { properties } } }
      const field = url.split('/').pop()!
      active.push(field)
      if (field === 'counter') throw new Error('read failed')
      return { success: true, result: field === 'switch' ? false : 1 }
    }) as typeof request.get
    request.post = (async (url: string, query: any) => {
      const field = url.split('/').at(-2)!
      history.push(field)
      assert.deepEqual(query.sorts, [{ name: 'timestamp', order: 'desc' }])
      assert.equal(query.pageIndex, 0)
      assert.equal(query.pageSize, 1)
      if (field === 'denied') return { success: false, status: 403, message: 'denied' }
      if (field === 'unknown') return { success: true, result: { data: [] } }
      const data = field === 'missing' ? [] : [{ timestamp: 42, value: 0 }]
      return { success: true, result: { data, total: data.length } }
    }) as typeof request.post

    const result = await latest(['energy', 'switch', 'counter', 'legacy'])
    assert.deepEqual(active, ['switch', 'counter', 'legacy'])
    assert.deepEqual(history, ['energy', 'counter'])
    const rows = result.__clientToolOutputs.output0.data
    assert.deepEqual(rows.map((r: any) => [r.propertyId, r.source, r.value]), [
      ['energy', 'history', 0], ['switch', 'read', false], ['counter', 'history', 0], ['legacy', 'read', 1],
    ])
    assert.equal(rows[0].timestamp, 42)
    assert.equal(rows[0].unit, 'kWh')
    assert.equal(rows[0].unitLabel, '千瓦时')
    assert.equal(rows[1].unit, undefined)
    assert.equal(rows[1].timestamp, undefined)
    assert.equal(rows[0].readError, undefined)
    assert.equal(rows[2].readError.message, 'read failed')
    assert.equal(result.summary.successCount, 4)
    assert.equal((await latest(['missing'])).status, 'empty')
    assert.equal((await latest(['unknown'])).status, 'partial')
    const denied = await latest(['denied'])
    assert.equal(denied.status, 'partial')
    assert.equal(denied.complete, false)
    assert.equal(denied.__clientToolOutputs.output0.data[0].error.status, 403)
    assert.deepEqual(active, ['switch', 'counter', 'legacy'])
    assert.deepEqual(history, ['energy', 'counter', 'missing', 'unknown', 'denied'])
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('stored observations require a selection and never trigger live reads or hidden fallback', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const calls: string[] = []
  const queries: string[] = []
  const properties = [
    { id: 'energy', name: 'Energy', expands: { type: ['read'] }, valueType: { unit: 'kWh' } },
    { id: 'flag', expands: { type: ['report', 'read'] } },
    { id: 'command', expands: { type: ['write'] } },
    { id: 'missing' }, { id: 'denied' }, { id: 'undated' }, { id: 'unknownTotal' },
  ]
  const snapshot = (args: Record<string, unknown>) =>
    callTool(DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, { deviceId: 'd1', ...args }) as Promise<any>
  try {
    request.get = (async (url: string) => {
      calls.push(url)
      return { success: true, result: { id: 'd1', metadata: { properties } } }
    }) as typeof request.get
    request.post = (async (url: string, query: any) => {
      const id = url.split('/').at(-2)!
      queries.push(id)
      assert.deepEqual(query.sorts, [{ name: 'timestamp', order: 'desc' }])
      assert.equal(query.pageSize, 1)
      assert.equal(query.pageIndex, 0)
      if (id === 'denied') return { status: 403, success: false, message: 'denied' }
      if (id === 'missing') return { success: true, result: { total: 0, data: [] } }
      if (id === 'unknownTotal') return { success: true, result: { data: [] } }
      const row = id === 'undated' ? { createTime: 99, value: 7 } : { timestamp: 42, value: id === 'flag' ? false : 0 }
      return { success: true, result: { total: 100, data: [row] } }
    }) as typeof request.post
    for (const args of [{}, { propertyIds: [] }, { propertyIds: [' '] }, { limit: 0 }, { limit: 31 },
      { propertyIds: 'energy' }, { propertyIds: ['flag'], limit: 2 }]) {
      await assert.rejects(() => snapshot(args), { code: 'PROPERTY_SELECTION_REQUIRED' })
    }
    assert.deepEqual(queries, [])
    const selected = await snapshot({ propertyIds: ['flag', 'energy', 'flag'] })
    assert.equal(selected.complete, true)
    const [binding] = selected.outputBindings
    assert.equal(binding.recordPath, '$.data')
    assert.deepEqual(binding.fields.map(({ name, type, role, encoding }: any) => [name, type, role, encoding]), [
      ['propertyId', 'string', 'identifier', undefined],
      ['propertyName', 'string', 'label', undefined],
      ['formattedValue', 'string', 'label', undefined],
      ['timestamp', 'timestamp', 'temporal_dimension', 'epoch-millis'],
    ])
    assert.equal(binding.fields[3].label, 'DeviceDetail.agentTools.propertySnapshot.fields.timestamp')
    assert.deepEqual(binding.fields, selected.evidence.outputBindings[0].fields)
    assert.deepEqual(selected.__clientToolOutputs.output0.data.map((row: any) =>
      [row.propertyName, row.formattedValue]), [[undefined, 'false'], ['Energy', '0 kWh']])
    assert.deepEqual(selected.__clientToolOutputs.output0.data.map((row: any) =>
      [row.propertyId, row.value, row.timestamp, row.unit, row.source]), [
      ['flag', false, 42, undefined, 'history'], ['energy', 0, 42, 'kWh', 'history'],
    ])
    const overview = await snapshot({ limit: 1 })
    assert.equal(overview.summary.count, 1)
    assert.deepEqual(queries, ['flag', 'energy', 'energy'])
    const partial = await snapshot({ propertyIds: ['flag', 'command', 'guess', 'denied', 'undated'] })
    assert.equal(partial.complete, false)
    assert.equal(partial.evidence.claims, undefined)
    assert.equal(partial.summary.successCount, 1)
    assert.equal(partial.__clientToolOutputs.output0.data[3].error.status, 403)
    assert.ok(partial.__clientToolOutputs.output0.data.slice(1).every((row: any) => !('formattedValue' in row)))
    const empty = await snapshot({ propertyIds: ['missing'] })
    assert.ok(empty.summary.queriedAt)
    assert.equal(empty.status, 'empty')
    assert.equal(empty.evidence.resultStatus, 'empty')
    assert.equal(empty.evidence.requestSatisfied, true)
    assert.equal(empty.evidence.exhaustive, true)
    assert.equal(empty.summary.count, 1)
    assert.equal(empty.summary.successCount, 0)
    assert.equal(empty.evidence.totalCount, undefined)
    assert.equal(empty.__clientToolOutputs.output0.data[0].success, false)
    assert.equal(empty.__clientToolOutputs.output0.data[0].formattedValue, undefined)
    assert.equal((await snapshot({ propertyIds: ['unknownTotal'] })).status, 'partial')
    assert.deepEqual(queries, ['flag', 'energy', 'energy', 'flag', 'denied', 'undated', 'missing', 'unknownTotal'])
    assert.ok(calls.every(url => url.endsWith('/stored-model')))
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('home snapshot labels only the selected device and excludes mismatched observations', async t => {
  const now = Date.parse('2026-05-03T02:34:56Z')
  t.mock.method(Date, 'now', () => now)
  const originalGet = request.get
  const originalPost = request.post
  const properties = ['level', 'flow', 'power'].map(id => ({ id, name: id.toUpperCase(), expands: { type: ['report'] } }))
  const runtime = createAiClientToolRuntime(tools, { includeHelpTool: false, getContext: () => createContext() })
  const messages = JSON.parse(readFileSync('locales/lang/zh.json', 'utf8'))
  assert.equal(messages['DeviceDetail.agentTools.propertySnapshot.fields.timestamp'], '属性采样时间')
  t.mock.method(i18n.global, 't', (key: string, args: any) =>
    String(messages[key] ?? key).replace(/\{(\d+)\}/g, (_, index) => args[index]))
  const read = (id: string, propertyIds: string[]) => runtime.handleClientToolCall({
    id, toolName: DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, arguments: { deviceId: 'a', propertyIds },
  }) as Promise<any>
  try {
    request.get = (async () => ({ success: true, result: { id: 'a', name: 'Pump A', metadata: { properties } } })) as typeof request.get
    request.post = (async (url: string) => {
      const id = url.split('/').at(-2)
      const row = { deviceId: id === 'flow' ? 'b' : 'a', property: id === 'power' ? 'other' : id, timestamp: 42, value: 0, unit: 'm' }
      return { success: true, result: { total: 1, data: [row] } }
    }) as typeof request.post
    const tool = tools.find(entry => entry.id === DEVICE_DOMAIN_TOOL_IDS.propertySnapshot)!
    const result = await tool.execute({ deviceId: 'a', limit: 3 }, createContext(), {
      id: 'partial', toolName: tool.id, environment: { timeZone: 'Asia/Tokyo', turnStartedAt: now - 60000 },
    }) as any
    assert.match(result.summary.queriedAt, /11:34:56\.000 GMT\+09:00/)
    assert.equal(result.complete, false)
    assert.deepEqual(result.summary, {
      deviceId: 'a', deviceName: 'Pump A', count: 3, successCount: 1, queriedAt: result.summary.queriedAt,
      description: result.evidence.claims[0].value,
    })
    assert.equal(result.outputBindings[0].label, 'Pump A')
    assert.deepEqual(result.__clientToolOutputs.output0.data.map((row: any) =>
      [row.success, row.propertyName, row.timestamp, row.value]), [
      [true, 'LEVEL', 42, 0], [false, undefined, undefined, undefined], [false, undefined, undefined, undefined],
    ])
    const [claim] = result.evidence.claims
    assert.deepEqual(claim, {
      id: 'summary', role: 'summary', visibility: 'user', binding: result.outputBindings[0].name,
      label: 'Pump A', value: claim.value,
    })
    assert.match(claim.value, /Pump A.*3 项属性.*1 项.*\.042 .*LEVEL 0 m.*无法据此确定/)
    assert.doesNotMatch(claim.value, /FLOW|POWER|level/)
    const complete = await read('complete', ['level'])
    assert.deepEqual(complete.evidence.claims, [{
      id: 'summary', role: 'summary', visibility: 'user', binding: complete.outputBindings[0].name,
      label: 'Pump A', value: i18n.global.t('Domain.homeAgent.tool.history.coverage'),
    }])
    assert.equal(complete.evidence.cardinality, undefined)
    assert.equal(complete.summary.description, complete.evidence.claims[0].value)
    assert.ok(complete.summary.queriedAt)
    assert.equal(complete.__clientToolOutputs.output0.data[0].formattedValue, '0 m')
    const missed = await read('mismatch', ['flow', 'power'])
    assert.equal(missed.evidence.requestSatisfied, false)
    assert.equal(missed.evidence.claims.length, 1)
    assert.match(missed.evidence.claims[0].value, /Pump A.*未能核实/)
    assert.doesNotMatch(missed.evidence.claims[0].value, /[0-9]|FLOW|POWER/)
    request.post = (async (url: string) => url.includes('/power/')
      ? { status: 403, success: false }
      : { success: true, result: { total: 1, data: [{ timestamp: 123, value: 98765 }] } }) as typeof request.post
    const tied = await read('tied', ['level', 'flow', 'power'])
    assert.equal(tied.evidence.requestSatisfied, false)
    assert.equal(tied.evidence.claims.length, 1)
    assert.equal(tied.evidence.claims[0].binding, tied.evidence.outputBindings[0].name)
    assert.match(tied.evidence.claims[0].value, /Pump A.*3 项属性.*2 项.*\.123 .*无法据此确定/)
    assert.doesNotMatch(tied.evidence.claims[0].value, /LEVEL|FLOW|POWER|98765|403/)
  } finally {
    runtime.dispose()
    request.get = originalGet
    request.post = originalPost
  }
})

test('one authorized metadata match selects only that property and keeps its sample time', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const properties = [
    { id: 'sensor-1', name: 'Humidity' },
    null,
    { id: ' ', key: 'sensor-2', name: 'Temperature', expands: { type: ['read', 'report'] } },
  ]
  const queries: string[] = []
  const timestamp = 1_700_000_000_000
  try {
    request.get = (async (url: string) => {
      assert.equal(url, '/device-instance/d1/stored-model')
      return { success: true, result: { id: 'd1', metadata: { properties } } }
    }) as typeof request.get
    request.post = (async (url: string, query: any) => {
      queries.push(url)
      assert.deepEqual(query.terms, [])
      assert.equal(query.pageSize, 1)
      return { success: true, result: { total: 2, data: [{ timestamp, createTime: timestamp + 1000, value: 0 }] } }
    }) as typeof request.post
    const matches = await callTool(DEVICE_DOMAIN_TOOL_IDS.metadataSearch, {
      deviceId: 'd1', keyword: 'Temperature', types: ['properties'],
    }) as any
    const propertyIds = matches.__clientToolOutputs.output0
    assert.deepEqual(propertyIds, ['sensor-2'])
    const snapshot = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, { deviceId: 'd1', propertyIds }) as any
    assert.deepEqual(queries, ['/device/instance/d1/property/sensor-2/_query'])
    const { queriedAt, ...summary } = snapshot.summary
    assert.ok(queriedAt)
    assert.deepEqual(summary, { deviceId: 'd1', count: 1, successCount: 1 })
    const rows = snapshot.__clientToolOutputs.output0.data
    assert.deepEqual(rows.map((row: any) => [row.propertyId, row.propertyName, row.value, row.source, row.timestamp]), [
      ['sensor-2', 'Temperature', 0, 'history', timestamp],
    ])
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('stored observations keep per-field times and do not turn nested or clipped data into scalar evidence', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const samples = [
    { timestamp: 43, value: 'ready' },
    { timestamp: 32, value: { nested: 7 } },
    { timestamp: 21, value: 'x'.repeat(2000) },
  ]
  const properties = [{ id: 'status' }, { id: 'payload' }, { id: 'long' }]
  try {
    request.get = (async () => ({ success: true, result: { id: 'd1', metadata: { properties } } })) as typeof request.get
    request.post = (async (url: string) => {
      const index = properties.findIndex(field => field.id === url.split('/').at(-2))
      return { success: true, result: { total: 1, data: [samples[index]] } }
    }) as typeof request.post
    const result = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertySnapshot,
      { deviceId: 'd1', propertyIds: ['long', 'status', 'payload'] }) as any
    assert.equal(result.complete, true)
    const rows = result.__clientToolOutputs.output0.data
    assert.deepEqual(rows.map((row: any) => [row.propertyId, row.timestamp, row.formattedValue]), [
      ['long', 21, undefined], ['status', 43, 'ready'], ['payload', 32, undefined],
    ])
    assert.deepEqual(rows[2].value, samples[1].value)
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('stored and legacy selections retain separate admission and the same device menu boundary', () => {
  const { latestProperties, propertySnapshot } = DEVICE_DOMAIN_TOOL_IDS
  const legacy = tools.find(tool => tool.id === latestProperties)!
  const snapshot = tools.find(tool => tool.id === propertySnapshot)!
  assert.deepEqual(legacy.expands?.['x-model-compatibility'], { replacementTool: propertySnapshot })
  assert.equal(legacy.parameterSchema?.oneOf, undefined)
  assert.equal(legacy.inputs?.find(input => input.id === 'limit')?.valueType, 'int')
  const session: Pick<typeof snapshot, 'inputs' | 'expands'> = JSON.parse(JSON.stringify(toAiClientToolSessionDefinition(snapshot)))
  const schema = session.expands?._schema as typeof snapshot.parameterSchema
  assert.deepEqual(schema?.oneOf?.map(({ required, not }) => ({ required, not })), [
    { required: ['propertyIds'], not: { anyOf: [{ required: ['limit'] }] } },
    { required: ['limit'], not: { anyOf: [{ required: ['propertyIds'] }] } },
  ])
  assert.deepEqual(session.inputs?.find(input => input.id === 'propertyIds')?.valueType, {
    type: 'array', elementType: { type: 'string' }, expands: { maxItems: 30, minItems: 1, uniqueItems: true },
  })
  const productOnly = createDeviceDomainTools({ includeDeviceTools: false })
  assert.equal(productOnly.some(tool => tool.id === latestProperties || tool.id === propertySnapshot), false)
})

test('latest reads stop before property access when the menu or device detail is denied', async () => {
  const originalGet = request.get
  const calls: string[] = []
  const args = { deviceId: 'device-1', propertyIds: ['energy'] }
  try {
    request.get = (async (url: string) => {
      calls.push(url)
      return { success: false, status: 403, message: 'denied' }
    }) as typeof request.get
    await assert.rejects(() => callTool(DEVICE_DOMAIN_TOOL_IDS.latestProperties, args, createContext(['device/Product'])),
      { message: 'Domain.homeAgent.tool.common.noDevicePermission' })
    assert.deepEqual(calls, [])
    await assert.rejects(() => callTool(DEVICE_DOMAIN_TOOL_IDS.latestProperties, args), { message: 'denied' })
    assert.deepEqual(calls, ['/device-instance/device-1/stored-model'])
    await assert.rejects(() => callTool(DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, args), { message: 'denied' })
    assert.deepEqual(calls, Array(2).fill('/device-instance/device-1/stored-model'))
  } finally {
    request.get = originalGet
  }
})

test('detail reads use the current instance metadata and keep observation times', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const calls: string[] = []
  const runtime = createDeviceDetailClientToolRuntime(() => ({
    id: 'detail-1',
    metadata: JSON.stringify({ properties: [{ id: 'level', expands: { type: ['report'] } }] }),
  }))
  try {
    request.get = (async (url: string) => {
      calls.push(url)
      throw new Error('unexpected read')
    }) as typeof request.get
    request.post = (async (url: string) => {
      calls.push(url)
      return { success: true, result: { data: [{ timestamp: 42, value: 0 }], total: 1 } }
    }) as typeof request.post
    const result = await runtime.handleClientToolCall({
      id: 'detail-read-1', toolName: DEVICE_DOMAIN_TOOL_IDS.latestProperties, arguments: { propertyIds: ['level'] },
    }) as any
    assert.deepEqual(calls, ['/device/instance/detail-1/property/level/_query'])
    const row = result.__clientToolOutputs.output0.data[0]
    assert.equal(row.value, 0)
    assert.equal(row.timestamp, 42)
    assert.equal(row.source, 'history')
    assert.equal(row.readError, undefined)
    const stored = await runtime.handleClientToolCall({
      id: 'stored-1', toolName: DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, arguments: { propertyIds: ['level'] },
    }) as any
    assert.equal(result.outputBindings[0].recordPath, undefined)
    assert.equal(result.outputBindings[0].fields, undefined)
    assert.equal(stored.outputBindings[0].recordPath, '$.data')
    assert.deepEqual(stored.__clientToolOutputs.output0.data[0], { ...row, formattedValue: '0' })
    assert.deepEqual(calls, Array(2).fill('/device/instance/detail-1/property/level/_query'))
  } finally {
    request.get = originalGet
    request.post = originalPost
    runtime.dispose()
  }
})

test('shared aggregate reports an unresolved subject before invoking time-range processing', async () => {
  const copy: DevicePropertyAggregateCopy = {
    description: 'Aggregate properties', help: 'Aggregate properties',
    propertyId: 'Property', propertyIds: 'Properties', aggregation: 'Aggregation',
    interval: 'Interval', startTime: 'Start', endTime: 'End', timeRange: 'Time range',
    limit: 'Limit', deviceIdMissing: 'Select a device', propertyIdMissing: 'Select a property',
    nonNumericWarning: id => id, longitudeLabel: label => label, latitudeLabel: label => label,
    pathResolutionAdjusted: (requested, resolved) => `${requested} -> ${resolved}`, truncated: 'Truncated',
  }
  const tool = createDevicePropertyAggregateTool({
    copy,
    resolveSubject: () => ({ deviceId: ' \t', metadata: {} }),
    resolveTimeRange: () => { throw new Error('Unexpected time-range processing') },
    describeTimeRange: () => undefined,
    dataTypeText: () => '',
  })
  await assert.rejects(
    () => tool.execute({}, {}, { id: 'aggregate-call', toolName: tool.id }),
    isRequiredFailure(DEVICE_DEVICE_ID_REQUIRED_CODE, copy.deviceIdMissing),
  )
})

test('actual core runtime preserves device repair schemas under the default result guard', async () => {
  const runtime = createAiClientToolRuntime(tools, {
    includeHelpTool: false,
    getContext: () => createContext(),
  })
  try {
    for (const toolName of [DEVICE_DOMAIN_TOOL_IDS.modelGet, ...dataToolIds]) {
      const result = await runtime.handleClientToolCall({
        id: `${toolName}-runtime-call`, toolName, arguments: {},
      }) as any
      const deviceOnly = toolName !== DEVICE_DOMAIN_TOOL_IDS.modelGet
      const expected = createDeviceSubjectRequiredError(deviceOnly ? 'deviceId' : 'subject', result.message)
      assert.equal(result.success, false)
      assert.equal(result.code, expected.code)
      assert.equal(result.failureDisposition, 'request')
      assert.equal(result.recoveryAction, 'repair')
      assert.equal(result.retryable, false)
      assert.deepEqual(result.repair, expected.repair)
      assert.equal(result.details?.instruction, undefined)
      assert.equal(result.nextAction, undefined)
    }
  } finally {
    runtime.dispose()
  }
})

test('the subject-error helper depends only on the shared core type contract', () => {
  const source = readFileSync(path.resolve(
    process.cwd(), 'views/device/agentTools/deviceSubjectContract.ts',
  ), 'utf8')
  const imports = source.match(/^import\s.*$/gm)
  assert.deepEqual(imports, [
    "import type { AiClientToolFailureOptions } from '@jetlinks-web-core/layout/components/AiChat/clientTools'",
  ])
})

test('history sample and records share an authorized sorted page but preserve their delivery contracts', async t => {
  const originalPost = request.post
  const pages: any[] = []
  const startTime = 1700000000000
  const endTime = startTime + 3600000
  const args = { deviceId: 'asset-1', propertyId: 'reading', startTime, endTime }
  let queriedAt = endTime + 123
  t.mock.method(Date, 'now', () => queriedAt)
  const rows = [{ timestamp: endTime, reading: 0 }, { timestamp: startTime, reading: false }]
  request.post = (async (url: string, params: unknown) => {
    assert.equal(url, '/device/instance/asset-1/property/reading/_query')
    pages.push(params)
    return { success: true, result: { total: 7, data: rows } }
  }) as typeof request.post
  try {
    const sample = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, args) as any
    queriedAt = endTime + 456
    const records = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistory, args) as any
    assert.deepEqual(pages, [3, 20].map(pageSize => ({
      paging: true, pageIndex: 0, pageSize, sorts: [{ name: 'timestamp', order: 'desc' }],
      terms: [{ column: 'timestamp', termType: 'btw', value: [startTime, endTime] }],
    })))
    const { queriedAt: sampleTime, ...sampleSummary } = sample.summary
    const { queriedAt: recordsTime, ...recordsSummary } = records.summary
    assert.match(sampleTime, /\.123\b/)
    assert.match(recordsTime, /\.456\b/)
    assert.deepEqual(sampleSummary, {
      deviceId: 'asset-1', propertyId: 'reading', total: 7, returned: 2,
      coverage: i18n.global.t('Domain.homeAgent.tool.history.coverage'),
    })
    assert.deepEqual(recordsSummary, sampleSummary)
    assert.deepEqual(sample.__clientToolOutputs.output0.samples, records.__clientToolOutputs.output0)
    assert.deepEqual(records.__clientToolOutputs.output0.map((row: any) => row.value), [0, false])
    assert.equal(sample.complete, true)
    assert.equal(sample.requestSatisfied, true)
    assert.equal(sample.exhaustive, false)
    assert.equal(sample.displayTruncated, true)
    assert.equal(records.complete, false)
    assert.equal(records.truncated, true)
    for (const result of [sample, records]) {
      assert.equal(result.evidence.requestedRange.startTime, startTime)
      assert.equal(result.evidence.requestedRange.endTime, endTime)
      assert.equal(result.evidence.requestedRange.start, pages[0].terms[0].value[0])
      assert.equal(result.evidence.requestedRange.end, pages[0].terms[0].value[1])
      assert.equal(result.evidence.totalCount, 7)
      assert.equal(result.evidence.returnedCount, rows.length)
    }

    const relative = { ...args, timeRange: 'custom', startTime: 'now-1h', endTime: 'now' }
    for (const id of [DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, DEVICE_DOMAIN_TOOL_IDS.propertyHistory]) {
      const result = await callTool(id, relative, createContext(), endTime) as any
      assert.deepEqual(pages.at(-1).terms, pages[0].terms)
      assert.deepEqual(result.evidence.requestedRange, sample.evidence.requestedRange)
    }
  } finally {
    request.post = originalPost
  }
})

test('home history binds a verified count to the authorized device and unique property, including zero', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const args = { deviceId: 'asset-1', propertyId: 'reading', startTime: 1700000000000, endTime: 1700000005000, sampleLimit: 0 }
  const read = () => callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, args) as Promise<any>
  const properties = [{ id: 'reading', name: 'Water level' }]
  let total: number | undefined
  let modelCalls = 0
  try {
    request.post = (async () => ({ success: true, result: { data: [], total } })) as typeof request.post
    request.get = (async (url: string) => {
      modelCalls++
      assert.equal(url, '/device-instance/asset-1/stored-model')
      return { success: true, result: { id: 'asset-1', name: 'Pump A', metadata: { properties } } }
    }) as typeof request.get
    assert.equal((await read()).evidence.claims, undefined)
    assert.equal(modelCalls, 0)
    for (total of [0, 7]) {
      const result = await read()
      assert.equal(result.outputBindings.length, 1)
      const [count] = result.outputBindings
      assert.equal(count.name, 'property-history-count')
      assert.equal(count.label, 'Pump A · Water level')
      assert.equal(count.recordCount, 1)
      assert.deepEqual(count.requestedRange, result.evidence.requestedRange)
      assert.equal(count.requestedRange.start, args.startTime)
      assert.equal(result.evidence.totalCount, total)
      assert.equal(result.evidence.returnedCount, 0)
      assert.equal(result.__clientToolOutputs.output0, undefined)
      assert.deepEqual(result.summary.samples, [])
      assert.deepEqual(result.__clientToolOutputs.output1, [{ total }])
      const [field] = count.fields
      assert.deepEqual([field.name, field.measure, field.aggregation, field.unit], ['total', 'property_records', 'count', 'count'])
      assert.deepEqual(result.evidence.claims, [{
        id: 'recordCount', label: [count.label, field.label].join(' · '), value: total, format: 'integer',
        visibility: 'user', binding: count.name, unit: field.unit,
      }])
    }
    assert.equal(modelCalls, 2)
    request.post = (async () => ({ success: true, result: { total: 7,
      data: [{ deviceId: args.deviceId, property: args.propertyId, timestamp: args.startTime, value: 0, unit: 'm' }],
    } })) as typeof request.post
    const tool = tools.find(tool => tool.id === DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary)!
    const named = await tool.execute({ ...args, sampleLimit: 1 }, createContext(), {
      id: 'history', toolName: tool.id, environment: { timeZone: 'Asia/Tokyo' },
    }) as any
    assert.deepEqual(named.outputBindings.map((item: any) => item.name), ['property-history-count'])
    assert.equal(named.evidence.claims[0].value, 7)
    assert.equal(named.evidence.returnedCount, 1)
    assert.equal(named.evidence.exhaustive, false)
    assert.equal(named.summary.label, 'Pump A · Water level')
    const [sample] = named.summary.samples
    assert.equal(sample.timestamp, args.startTime)
    assert.match(sample.timestampText, /2023-11-15.*07:13:20\.000 GMT\+09:00/)
    assert.equal(sample.formattedValue, '0 m')
    properties.push({ id: 'other', name: 'Water level' })
    const ambiguous = await read()
    assert.equal(ambiguous.outputBindings.length, 1)
    assert.equal(ambiguous.evidence.claims, undefined)
    request.get = (async () => ({ success: false, status: 403 })) as typeof request.get
    const unavailable = await read()
    assert.equal(unavailable.summary.total, 7)
    assert.equal(unavailable.outputBindings.length, 1)
    assert.equal(unavailable.evidence.claims, undefined)
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('whole-property results retain the authorized device, actual method and count unit', async (t: TestContext) => {
  const messages = JSON.parse(readFileSync('locales/lang/zh.json', 'utf8'))
  t.mock.method(i18n.global, 't', (key: string, args: any) =>
    String(messages[key] ?? key).replace('{property}', args?.property))
  const property = { id: 'temp', name: 'Temperature', valueType: { type: 'double', unit: 'C' } }
  const device = { id: 'pump-1', name: 'Pump A', metadata: { properties: [property] } }
  t.mock.method(request, 'get', async () => ({ success: true, result: device }))
  t.mock.method(request, 'post', async () => ({ success: true, result: [{ temp: 0 }] }))
  const read = (agg: string) => callTool(DEVICE_DOMAIN_TOOL_IDS.propertyAggregate, {
    deviceId: device.id, propertyId: property.id, agg, interval: 'whole',
    startTime: 1700000000000, endTime: 1700003600000,
  }) as Promise<any>
  const count = await read('COUNT')
  assert.equal(count.outputBindings[0].label, 'Pump A · 计数 (条)')
  assert.equal(count.__clientToolOutputs.output1.data[0].formattedValue, '0')
  assert.equal((await read('MAX')).outputBindings[0].label, 'Pump A · 最大值')
  device.name = device.id
  assert.doesNotMatch((await read('COUNT')).outputBindings[0].label ?? '', /pump-1/)
})

test('home history names each verified series, including a proven empty one, without relying on caller IDs', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const deviceId = 'pump-1'
  const read = (propertyId = 'speed') =>
    callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistory, { deviceId, propertyId }) as Promise<any>
  const properties = [{ id: 'speed', name: 'Speed' }, { id: 'power', name: 'Power' }]
  const row = { deviceId, property: 'speed', value: 0, timestamp: 1700000000000 }
  let page: { data: unknown[]; total?: number } = { data: [row], total: 1 }
  let modelCalls = 0
  try {
    request.post = (async () => ({ success: true, result: page })) as typeof request.post
    request.get = (async (url: string) => {
      modelCalls++
      assert.equal(url, '/device-instance/pump-1/stored-model')
      return { success: true, result: { id: deviceId, name: 'Pump A', metadata: { properties } } }
    }) as typeof request.get
    const records = await read()
    assert.equal(records.outputBindings[0].label, 'Pump A · Speed')
    assert.equal(records.evidence.outputBindings[0].label, 'Pump A · Speed')
    assert.equal(records.__clientToolOutputs.output0[0].value, 0)
    assert.deepEqual(records.evidence.claims, [{
      id: 'summary', role: 'summary', visibility: 'user', binding: 'property-history-records',
      label: 'Pump A · Speed', value: i18n.global.t('Domain.homeAgent.tool.history.coverage'),
    }])
    assert.equal(records.evidence.claims[0].value, records.summary.coverage)
    page = { data: [], total: 0 }
    const empty = await read('power')
    assert.equal(empty.outputBindings[0].label, 'Pump A · Power')
    assert.equal(empty.evidence.totalCount, 0)
    assert.deepEqual(empty.__clientToolOutputs.output0, [])
    assert.equal(empty.evidence.claims, undefined)

    for (page of [{ data: [] }, { data: [], total: 2 }, { data: [row, { ...row, property: undefined }], total: 2 }]) {
      const unknown = await read()
      assert.equal(unknown.outputBindings[0]?.label, undefined)
      assert.equal(unknown.evidence.claims, undefined)
    }
    assert.equal(modelCalls, 2)
    for (page of [{ data: [row] }, { data: [row], total: 2 },
      { data: [row, { ...row, timestamp: undefined, createTime: row.timestamp }], total: 2 }]) {
      const incomplete = await read()
      assert.equal(incomplete.outputBindings[0].label, 'Pump A · Speed')
      assert.equal(incomplete.evidence.claims, undefined)
    }
    page = { data: [row], total: 1 }
    properties.push({ id: 'other', name: 'Speed' })
    assert.equal((await read()).outputBindings[0].label, undefined)
    request.get = (async () => ({ success: false, status: 403 })) as typeof request.get
    const denied = await read()
    assert.equal(denied.outputBindings[0].label, undefined)
    assert.equal(denied.evidence.claims, undefined)
    assert.deepEqual(denied.__clientToolOutputs, records.__clientToolOutputs)
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('home history satisfies a verified first page without claiming the entire series', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const deviceId = 'pump-1'
  const propertyId = 'speed'
  const endTime = 1700000000000
  const row = { deviceId, property: propertyId, timestamp: endTime, value: 12, unit: 'rpm' }
  const read = (limit: number) => callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistory, {
    deviceId, propertyId, startTime: endTime - 60000, endTime, limit,
  }) as Promise<any>
  let page: { data: unknown[]; total?: number } = { data: [row], total: 4 }
  try {
    request.post = (async () => ({ success: true, result: page })) as typeof request.post
    request.get = (async () => ({ success: true, result: {
      id: deviceId, name: 'Pump A', metadata: { properties: [{ id: propertyId, name: 'Speed' }] },
    } })) as typeof request.get
    const first = await read(1)
    const [binding] = first.outputBindings
    assert.equal(binding.label, 'Pump A · Speed')
    assert.equal(first.evidence.claims[0].binding, binding.name)
    assert.equal(binding.requestedRange.end, endTime)
    assert.equal(binding.requestSatisfied, true)
    assert.equal(binding.exhaustive, false)
    assert.equal(binding.displayTruncated, true)
    assert.deepEqual([binding.recordCount, binding.totalCount, first.evidence.facts.hasMore], [1, 4, true])
    const [sample] = first.__clientToolOutputs.output0
    assert.deepEqual([sample.timestamp, sample.formattedValue], [endTime, '12 rpm'])

    for (const [limit, data, total] of [
      [2, [row], 4],
      [1, [row, { ...row, timestamp: endTime - 1 }], 4],
      [1, [row], undefined],
      [1, [{ ...row, property: undefined }], 4],
    ] as const) {
      page = { data: [...data], total }
      const partial = await read(limit)
      assert.equal(partial.requestSatisfied, false)
      assert.equal(partial.outputBindings[0].totalCount, undefined)
    }
    page = { data: [row, { ...row, deviceId: 'other' }], total: 4 }
    await assert.rejects(() => read(1), /Invalid device property query response/)
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('count-only validates the original page before withholding its sample', async () => {
  const originalPost = request.post
  const args = { deviceId: 'asset-1', propertyId: 'reading', sampleLimit: 0 }
  let calls = 0
  try {
    for (const total of [undefined, 0, 7]) {
      request.post = (async (_url: string, params: any) => {
        calls++
        assert.equal(params.pageSize, 1)
        return { success: true, result: { total, data: [{ timestamp: 42, value: 'not-delivered' }] } }
      }) as typeof request.post
      const count = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, args) as any
      assert.equal(count.summary.total, total === 7 ? 7 : undefined)
      assert.equal(count.summary.returned, 0)
      assert.equal(count.evidence.totalCount, total === 7 ? 7 : undefined)
      assert.equal(count.requestSatisfied, total === 7)
      assert.equal(count.exhaustive, false)
      assert.deepEqual(count.__clientToolOutputs.output0.samples, [])
      assert.equal(JSON.stringify(count).includes('not-delivered'), false)
      assert.notEqual(count.status, 'empty')
    }
    assert.equal(calls, 3)
    request.post = (async () => ({ success: true, result: { total: 0, data: [] } })) as typeof request.post
    const empty = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, args) as any
    assert.equal(empty.status, 'empty')
    assert.equal(empty.summary.total, 0)
  } finally {
    request.post = originalPost
  }
})

test('history tools reject denied reads and distinguish verified empty pages', async () => {
  const originalPost = request.post
  let calls = 0
  const args = { deviceId: 'asset-1', property: 'reading', limit: 100, sampleLimit: 100 }
  try {
    for (const [id, cap] of [[DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, 10], [DEVICE_DOMAIN_TOOL_IDS.propertyHistory, 50]] as const) {
      request.post = (async (_url: string, params: any) => {
        calls++
        assert.equal(params.pageSize, cap)
        return { success: false, message: 'denied' }
      }) as typeof request.post
      const before = calls
      await assert.rejects(() => callTool(id, args, createContext(['device/Product'])), /noDevicePermission/)
      await assert.rejects(() => callTool(id, { ...args, startTime: 'invalid' }), /timeRangeInvalid/)
      assert.equal(calls, before)
      await assert.rejects(() => callTool(id, args), /denied/)
      assert.equal(calls, before + 1)
      request.post = (async () => ({ success: true, result: { data: [], total: 0 } })) as typeof request.post
      const empty = await callTool(id, args) as any
      assert.equal(empty.status, 'empty')
      assert.equal(empty.summary.total, 0)
      assert.equal(empty.evidence.totalCount, 0)
      assert.equal(empty.evidence.returnedCount, 0)
    }
  } finally {
    request.post = originalPost
  }
})

test('history never promotes a page length or an invalid count to a population total', async () => {
  const original = request.post
  const args = { deviceId: 'one', propertyId: 'level', limit: 1, sampleLimit: 1 }
  const detail = createDeviceDetailClientToolRuntime(() => ({ id: 'one' }))
  try {
    for (const id of [DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary, DEVICE_DOMAIN_TOOL_IDS.propertyHistory]) {
      for (const total of [undefined, null, '', -1, false, 0, 1.2]) {
        request.post = (async () => ({ success: true, result: { data: [{ timestamp: 40, value: 0 }], total } })) as typeof request.post
        const responses = [
          await callTool(id, args),
          await detail.handleClientToolCall({ id: String(total), toolName: id, arguments: { propertyId: 'level', limit: 1, sampleLimit: 1 } }),
        ]
        for (const result of responses as any[]) {
          assert.equal(result.summary.returned, 1)
          assert.equal(result.summary.total, undefined)
          assert.equal(result.evidence.totalCount, undefined)
          assert.equal(result.evidence.facts.total, undefined)
          assert.equal(result.exhaustive, false)
          assert.equal(result.complete, false)
          assert.equal(result.displayTruncated, false)
        }
      }
      request.post = (async () => ({ success: true, result: { data: [] } })) as typeof request.post
      const emptyPage = await callTool(id, args) as any
      assert.notEqual(emptyPage.status, 'empty')
      assert.equal(emptyPage.evidence.totalCount, undefined)
      assert.equal(emptyPage.exhaustive, false)
    }
  } finally {
    detail.dispose()
    request.post = original
  }
})

test('current device history keeps the executed range, zone and declared count without issuing a second query', async () => {
  const original = request.post
  const detail = createDeviceDetailClientToolRuntime(() => ({ id: 'one' }))
  let calls = 0
  const start = 1700000000000
  try {
    request.post = (async (url: string, query: any) => {
      calls++
      assert.equal(url, '/device/instance/one/property/level/_query')
      assert.deepEqual(query.terms[0].value, [start, start + 5000])
      return { success: true, result: { data: [{ timestamp: start, value: false }], count: '3' } }
    }) as typeof request.post
    const result = await detail.handleClientToolCall({
      id: 'range', toolName: DEVICE_DOMAIN_TOOL_IDS.propertyHistory,
      arguments: { propertyId: 'level', startTime: start, endTime: start + 5000 },
      environment: { timeZone: 'Asia/Tokyo' },
    }) as any
    assert.equal(calls, 1)
    assert.equal(result.evidence.returnedCount, 1)
    assert.equal(result.evidence.totalCount, 3)
    assert.equal(result.evidence.requestedRange.zoneId, 'Asia/Tokyo')
    assert.equal(result.evidence.requestedRange.start, start)
    assert.equal(result.evidence.requestedRange.end, start + 5000)
    assert.equal(result.__clientToolOutputs.output0[0].value, false)
  } finally {
    detail.dispose()
    request.post = original
  }
})

test('history rows bind localized sample times and non-computable values from the same source', async () => {
  const original = request.post
  const samples = [
    { timestamp: 41, value: 0, originValue: '0.01', unit: '°C' },
    { timestamp: 40, value: false, formatValue: 'Disabled' },
    { timestamp: 39, reading: 0, reading_format: 'Zero' },
    { timestamp: 38, value: false, formatValue: '' },
    { timestamp: 37, value: '00007' },
    { timestamp: 36, value: { coords: [0, false] } },
    { timestamp: 35, value: null, reading: 123, reading_format: 'unknown' },
    { timestamp: 34, messageId: 'without-value' },
    { timestamp: 33, value: 42, formatValue: '42 kg', unit: 'kg', unitLabel: '千克' },
    { timestamp: 32, value: [1, 'two'] },
    { timestamp: 31, value: 'x'.repeat(1601) },
    { createTime: 30, value: 10 },
  ]
  try {
    request.post = (async () => ({ success: true, result: { data: samples, total: samples.length } })) as typeof request.post
    const result = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertyHistory, { deviceId: 'one', propertyId: 'reading' }) as any
    const [binding] = result.outputBindings
    assert.equal(binding.recordPath, '$')
    assert.equal(binding.fields[0].label, 'DeviceDetail.agentTools.propertySnapshot.fields.timestamp')
    assert.deepEqual(binding.fields, result.evidence.outputBindings[0].fields)
    assert.deepEqual(binding.fields.map(({ name, type, role, encoding, label }: any) => [name, type, role, encoding, !!label]), [
      ['timestamp', 'timestamp', 'temporal_dimension', 'epoch-millis', true],
      ['formattedValue', 'string', 'label', undefined, true],
    ])
    const rows = result.__clientToolOutputs.output0
    assert.deepEqual(rows.map((row: any) => row.formattedValue), [
      '0 °C', 'Disabled', 'Zero', 'false', '00007', '{"coords":[0,false]}', undefined, undefined,
      '42 kg', '[1,"two"]', undefined, '10',
    ])
    assert.equal(rows[0].originValue, '0.01')
    assert.equal(rows[0].unit, '°C')
    assert.equal(rows[1].formatValue, 'Disabled')
    assert.equal(rows[2].formatValue, 'Zero')
    assert.deepEqual(rows.slice(0, 8).map((row: any) => row.value), [0, false, 0, false, '00007', samples[5].value, null, undefined])
    assert.equal(rows.at(-1).timestamp, undefined)
    for (const id of [DEVICE_DOMAIN_TOOL_IDS.propertyHistory, DEVICE_DOMAIN_TOOL_IDS.propertyHistorySummary]) {
      const tool = tools.find(tool => tool.id === id)
      assert.equal(tool?.inputs?.find(field => field.id === 'propertyId')?.valueType, 'string')
      assert.ok(!tool?.routing?.consumerPorts?.some(port => port.argumentBinding?.argument === 'propertyId'))
    }
  } finally {
    request.post = original
  }
})

test('stored readings preserve formatted values and live fallback is limited to recoverable fields', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const properties = ['denied', 'timeout', 'available'].map(id => ({ id, expands: { type: ['read'] } }))
  const history: string[] = []
  try {
    request.get = (async (url: string) => {
      if (url.endsWith('/stored-model')) return { success: true, result: { id: 'one', metadata: { properties } } }
      if (url.endsWith('/denied')) return { success: false, status: 403 }
      if (url.endsWith('/timeout')) throw new Error('timeout')
      return { success: true, result: { value: false, timestamp: 2 } }
    }) as typeof request.get
    request.post = (async (url: string, query: any) => {
      history.push(url.split('/').at(-2)!)
      assert.equal(query.pageSize, 1)
      return { success: true, result: { data: [{ value: 0, formatValue: 'Zero', unit: 'kW', timestamp: 1 }], total: 4 } }
    }) as typeof request.post
    const result = await callTool(DEVICE_DOMAIN_TOOL_IDS.latestProperties, {
      deviceId: 'one', propertyIds: properties.map(item => item.id),
    }) as any
    assert.deepEqual(history, ['timeout'])
    assert.equal(result.complete, false)
    assert.equal(result.summary.successCount, 2)
    const rows = result.__clientToolOutputs.output0.data
    assert.equal(rows[0].error.status, 403)
    assert.deepEqual(rows.map((row: any) => [row.source, row.timestamp, row.value]), [
      ['none', undefined, undefined], ['history', 1, 0], ['read', 2, false],
    ])
    const snapshot = await callTool(DEVICE_DOMAIN_TOOL_IDS.propertySnapshot,
      { deviceId: 'one', propertyIds: ['available'] }) as any
    assert.deepEqual(history, ['timeout', 'available'])
    const [reading] = snapshot.__clientToolOutputs.output0.data
    assert.equal(reading.value, 0)
    assert.equal(reading.formatValue, 'Zero')
    assert.equal(reading.formattedValue, 'Zero kW')
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

test('observations keep the source unit and its label together across snapshots and legacy reads', async () => {
  const originalGet = request.get
  const originalPost = request.post
  const samples = new Map<string, { unit?: string; unitLabel?: string; formatValue?: string }>([
    ['source', { unit: 'Wh' }],
    ['formatted', { unit: 'kWh', formatValue: '12 kWh' }],
    ['both', { unit: 'Wh', unitLabel: '瓦时', formatValue: '12Wh' }],
    ['label', { unitLabel: '瓦时' }],
    ['model', { formatValue: '12kWh' }],
  ])
  const propertyIds = [...samples.keys()]
  const properties = propertyIds.map(id => ({
    id, expands: { type: ['report'] }, valueType: { unit: 'kWh', unitName: '千瓦时' },
  }))
  try {
    request.get = (async () => ({ success: true, result: { id: 'one', metadata: { properties } } })) as typeof request.get
    request.post = (async (url: string) => {
      const sample = samples.get(url.split('/').at(-2)!)
      return { success: true, result: { total: 1, data: [{ timestamp: 1, value: 12, ...sample }] } }
    }) as typeof request.post
    for (const id of [DEVICE_DOMAIN_TOOL_IDS.propertySnapshot, DEVICE_DOMAIN_TOOL_IDS.latestProperties]) {
      const result = await callTool(id, { deviceId: 'one', propertyIds }) as any
      const rows = result.__clientToolOutputs.output0.data
      assert.deepEqual(rows.map((row: any) => [row.value, row.unit, row.unitLabel]), [
        [12, 'Wh', undefined], [12, 'kWh', undefined], [12, 'Wh', '瓦时'], [12, undefined, '瓦时'], [12, 'kWh', '千瓦时'],
      ])
      assert.deepEqual(rows.map((row: any) => row.formattedValue), id === DEVICE_DOMAIN_TOOL_IDS.propertySnapshot
        ? ['12 Wh', '12 kWh', '12Wh', '12 瓦时', '12kWh']
        : propertyIds.map(() => undefined))
    }
  } finally {
    request.get = originalGet
    request.post = originalPost
  }
})

const useDeviceLabels = (t: TestContext) => {
  const messages = JSON.parse(readFileSync('locales/lang/zh.json', 'utf8'))
  t.mock.method(i18n.global, 't', (key: string, args: any) =>
    String(messages[key] ?? key).replace(/\{(\d+)\}/g, (_, index) => args[index]))
}

test('home device search reads one authorized directory page and keeps ordinary device routes', async (t: TestContext) => {
  const now = Date.parse('2026-05-03T02:34:56Z')
  t.mock.method(Date, 'now', () => now)
  useDeviceLabels(t)
  const original = request.post
  const { hasRoute, resolve } = router
  const context = createContext(['device/Instance'])
  const tools = deviceInstanceHomeAgentProvider.getClientTools?.(context)
  const tool = Array.isArray(tools) && tools.find(entry => entry.id === 'device_instance_search')
  if (!tool || !('execute' in tool)) throw new Error('Device search unavailable')
  const search = (args: Record<string, unknown>, active = context) =>
    tool.execute(args, active, { id: 'search', toolName: tool.id, environment: { timeZone: 'Asia/Tokyo', turnStartedAt: now - 60000 } })
  const input = toAiClientToolSessionDefinition(tool).inputs?.find((item: any) => item.id === 'deviceScope') as any
  assert.equal(input.description, i18n.global.t('IotGeneralAgent.deviceScope'))
  assert.deepEqual(input.valueType.elements.map((item: any) => item.value), ['iot', 'all'])
  assert.notEqual(input.expands?.required, true)
  const queries: unknown[] = []
  const device = { id: 'sensor', name: 'Sensor', productId: 'p', productName: 'Meter',
    deviceType: { value: 'device', text: 'Device' }, createTime: 100 }
  const offline = { ...device, state: { value: 'offline', text: 'Offline' }, accessProvider: 'mqtt-server-gateway', accessId: 'a' }
  const inactive = { ...device, state: { value: 'notActive', text: 'Not activated' } }
  try {
    Object.assign(router, {
      hasRoute: (name: string) => name === 'device/Instance/Detail',
      resolve: (location: { params: { id: string } }) => ({ ...location, fullPath: '/devices/' + location.params.id }),
    })
    request.post = (async (url: string, body: { filter: Record<string, unknown> }) => {
      assert.equal(url, '/device/instance/_directory')
      queries.push(body)
      if (body.filter.state === 'offline') return { success: true, result: { total: 3, data: [offline] } }
      if (body.filter.state === 'notActive') return { success: true, result: { total: 1, data: [inactive] } }
      return { success: true, result: { total: 0, data: [] } }
    }) as typeof request.post
    const page = await search({ state: 'offline', productName: 'Meter', accessProvider: offline.accessProvider, pageIndex: 1, limit: 1 })
    assert.deepEqual(queries, [{ paging: true, pageIndex: 1, pageSize: 1, filter: {
      state: 'offline', 'productName$like$ignoreCase': '%Meter%',
      'productId$product-info': [{ column: 'accessProvider', termType: 'eq', value: offline.accessProvider }],
    } }])
    assert.equal(page.summary.total, 3)
    assert.equal(page.summary.deviceScope, 'all')
    assert.equal(page.summary.nextPage, 2)
    const row = page.__clientToolOutputs.output1[0]
    assert.deepEqual(row.state, offline.state)
    assert.deepEqual(row.deviceType, device.deviceType)
    assert.equal(row.accessProvider, offline.accessProvider)
    assert.deepEqual(row.detailRoute, { routeName: 'device/Instance/Detail', params: { id: device.id }, query: {} })
    const single = await search({ state: 'notActive' })
    assert.deepEqual(single.summary.items[0].state, inactive.state)
    assert.equal(single.summary.items[0].stateText, inactive.state.text)
    assert.equal(single.outputBindings.find((binding: any) => binding.shape === 'tabular.records').label,
      '设备列表 · 全部可见设备 · 未激活 · 查询于 ' + single.summary.queriedAt)
    assert.match(single.summary.queriedAt, /11:34:56\.000 GMT\+09:00/)
    // An ordinary device need not have an access provider. Its registered route still applies.
    assert.deepEqual(single.__clientToolOutputs.output1[0].detailRoute, row.detailRoute)
    assert.equal(single.summary.items[0].handoff, undefined)
    const empty = await search({ state: 'online' })
    assert.equal(empty.status, 'empty')
    assert.equal(empty.summary.total, 0)
    assert.equal((await search({}, createContext([]))).failureDisposition, 'permission/user')
    await assert.rejects(async () => search({ deviceScope: 'unknown' }))
    assert.equal(queries.length, 3)
    request.post = (async () => ({ success: false, status: 403, message: 'denied' })) as typeof request.post
    await assert.rejects(search({}), /denied/)
  } finally {
    request.post = original
    Object.assign(router, { hasRoute, resolve })
  }
})

test('organization selection waits for a visible option and uses only its authorized scope', async () => {
  const original = request.post
  const context = createContext(['device/Instance', 'system/Department'])
  const tools = deviceInstanceHomeAgentProvider.getClientTools?.(context)
  const tool = Array.isArray(tools) && tools.find(entry => entry.id === 'device_instance_search')
  if (!tool || !('execute' in tool)) throw new Error('Device search unavailable')
  const candidates = [
    { id: 'a', name: 'Support', parentId: 'west' },
    { id: 'b', name: 'Support', parentId: 'east' },
  ]
  const parents = [{ id: 'east', name: 'East' }, { id: 'west', name: 'West' }]
  let visible = parents
  let retained = true
  let partial = false
  const filters: any[] = []
  let selections = 0
  const search = (optionId?: string) => tool.execute({ organizationName: 'Support' }, context, {
    id: 'select', toolName: tool.id,
    requestInput: async (input) => {
      selections++
      assert.equal(filters.length, 0)
      assert.deepEqual(input.options.map(({ id, title }) => [id, title]), [['a', 'West / Support'], ['b', 'East / Support']])
      assert.ok(input.options.every(option => !option.parentId))
      return { optionId }
    },
  })
  try {
    request.post = (async (url: string, query: any) => {
      if (url === '/organization/_query/no-paging') {
        if (!query.filter['id$in']) {
          return { success: true, result: partial ? { data: candidates.slice(0, 1), total: 2 } : candidates }
        }
        if (query.filter['id$in'].length === 1) {
          assert.deepEqual(query.filter['id$in'], ['b'])
          return { success: true, result: retained ? [candidates[1]] : [] }
        }
        assert.deepEqual(query.filter, { 'id$in': ['west', 'east'] })
        return { success: true, result: visible }
      }
      assert.equal(url, '/device/instance/_directory')
      filters.push(query.filter)
      return { success: true, result: { total: 0, data: [] } }
    }) as typeof request.post
    await assert.rejects(search(), { code: 'scope.selection.cancelled' })
    await assert.rejects(search('west'), { code: 'scope.selection.invalid' })
    visible = []
    await assert.rejects(search('a'), { code: 'scope.selection.incomplete' })
    visible = parents
    partial = true
    await assert.rejects(search('a'), { code: 'scope.selection.incomplete' })
    assert.equal(selections, 2)
    partial = false
    retained = false
    await assert.rejects(search('b'), { code: 'scope.selection.invalid' })
    assert.equal(filters.length, 0)
    retained = true
    const result = await search('b')
    assert.equal(selections, 4)
    assert.equal(filters.length, 1)
    assert.deepEqual(JSON.parse(filters[0]['id$dim-assets']).targets, [{ type: 'org', id: 'b' }])
    assert.deepEqual(result.summary.selectedOrganizations, [{ id: 'b', name: 'Support', code: '' }])
    assert.deepEqual(result.summary.organizationCandidates, result.summary.selectedOrganizations)
    assert.equal(JSON.stringify(result.summary).includes('parentId'), false)
  } finally {
    request.post = original
  }
})

test('device search advertises only available filters and refuses stale organization arguments before transport', async () => {
  const restricted = createContext(['device/Instance'])
  const authorized = createContext(['device/Instance', 'system/Department'])
  const searchFor = (context: typeof authorized) => {
    const entries = deviceInstanceHomeAgentProvider.getClientTools?.(context)
    const tool = Array.isArray(entries) && entries.find(entry => entry.id === 'device_instance_search')
    if (!tool || !('execute' in tool)) throw new Error('Device search unavailable')
    return tool
  }
  const fields = ['organizationId', 'organizationName', 'organizationKeyword']
  const current = searchFor(restricted)
  const previous = searchFor(authorized)
  const ids = previous.inputs?.map(input => input.id) || []
  assert.deepEqual(ids.filter(id => fields.includes(id)), fields)
  assert.deepEqual(current.inputs?.map(input => input.id), ids.filter(id => !fields.includes(id)))
  const original = request.post
  let calls = 0
  try {
    request.post = (async () => {
      calls++
      throw new Error('Unexpected device query')
    }) as typeof request.post
    for (const tool of [previous, current]) {
      for (const field of fields) {
        const result = await tool.execute({ [field]: 'Warehouse' }, restricted, { id: 'search', toolName: tool.id })
        assert.equal(result.failureDisposition, 'permission/user')
        assert.equal(result.retryable, false)
      }
    }
    assert.equal(calls, 0)
  } finally {
    request.post = original
  }
})

test('device search returns candidates without a handoff and does not merge same-name organizations', async (t: TestContext) => {
  useDeviceLabels(t)
  const original = request.post
  const context = createContext(['device/Instance', 'system/Department'])
  const entries = deviceInstanceHomeAgentProvider.getClientTools?.(context)
  const tool = Array.isArray(entries) && entries.find(entry => entry.id === 'device_instance_search')
  if (!tool || !('execute' in tool)) throw new Error('Device search unavailable')
  const search = (args: Record<string, unknown>) => tool.execute(args, context, { id: 'search', toolName: tool.id })
  const organizations = [{ id: 'org-1', name: 'Warehouse' }, { id: 'org-2', name: 'Warehouse' }]
  const filters: any[] = []
  try {
    request.post = (async (url: string, query: any) => {
      if (url === '/organization/_query/no-paging') return { success: true, result: organizations }
      assert.equal(url, '/device/instance/_directory')
      filters.push(query.filter)
      return { success: true, result: { total: 1, data: [{ id: 'd1', name: 'Node', productId: 'p1', productName: 'Meter' }] } }
    }) as typeof request.post
    const pending = await search({ organizationName: 'Warehouse', deviceScope: 'iot' })
    assert.equal(pending.summary.deviceScope, 'iot')
    assert.equal(pending.requestSatisfied, false)
    assert.deepEqual(pending.summary.organizationCandidates.map((item: any) => item.id), ['org-1', 'org-2'])
    assert.equal(pending.summary.needsOrganizationSelection, true)
    assert.equal(filters.length, 0)
    const args = { organizationId: 'org-2', organizationName: 'Warehouse', keyword: 'Node', state: 'offline', productId: 'p1', accessId: 'gateway' }
    const result = await search({ ...args, deviceScope: 'iot' })
    assert.equal(filters.length, 1)
    assert.equal(result.summary.deviceScope, 'iot')
    assert.equal(result.outputBindings.find((binding: any) => binding.shape === 'tabular.records').label,
      '设备列表 · 物联设备 · 离线 · 查询于 ' + result.summary.queriedAt)
    const { $nestScope, ...unscoped } = filters[0]
    assert.deepEqual(Object.entries($nestScope).map(([column, value]) => ({ column, value })), getIotDeviceScopeTerms())
    assert.deepEqual(filters[0]['productId$product-info'], [{ column: 'accessId', termType: 'eq', value: 'gateway' }])
    assert.deepEqual(filters[0].$nest, { 'id$like$ignoreCase': '%Node%', '$or$name$like$ignoreCase': '%Node%' })
    assert.equal(filters[0].state, 'offline')
    assert.equal(filters[0].productId, 'p1')
    assert.equal(filters[0]['$or$name$like$ignoreCase'], undefined)
    assert.deepEqual(JSON.parse(filters[0]['id$dim-assets']).targets, [{ type: 'org', id: 'org-2' }])
    assert.deepEqual(result.summary.items[0].reference, { type: 'device', id: 'd1' })
    assert.equal(result.summary.items[0].productId, 'p1')
    for (const item of [pending.summary, result.summary, result.summary.items[0], result.__clientToolOutputs.output1[0]]) {
      assert.equal(item.replyPolicy, undefined)
      assert.equal(item.handoff, undefined)
    }
    assert.equal(result.summary.instruction, undefined)
    const all = await search({ ...args, deviceScope: 'all' })
    assert.equal(all.summary.deviceScope, 'all')
    assert.deepEqual(filters[1], unscoped)
    assert.deepEqual(tool.expands?.['x-model-compatibility'], { legacyArguments: ['userGoal', 'handoffContext'] })
    for (const input of ['userGoal', 'handoffIntent', 'handoffContext']) {
      assert.ok(tool.inputs?.some((value: any) => value.id === input))
    }
    const legacy = await search({ deviceId: 'd1', userGoal: 'diagnose', handoffIntent: true, handoffContext: 'meter' })
    assert.equal(filters[2]['id$like$ignoreCase'], '%d1%')
    assert.equal(filters[2].$nestScope, undefined)
    assert.equal(legacy.summary.deviceScope, 'all')
    // The Node runtime has no detail route. Explicit handoff cannot fabricate one or navigate.
    assert.deepEqual(legacy.summary.items[0].handoff, { contextPrepared: false })
    assert.equal(legacy.summary.items[0].detailLink, undefined)
  } finally {
    request.post = original
  }
})
