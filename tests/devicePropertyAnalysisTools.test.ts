import assert from 'node:assert/strict'
import test from 'node:test'

import { createDomainAgentTimeScopeContract, resolveDomainAgentEnum } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { toAiClientToolSessionDefinition } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'

import {
  createDeviceLatestPropertiesTool,
  createDeviceMetadataSearchTool,
  createDeviceModelGetTool,
  createDevicePropertyAggregateDefinition,
  createDevicePropertySelectorAlternatives,
  createDevicePropertyHistoryTool,
  devicePropertyAnalysisResult,
  DEVICE_PROPERTY_ANALYSIS_OUTPUTS,
} from '../views/device/agentTools/devicePropertyAnalysisTools.ts'
import {
  createDevicePropertyAggregateFields,
  createDevicePropertyAggregateRecordSchema,
  DEVICE_PROPERTY_AGGREGATE_TIME_FIELD,
  normalizeDevicePropertyAggregateData,
} from '../views/device/agentTools/propertyAggregateSupport.ts'
import { withDevicePropertyAggregateTimeZone } from '../views/device/agentTools/propertyAggregateTimeZone.ts'
import { createDeviceAnalysisTools } from '../agentCapabilities/deviceAnalysis/tools.ts'
import { createDeviceDetailPropertyService } from '../views/device/list/agent/deviceDetailProperty.service'
import { createDeviceDetailAgentTools } from '../views/device/list/agent/deviceDetailAgent.tools.ts'
import { devicePropertyService } from '../agentCapabilities/deviceAnalysis/deviceProperty.service.ts'
import { iotDeviceDetailRealApi } from '../views/device/list/services/iotDeviceDetailReal.service.ts'

const copy = {
  displayName: 'Device trajectory',
  progressText: 'Reading device data',
  description: 'Read device property data',
  help: 'Use the declared capability and evidence contract.',
}

const callFor = (toolName: string) => ({ id: `${toolName}-call`, toolName })

test('the stored snapshot reports sample time separately without exposing values or treating partial data as complete', async () => {
  const receipts: string[] = []
  const row = { propertyId: 'internal', success: true, source: 'history', timestamp: 1000, value: 0 }
  let complete = true
  const tool = createDeviceLatestPropertiesTool({
    copy, inputs: [],
    execute: () => devicePropertyAnalysisResult({ deviceName: 'unit', data: [row] }, { complete }),
  }, 'snapshot')
  const read = () => tool.execute({}, {}, {
    ...callFor(tool.id), environment: { timeZone: 'Asia/Tokyo' },
    reportProgress: step => receipts.push(step.label),
  })
  await read()
  assert.equal(receipts.length, 1)
  assert.match(receipts[0], /sampleAt.*09:00:01.*receipt.at/)
  assert.doesNotMatch(receipts[0], /internal/)
  complete = false
  await read()
  assert.equal(receipts.length, 1)
})

const declarationContract = (tool: Record<string, any>) => ({
  routing: tool.routing,
  annotations: tool.annotations,
  risk: tool.risk,
  resultBindings: tool._meta?.resultBindings,
  authoring: tool._meta?.clientToolDefinition,
})

const routing = (definition: Record<string, any>) => definition.expands?.['x-ai-routing']

test('property aggregate preserves the session time zone in both typed ranges without changing an absent zone', () => {
  const requested = { start: 1_785_387_600_000, end: 1_785_473_999_999 }
  const observed = { start: 1_785_391_200_000, end: 1_785_470_400_000 }

  assert.deepEqual(withDevicePropertyAggregateTimeZone(requested, 'Asia/Shanghai'), {
    ...requested,
    zoneId: 'Asia/Shanghai',
  })
  assert.deepEqual(withDevicePropertyAggregateTimeZone(observed, 'Asia/Shanghai'), {
    ...observed,
    zoneId: 'Asia/Shanghai',
  })
  assert.deepEqual(withDevicePropertyAggregateTimeZone(requested, ''), requested)
  assert.equal(withDevicePropertyAggregateTimeZone(undefined, 'Asia/Shanghai'), undefined)
})

const forbiddenRuntimeOwnedKeys = (value: unknown, path = '$'): string[] => {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
    const childPath = `${path}.${key}`
    const allowedContinuation = childPath === '$.x-ai-routing.analyticalCapability.completeness.continuation'
    const forbidden = ['continuation', 'sourceArgument', 'targetArgument'].includes(key) && !allowedContinuation
      ? [childPath]
      : []
    return [...forbidden, ...forbiddenRuntimeOwnedKeys(child, childPath)]
  })
}

