import i18n from '@jetlinks-web-core/locales'
import { deviceRecordSet } from '../deviceSearchResult'
import { createDeviceMessageTrendFields, deviceTrendFieldLabels } from '../deviceTrendFields'
import { createDeviceStateFields, deviceQueryLabel, deviceStateFieldLabels } from '../deviceStateFields'
import {
  clientToolOutput,
  defineClientTool,
  defineClientToolFactory,
  defineClientToolAnalyticalProducer,
  defineClientTools,
  type CompiledClientTool,
  type ClientToolAnalyticalAuthoring,
  type ClientToolAnalyticalSemanticIntentBindingDefinition,
  type ClientToolInput,
  type ClientToolConsumedResource,
  type ClientToolDescription,
  type ClientToolInputAlternative,
  type ClientToolOutput,
  type AiClientToolOutputField,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import {
  defineClientToolPrimarySubjectArgumentBinding,
  defineClientToolStringArgumentBinding,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolDefinition'
import type { GeneralAgentContext } from '@jetlinks-web-core/layout/components/AiChat/generalAgentRuntime'
import {
  adaptDomainAgentClientToolResult,
  createDomainAgentTimeScopeContract,
  domainAgentEnumArrayValueType,
  domainAgentEnumValueType,
  domainAgentIntegerValueType,
  domainAgentStringArrayValueType,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { deviceAnalysisService } from './deviceAnalysis.service'
import { isDeviceDetailHandoffRequested } from './deviceAnalysis.shared'
import { deviceMetricsService } from './deviceMetrics.service'
import {
  createIotDevicePropertyAggregateInputAlternatives,
  IOT_DEVICE_PROPERTY_AGGREGATE_ANALYTICAL,
  IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS,
  IOT_DEVICE_PROPERTY_AGGREGATE_NOT_FOR,
  IOT_DEVICE_PROPERTY_AGGREGATE_ORDERING,
  IOT_DEVICE_PROPERTY_AGGREGATE_TIME_FIELD,
  resolveIotDevicePropertyAggregateFields,
  resolveIotDevicePropertyAggregateOutputLabel,
  withIotDevicePropertyAggregateBinding,
} from './devicePropertyAggregate.support'
import {
  IOT_DEVICE_MODEL_SECTIONS,
  IOT_DEVICE_OPEN_DETAIL_TABS,
  IOT_DEVICE_PROPERTY_AGGREGATES,
  IOT_DEVICE_PROPERTY_ANALYSIS_MODES,
  IOT_DEVICE_STATES,
} from './constants'

const t = (key: string, params?: Record<string, unknown>) => i18n.global.t(`IotGeneralAgent.${key}`, params || {})
const fieldLabel = (key: string) => String(i18n.global.t(key))

const DEVICE_TOOL_USAGE: Record<string, Omit<ClientToolDescription, 'text'>> = {
  device_search: {
    capabilities: ['asset.device.search'],
    intents: ['查找符合条件的设备', 'find devices matching filters'],
    notFor: ['统计设备数量或趋势', 'aggregate device metrics'],
  },
  device_get_state_summary: {
    capabilities: ['asset.device.state.aggregate'],
    intents: ['统计设备在线离线状态', 'aggregate device state counts'],
    notFor: ['查询设备明细', 'read device records'],
  },
  device_state_get: {
    capabilities: ['subject.state.read'],
    intents: ['查询单台设备已存状态', 'read a device’s stored state'],
    notFor: ['实时连通性、具体连接或通信时间', 'live connectivity, connection details or communication times'],
  },
  device_connection_sessions_get: {
    capabilities: ['subject.connection.sessions.read'],
    intents: ['查询具体连接、会话及最近通信', 'inspect connections, sessions and recent communication'],
    notFor: ['判断在线离线状态或最后属性上报', 'determine online state or last property report'],
  },
  device_query_online_rate_trend: {
    capabilities: ['asset.device.online-rate.aggregate'],
    intents: ['分析设备在线率趋势', 'analyze device online rate trend'],
    notFor: [
      '查询设备明细或历史在线离线设备数量',
      'read device records or historical online/offline device counts',
    ],
  },
  device_query_message_trend: {
    capabilities: ['asset.device.message.aggregate'],
    intents: ['分析设备消息量趋势', 'analyze device message trend'],
    notFor: ['查询设备消息明细', 'read raw device messages'],
  },
  device_model_get: {
    capabilities: ['subject.schema.read'],
    intents: ['读取设备物模型字段', 'read device schema fields'],
  },
  device_latest_properties: {
    capabilities: ['subject.property.latest'],
    intents: ['读取设备属性当前值', 'read latest device property values'],
  },
  device_property_rules_get: {
    capabilities: ['subject.property.rules.read'],
    intents: ['解释属性阈值、解除、通知及继承', '排查属性未告警、不解除、收不到通知或数据被过滤',
      'read effective property rules', 'explain thresholds and recovery; diagnose missing alarms, notifications or filtered values'],
    notFor: ['代替实际告警或投递记录、读取场景联动配置、修改规则', 'replace event or delivery evidence, read scene rules, or modify configuration'],
  },
  device_property_raw_records: {
    capabilities: ['subject.property.history.read'],
    intents: ['读取设备属性历史明细', 'read device property records'],
    notFor: ['统计属性趋势', 'aggregate property trends'],
  },
  device_property_aggregate: {
    capabilities: ['subject.property.aggregate'],
    intents: [...IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS],
    notFor: [...IOT_DEVICE_PROPERTY_AGGREGATE_NOT_FOR],
  },
  device_health_summary: {
    capabilities: ['asset.device.health.aggregate'],
    intents: ['汇总设备健康和异常状态', 'summarize device health'],
    notFor: ['查询单台设备详情', 'read one device detail'],
  },
  device_open_detail: {
    capabilities: ['subject.navigation.open'],
    intents: ['打开已定位设备的详情', 'open a selected device detail'],
  },
}

const bindDeviceSemanticIntents = (
  id: string,
  criterion: string,
  measures: readonly string[],
  dimensions: readonly string[],
): readonly [
  ClientToolAnalyticalSemanticIntentBindingDefinition,
  ...ClientToolAnalyticalSemanticIntentBindingDefinition[],
] => (DEVICE_TOOL_USAGE[id].intents || []).map(intent => ({
  intent,
  criterion,
  measures: [...measures] as [string, ...string[]],
  dimensions: [...dimensions] as [string, ...string[]],
})) as unknown as [
  ClientToolAnalyticalSemanticIntentBindingDefinition,
  ...ClientToolAnalyticalSemanticIntentBindingDefinition[],
]

// Consumer identity mirrors the producer descriptor so resource routing never guesses representation from the slot name.
const DEVICE_ID_CONSUMER: ClientToolConsumedResource = {
  name: 'device-id',
  type: 'structured-data',
  mediaType: 'application/json',
  shape: 'device.ids',
  required: true,
  sourcePolicy: 'EITHER',
}

const PROPERTY_ID_CONSUMER: ClientToolConsumedResource = {
  name: 'subject-property-id',
  type: 'structured-data',
  mediaType: 'application/json',
  shape: 'schema.property-ids',
  required: true,
  sourcePolicy: 'EITHER',
}

type DeviceModelGetArguments = { deviceId: string }
type DevicePropertyArguments = { deviceId: string; propertyId?: string }

const DEVICE_MODEL_ID_CONSUMER: ClientToolConsumedResource<DeviceModelGetArguments> = {
  ...DEVICE_ID_CONSUMER,
  bindArgument: defineClientToolPrimarySubjectArgumentBinding<DeviceModelGetArguments>('deviceId', 'device'),
}

const DEVICE_PROPERTY_DEVICE_ID_CONSUMER: ClientToolConsumedResource<DevicePropertyArguments> = {
  ...DEVICE_ID_CONSUMER,
  bindArgument: defineClientToolPrimarySubjectArgumentBinding<DevicePropertyArguments>('deviceId', 'device'),
}

const DEVICE_PROPERTY_ID_CONSUMER: ClientToolConsumedResource<DevicePropertyArguments> = {
  ...PROPERTY_ID_CONSUMER,
  bindArgument: defineClientToolStringArgumentBinding<DevicePropertyArguments>('propertyId'),
}

const DEVICE_METRIC_TREND_ORDERING = {
  keys: [{ field: 'timestamp', direction: 'asc' as const }],
  producerGuaranteed: true,
}

const DEVICE_ONLINE_RATE_TREND_FIELDS = [
  { name: 'timestamp', type: 'timestamp' as const, role: 'temporal_dimension' as const, axis: 'time', encoding: 'epoch-millis' as const },
  {
    name: 'value',
    type: 'number' as const,
    role: 'measure' as const,
    label: t('metrics.onlineRate'),
    format: 'percent' as const,
    measure: 'online_rate',
    unit: 'percent',
    aggregation: 'avg' as const,
  },
]

const DEVICE_MESSAGE_TREND_FIELDS = createDeviceMessageTrendFields()

const DEVICE_ONLINE_RATE_TREND_CONTRACT_FIELDS = DEVICE_ONLINE_RATE_TREND_FIELDS.slice(0, 1)
const DEVICE_MESSAGE_TREND_CONTRACT_FIELDS = DEVICE_MESSAGE_TREND_FIELDS.slice(0, 1)

// Time scope is already owned by the typed temporal binding; analytical filters require their own exact binding.

const DEVICE_ONLINE_RATE_TREND_CAPABILITY = defineClientToolAnalyticalProducer<Record<string, any>>({
  producerKey: 'device.online-rate.trend',
  factKey: 'device.online-rate',
  subjects: ['device'],
  measures: [{ name: 'online_rate', aggregations: ['avg'], units: ['percent'] }],
  dimensions: ['time'],
  filters: [],
  grains: [],
  criteria: ['trend'],
  semanticIntentBindings: bindDeviceSemanticIntents(
    'device_query_online_rate_trend',
    'trend',
    ['online_rate'],
    ['time'],
  ),
  ordering: [{ axis: 'timestamp', direction: 'asc' }],
  coverage: 'complete',
  output: 'device-online-rate-series',
  outputFields: 'execution-authored',
})

const DEVICE_MESSAGE_TREND_CAPABILITY = defineClientToolAnalyticalProducer<Record<string, any>>({
  producerKey: 'device.message.trend',
  factKey: 'device.uplink-messages',
  subjects: ['device'],
  measures: [{ name: 'uplink_messages', aggregations: ['sum'], units: ['count'] }],
  dimensions: ['time'],
  filters: [],
  grains: [],
  criteria: ['trend'],
  semanticIntentBindings: bindDeviceSemanticIntents(
    'device_query_message_trend',
    'trend',
    ['uplink_messages'],
    ['time'],
  ),
  ordering: [{ axis: 'timestamp', direction: 'asc' }],
  coverage: 'complete',
  output: 'device-message-series',
  outputFields: 'execution-authored',
})

const DEVICE_TOOL_CONSUMES: Record<string, ClientToolConsumedResource[]> = {
  device_state_get: [DEVICE_MODEL_ID_CONSUMER],
  device_connection_sessions_get: [DEVICE_MODEL_ID_CONSUMER],
  device_model_get: [DEVICE_MODEL_ID_CONSUMER],
  device_property_rules_get: [DEVICE_PROPERTY_DEVICE_ID_CONSUMER],
  device_latest_properties: [DEVICE_ID_CONSUMER],
  device_property_raw_records: [
    DEVICE_PROPERTY_DEVICE_ID_CONSUMER,
    DEVICE_PROPERTY_ID_CONSUMER,
  ],
  device_property_aggregate: [
    DEVICE_PROPERTY_DEVICE_ID_CONSUMER,
    DEVICE_PROPERTY_ID_CONSUMER,
  ],
  device_open_detail: [DEVICE_ID_CONSUMER],
}

const input = (
  id: string,
  valueType: NonNullable<ClientToolInput['valueType']> = 'string',
  required = false,
): ClientToolInput => ({
  id,
  name: id,
  description: t(`inputs.${id}`),
  required,
  valueType,
})

const selectData = (result: any) => result.data
// A single-metric temporal source needs coordinates and measurements, not a second copy of the time label.
const selectMetricPoints = (result: any) => (
  Array.isArray(result?.data?.points)
    ? result.data.points.map(({ timestamp, value }: { timestamp?: number; value: number }) => ({ timestamp, value }))
    : []
)
const selectListIds = (path: string) => (result: any) => {
  const values = result?.data?.[path]
  return Array.isArray(values) ? values.map((item: any) => item?.id).filter(Boolean) : []
}

/** Preserve the immutable producer-authored field descriptors at the result boundary. */
const stabilizeDevicePropertyAggregateFields = (
  fields: readonly AiClientToolOutputField[],
): AiClientToolOutputField[] => fields.map(field => ({ ...field }))

const deviceOutputs = (id: string): ClientToolOutput<any> | ClientToolOutput<any>[] => {
  if (id === 'device_state_get') {
    return clientToolOutput.detail({ name: 'device-state', shape: 'device.state', select: selectData })
  }
  if (id === 'device_connection_sessions_get') {
    return clientToolOutput.detail({ name: 'connection-sessions', shape: 'connection.sessions', select: selectData })
  }
  if (id === 'device_search') {
    return [
      clientToolOutput.lookup({
        name: 'device-id',
        shape: 'device.ids',
        select: (result: any) => Array.isArray(result.data)
          ? result.data.map((item: any) => item?.id).filter(Boolean)
          : [],
      }),
      deviceRecordSet(selectData),
    ]
  }
  if (id === 'device_model_get') {
    return [
      clientToolOutput.lookup({ name: 'subject-property-id', shape: 'schema.property-ids', select: selectListIds('properties') }),
      clientToolOutput.lookup({ name: 'subject-event-id', shape: 'schema.event-ids', select: selectListIds('events') }),
      clientToolOutput.lookup({ name: 'subject-function-id', shape: 'schema.function-ids', select: selectListIds('functions') }),
      clientToolOutput.lookup({ name: 'subject-tag-id', shape: 'schema.tag-ids', select: selectListIds('tags') }),
    ]
  }
  if (id === 'device_latest_properties') {
    return clientToolOutput.detail({ name: 'property-snapshot', shape: 'property.snapshot', select: selectData })
  }
  if (id === 'device_property_rules_get') {
    return clientToolOutput.detail({ name: 'property-rule-configuration', shape: 'property.rules', select: selectData })
  }
  if (id === 'device_property_raw_records') {
    return clientToolOutput.recordSet({ name: 'property-history-records', shape: 'time-series.records', select: selectData })
  }
  if (id === 'device_property_aggregate') {
    return clientToolOutput.aggregateSeries({
      name: 'property-aggregate',
      shape: 'time-series.aggregate',
      label: t('tools.device_property_aggregate.name'),
      delivery: 'auto',
      select: selectData,
      recordPath: '$',
      fields: stabilizeDevicePropertyAggregateFields([IOT_DEVICE_PROPERTY_AGGREGATE_TIME_FIELD]),
      ordering: IOT_DEVICE_PROPERTY_AGGREGATE_ORDERING,
      optional: true,
      resolveFields: result => stabilizeDevicePropertyAggregateFields(
        resolveIotDevicePropertyAggregateFields(result),
      ),
      resolveLabel: (_result, _value, fields) => resolveIotDevicePropertyAggregateOutputLabel(
        fields,
        IOT_DEVICE_PROPERTY_AGGREGATE_ORDERING,
        (kind, labels) => t(`propertyAggregate.outputLabel.${kind}`, { property: labels.join(' / ') }),
      ),
    })
  }
  if (id === 'device_query_online_rate_trend') {
    return clientToolOutput.aggregateSeries({
      name: 'device-online-rate-series',
      shape: 'metric.time-series',
      label: t('tools.device_query_online_rate_trend.name'),
      resolveLabel: (_result, _value, _fields, locale) => i18n.global.t('IotGeneralAgent.tools.device_query_online_rate_trend.name', {}, { locale }),
      fieldLabels: deviceTrendFieldLabels,
      delivery: 'auto',
      optional: true,
      select: selectMetricPoints,
      recordPath: '$',
      fields: stabilizeDevicePropertyAggregateFields(DEVICE_ONLINE_RATE_TREND_CONTRACT_FIELDS),
      resolveFields: () => stabilizeDevicePropertyAggregateFields(DEVICE_ONLINE_RATE_TREND_FIELDS),
      ordering: DEVICE_METRIC_TREND_ORDERING,
    })
  }
  if (id === 'device_query_message_trend') {
    return clientToolOutput.aggregateSeries({
      name: 'device-message-series',
      shape: 'metric.time-series',
      label: t('tools.device_query_message_trend.name'),
      resolveLabel: (_result, _value, _fields, locale) => i18n.global.t('IotGeneralAgent.tools.device_query_message_trend.name', {}, { locale }),
      fieldLabels: deviceTrendFieldLabels,
      delivery: 'auto',
      optional: true,
      select: selectMetricPoints,
      recordPath: '$',
      fields: stabilizeDevicePropertyAggregateFields(DEVICE_MESSAGE_TREND_CONTRACT_FIELDS),
      resolveFields: () => stabilizeDevicePropertyAggregateFields(DEVICE_MESSAGE_TREND_FIELDS),
      ordering: DEVICE_METRIC_TREND_ORDERING,
    })
  }
  if (id === 'device_health_summary') {
    return clientToolOutput.aggregateSeries({
      name: 'device-health-summary',
      shape: 'tabular.summary',
      select: selectData,
      recordPath: '$.offlineDevices',
      fields: [
        {
          name: 'id',
          type: 'string',
          role: 'identifier',
          label: fieldLabel('IotHealthPage.detail.field.id'),
        },
        {
          name: 'name',
          type: 'string',
          role: 'label',
          label: fieldLabel('IotDeviceList.basicFields.label.name'),
        },
        {
          name: 'productName',
          type: 'string',
          role: 'label',
          label: fieldLabel('IotDeviceList.add.productName'),
        },
        {
          name: 'offlineAt',
          type: 'timestamp',
          role: 'temporal_dimension',
          label: fieldLabel('IotDeviceDetail.connection.field.lastOffline'),
          encoding: 'epoch-millis',
        },
      ],
    })
  }
  return clientToolOutput.aggregateSeries({
    name: 'device-state-summary',
    shape: 'tabular.summary',
    label: t('tools.device_get_state_summary.name'),
    resolveLabel: (result, _value, _fields, locale) => [
      i18n.global.t('IotGeneralAgent.tools.device_get_state_summary.name', {}, { locale }),
      deviceQueryLabel(result.summary.queriedAt, locale),
    ].join(' · '),
    select: selectData,
    recordPath: '$',
    fields: createDeviceStateFields(),
    fieldLabels: deviceStateFieldLabels,
  })
}

const readonlyTool = (
  id: string,
  inputs: ClientToolInput[],
  execute: CompiledClientTool<GeneralAgentContext>['execute'],
  inputAlternatives?: ClientToolInputAlternative[],
  temporal?: ReturnType<typeof createDomainAgentTimeScopeContract>['temporal'],
  analytical?: ClientToolAnalyticalAuthoring<Record<string, any>>,
  cacheableWithinTurn = false,
): CompiledClientTool<GeneralAgentContext> => defineClientTool<Record<string, any>, GeneralAgentContext, any>({
  id,
  description: {
    text: t(`tools.${id}.description`),
    ...DEVICE_TOOL_USAGE[id],
  },
  presentation: {
    displayName: t(`tools.${id}.name`),
    progressText: t(`tools.${id}.progress`),
  },
  inputs,
  inputAlternatives,
  consumes: DEVICE_TOOL_CONSUMES[id],
  ...(temporal ? { temporal } : {}),
  ...(analytical ? { analytical } : {}),
  effect: { kind: 'READ', cacheableWithinTurn },
  output: deviceOutputs(id),
  owner: { module: 'iot-ui', group: 'device' },
  execute: async (args, context, call) => adaptDomainAgentClientToolResult(
    await execute(args, context, call) as any,
  ),
})

const timeScope = () => createDomainAgentTimeScopeContract({
  timeRange: t('inputs.timeRange'),
  startTime: t('inputs.startTime'),
  endTime: t('inputs.endTime'),
})

interface TimeScopedReadonlyToolOptions {
  cacheableWithinTurn?: boolean
  transformAlternatives?: (
    alternatives: readonly ClientToolInputAlternative[],
  ) => ClientToolInputAlternative[]
  analytical?: ClientToolAnalyticalAuthoring<Record<string, any>>
}

const timeScopedReadonlyTool = (
  id: string,
  inputs: ClientToolInput[],
  execute: CompiledClientTool<GeneralAgentContext>['execute'],
  options: TimeScopedReadonlyToolOptions = {},
) => {
  const contract = timeScope()
  return readonlyTool(
    id,
    [...inputs, ...contract.inputs],
    execute,
    options.transformAlternatives
      ? options.transformAlternatives(contract.inputAlternatives)
      : contract.inputAlternatives,
    contract.temporal,
    options.analytical,
    options.cacheableWithinTurn,
  )
}

export const createDeviceAnalysisTools = () => defineClientTools<GeneralAgentContext>([
  defineClientToolFactory('device_state_get', () => readonlyTool('device_state_get', [
    input('deviceId', 'string', true),
  ], (args, _context, call) => deviceAnalysisService.stateGet(args, call))),
  defineClientToolFactory('device_connection_sessions_get', () => readonlyTool('device_connection_sessions_get', [
    input('deviceId', 'string', true),
  ], (args, _context, call) => deviceAnalysisService.connectionSessions(args, call))),
  defineClientToolFactory('device_search', () => readonlyTool('device_search', [
    input('keyword'), input('state', domainAgentEnumValueType(IOT_DEVICE_STATES)), input('productId'), input('productName'), input('area'), input('group'),
    input('pageIndex', domainAgentIntegerValueType(0, 10000)), input('pageSize', domainAgentIntegerValueType(1, 50)),
  ], (args, context, call) => deviceAnalysisService.search(args, context, call?.executionContext?.locale, call?.environment?.timeZone, call))),
  defineClientToolFactory('device_get_state_summary', () => readonlyTool('device_get_state_summary', [
    input('productId'), input('productName'), input('area'), input('group'),
  ], (args, _context, call) => deviceMetricsService.stateSummary(args, call?.executionContext?.locale, call?.environment?.timeZone))),
  defineClientToolFactory('device_query_online_rate_trend', () => timeScopedReadonlyTool(
    'device_query_online_rate_trend',
    [],
    deviceMetricsService.onlineRateTrend,
    { analytical: DEVICE_ONLINE_RATE_TREND_CAPABILITY },
  )),
  defineClientToolFactory('device_query_message_trend', () => timeScopedReadonlyTool(
    'device_query_message_trend',
    [],
    (args, _context, call) => deviceMetricsService.messageTrend(args, call?.executionContext?.locale),
    { analytical: DEVICE_MESSAGE_TREND_CAPABILITY },
  )),
  // 通用入口按获准的显式设备查询，模型、历史和聚合服务的第二参只供详情注入页面模型解析器。
  // 这里只传业务参数，避免把运行时的项目上下文当成函数，也不跨调用缓存某个详情页的元数据。
  defineClientToolFactory('device_model_get', () => readonlyTool('device_model_get', [
    input('deviceId', 'string', true), input('section', domainAgentEnumValueType(IOT_DEVICE_MODEL_SECTIONS)),
    { ...input('keyword'), description: i18n.global.t('PropertyRuleAgent.modelKeyword') },
    input('limit', domainAgentIntegerValueType(1, 50)),
  ], args => deviceAnalysisService.getModel(args))),
  defineClientToolFactory('device_latest_properties', () => readonlyTool('device_latest_properties', [
    input('deviceIds', domainAgentStringArrayValueType(20), true),
    input('propertyIds', domainAgentStringArrayValueType(20), true),
  ], (args, _context, call) => deviceAnalysisService.latestProperties(args, call))),
  defineClientToolFactory('device_property_rules_get', () => readonlyTool('device_property_rules_get', [
    input('deviceId', 'string', true), input('propertyId'),
    input('pageIndex', domainAgentIntegerValueType(0, 10000)), input('pageSize', domainAgentIntegerValueType(1, 50)),
  ], deviceAnalysisService.propertyRules)),
  defineClientToolFactory('device_property_raw_records', () => timeScopedReadonlyTool('device_property_raw_records', [
    input('deviceId', 'string', true), input('propertyId', 'string', true),
  ], (args, _context, call) => deviceAnalysisService.propertyHistoryRecords(args, undefined, call?.executionContext?.locale))),
  defineClientToolFactory('device_property_aggregate', () => {
    const tool = timeScopedReadonlyTool('device_property_aggregate', [
      input('deviceId', 'string', true),
      input('propertyId'),
      input('propertyIds', domainAgentStringArrayValueType(10)),
      input('analysisMode', domainAgentEnumValueType(IOT_DEVICE_PROPERTY_ANALYSIS_MODES), true),
      input('agg', domainAgentEnumValueType(IOT_DEVICE_PROPERTY_AGGREGATES)),
      input('aggregates', domainAgentEnumArrayValueType(IOT_DEVICE_PROPERTY_AGGREGATES)),
      input('interval'),
    ], (args, _context, call) => deviceAnalysisService.propertyAggregate(args, undefined, call?.executionContext?.locale), {
      cacheableWithinTurn: true,
      transformAlternatives: createIotDevicePropertyAggregateInputAlternatives,
      analytical: IOT_DEVICE_PROPERTY_AGGREGATE_ANALYTICAL,
    })
    return withIotDevicePropertyAggregateBinding(tool)
  }),
  defineClientToolFactory('device_health_summary', () => readonlyTool('device_health_summary', [
    input('productId'), input('productName'), input('area'), input('group'), input('limit', domainAgentIntegerValueType(1, 20)),
  ], (args, context, call) => deviceAnalysisService.healthSummary(args, context, call?.executionContext?.locale, call?.environment?.timeZone))),
  defineClientToolFactory('device_open_detail', () => defineClientTool<Record<string, any>, GeneralAgentContext, any>({
    id: 'device_open_detail',
    description: {
      text: t('tools.device_open_detail.description'),
      ...DEVICE_TOOL_USAGE.device_open_detail,
    },
    presentation: {
      displayName: t('tools.device_open_detail.name'),
      progressText: t('tools.device_open_detail.progress'),
    },
    inputs: [
      input('deviceId', 'string', true),
      input('tab', domainAgentEnumValueType(IOT_DEVICE_OPEN_DETAIL_TABS)),
      input('handoff', 'boolean'),
    ],
    consumes: DEVICE_TOOL_CONSUMES.device_open_detail,
    effect: {
      kind: 'EXTERNAL_ACTION',
      idempotency: 'IDEMPOTENT',
      reversible: true,
      confirmation: {
        title: args => t(`tools.device_open_detail.${isDeviceDetailHandoffRequested(args.handoff) ? 'confirmHandoffTitle' : 'confirmTitle'}`),
        content: args => i18n.global.t(
          `IotGeneralAgent.tools.device_open_detail.${isDeviceDetailHandoffRequested(args.handoff) ? 'confirmHandoffContent' : 'confirmContent'}`,
          [String(args.deviceId || '')],
        ),
        okText: t('tools.device_open_detail.okText'),
        cancelText: i18n.global.t('verify.cancel'),
      },
    },
    output: clientToolOutput.stateChange({
      name: 'navigation-receipt',
      shape: 'navigation.receipt',
      transition: 'NAVIGATION',
      select: selectData,
    }),
    owner: { module: 'iot-ui', group: 'device' },
    prepare: (args, context) => deviceAnalysisService.prepareOpenDetail(args, context),
    execute: async (args, context) => adaptDomainAgentClientToolResult(
      await deviceAnalysisService.openDetail(args, context),
    ),
  })),
])
