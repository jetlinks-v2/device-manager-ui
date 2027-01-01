import dayjs from 'dayjs'
import {
  clientToolOutput,
  clientToolResult,
  defineClientTool,
  type ClientToolInput,
  type ClientToolInputAlternative,
  type CompiledClientTool,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import {
  defineClientToolStringArgumentBinding,
  type ClientToolTemporalAuthoring,
  type ClientToolSuccessOptions,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolDefinition'
import type {
  AiClientToolCall,
  AiClientToolOutputField,
} from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { normalizeAiClientToolOutputFields } from '@jetlinks-web-core/layout/components/AiChat/clientToolResult'
import { createDomainAgentClaim } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import {
  IOT_DEVICE_PROPERTY_AGGREGATE_ANALYTICAL,
  IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS,
  IOT_DEVICE_PROPERTY_AGGREGATE_NOT_FOR,
} from '../../../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support'
import { DEVICE_PROPERTY_AGGREGATE_TIME_FIELD } from './propertyAggregateSupport'
import { pageCoverage } from '../../../agentCapabilities/devicePage'
import { formatDeviceInstant } from '../../../agentCapabilities/deviceStateFields'
import { reportDeviceSnapshot } from '../../../agentCapabilities/deviceGuidance/receipt'
import { metadataFields, metadataItemId, metadataMatch, normalizeMetadataSection, type MetadataSection as SchemaSection } from './deviceMetadata'
import i18n from '@jetlinks-web-core/locales'

type JsonRecord = Record<string, unknown>
type MaybePromise<T> = T | Promise<T>

export const DEVICE_PROPERTY_ANALYSIS_TOOL_IDS = {
  modelGet: 'device_model_get',
  metadataSearch: 'device_metadata_search',
  latestProperties: 'device_latest_properties',
  propertySnapshot: 'device_property_snapshot',
  propertyHistorySummary: 'device_property_history_summary',
  propertyHistory: 'device_property_raw_records',
  propertyAggregate: 'device_property_aggregate',
} as const

export const DEVICE_PROPERTY_ANALYSIS_OUTPUTS = {
  propertyId: { name: 'subject-property-id', shape: 'schema.property-ids' },
  eventId: { name: 'subject-event-id', shape: 'schema.event-ids' },
  functionId: { name: 'subject-function-id', shape: 'schema.function-ids' },
  tagId: { name: 'subject-tag-id', shape: 'schema.tag-ids' },
  modelDetail: { name: 'subject-schema-detail', shape: 'schema.definition' },
  modelFile: { name: 'subject-schema-file', shape: 'schema.definition.file' },
  metadataMatches: { name: 'subject-schema-matches', shape: 'schema.field-descriptors' },
  latest: { name: 'property-snapshot', shape: 'property.snapshot' },
  historySummary: { name: 'property-history-summary', shape: 'time-series.summary' },
  historyCount: { name: 'property-history-count', shape: 'time-series.summary' },
  history: { name: 'property-history-records', shape: 'time-series.records' },
  aggregate: { name: 'property-aggregate', shape: 'time-series.aggregate' },
} as const

// The physical row field, analytical axis and declared ordering share one canonical time identity.
const DEVICE_PROPERTY_AGGREGATE_ORDERING = {
  keys: [{ field: DEVICE_PROPERTY_AGGREGATE_TIME_FIELD.name, direction: 'asc' as const }],
  producerGuaranteed: true,
}

export interface DevicePropertyAnalysisExecution<TResult> {
  value: TResult
  status?: string
  complete?: boolean
  truncated?: boolean
  limitReason?: string
  cardinality?: ClientToolSuccessOptions['cardinality']
  summary?: JsonRecord
  requestedRange?: JsonRecord
  observedRange?: JsonRecord
  facts?: JsonRecord
  warnings?: string[]
}

export interface DevicePropertyAnalysisCopy {
  description: string
  help?: string
  displayName?: string
  progressText?: string
}

interface DeviceMemberSource extends JsonRecord {
  subject?: { type?: string; name?: string }
}

export interface DeviceModelGetResult extends DeviceMemberSource {
  model: Partial<Record<SchemaSection, JsonRecord[]>>
  markdown?: unknown
  metadata?: unknown
  file?: JsonRecord
}

export interface DeviceMetadataSearchMatch extends JsonRecord {
  type: string
  id?: unknown
}

export interface DeviceMetadataSearchResult extends DeviceMemberSource {
  matches: DeviceMetadataSearchMatch[]
}

export interface DevicePropertyHistoryResult extends JsonRecord {
  records: unknown
  label?: string
  displayDeviceId?: string
  valueUnits?: { unit: string; unitLabel?: string }
}

export interface DevicePropertyAggregateResult extends JsonRecord {
  deviceName?: string
  records?: unknown
  whole?: JsonRecord
  fields: readonly AiClientToolOutputField[]
}

interface DevicePropertyToolDependencies<TContext, TResult> {
  copy: DevicePropertyAnalysisCopy
  inputs: ClientToolInput[]
  inputAlternatives?: ClientToolInputAlternative[]
  temporal?: ClientToolTemporalAuthoring<JsonRecord>
  execute: (
    args: JsonRecord,
    context: TContext,
    call: AiClientToolCall,
  ) => MaybePromise<DevicePropertyAnalysisExecution<TResult>>
}

const owner = { module: 'device-manager-ui', group: 'device-property-analysis' } as const

/** Preserve execution-authored field identity in the immutable result binding. */
const stabilizeAggregateFields = (
  fields: readonly AiClientToolOutputField[],
): AiClientToolOutputField[] => fields.map(field => ({ ...field }))

const toClientToolResult = <TResult>(
  result: DevicePropertyAnalysisExecution<TResult>, claims?: ClientToolSuccessOptions['claims'],
) => {
  const options = {
    ...(claims ? { claims } : {}),
    ...(result.status ? { status: result.status } : {}),
    ...(result.cardinality ? { cardinality: result.cardinality } : {}),
    ...(result.summary ? { summary: result.summary } : {}),
    ...(result.requestedRange ? { requestedRange: result.requestedRange } : {}),
    ...(result.observedRange ? { observedRange: result.observedRange } : {}),
    ...(result.facts ? { facts: result.facts } : {}),
    ...(result.warnings?.length ? { warnings: result.warnings } : {}),
    ...(result.limitReason ? { limitReason: result.limitReason } : {}),
  }
  return result.complete === false || result.truncated === true
    ? clientToolResult.partial(result.value, {
        ...options,
        ...(result.complete === true ? { requestSatisfied: true, exhaustive: false } : {}),
        ...(result.truncated === true ? { displayTruncated: true } : {}),
      })
    : clientToolResult.success(result.value, {
        ...options,
        ...(result.complete === true ? { requestSatisfied: true } : {}),
        status: result.status === 'empty' ? 'empty' : 'ok',
      })
}

export const devicePropertyAnalysisResult = <TResult>(
  value: TResult,
  options: Omit<DevicePropertyAnalysisExecution<TResult>, 'value'> = {},
): DevicePropertyAnalysisExecution<TResult> => ({ value, ...options })

const toolPresentation = (copy: DevicePropertyAnalysisCopy) => ({
  ...(copy.displayName ? { displayName: copy.displayName } : {}),
  ...(copy.progressText ? { progressText: copy.progressText } : {}),
})

const schemaIds = (result: DeviceModelGetResult, section: SchemaSection) => {
  const ids = metadataFields(result.model?.[section])
    .map(metadataItemId)
    .filter(Boolean)
  return ids.length ? Array.from(new Set(ids)) : undefined
}

const searchedSchemaIds = (result: DeviceMetadataSearchResult, section: SchemaSection) => {
  const ids = (result.matches || [])
    .filter(item => item?.type === section)
    .map(item => String(item?.id ?? '').trim())
    .filter(Boolean)
  return ids.length ? Array.from(new Set(ids)) : undefined
}

const schemaMatches = (matches: DeviceMetadataSearchMatch[]) => (
  matches
    .filter(item => String(item?.id ?? '').trim())
    .map(item => ({ ...item, id: String(item.id).trim() }))
)

// The limit applies to one section or the filtered search, never to auxiliary identifier bindings.
export const metadataPageEvidence = (data: unknown[], total: number, limit: number) => {
  const page = pageCoverage({ data, total }, 0, limit)
  return {
    complete: page.requestSatisfied,
    truncated: page.truncated,
    cardinality: page.cardinality,
    ...('facts' in page ? { facts: page.facts } : {}),
  }
}

const memberLabel = (name: string, locale?: string) =>
  i18n.global.t(name === 'unit' ? 'IotSceneLinkage.editor.unit' : `DeviceDetail.agentTools.metadata.fields.${name}`, {}, { locale })

const memberRecords = <TResult extends DeviceMemberSource>(
  select: (result: TResult) => DeviceMetadataSearchMatch[] | undefined, optional = false,
) =>
  clientToolOutput.recordSet<TResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.metadataMatches,
    optional,
    recordPath: '$',
    select,
    resolveLabel: ({ subject, section, types }, _rows, _fields, locale) => {
      const type = subject?.type
      const part = normalizeMetadataSection(Array.isArray(types) && types.length === 1 ? types[0] : section)
      return [
        type === 'product' || type === 'device' ? i18n.global.t(`Domain.homeAgent.subject.${type}`, {}, { locale }) : '',
        subject?.name?.trim(),
        part === 'all' ? '' : i18n.global.t(`Domain.homeAgent.metadata.${part}`, {}, { locale }),
      ].filter(Boolean).join(' · ')
    },
    fields: ['id', 'name', 'valueType', 'access', 'typeName', 'description', 'unit'].map(name => ({
      name, type: 'string', role: name === 'id' ? 'identifier' : 'label', label: memberLabel(name),
    })),
    fieldLabels: (field, locale) => ({ label: memberLabel(field.name, locale) }),
  })