const detailService = new Proxy({}, {
  get: () => async () => ({}),
}) as any

const serializedTool = (tools: readonly any[], id: string) => {
  const tool = tools.find(candidate => candidate.id === id)
  assert.ok(tool, `missing ${id}`)
  return toAiClientToolSessionDefinition(tool)
}

test('multiple aggregate measures reach one query and keep distinct result fields', async () => {
  const originalDetail = iotDeviceDetailRealApi.getStoredDeviceModel
  const originalAggregation = iotDeviceDetailRealApi.queryPropertyAggregation
  const queries: Record<string, any>[] = []
  iotDeviceDetailRealApi.getStoredDeviceModel = async () => ({ result: {
    id: 'device-1',
    metadata: { properties: [{ id: 'cpu', name: 'CPU', valueType: { type: 'double' } }] },
  } }) as any
  iotDeviceDetailRealApi.queryPropertyAggregation = async (deviceId, query) => {
    assert.equal(deviceId, 'device-1')
    queries.push(query)
    return { result: [{ time: '2031-02-03 01:00:00', cpu_avg: 12.5, cpu_max: 21 }] } as any
  }
  try {
    const result = await devicePropertyService.propertyAggregate({
      deviceId: 'device-1', propertyId: 'cpu', aggregates: ['AVG', 'MAX'],
      analysisMode: 'statistics', interval: '5m', timeRange: 'custom',
      startTime: '2031-02-03T00:00:00+08:00', endTime: '2031-02-04T00:00:00+08:00',
    })
    assert.equal(queries.length, 1)
    assert.equal(queries[0].query.interval, '5m')
    assert.deepEqual(queries[0].columns, [
      { property: 'cpu', alias: 'cpu_avg', agg: 'AVG' },
      { property: 'cpu', alias: 'cpu_max', agg: 'MAX' },
    ])
    assert.equal(result.data[0].cpu_avg, 12.5)
    assert.equal(result.data[0].cpu_max, 21)
    assert.deepEqual(result.summary.aggregates, ['AVG', 'MAX'])
    assert.equal(result.summary.aggregateValueCount, 2)
    assert.equal(result.evidence?.facts?.aggregateValueCount, 2)
    assert.equal('measurementCount' in result.summary, false)
    assert.equal('measurementCount' in (result.evidence?.facts || {}), false)
    assert.equal(result.summary.rawRecordCount, undefined)
    assert.equal(result.evidence?.facts?.rawRecordCount, undefined)
    assert.ok(result.evidence?.cardinality?.kind === 'aggregate-series')
    assert.equal(result.evidence.cardinality.measurementCount, 2)
  } finally {
    iotDeviceDetailRealApi.getStoredDeviceModel = originalDetail
    iotDeviceDetailRealApi.queryPropertyAggregation = originalAggregation
  }
})

test('malformed aggregate interval fails before metadata or aggregate HTTP requests', async () => {
  const originalDetail = iotDeviceDetailRealApi.getStoredDeviceModel
  const originalAggregation = iotDeviceDetailRealApi.queryPropertyAggregation
  let requests = 0
  iotDeviceDetailRealApi.getStoredDeviceModel = async () => { requests += 1; throw new Error('unexpected detail query') }
  iotDeviceDetailRealApi.queryPropertyAggregation = async () => { requests += 1; throw new Error('unexpected aggregation') }
  try {
    await assert.rejects(devicePropertyService.propertyAggregate({
      deviceId: 'device-1', propertyId: 'cpu', agg: 'AVG',
      analysisMode: 'statistics', interval: '0m', timeRange: 'custom',
      startTime: '2031-02-03T00:00:00+08:00', endTime: '2031-02-03T01:00:00+08:00',
    }), { name: 'DomainAgentInputError', code: 'AGGREGATE_INTERVAL_INVALID', recoveryAction: 'repair' })
    assert.equal(requests, 0)
  } finally {
    iotDeviceDetailRealApi.getStoredDeviceModel = originalDetail
    iotDeviceDetailRealApi.queryPropertyAggregation = originalAggregation
  }
})