const modelMembers = (result: DeviceModelGetResult) => {
  const section = normalizeMetadataSection(result.section)
  if (section === 'all' || !Array.isArray(result.model[section])) return undefined
  const typeName = i18n.global.t(`DeviceDetail.agentTools.metadata.types.${section}`)
  return schemaMatches(metadataFields(result.model[section]).map(item => metadataMatch(section, item, typeName)))
}

// Prefer the owner's bounded presentation so field names, types and access modes survive the typed projection.
const modelDetail = (result: DeviceModelGetResult) => {
  if (typeof result.markdown === 'string' && result.markdown.trim()) return result.markdown
  if (result.metadata !== undefined && result.metadata !== null) return result.metadata
  return result.model
}

const schemaOutputs = <TResult>(selector: (result: TResult, section: SchemaSection) => string[] | undefined) => ([
  clientToolOutput.lookup<TResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId,
    optional: true,
    select: result => selector(result, 'properties'),
  }),
  clientToolOutput.lookup<TResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.eventId,
    optional: true,
    select: result => selector(result, 'events'),
  }),
  clientToolOutput.lookup<TResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.functionId,
    optional: true,
    select: result => selector(result, 'functions'),
  }),
  clientToolOutput.lookup<TResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.tagId,
    optional: true,
    select: result => selector(result, 'tags'),
  }),
])

export const createDeviceModelGetTool = <TContext>(
  dependencies: DevicePropertyToolDependencies<TContext, DeviceModelGetResult> & { fileOutput?: boolean },
): CompiledClientTool<TContext> => defineClientTool<JsonRecord, TContext, DeviceModelGetResult>({
  id: DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.modelGet,
  description: {
    text: dependencies.copy.description,
    help: dependencies.copy.help,
    capabilities: ['subject.schema.read'],
    intents: ['读取设备物模型定义', 'read subject schema definitions'],
  },
  presentation: toolPresentation(dependencies.copy),
  inputs: dependencies.inputs,
  inputAlternatives: dependencies.inputAlternatives,
  effect: { kind: 'READ' },
  output: [
    ...schemaOutputs<DeviceModelGetResult>(schemaIds),
    clientToolOutput.detail<DeviceModelGetResult>({
      ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.modelDetail,
      select: modelDetail,
    }),
    ...(dependencies.fileOutput ? [clientToolOutput.detail<DeviceModelGetResult>({
      ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.modelFile,
      optional: true,
      select: result => result.file,
    })] : []),
    memberRecords<DeviceModelGetResult>(modelMembers, true),
  ],
  owner,
  execute: async (args, context, call) => toClientToolResult(
    await dependencies.execute(args, context, call),
  ),
})