test('point budget counts all metrics and rejects before aggregate HTTP without changing the grain', async () => {
  const originalAggregation = iotDeviceDetailRealApi.queryPropertyAggregation
  let requests = 0
  iotDeviceDetailRealApi.queryPropertyAggregation = async () => { requests += 1; return { result: [] } as any }
  const metadata = async () => ({ device: { id: 'device-1' }, metadata: {
    properties: [{ id: 'cpu', valueType: { type: 'double' } }],
  } }) as any
  const args = {
    deviceId: 'device-1', propertyId: 'cpu', analysisMode: 'statistics', interval: '1m', timeRange: 'custom',
    startTime: '2031-02-01T00:00:00+08:00', endTime: '2031-02-03T00:00:00+08:00',
  }
  try {
    await devicePropertyService.propertyAggregate({ ...args, agg: 'AVG' }, metadata)
    assert.equal(requests, 1)
    await assert.rejects(devicePropertyService.propertyAggregate({ ...args, aggregates: ['AVG', 'MAX'] }, metadata), {
      name: 'DomainAgentInputError', code: 'AGGREGATE_POINT_LIMIT', recoveryAction: 'terminal', retryable: false,
    })
    assert.equal(requests, 1)
  } finally {
    iotDeviceDetailRealApi.queryPropertyAggregation = originalAggregation
  }
})

test('ordinary enum failures retain their existing argument-repair contract', () => {
  assert.throws(() => resolveDomainAgentEnum('unsupported', ['supported'], { name: 'ordinary' }), {
    name: 'DomainAgentInputError', code: 'ENUM_UNSUPPORTED', recoveryAction: 'repair', retryable: true,
  })
})

test('general and device-detail sessions serialize the same property discovery-to-aggregate contract', () => {
  const general = createDeviceAnalysisTools()
    .map(factory => factory.build())
  const detail = createDeviceDetailAgentTools(detailService)

  const sessions = [
    { name: 'general', tools: general, discovery: 'device_model_get' },
    { name: 'detail', tools: detail, discovery: 'device_model_search' },
  ]
  for (const session of sessions) {
    const aggregate = serializedTool(session.tools, 'device_property_aggregate') as Record<string, any>
    const producer = serializedTool(session.tools, session.discovery) as Record<string, any>
    const metadata = routing(aggregate)
    const producerMetadata = routing(producer)

    assert.ok(metadata, `${session.name}: aggregate routing metadata is required`)
    assert.ok(aggregate.inputs?.some((input: any) => input.id === 'aggregates'))
    assert.ok(producerMetadata, `${session.name}: discovery routing metadata is required`)
    assert.ok(metadata.analyticalCapability)
    assert.deepEqual(metadata.resultDeliveries, ['auto'])
    assert.equal(aggregate.expands?.cacheableWithinTurn, true)
    assert.equal(producer.expands?.cacheableWithinTurn, undefined)
    const propertyConsumer = metadata.consumerPorts?.find((consume: any) => consume.name === 'subject-property-id')
    assert.ok(propertyConsumer, JSON.stringify(metadata))
    assert.equal(propertyConsumer.argumentBinding?.argument, 'propertyId')
    assert.ok(metadata.analyticalCapability?.argumentBindings?.some((binding: any) => binding.semantic === 'temporal'))
    assert.ok(producerMetadata.produces?.includes('subject-property-id'), JSON.stringify(producerMetadata))
    assert.deepEqual(forbiddenRuntimeOwnedKeys(aggregate.expands), [])
  }
})

const parameterSchemaAdmits = (
  schema: Record<string, any>,
  args: Record<string, unknown>,
) => (schema.oneOf || []).filter((branch: Record<string, any>) => {
  const required = Array.isArray(branch.required) ? branch.required : []
  const forbidden = (branch.not?.anyOf || [])
    .flatMap((condition: Record<string, any>) => condition.required || [])
  if (!required.every((name: string) => Object.prototype.hasOwnProperty.call(args, name))) return false
  if (forbidden.some((name: string) => Object.prototype.hasOwnProperty.call(args, name))) return false
  return Object.entries(branch.properties || {}).every(([name, constraint]) => {
    const value = args[name]
    const property = constraint as Record<string, any>
    if (Object.prototype.hasOwnProperty.call(property, 'const')) return value === property.const
    return !Array.isArray(property.enum) || property.enum.includes(value)
  })
}).length === 1