export const createDeviceMetadataSearchTool = <TContext>(
  dependencies: DevicePropertyToolDependencies<TContext, DeviceMetadataSearchResult>,
): CompiledClientTool<TContext> => defineClientTool<JsonRecord, TContext, DeviceMetadataSearchResult>({
  id: DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.metadataSearch,
  description: {
    text: dependencies.copy.description,
    help: dependencies.copy.help,
    capabilities: ['subject.schema.search'],
    intents: ['定位设备物模型字段标识', 'resolve subject schema field identifiers'],
  },
  presentation: toolPresentation(dependencies.copy),
  inputs: dependencies.inputs,
  inputAlternatives: dependencies.inputAlternatives,
  effect: { kind: 'READ' },
  output: [
    ...schemaOutputs<DeviceMetadataSearchResult>(searchedSchemaIds),
    memberRecords<DeviceMetadataSearchResult>(result => schemaMatches(result.matches)),
  ],
  owner,
  execute: async (args, context, call) => toClientToolResult(
    await dependencies.execute(args, context, call),
  ),
})

const observationTime = {
  name: 'timestamp', type: 'timestamp', role: 'temporal_dimension', axis: 'time', encoding: 'epoch-millis', format: 'datetime',
} as const

const observationFieldLabel = (name: string, locale?: string) =>
  i18n.global.t(`DeviceDetail.agentTools.propertySnapshot.fields.${name}`, {}, { locale })

const observationValue = { name: 'formattedValue', type: 'string', role: 'label' } as const

const observationFields = (fields: readonly AiClientToolOutputField[]) => ({
  fields: fields.map(field => ({ ...field, label: observationFieldLabel(field.name) })),
  fieldLabels: (field: AiClientToolOutputField, locale: string) => ({ label: observationFieldLabel(field.name, locale) }),
})

const historyFields = () => {
  const display = observationFields([observationTime, observationValue])
  const value = { name: 'value', type: 'number', role: 'measure', label: observationFieldLabel('value') } as const
  return {
    ...display,
    fields: [...display.fields, value],
    resolveFields: ({ valueUnits }: DevicePropertyHistoryResult) => {
      if (!valueUnits) return display.fields
      return normalizeAiClientToolOutputFields([...display.fields, { ...value, ...valueUnits }]) ?? display.fields
    },
  }
}

const readingFields: readonly AiClientToolOutputField[] = [
  { name: 'propertyId', type: 'string', role: 'identifier' },
  { name: 'propertyName', type: 'string', role: 'label' },
  observationValue,
]

// Readers establish the subject before providing a label. Only the selected samples own this note.
const sampleScope = (
  binding: string, label: unknown, rows: unknown, locale?: string,
): ClientToolSuccessOptions['claims'] => {
  if (typeof label !== 'string' || !label || label.length > 120 || !Array.isArray(rows)
    || !rows.length || !rows.every(row => Number.isSafeInteger(row?.timestamp) && dayjs(row.timestamp).isValid())) return
  return [{
    id: 'summary', role: 'summary', visibility: 'user', binding, label,
    value: i18n.global.t('Domain.homeAgent.tool.history.coverage', {}, { locale }),
  }]
}

// The reader has checked the subject and each observation. A partial snapshot covers only those fields.
const partialSnapshotClaims = (value: JsonRecord, locale?: string, timeZone?: string): ClientToolSuccessOptions['claims'] => {
  const { deviceName, data } = value
  if (typeof deviceName !== 'string' || !deviceName || !Array.isArray(data) || !data.length) return
  const samples = data.filter(row => row.success && row.source === 'history'
    && Number.isSafeInteger(row.timestamp) && dayjs(row.timestamp).isValid())
  const latest = Math.max(...samples.map(row => row.timestamp))
  const recent = samples.filter(row => row.timestamp === latest)
  const field = recent.length === 1 ? recent[0] : undefined
  const name = typeof field?.propertyName === 'string' ? field.propertyName.trim() : ''
  const reading = typeof field?.formattedValue === 'string' && field.formattedValue.length <= 120 ? field.formattedValue : ''
  const property = name && name !== field.propertyId && name.length <= 120
    ? ` · ${name}${reading ? ` ${reading}` : ''}` : ''
  const summary = samples.length
    ? i18n.global.t('DeviceDetail.agentTools.propertySnapshot.partial', [
        deviceName, data.length, samples.length, formatDeviceInstant(latest, timeZone), property,
      ], { locale })
    : i18n.global.t('DeviceDetail.agentTools.propertySnapshot.unverified', [deviceName], { locale })
  return [{
    id: 'summary', role: 'summary', visibility: 'user', binding: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.latest.name,
    label: deviceName, value: summary,
  }]
}

export const createDeviceLatestPropertiesTool = <TContext, TResult extends JsonRecord>(
  dependencies: DevicePropertyToolDependencies<TContext, TResult>,
  mode: 'legacy' | 'snapshot' = 'legacy',
): CompiledClientTool<TContext> => defineClientTool<JsonRecord, TContext, TResult>({
  id: mode === 'snapshot' ? DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.propertySnapshot : DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.latestProperties,
  description: {
    text: dependencies.copy.description,
    help: dependencies.copy.help,
    capabilities: ['subject.property.latest'],
    intents: ['读取设备属性当前值', 'read current subject property values'],
  },
  presentation: toolPresentation(dependencies.copy),
  inputs: dependencies.inputs,
  inputAlternatives: dependencies.inputAlternatives,
  consumes: [{ name: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name, optional: true, source: 'EITHER' }],
  effect: { kind: 'READ' },
  output: clientToolOutput.detail<TResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.latest,
    ...(mode === 'snapshot' ? {
      recordPath: '$.data',
      resolveLabel: (result: TResult) => typeof result.deviceName === 'string' ? result.deviceName : undefined,
      ...observationFields([...readingFields, observationTime]),
    } : {}),
    select: result => result,
  }),
  owner,
  execute: async (args, context, call) => {
    const startedAt = Date.now()
    const result = await dependencies.execute(args, context, call)
    if (mode !== 'snapshot') return toClientToolResult(result)
    const { deviceName, data } = result.value
    const locale = call.executionContext?.locale
    const timeZone = call.environment?.timeZone
    const claims = result.complete
      ? sampleScope(DEVICE_PROPERTY_ANALYSIS_OUTPUTS.latest.name, deviceName, data, locale)
      : partialSnapshotClaims(result.value, locale, timeZone)
    const summary = {
      ...result.summary,
      queriedAt: formatDeviceInstant(startedAt, timeZone),
      ...(claims?.length ? { description: claims[0].value } : {}),
    }
    if (result.complete && !result.truncated && Array.isArray(data)) {
      reportDeviceSnapshot(call, summary.queriedAt, data)
    }
    return toClientToolResult({ ...result, summary }, claims)
  },
})

const countLabels = (locale?: string) => ({
  label: i18n.global.t('components.AiChat.domainAgent.claims.recordCount', {}, { locale }),
  unitLabel: i18n.global.t('RuntimeMonitor.deviceRuntimeRecordsUnit', {}, { locale }),
})

type NamedHistory = { sample: JsonRecord; label?: string }