test('two entry adapters compile identical canonical model contracts and verified schema bindings', async () => {
  const createEntryTool = () => createDeviceModelGetTool<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({
      model: {
        properties: [{ id: 'temperature' }],
        events: [{ id: 'overheat' }],
        functions: [{ id: 'restart' }],
        tags: [{ id: 'area' }],
      },
      markdown: '| ID | Name | Type |\n| temperature | Temperature | double |',
    }),
  })
  const domainTool = createEntryTool()
  const detailTool = createEntryTool()

  assert.deepEqual(declarationContract(domainTool), declarationContract(detailTool))
  assert.deepEqual(domainTool.routing?.capabilities, ['subject.schema.read'])
  assert.deepEqual(domainTool.routing?.produces, [
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.eventId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.functionId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.tagId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.modelDetail.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.metadataMatches.name,
  ])
  assert.equal(domainTool.annotations?.readOnlyHint, true)

  const result = await detailTool.execute({}, {}, callFor(detailTool.id)) as any
  assert.equal(result.success, true)
  assert.deepEqual(result.outputBindings.map((binding: any) => binding.name), [
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.eventId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.functionId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.tagId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.modelDetail.name,
  ])
  assert.deepEqual(result.__clientToolOutputs, {
    output0: ['temperature'],
    output1: ['overheat'],
    output2: ['restart'],
    output3: ['area'],
    output4: '| ID | Name | Type |\n| temperature | Temperature | double |',
  })
})

test('model file references are optional and do not replace the bounded inline definition', async () => {
  const file = { path: 'models/device.md', uri: 'fs://models/device.md', size: 1024 }
  for (const reference of [undefined, file]) {
    const tool = createDeviceModelGetTool<Record<string, unknown>>({
      copy,
      inputs: [],
      fileOutput: true,
      execute: () => devicePropertyAnalysisResult({
        model: { properties: [{ id: 'temperature' }] },
        markdown: 'Temperature definition',
        ...(reference ? { file: reference } : {}),
      }),
    })
    const result = await tool.execute({}, {}, callFor(tool.id)) as any
    assert.equal(result.success, true)
    assert.equal(result.__clientToolOutputs.output4, 'Temperature definition')
    assert.deepEqual(result.__clientToolOutputs.output0, ['temperature'])
    assert.deepEqual(result.__clientToolOutputs.output5, reference)
    const binding = result.outputBindings.find((item: any) => item.name === DEVICE_PROPERTY_ANALYSIS_OUTPUTS.modelFile.name)
    assert.equal(Boolean(binding), Boolean(reference))
  }
})

test('model detail preserves structured metadata or the model when markdown is absent', async () => {
  const model = { properties: [{ id: 'humidity', name: 'Humidity', valueType: 'float' }] }
  const metadata = { properties: [{ ...model.properties[0], access: 'read/report' }] }
  for (const [data, expected] of [
    [{ model, markdown: ' ', metadata }, metadata],
    [{ model, markdown: null, metadata: null }, model],
  ] as const) {
    const tool = createDeviceModelGetTool<Record<string, unknown>>({
      copy,
      inputs: [],
      execute: () => devicePropertyAnalysisResult(data),
    })
    const result = await tool.execute({}, {}, callFor(tool.id)) as any
    assert.deepEqual(result.__clientToolOutputs.output0, ['humidity'])
    assert.deepEqual(result.__clientToolOutputs.output4, expected)
  }
})

test('metadata search emits only identifiers that were actually found', async () => {
  const tool = createDeviceMetadataSearchTool<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({
      matches: [
        {
          type: 'properties',
          id: ' battery ',
          name: 'Battery',
          valueType: 'float',
          access: 'read/report',
          description: 'Remaining battery percentage',
        },
        { type: 'properties', id: '' },
        { type: 'properties', id: '  ' },
        { type: 'events', id: 'lowBattery', name: 'Low battery' },
      ],
    }),
  })

  const result = await tool.execute({}, {}, callFor(tool.id)) as any
  assert.deepEqual(result.outputBindings.map((binding: any) => binding.name), [
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.eventId.name,
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.metadataMatches.name,
  ])
  assert.deepEqual(result.__clientToolOutputs.output0, ['battery'])
  assert.deepEqual(result.__clientToolOutputs.output1, ['lowBattery'])
  assert.deepEqual(result.__clientToolOutputs.output4, [
    {
      type: 'properties',
      id: 'battery',
      name: 'Battery',
      valueType: 'float',
      access: 'read/report',
      description: 'Remaining battery percentage',
    },
    { type: 'events', id: 'lowBattery', name: 'Low battery' },
  ])
})

test('metadata descriptors preserve partial evidence and do not invent matches for an empty search', async () => {
  const tool = createDeviceMetadataSearchTool<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({ matches: [] }, {
      complete: false,
      truncated: true,
      limitReason: 'records',
    }),
  })
  const result = await tool.execute({}, {}, callFor(tool.id)) as any
  assert.equal(result.complete, false)
  assert.equal(result.truncated, true)
  assert.equal(result.evidence.limitReason, 'records')
  assert.deepEqual(result.__clientToolOutputs.output4, [])
  assert.equal(result.__clientToolOutputs.output0, undefined)
})