// The discovery lookup contains an array, even for one match. A history call accepts a literal
// property ID. A single-string resource binding would transport the entire catalog as JSON.
export const createDevicePropertyHistorySummaryTool = <TContext, TResult extends JsonRecord>(
  dependencies: DevicePropertyToolDependencies<TContext, TResult> & {
    resolveCountLabel?: (deviceId: string, propertyId: string) => Promise<string | undefined>
  },
): CompiledClientTool<TContext> => defineClientTool<JsonRecord, TContext, NamedHistory>({
  id: DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.propertyHistorySummary,
  description: {
    text: dependencies.copy.description,
    help: dependencies.copy.help,
    capabilities: ['subject.property.history.summary'],
    intents: ['统计设备属性历史', 'summarize subject property history'],
    notFor: [
      '分析属性趋势、分桶统计或地理位置轨迹',
      'analyze property trends, bucketed statistics, or geographic paths',
    ],
  },
  presentation: toolPresentation(dependencies.copy),
  inputs: dependencies.inputs,
  inputAlternatives: dependencies.inputAlternatives,
  consumes: [{ name: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name, source: 'EITHER' }],
  effect: { kind: 'READ' },
  output: [
    clientToolOutput.detail<NamedHistory>({
      ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.historySummary,
      optional: !!dependencies.resolveCountLabel,
      select: result => result.label ? undefined : result.sample,
    }),
    // A named count is the only deliverable. Its bounded sample stays in the same read's model summary.
    ...(dependencies.resolveCountLabel ? [clientToolOutput.detail<NamedHistory>({
      ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.historyCount,
      optional: true,
      recordPath: '$',
      select: result => result.label ? [{ total: result.sample.total }] : undefined,
      resolveLabel: result => result.label,
      fields: [{
        name: 'total', type: 'integer', role: 'measure', measure: 'property_records',
        aggregation: 'count', unit: 'count', ...countLabels(),
      }],
      fieldLabels: (_field, locale) => countLabels(locale),
    })] : []),
  ],
  owner,
  execute: async (args, context, call) => {
    const result = await dependencies.execute(args, context, call)
    const sample = result.value
    const { deviceId, propertyId, total } = sample
    const original = { ...result, value: { sample } }
    if (!dependencies.resolveCountLabel || !result.complete || typeof total !== 'number'
      || !Number.isSafeInteger(total) || total < 0 || typeof deviceId !== 'string' || typeof propertyId !== 'string') {
      return toClientToolResult(original)
    }
    // A missing or inaccessible model does not invalidate the independently authorized history result.
    const label = await dependencies.resolveCountLabel(deviceId, propertyId).catch(() => undefined)
    const title = label && `${label} · ${countLabels(call.executionContext?.locale).label}`
    if (!title || title.length > 120) return toClientToolResult(original)
    const samples = Array.isArray(sample.samples) ? sample.samples.map(row =>
      Number.isSafeInteger(row?.timestamp) && dayjs(row.timestamp).isValid()
        ? { ...row, timestampText: formatDeviceInstant(row.timestamp, call.environment?.timeZone) } : row) : undefined
    return toClientToolResult({
      ...result, value: { sample, label }, summary: { ...result.summary, label, samples },
    }, [
      createDomainAgentClaim('recordCount', title, total, 'integer', {
        binding: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.historyCount.name, unit: 'count',
      }),
    ])
  },
})

export const createDevicePropertyHistoryTool = <TContext>(
  dependencies: DevicePropertyToolDependencies<TContext, DevicePropertyHistoryResult>,
): CompiledClientTool<TContext> => defineClientTool<JsonRecord, TContext, DevicePropertyHistoryResult>({
  id: DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.propertyHistory,
  description: {
    text: dependencies.copy.description,
    help: dependencies.copy.help,
    capabilities: ['subject.property.history.read'],
    intents: ['读取设备属性的未聚合历史明细', 'read unaggregated subject property history records'],
    notFor: [
      '分析属性趋势、分桶统计或地理位置轨迹',
      'analyze property trends, bucketed statistics, or geographic paths',
    ],
  },
  presentation: toolPresentation(dependencies.copy),
  inputs: dependencies.inputs,
  inputAlternatives: dependencies.inputAlternatives,
  consumes: [{ name: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name, source: 'EITHER' }],
  effect: { kind: 'READ' },
  output: clientToolOutput.recordSet<DevicePropertyHistoryResult>({
    ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.history,
    select: result => result.records,
    recordPath: '$',
    resolveLabel: ({ label, displayDeviceId }, _rows, _fields, locale) => {
      const id = displayDeviceId ? `${i18n.global.t('IotDeviceDetail.detail.deviceId', {}, { locale })} · ${displayDeviceId}` : undefined
      const title = [label, id].filter(Boolean).join(' · ')
      return title && title.length <= 120 ? title : id
    },
    ...historyFields(),
  }),
  owner,
  execute: async (args, context, call) => {
    const result = await dependencies.execute(args, context, call)
    const { label, records } = result.value
    return toClientToolResult(result, result.complete
      ? sampleScope(DEVICE_PROPERTY_ANALYSIS_OUTPUTS.history.name, label, records, call.executionContext?.locale)
      : undefined)
  },
})