test('raw property history stays a record producer and preserves partial evidence', async () => {
  const tool = createDevicePropertyHistoryTool<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({
      records: [{ timestamp: 2, value: 21 }],
    }, {
      complete: false,
      truncated: true,
      limitReason: 'records',
    }),
  })

  assert.deepEqual(tool.routing?.capabilities, ['subject.property.history.read'])
  assert.equal(tool.id, 'device_property_raw_records')
  assert.deepEqual(tool.routing?.produces, [DEVICE_PROPERTY_ANALYSIS_OUTPUTS.history.name])
  assert.equal(tool.routing?.produces?.includes(DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.name), false)

  const result = await tool.execute({}, {}, callFor(tool.id)) as any
  assert.equal(result.complete, false)
  assert.equal(result.truncated, true)
  assert.equal(result.evidence.limitReason, 'records')
  assert.deepEqual(result.outputBindings.map((binding: any) => binding.name), [
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.history.name,
  ])
})

test('raw property history accepts standard record-stream delivery without changing its logical binding', async () => {
  const tool = createDevicePropertyHistoryTool<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({
      records: {
        kind: 'ai-client-tool-record-stream/v1',
        source: {
          consume: async () => undefined,
        },
        schema: {
          type: 'object',
          properties: {
            timestamp: { type: 'number', 'x-ai-role': 'timestamp' },
            value: { type: 'number', 'x-ai-role': 'number' },
          },
        },
      },
    }),
  })

  const prepared = await tool.execute({}, {}, callFor(tool.id)) as any
  assert.equal(prepared.data.kind, 'ai-client-tool-record-stream/v1')
  assert.equal(prepared.data.bindingName, DEVICE_PROPERTY_ANALYSIS_OUTPUTS.history.name)
  assert.equal(prepared.data.outputShape, DEVICE_PROPERTY_ANALYSIS_OUTPUTS.history.shape)
})

test('aggregate output preserves renderer-neutral records and semantic fields for the canonical compiler', async () => {
  const points = [
    { time: '2026-08-24T10:00:00.000Z', temperature: 20.1 },
    { time: '2026-08-24T10:01:00.000Z', temperature: 20.2 },
  ]
  const fields = [
    {
      name: 'time', type: 'timestamp' as const, role: 'temporal_dimension' as const,
      axis: 'time', encoding: 'date-time' as const, format: 'datetime',
    },
    {
      name: 'temperature', type: 'number' as const, role: 'measure' as const,
      label: 'Temperature', measure: 'temperature', unit: 'celsius', aggregation: 'avg',
    },
  ]
  const tool = createDevicePropertyAggregateDefinition<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({ records: points, fields }),
  })

  assert.deepEqual(tool.routing?.produces, [
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.name, DEVICE_PROPERTY_ANALYSIS_OUTPUTS.historySummary.name,
  ])
  assert.deepEqual(tool.routing?.resultDeliveries, ['auto', 'inline'])
  assert.deepEqual(tool.routing?.capabilities, ['subject.property.aggregate'])
  assert.deepEqual(tool.routing?.analyticalCapability?.output, {
    shape: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.shape,
    fieldSet: { mode: 'execution-authored', measureCoordinates: 'execution-authored', maxFields: 33 },
  })
  assert.deepEqual(tool.routing?.analyticalCapability?.ordering, [{
    axis: 'time',
    direction: 'asc',
    producerGuaranteed: true,
  }])
  assert.deepEqual(tool._meta?.resultBindings?.[0]?.ordering, {
    keys: [{ field: 'time', direction: 'asc' }],
    producerGuaranteed: true,
  })

  const prepared = await tool.execute({}, {}, callFor(tool.id)) as any
  assert.equal(prepared.data, undefined)
  assert.deepEqual(prepared.__clientToolOutputs, { output0: points })
  assert.equal(prepared.outputBindings.length, 1)
  assert.equal(prepared.outputBindings[0].name, DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.name)
  assert.equal(prepared.outputBindings[0].shape, DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.shape)
  assert.equal(prepared.outputBindings[0].path, '$.__clientToolOutputs.output0')
  assert.deepEqual(prepared.outputBindings[0].fields, fields)
  assert.deepEqual(prepared.outputBindings[0].ordering, {
    keys: [{ field: 'time', direction: 'asc' }],
    producerGuaranteed: true,
  })
  assert.equal(JSON.stringify(prepared.outputBindings[0].fields).includes('semanticRole'), false)
  assert.equal(prepared.outputBindings[0].label, copy.displayName)
})

test('ordered paths keep one canonical time key across rows, fields and streamed schema', () => {
  const metadata = {
    properties: [{ id: 'position', name: 'Position', valueType: { type: 'geoPoint' } }],
  }
  const columns = [{ property: 'position', alias: 'position', agg: 'LAST' as const }]
  const rows = normalizeDevicePropertyAggregateData([
    { time: '2026-08-24T10:01:00+00:00', position: '120.2,30.2' },
    { time: '2026-08-24T10:00:00+00:00', position: '120.1,30.1' },
  ], metadata, columns, value => value)
  const fields = createDevicePropertyAggregateFields(metadata, columns, {
    longitude: label => `${label} longitude`,
    latitude: label => `${label} latitude`,
  })
  const schema = createDevicePropertyAggregateRecordSchema(fields)

  assert.deepEqual(rows.map(row => Object.keys(row)), [
    ['time', 'x', 'y'],
    ['time', 'x', 'y'],
  ])
  assert.deepEqual(rows.map(row => row.time), [
    '2026-08-24T10:00:00.000Z',
    '2026-08-24T10:01:00.000Z',
  ])
  assert.equal(rows.some(row => Object.prototype.hasOwnProperty.call(row, 't')), false)
  assert.deepEqual(fields[0], DEVICE_PROPERTY_AGGREGATE_TIME_FIELD)
  assert.deepEqual(fields.map(field => field.name), ['time', 'x', 'y'])
  assert.deepEqual(Object.keys(schema.properties), ['time', 'x', 'y'])
  assert.deepEqual(schema.properties.time, {
    type: 'string',
    'x-ai-role': 'temporal_dimension',
    format: 'date-time',
  })

  const scalarMetadata = {
    properties: [{ id: 'temperature', name: 'Temperature', valueType: { type: 'float' } }],
  }
  const scalarColumns = [{ property: 'temperature', alias: 'temperature', agg: 'AVG' as const }]
  const scalarRows = normalizeDevicePropertyAggregateData([
    { time: '2026-08-24T10:00:00+00:00', temperature: 20.1 },
  ], scalarMetadata, scalarColumns, value => value)
  const scalarFields = createDevicePropertyAggregateFields(scalarMetadata, scalarColumns, {
    longitude: label => `${label} longitude`,
    latitude: label => `${label} latitude`,
  })
  assert.deepEqual(Object.keys(scalarRows[0]), ['time', 'temperature'])
  assert.deepEqual(scalarFields.map(field => field.name), ['time', 'temperature'])
})

test('aggregate compiles one closed temporal contract into the analytical wire', async () => {
  const timeScope = createDomainAgentTimeScopeContract({
    timeRange: 'today, 24h, 7d, 30d, or custom',
    startTime: 'ISO date-time start for custom',
    endTime: 'ISO date-time end for custom',
  })
  let callbackCount = 0
  const tool = createDevicePropertyAggregateDefinition<Record<string, unknown>>({
    copy,
    inputs: [
      { id: 'propertyId', valueType: 'string' },
      {
        id: 'propertyIds',
        valueType: { type: 'array', elementType: { type: 'string' } },
      },
      ...timeScope.inputs,
    ],
    inputAlternatives: createDevicePropertySelectorAlternatives(timeScope.inputAlternatives),
    temporal: timeScope.temporal,
    execute: () => {
      callbackCount += 1
      return devicePropertyAnalysisResult({
        records: [],
        fields: [{ name: 'time', semanticRole: 'timestamp', format: 'datetime' }],
      }, { status: 'empty' })
    },
  })

  assert.equal(tool.parameterSchema?.oneOf?.length, 4)
  const schema = tool.parameterSchema as Record<string, any>
  assert.equal(parameterSchemaAdmits(schema, { propertyId: 'cpu', timeRange: 'today||now' }), false)
  assert.equal(parameterSchemaAdmits(schema, { propertyId: 'cpu', timeRange: 'today' }), true)
  assert.equal(parameterSchemaAdmits(schema, { propertyIds: ['cpu', 'memory'], timeRange: 'today' }), true)
  assert.equal(parameterSchemaAdmits(schema, { propertyId: 'cpu', timeRange: 'custom' }), false)
  assert.equal(parameterSchemaAdmits(schema, {
    propertyIds: ['cpu', 'memory'],
    timeRange: 'custom',
    startTime: '2031-02-03T00:00:00+08:00',
    endTime: '2031-02-04T00:00:00+08:00',
  }), true)
  const executeWhenAdmitted = async (args: Record<string, unknown>) => {
    if (!parameterSchemaAdmits(schema, args)) return false
    await tool.execute(args, {}, callFor(tool.id))
    return true
  }
  assert.equal(await executeWhenAdmitted({
    propertyId: 'cpu',
    timeRange: 'today||now',
  }), false)
  assert.equal(callbackCount, 0)
  assert.equal(await executeWhenAdmitted({ propertyId: 'cpu', timeRange: 'today' }), true)
  assert.equal(await executeWhenAdmitted({
    propertyIds: ['cpu', 'memory'],
    timeRange: 'custom',
    startTime: '2031-02-03T00:00:00+08:00',
    endTime: '2031-02-04T00:00:00+08:00',
  }), true)
  assert.equal(callbackCount, 2)

  const routing = tool.routing as Record<string, any>
  const temporalBindings = routing.analyticalCapability.argumentBindings
    .filter((binding: Record<string, any>) => binding.semantic === 'temporal')
  assert.deepEqual(temporalBindings, [{
    semantic: 'temporal',
    rangeArgument: 'timeRange',
    startArgument: 'startTime',
    endArgument: 'endTime',
    customValue: 'custom',
    encoding: 'date-time',
  }])
  assert.equal(routing.temporalArgumentBinding, undefined)
  assert.deepEqual(routing.consumerPorts, [{
    name: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name,
    type: 'structured-data',
    mediaType: 'application/json',
    shape: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.shape,
    required: false,
    sourcePolicy: 'EITHER',
    argumentBinding: {
      argument: 'propertyId',
      valueCardinality: 'exactly-one',
      encoding: 'single-string',
    },
  }])

})