export const createDevicePropertyAggregateDefinition = <TContext>(
  dependencies: DevicePropertyToolDependencies<TContext, DevicePropertyAggregateResult>,
): CompiledClientTool<TContext> => defineClientTool<JsonRecord, TContext, DevicePropertyAggregateResult>({
  id: DEVICE_PROPERTY_ANALYSIS_TOOL_IDS.propertyAggregate,
  description: {
    text: dependencies.copy.description,
    help: dependencies.copy.help,
    capabilities: ['subject.property.aggregate'],
    intents: [...IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS],
    notFor: [...IOT_DEVICE_PROPERTY_AGGREGATE_NOT_FOR],
  },
  presentation: toolPresentation(dependencies.copy),
  inputs: dependencies.inputs,
  inputAlternatives: dependencies.inputAlternatives,
  consumes: [{
    name: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.name,
    type: 'structured-data',
    mediaType: 'application/json',
    shape: DEVICE_PROPERTY_ANALYSIS_OUTPUTS.propertyId.shape,
    required: false,
    sourcePolicy: 'EITHER',
    bindArgument: defineClientToolStringArgumentBinding<JsonRecord>('propertyId'),
  }],
  analytical: IOT_DEVICE_PROPERTY_AGGREGATE_ANALYTICAL,
  ...(dependencies.temporal ? { temporal: dependencies.temporal } : {}),
  effect: { kind: 'READ', cacheableWithinTurn: true },
  output: [
    clientToolOutput.aggregateSeries<DevicePropertyAggregateResult>({
      ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate,
      label: dependencies.copy.displayName,
      delivery: 'auto',
      select: result => result.records,
      recordPath: '$',
      fields: stabilizeAggregateFields([DEVICE_PROPERTY_AGGREGATE_TIME_FIELD]),
      ordering: DEVICE_PROPERTY_AGGREGATE_ORDERING,
      optional: true,
      resolveFields: result => stabilizeAggregateFields(result.fields),
    }),
    clientToolOutput.detail<DevicePropertyAggregateResult>({
      ...DEVICE_PROPERTY_ANALYSIS_OUTPUTS.historySummary,
      label: dependencies.copy.displayName,
      resolveLabel: ({ deviceName, fields }, _value, _fields, locale) => {
        const method = fields[0]?.aggregation
        if (!deviceName || !method || !fields.every(field => field.aggregation === method)) return deviceName
        const label = i18n.global.t(`IotGeneralAgent.propertyAggregate.outputLabel.${method}`, { property: deviceName }, { locale })
        const title = method === 'count' ? `${label} (${countLabels(locale).unitLabel})` : label
        return title.length <= 120 ? title : deviceName
      },
      select: result => result.whole,
      recordPath: '$.data',
      optional: true,
      ...observationFields(readingFields),
    }),
  ],
  owner,
  execute: async (args, context, call) => toClientToolResult(
    await dependencies.execute(args, context, call),
  ),
})

/** Keeps property selection and time selection in one closed oneOf schema without weakening either discriminator. */
export const createDevicePropertySelectorAlternatives = (
  baseAlternatives: readonly ClientToolInputAlternative[] = [{ required: [] }],
): ClientToolInputAlternative[] => baseAlternatives.flatMap(alternative => ([
  {
    ...alternative,
    title: `${alternative.title || 'Input'} / single property`,
    required: ['propertyId', ...alternative.required],
    forbidden: ['propertyIds', ...(alternative.forbidden || [])],
  },
  {
    ...alternative,
    title: `${alternative.title || 'Input'} / multiple properties`,
    required: ['propertyIds', ...alternative.required],
    forbidden: ['propertyId', ...(alternative.forbidden || [])],
  },
]))