test('only trend aggregate series advertise auto delivery for shared presentation compilation', () => {
  const general = createDeviceAnalysisTools().map(factory => factory.build())
  const deliveries = Object.fromEntries(general.map(tool => [tool.id, tool.routing?.resultDeliveries]))
  assert.deepEqual(deliveries.device_query_online_rate_trend, ['auto'])
  assert.deepEqual(deliveries.device_query_message_trend, ['auto'])
  assert.deepEqual(deliveries.device_property_aggregate, ['auto'])
  assert.deepEqual(deliveries.device_get_state_summary, ['inline'])
  assert.deepEqual(deliveries.device_property_raw_records, ['inline'])
})

test('empty aggregate results remain successful empty evidence without fabricating a chart', async () => {
  const tool = createDevicePropertyAggregateDefinition<Record<string, unknown>>({
    copy,
    inputs: [],
    execute: () => devicePropertyAnalysisResult({
      records: [],
      fields: [{
        name: 'time', type: 'timestamp', role: 'temporal_dimension',
        axis: 'time', encoding: 'date-time', format: 'datetime',
      }],
    }, { status: 'empty' }),
  })

  const result = await tool.execute({}, {}, callFor(tool.id)) as any
  assert.equal(result.status, 'empty')
  assert.deepEqual(result.__clientToolOutputs.output0, [])
  assert.equal(result.data, undefined)
  assert.deepEqual(result.outputBindings.map((binding: any) => binding.name), [
    DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.name,
  ])
  assert.equal(result.outputBindings.length, 1)
  assert.equal(result.outputBindings[0].path, '$.__clientToolOutputs.output0')
  assert.equal(result.outputBindings[0].recordPath, '$')
  assert.equal(result.outputBindings[0].recordCount, 0)
  assert.equal(result.outputBindings[0].completeness, 'complete')
  assert.deepEqual(result.outputBindings[0].fields, [{
    name: 'time', type: 'timestamp', role: 'temporal_dimension',
    axis: 'time', encoding: 'date-time', format: 'datetime',
  }])
  assert.deepEqual(result.outputBindings[0].ordering, {
    keys: [{ field: 'time', direction: 'asc' }], producerGuaranteed: true,
  })
})

test('workbench and general analysis share aggregation semantics without treating paths as statistical trends', () => {
  const workbench = createDevicePropertyAggregateDefinition<Record<string, unknown>>({
    copy, inputs: [],
    execute: () => devicePropertyAnalysisResult({ records: [], fields: [] }),
  })
  const general = createDeviceAnalysisTools().map(factory => factory.build())
  const source = routing(serializedTool(general, workbench.id))
  const actual = routing(toAiClientToolSessionDefinition(workbench))
  assert.deepEqual(actual.intents, source.intents)
  assert.deepEqual(actual.analyticalCapability.semanticIntentBindings, source.analyticalCapability.semanticIntentBindings)
  assert.deepEqual(actual.analyticalCapability.measures, source.analyticalCapability.measures)
  const bound = actual.analyticalCapability.semanticIntentBindings.map((binding: any) => binding.intent)
  assert.ok(bound.length > 0 && bound.length < actual.intents.length)
  assert.ok(bound.every((intent: string) => actual.intents.includes(intent)))
})

test('property pages only expose totals and count claims proved by the current source', async () => {
  const original = iotDeviceDetailRealApi.queryPropertyData
  const args = { deviceId: 'sensor', propertyId: 'reading', pageSize: 1, timeRange: '24h' }
  const metadata = async () => ({ metadata: { properties: [
    { id: 'reading', valueType: { type: 'double', unit: 'm', unitName: 'metre' } },
  ] } }) as any
  let calls = 0
  try {
    for (const total of [undefined, 0, 5]) {
      iotDeviceDetailRealApi.queryPropertyData = async () => {
        calls++
        return { result: { data: [{ timestamp: 42, value: 0 }], total } } as any
      }
      const result = await devicePropertyService.propertyHistory(args, metadata)
      assert.equal(result.data[0].value, 0)
      assert.equal(result.evidence?.totalCount, total === 5 ? 5 : undefined)
      assert.equal(result.evidence?.returnedCount, total === 5 ? 1 : undefined)
      assert.equal(result.evidence?.supportsAbsenceClaim, false)
      assert.equal(result.evidence?.claims?.length ?? 0, total === 5 ? 1 : 0)
      assert.equal(result.exhaustive, false)

      const detail = createDeviceDetailPropertyService({ id: 'sensor' } as any, metadata)
      const overview = await detail.propertyHistorySummary({ ...args, sampleLimit: 1 })
      assert.equal(overview.status, total === 5 ? 'ok' : 'partial')
      assert.equal(overview.evidence?.totalCount, result.evidence?.totalCount)
      assert.deepEqual(overview.evidence?.claims, result.evidence?.claims)
      assert.equal(overview.evidence?.modelSample?.count, 1)
      assert.equal(overview.summary?.sampleCount, 1)
      assert.equal(overview.summary.unit, 'm')
      assert.equal(overview.summary.unitLabel, 'metre')
      assert.equal(typeof overview.summary.queriedAt, 'number')
      assert.notEqual(overview.summary.queriedAt, 42)
      assert.equal(overview.evidence?.facts?.queriedAt, overview.summary.queriedAt)
      const count = await detail.propertyHistorySummary({ ...args, sampleLimit: 0 })
      assert.equal(count.evidence?.modelSample?.count, 0)
      assert.equal(count.summary.returned, 0)
      assert.equal(count.evidence?.facts?.returned, 0)
      assert.equal(count.evidence?.facts?.unit, 'm')
      assert.equal(count.evidence?.totalCount, total === 5 ? 5 : undefined)
      assert.equal(count.evidence?.returnedCount, total === 5 ? 0 : undefined)
      assert.equal(count.exhaustive, false)
      assert.equal(count.requestSatisfied, total === 5)
      assert.deepEqual(count.data, total === 5 ? { total: 5, samples: [] } : { samples: [] })
    }
    iotDeviceDetailRealApi.queryPropertyData = async () => ({ result: { data: [], total: 0 } }) as any
    const detail = createDeviceDetailPropertyService({ id: 'sensor' } as any, metadata)
    const empty = await detail.propertyHistorySummary(args, { environment: { timeZone: 'Asia/Tokyo' } } as any)
    assert.equal(empty.status, 'empty')
    assert.equal(empty.summary?.total, 0)
    assert.equal(empty.evidence?.requestedRange?.zoneId, 'Asia/Tokyo')
    assert.equal(empty.evidence?.supportsAbsenceClaim, true)
    const laterPage = await devicePropertyService.propertyHistory({ ...args, pageIndex: 1 }, metadata)
    assert.equal(laterPage.evidence?.supportsAbsenceClaim, false)
    iotDeviceDetailRealApi.queryPropertyData = async () => ({ result: { data: [] } }) as any
    const unknown = await detail.propertyHistorySummary(args)
    assert.equal(unknown.status, 'partial')
    assert.equal(unknown.summary?.total, undefined)
    assert.equal(unknown.evidence?.supportsAbsenceClaim, false)
    iotDeviceDetailRealApi.queryPropertyData = async () => ({ status: 403, success: false, result: { data: [], total: 0 } }) as any
    const denied = await detail.propertyHistorySummary(args)
    assert.equal(denied.success, false)
    assert.notEqual(denied.evidence?.supportsAbsenceClaim, true)
    await assert.rejects(devicePropertyService.propertyHistory({ ...args, propertyId: 'unknown' }, metadata))
    assert.equal(calls, 9)
  } finally {
    iotDeviceDetailRealApi.queryPropertyData = original
  }
})
