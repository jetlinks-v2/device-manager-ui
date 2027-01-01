import { logPageOutput, logSourceOutput } from '../../agentTools/deviceLogRecords'
import i18n from '@jetlinks-web-core/locales'
import {
  clientToolOutput,
  defineClientTool,
  defineClientToolAnalyticalProducer,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import {
  defineAiClientToolContract,
  defineAiClientToolResultBindings,
  defineAiClientToolRouting,
  defineAiClientTools,
  type AiClientToolDataAccessMode,
  type AiClientToolDefinition,
  type AiClientToolInput,
  type AiClientToolResultDelivery,
  type AiClientToolRoutingMetadata,
} from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { defineClientToolStringArgumentBinding } from '@jetlinks-web-core/layout/components/AiChat/clientToolDefinition'
import type { createDeviceDetailAgentService } from './deviceDetailAgent.service'
import {
  adaptDomainAgentClientToolResult,
  bindDomainAgentTimeRange,
  createDomainAgentTimeScopeContract,
  domainAgentEnumArrayValueType,
  domainAgentEnumValueType,
  domainAgentIntegerValueType,
  domainAgentResultValueType,
  domainAgentStringArrayValueType,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import {
  IOT_DEVICE_MODEL_SECTIONS,
  IOT_DEVICE_PROPERTY_AGGREGATES,
  IOT_DEVICE_PROPERTY_ANALYSIS_MODES,
} from '../../../../agentCapabilities/deviceAnalysis/constants'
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
} from '../../../../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support'
import {
  type DeviceDetailAgentTabSurface,
  resolveDeviceDetailAgentTabs,
} from './deviceDetailAgent.constants'
import {
  createDeviceMetricOutput,
  deviceMetricSeriesName,
  type DeviceMetricToolId,
} from './deviceDetailAgent.metricOutput'
import { isEdgeDiagnosisAccessProvider } from './deviceDetailEdge.shared'
import { createDeviceDetailEdgeTools } from './deviceDetailEdge.tools'

type DeviceDetailAgentService = ReturnType<typeof createDeviceDetailAgentService>
type DeviceDetailToolContext = Record<string, unknown>

const t = (key: string) => i18n.global.t(`IotDeviceDetailAgent.${key}`)

const selectData = (result: any) => result?.data ?? result

const executeCommand = async (runner: () => Promise<any>) => {
  const result = await runner()
  if (result?.outcome === 'failure' || result?.success === false) return result
  return adaptDomainAgentClientToolResult(result)
}

const localConfirmation = (id: string) => ({
  title: t(`tools.${id}.confirmTitle`),
  content: t(`tools.${id}.confirmTitle`),
  okText: t(`tools.${id}.okText`),
  cancelText: i18n.global.t('verify.cancel'),
  localConfirmation: true,
})

const objectValueType = { type: 'object' } as AiClientToolInput['valueType']

const MODEL_FIELD_BINDINGS = [
  'subject-property-id',
  'subject-event-id',
  'subject-function-id',
  'subject-tag-id',
]

/** Declarative data-flow metadata; the shared router never branches on these tool ids. */
const TOOL_ROUTING: Record<string, AiClientToolRoutingMetadata> = {
  device_context_get: {
    capabilities: ['subject.context.read'],
    produces: ['subject-context'],
    intents: ['读取当前对象上下文', 'read current subject context'],
    outputShapes: ['subject.detail'],
    cost: 'low',
  },
  device_connection_sessions_get: {
    capabilities: ['subject.connection.sessions.read'],
    produces: ['connection-sessions'],
    intents: ['查询具体连接、会话及最近通信', 'inspect connections, sessions and recent communication'],
    notFor: ['判断在线离线状态或最后属性上报', 'determine online state or last property report'],
    outputShapes: ['connection.sessions'],
    cost: 'low',
  },
  device_model_get: {
    capabilities: ['subject.schema.read', 'subject.schema.search'],
    produces: MODEL_FIELD_BINDINGS,
    intents: ['读取或检索物模型定义', 'read or search subject schema definitions'],
    outputShapes: ['schema.fields'],
    cost: 'low',
  },
  device_model_search: {
    capabilities: ['subject.schema.search'],
    produces: MODEL_FIELD_BINDINGS,
    intents: ['定位物模型字段', 'resolve a schema field identifier'],
    outputShapes: ['schema.field-candidates'],
    cost: 'low',
  },
  device_latest_properties: {
    capabilities: ['subject.property.latest'],
    accepts: ['subject-property-id'],
    produces: ['property-snapshot'],
    intents: ['读取属性当前值', 'read current property values'],
    outputShapes: ['property.snapshot'],
    cost: 'low',
  },
  device_property_rules_get: {
    capabilities: ['subject.property.rules.read'],
    accepts: ['subject-property-id'],
    produces: ['property-rule-configuration'],
    intents: ['解释属性阈值、解除、通知及继承', '排查属性未告警、不解除、收不到通知或数据被过滤',
      'read effective property rules', 'explain thresholds and recovery; diagnose missing alarms, notifications or filtered values'],
    notFor: ['代替实际告警或投递记录、读取场景联动配置、修改规则', 'replace event or delivery evidence, read scene rules, or modify configuration'],
    outputShapes: ['property.rules'],
    cost: 'low',
  },
  device_property_history_summary: {
    capabilities: ['subject.property.history.summary'],
    accepts: ['subject-property-id'],
    prerequisites: ['subject-property-id'],
    produces: ['property-history-summary'],
    intents: ['统计属性历史', 'summarize historical property values'],
    notFor: [...IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS],
    outputShapes: ['time-series.summary'],
  },
  device_property_raw_records: {
    capabilities: ['subject.property.history.read'],
    accepts: ['subject-property-id'],
    prerequisites: ['subject-property-id'],
    produces: ['property-history-records'],
    intents: ['逐条读取未经聚合的原始属性明细', 'inspect unaggregated property records row by row'],
    notFor: [...IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS],
    outputShapes: ['time-series.records'],
    cost: 'high',
  },
  device_property_aggregate: {
    capabilities: ['subject.property.aggregate'],
    accepts: ['subject-property-id'],
    prerequisites: ['subject-property-id'],
    produces: ['property-aggregate'],
    intents: [...IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS],
    outputShapes: ['time-series.aggregate'],
  },
  device_activity_aggregate: {
    capabilities: ['subject.activity.aggregate'],
    produces: [deviceMetricSeriesName('device_activity_aggregate')],
    intents: ['统计活跃时长', 'aggregate subject activity duration'],
    outputShapes: ['metric.time-series'],
  },
  device_message_aggregate: {
    capabilities: ['subject.message.aggregate'],
    produces: [deviceMetricSeriesName('device_message_aggregate')],
    intents: ['当前对象的分桶消息趋势', 'message counts by time bucket for the current subject'],
    outputShapes: ['metric.time-series'],
  },
  device_traffic_aggregate: {
    capabilities: ['subject.traffic.aggregate'],
    produces: [deviceMetricSeriesName('device_traffic_aggregate')],
    intents: ['统计上下行流量', 'aggregate uplink and downlink traffic'],
    outputShapes: ['metric.time-series'],
  },
  device_event_query: {
    capabilities: ['subject.event.read'],
    accepts: ['subject-event-id'],
    prerequisites: ['subject-event-id'],
    produces: ['event-records'],
    intents: ['查询事件历史', 'read historical subject events'],
    notFor: [
      '查询属性历史、属性统计或属性位置轨迹',
      'read property history, property statistics, or property location paths',
    ],
    outputShapes: ['event.records'],
  },
  device_alarm_records_query: {
    capabilities: ['subject.alarm.records.read'],
    produces: ['alarm-record-id', 'alarm-records'],
    intents: ['查询告警记录', 'read subject alarm records'],
    outputShapes: ['alarm.records'],
  },
  device_alarm_history_summary: {
    capabilities: ['subject.alarm.history.summary'],
    accepts: ['alarm-record-id'],
    produces: ['alarm-history-summary'],
    intents: ['统计告警触发历史', 'summarize alarm trigger history'],
    outputShapes: ['alarm.summary'],
  },
  device_alarm_history_query: {
    capabilities: ['subject.alarm.history.read'],
    accepts: ['alarm-record-id'],
    prerequisites: ['alarm-record-id'],
    produces: ['alarm-history-records'],
    intents: ['查询告警触发明细', 'read alarm trigger records'],
    outputShapes: ['alarm.history.records'],
  },
  device_online_offline_summary: {
    capabilities: ['subject.connection.summary'],
    produces: ['connection-summary'],
    intents: ['分析历史上下线事件', 'summarize historical online and offline events'],
    notFor: ['当前具体连接与通信时间', 'current connection details and communication times'],
    outputShapes: ['connection.summary'],
  },
  device_logs_query: {
    capabilities: ['subject.log.read'],
    intents: ['计数、查询或导出已保存日志', 'count, read or export stored log entries'],
  },
  device_logs_summary: {
    capabilities: ['subject.log.summary'],
    produces: ['log-summary'],
    intents: ['统计设备日志', 'summarize subject logs'],
    outputShapes: ['log.summary'],
  },
  device_access_summary: {
    capabilities: ['subject.access.read'],
    produces: ['access-configuration'],
    intents: ['读取接入配置', 'read subject access configuration'],
    notFor: ['当前具体连接与通信时间', 'current connection details and communication times'],
    outputShapes: ['access.detail'],
    cost: 'low',
  },
  device_documents_query: {
    capabilities: ['subject.document.search'],
    produces: ['document-file-id', 'document-candidates'],
    intents: ['查找接入指南和协议说明', 'find subject documentation'],
    outputShapes: ['document.candidates'],
    cost: 'low',
  },
  device_document_reference: {
    capabilities: ['subject.document.read'],
    accepts: ['document-file-id'],
    prerequisites: ['document-file-id'],
    produces: ['document-content'],
    intents: ['读取设备文档', 'read selected subject documentation'],
    outputShapes: ['document.content'],
  },
  device_trace_capture: {
    capabilities: ['subject.trace.capture'],
    produces: ['trace-records'],
    intents: ['抓取短时链路证据', 'capture bounded live trace evidence'],
    outputShapes: ['trace.records'],
    cost: 'high',
  },
  device_open_tab: {
    capabilities: ['subject.navigation.open'],
    produces: ['navigation-receipt'],
    intents: ['打开当前对象页签', 'open current subject tab'],
    outputShapes: ['navigation.receipt'],
  },
}

const TOOL_RESULT_PATHS: Record<string, Record<string, string>> = {
  device_model_get: {
    'subject-property-id': '$.data.properties[*].id',
    'subject-event-id': '$.data.events[*].id',
    'subject-function-id': '$.data.functions[*].id',
    'subject-tag-id': '$.data.tags[*].id',
  },
  device_model_search: {
    'subject-property-id': "$.data[?(@.type=='properties')].id",
    'subject-event-id': "$.data[?(@.type=='events')].id",
    'subject-function-id': "$.data[?(@.type=='functions')].id",
    'subject-tag-id': "$.data[?(@.type=='tags')].id",
  },
  device_alarm_records_query: {
    'alarm-record-id': '$.data[*].id',
    'alarm-records': '$.data',
  },
  device_documents_query: {
    'document-file-id': '$.data[*].fileId',
    'document-candidates': '$.data',
  },
}

const domainResultBindings = (id: string) => {
  const routing = TOOL_ROUTING[id]
  const paths = TOOL_RESULT_PATHS[id] || Object.fromEntries(
    (routing.produces || []).map(name => [name, '$.data']),
  )
  return defineAiClientToolResultBindings(routing, paths)
}

const input = (
  id: string,
  valueType: NonNullable<AiClientToolInput['valueType']> = 'string',
  required = false,
): AiClientToolInput => ({
  id,
  name: id,
  description: t(`inputs.${id}`),
  valueType,
  required,
})

const readTool = (
  id: string,
  inputs: AiClientToolInput[],
  execute: AiClientToolDefinition<DeviceDetailToolContext>['execute'],
  dataAccessMode: AiClientToolDataAccessMode,
  resultDelivery: AiClientToolResultDelivery = 'inline',
  risk?: AiClientToolDefinition<DeviceDetailToolContext>['risk'],
  timeContract?: ReturnType<typeof createDomainAgentTimeScopeContract>,
): AiClientToolDefinition<DeviceDetailToolContext> => ({
  id,
  name: id,
  displayName: t(`tools.${id}.name`),
  progressText: t(`tools.${id}.progress`),
  description: t(`tools.${id}.description`),
  routing: defineAiClientToolRouting(dataAccessMode, {
    ...TOOL_ROUTING[id],
    ...(timeContract ? { temporalArgumentBinding: timeContract.temporalArgumentBinding } : {}),
    ...(resultDelivery === 'file'
      ? { resultDeliveries: ['file'] }
      : {}),
  }),
  inputs,
  parameterSchema: timeContract?.parameterSchema,
  output: domainAgentResultValueType(),
  annotations: { readOnlyHint: true },
  risk,
  _meta: {
    ownerModule: 'iot-ui',
    capabilityGroup: 'device-detail',
    dataAccessMode,
    resultDelivery,
    ...(resultDelivery === 'file' ? {} : { resultBindings: domainResultBindings(id) }),
  },
  execute,
})

const timeScope = () => createDomainAgentTimeScopeContract({
  timeRange: t('inputs.timeRange'),
  startTime: t('inputs.startTime'),
  endTime: t('inputs.endTime'),
})

const timeScopedReadTool = (
  id: string,
  inputs: AiClientToolInput[],
  execute: AiClientToolDefinition<DeviceDetailToolContext>['execute'],
  dataAccessMode: AiClientToolDataAccessMode,
  resultDelivery: AiClientToolResultDelivery = 'inline',
  risk?: AiClientToolDefinition<DeviceDetailToolContext>['risk'],
) => {
  const contract = timeScope()
  return readTool(
    id,
    [...inputs, ...contract.inputs],
    (args, context, call) => execute(bindDomainAgentTimeRange(args, call?.environment?.turnStartedAt), context, call),
    dataAccessMode,
    resultDelivery,
    risk,
    contract,
  )
}

const propertyAggregateTool = (
  service: DeviceDetailAgentService,
): AiClientToolDefinition<DeviceDetailToolContext> => {
  const contract = timeScope()
  const tool = defineClientTool<Record<string, any>, DeviceDetailToolContext, any>({
    id: 'device_property_aggregate',
    description: {
      text: t('tools.device_property_aggregate.description'),
      capabilities: ['subject.property.aggregate'],
      intents: TOOL_ROUTING.device_property_aggregate.intents,
      notFor: [...IOT_DEVICE_PROPERTY_AGGREGATE_NOT_FOR],
    },
    presentation: {
      displayName: t('tools.device_property_aggregate.name'),
      progressText: t('tools.device_property_aggregate.progress'),
    },
    inputs: [
      input('propertyId'),
      input('propertyIds', domainAgentStringArrayValueType(10)),
      input('analysisMode', domainAgentEnumValueType(IOT_DEVICE_PROPERTY_ANALYSIS_MODES), true),
      input('agg', domainAgentEnumValueType(IOT_DEVICE_PROPERTY_AGGREGATES)),
      input('aggregates', domainAgentEnumArrayValueType(IOT_DEVICE_PROPERTY_AGGREGATES)),
      input('interval'),
      ...contract.inputs,
    ],
    inputAlternatives: createIotDevicePropertyAggregateInputAlternatives(contract.inputAlternatives),
    consumes: [{
      name: 'subject-property-id',
      type: 'structured-data',
      mediaType: 'application/json',
      shape: 'schema.property-ids',
      required: false,
      sourcePolicy: 'EITHER',
      bindArgument: defineClientToolStringArgumentBinding<Record<string, any>>('propertyId'),
    }],
    temporal: contract.temporal,
    analytical: IOT_DEVICE_PROPERTY_AGGREGATE_ANALYTICAL,
    effect: { kind: 'READ', cacheableWithinTurn: true },
    output: clientToolOutput.aggregateSeries({
      name: 'property-aggregate',
      shape: 'time-series.aggregate',
      label: t('tools.device_property_aggregate.name'),
      delivery: 'auto',
      select: (result: any) => result.data,
      recordPath: '$',
      fields: [IOT_DEVICE_PROPERTY_AGGREGATE_TIME_FIELD],
      ordering: IOT_DEVICE_PROPERTY_AGGREGATE_ORDERING,
      optional: true,
      resolveFields: resolveIotDevicePropertyAggregateFields,
      resolveLabel: (_result, _value, fields) => resolveIotDevicePropertyAggregateOutputLabel(
        fields,
        IOT_DEVICE_PROPERTY_AGGREGATE_ORDERING,
        (kind, labels) => i18n.global.t(
          `IotGeneralAgent.propertyAggregate.outputLabel.${kind}`,
          { property: labels.join(' / ') },
        ),
      ),
    }),
    owner: { module: 'iot-ui', group: 'device-detail' },
    execute: async (args, _context, call) => adaptDomainAgentClientToolResult(
      await service.propertyAggregate(args, call?.executionContext?.locale) as any,
    ),
  })
  return withIotDevicePropertyAggregateBinding(tool)
}

const pageInputs = () => [
  input('pageIndex', domainAgentIntegerValueType(0, 10000)),
  input('pageSize', domainAgentIntegerValueType(1, 50)),
]

const metricInputs = () => [
  input('interval', domainAgentEnumValueType(['1h', '1d', '1w'])),
]

const metricSemanticIntentBindings = (id: DeviceMetricToolId, measures: readonly string[]) => (
  (TOOL_ROUTING[id].intents || []).map(intent => ({
    intent,
    criterion: 'trend',
    measures: [...measures] as [string, ...string[]],
    dimensions: ['time'] as [string],
  })) as [{ intent: string; criterion: string; measures: [string, ...string[]]; dimensions: [string] }]
)

const metricAnalyticalProducer = (
  id: DeviceMetricToolId,
  measures: readonly { name: string; unit: string }[],
) => defineClientToolAnalyticalProducer<Record<string, any>>({
  producerKey: `device.detail.${id.replaceAll('_', '-')}`,
  factKey: `device.${id.replace('device_', '').replaceAll('_', '-')}`,
  subjects: ['device'],
  measures: measures.map(measure => ({
    name: measure.name,
    aggregations: ['sum'],
    units: [measure.unit],
  })),
  dimensions: ['time'],
  filters: [],
  grains: [],
  criteria: ['trend'],
  semanticIntentBindings: metricSemanticIntentBindings(id, measures.map(measure => measure.name)),
  ordering: [{ axis: 'time', direction: 'asc' }],
  coverage: 'complete-or-partial',
  output: deviceMetricSeriesName(id),
  outputFields: 'execution-authored',
})

const DEVICE_METRIC_ANALYTICAL = {
  device_activity_aggregate: metricAnalyticalProducer('device_activity_aggregate', [
    { name: 'active_duration', unit: 'h' },
  ]),
  device_message_aggregate: metricAnalyticalProducer('device_message_aggregate', [
    { name: 'upstream_messages', unit: 'count' },
    { name: 'downstream_messages', unit: 'count' },
  ]),
  device_traffic_aggregate: metricAnalyticalProducer('device_traffic_aggregate', [
    { name: 'upstream_traffic', unit: 'MB' },
    { name: 'downstream_traffic', unit: 'MB' },
  ]),
} as const

const metricAggregateTool = (
  id: DeviceMetricToolId,
  execute: AiClientToolDefinition<DeviceDetailToolContext>['execute'],
) => {
  const contract = timeScope()
  const routing = TOOL_ROUTING[id]
  return defineClientTool<Record<string, any>, DeviceDetailToolContext, any>({
    id,
    description: {
      text: t(`tools.${id}.description`),
      capabilities: [...(routing.capabilities || [])] as [string, ...string[]],
      intents: routing.intents,
    },
    presentation: {
      displayName: t(`tools.${id}.name`),
      progressText: t(`tools.${id}.progress`),
    },
    inputs: [...metricInputs(), ...contract.inputs],
    inputAlternatives: contract.inputAlternatives,
    temporal: contract.temporal,
    analytical: DEVICE_METRIC_ANALYTICAL[id],
    effect: { kind: 'READ' },
    output: createDeviceMetricOutput(id),
    owner: { module: 'iot-ui', group: 'device-detail' },
    execute: async (args, context, call) => adaptDomainAgentClientToolResult(
      await execute(args, context, call) as any,
    ),
  })
}

const alarmFilterInputs = () => [
  input('state'),
  input('level'),
  input('keyword'),
]

const logFilterInputs = () => [
  input('direction', domainAgentEnumValueType(['up', 'down'])),
  input('type'),
  input('keyword'),
]

const logRecordsTool = (service: DeviceDetailAgentService) => {
  const id = 'device_logs_query'
  const tool = timeScopedReadTool(id, [
    ...logFilterInputs(), input('order', domainAgentEnumValueType(['asc', 'desc'])),
    input('mode', domainAgentEnumValueType(['page', 'all'])), ...pageInputs(),
  ], service.logsQuery, 'records', 'auto')
  // The page keeps its released envelope. Only the selected carrier binds $.data at execution.
  const contract = defineAiClientToolContract({
    routingKind: 'records',
    routing: { ...TOOL_ROUTING[id], temporalArgumentBinding: tool.routing?.temporalArgumentBinding },
    outputs: [
      { ...logPageOutput, kind: 'record-set', delivery: 'inline' },
      { ...logSourceOutput, kind: 'record-set', delivery: 'auto', label: tool.displayName },
    ],
  })
  return { ...tool, routing: contract.routing, _meta: { ...tool._meta, ...contract._meta } }
}

export type CreateDeviceDetailAgentToolsOptions = {
  accessProvider?: unknown
  tabSurface?: DeviceDetailAgentTabSurface
  tabs?: readonly string[]
}

/** Tool schemas intentionally omit deviceId; every execution is closed over the verified page subject. */
export const createDeviceDetailAgentTools = (
  service: DeviceDetailAgentService,
  options?: CreateDeviceDetailAgentToolsOptions,
) => {
  const tabs = options?.tabs ?? resolveDeviceDetailAgentTabs(options?.tabSurface)
  const tools: AiClientToolDefinition<DeviceDetailToolContext>[] = [
    readTool('device_context_get', [], service.contextGet, 'detail'),
    readTool('device_connection_sessions_get', [], (_args, _context, call) => service.connectionSessions(call), 'detail'),
    readTool('device_model_get', [
      input('keyword'),
      input('section', domainAgentEnumValueType(IOT_DEVICE_MODEL_SECTIONS)),
      input('limit', domainAgentIntegerValueType(1, 50)),
    ], service.modelGet, 'discovery'),
    {
      ...readTool('device_model_search', [
        input('keyword'),
        input('types', domainAgentEnumArrayValueType(IOT_DEVICE_MODEL_SECTIONS.filter(item => item !== 'all'))),
        input('limit', domainAgentIntegerValueType(1, 100)),
      ], service.modelSearch, 'discovery'),
      expands: { 'x-model-compatibility': { replacementTool: 'device_model_get' } },
    },
    readTool('device_property_rules_get', [
      input('propertyId'), ...pageInputs(),
    ], service.propertyRules, 'detail'),
    defineClientTool<Record<string, any>, DeviceDetailToolContext, any>({
      id: 'device_function_invoke',
      description: {
        text: t('tools.device_function_invoke.description'),
        capabilities: ['subject.function.invoke'],
        intents: ['下发当前设备功能', 'invoke a function on the current device'],
      },
      presentation: {
        displayName: t('tools.device_function_invoke.name'),
        progressText: t('tools.device_function_invoke.progress'),
      },
      inputs: [
        input('functionId'),
        input('keyword'),
        input('arguments', objectValueType),
      ],
      consumes: [{
        name: 'subject-function-id',
        type: 'structured-data',
        mediaType: 'application/json',
        shape: 'schema.function-ids',
        required: false,
        sourcePolicy: 'EITHER',
        bindArgument: defineClientToolStringArgumentBinding<Record<string, any>>('functionId'),
      }],
      effect: {
        kind: 'EXTERNAL_ACTION',
        idempotency: 'NON_IDEMPOTENT',
        reversible: false,
        confirmation: localConfirmation('device_function_invoke'),
      },
      output: clientToolOutput.stateChange({
        name: 'function-invocation-receipt',
        shape: 'function.invocation.receipt',
        transition: 'MUTATION',
        select: selectData,
      }),
      owner: { module: 'iot-ui', group: 'device-detail' },
      prepare: args => service.prepareFunctionInvoke(args),
      execute: args => executeCommand(() => service.functionInvoke(args)),
    }),
    readTool('device_latest_properties', [
      input('propertyIds', domainAgentStringArrayValueType(20)),
      input('limit', domainAgentIntegerValueType(1, 20)),
    ], (args, _context, call) => service.latestProperties(args, call), 'detail'),
    defineClientTool<Record<string, any>, DeviceDetailToolContext, any>({
      id: 'device_property_read',
      description: {
        text: t('tools.device_property_read.description'),
        capabilities: ['subject.property.read.live'],
        intents: ['向当前设备读取属性', 'read a live property from the current device'],
        notFor: ['读取属性快照或历史', 'read a property snapshot or history'],
      },
      presentation: {
        displayName: t('tools.device_property_read.name'),
        progressText: t('tools.device_property_read.progress'),
      },
      inputs: [input('propertyId', 'string', true)],
      consumes: [{
        name: 'subject-property-id',
        type: 'structured-data',
        mediaType: 'application/json',
        shape: 'schema.property-ids',
        required: true,
        sourcePolicy: 'EITHER',
        bindArgument: defineClientToolStringArgumentBinding<Record<string, any>>('propertyId'),
      }],
      effect: {
        kind: 'EXTERNAL_ACTION',
        idempotency: 'IDEMPOTENT',
        reversible: false,
        confirmation: false,
      },
      output: clientToolOutput.detail({
        name: 'property-live-value',
        shape: 'property.live',
        delivery: 'inline',
        select: selectData,
      }),
      owner: { module: 'iot-ui', group: 'device-detail' },
      execute: args => executeCommand(() => service.propertyRead(args)),
    }),
    defineClientTool<Record<string, any>, DeviceDetailToolContext, any>({
      id: 'device_property_write',
      description: {
        text: t('tools.device_property_write.description'),
        capabilities: ['subject.property.write'],
        intents: ['向当前设备写入属性', 'write a property on the current device'],
      },
      presentation: {
        displayName: t('tools.device_property_write.name'),
        progressText: t('tools.device_property_write.progress'),
      },
      inputs: [
        input('propertyId'),
        input('value'),
        input('properties', objectValueType),
      ],
      inputAlternatives: [
        { required: ['propertyId', 'value'], forbidden: ['properties'] },
        { required: ['properties'], forbidden: ['propertyId', 'value'] },
      ],
      consumes: [{
        name: 'subject-property-id',
        type: 'structured-data',
        mediaType: 'application/json',
        shape: 'schema.property-ids',
        required: false,
        sourcePolicy: 'EITHER',
        bindArgument: defineClientToolStringArgumentBinding<Record<string, any>>('propertyId'),
      }],
      effect: {
        kind: 'EXTERNAL_ACTION',
        idempotency: 'NON_IDEMPOTENT',
        reversible: false,
        confirmation: localConfirmation('device_property_write'),
      },
      output: clientToolOutput.stateChange({
        name: 'property-write-receipt',
        shape: 'property.write.receipt',
        transition: 'MUTATION',
        select: selectData,
      }),
      owner: { module: 'iot-ui', group: 'device-detail' },
      prepare: args => service.preparePropertyWrite(args),
      execute: args => executeCommand(() => service.propertyWrite(args)),
    }),
    timeScopedReadTool('device_property_history_summary', [
      input('propertyId', 'string', true),
      {
        ...input('sampleLimit', domainAgentIntegerValueType(0, 10)),
        description: i18n.global.t('DeviceDetail.agentTools.propertyHistorySummary.inputs.limit'),
      },
    ], (args, _context, call) => service.propertyHistorySummary(args, call), 'aggregate'),
    timeScopedReadTool('device_property_raw_records', [
      input('propertyId', 'string', true),
    ], (args, _context, call) => service.propertyHistory(args, call?.executionContext?.locale), 'records', 'file'),
    propertyAggregateTool(service),
    metricAggregateTool('device_activity_aggregate', service.activityAggregate),
    metricAggregateTool('device_message_aggregate', service.messageAggregate),
    metricAggregateTool('device_traffic_aggregate', service.trafficAggregate),
    timeScopedReadTool('device_event_query', [
      input('eventId', 'string', true),
      ...pageInputs(),
    ], service.eventQuery, 'records'),
    timeScopedReadTool('device_alarm_records_query', [
      ...alarmFilterInputs(), ...pageInputs(),
    ], service.alarmRecords, 'records'),
    timeScopedReadTool('device_alarm_history_summary', [
      input('alarmRecordId'), ...alarmFilterInputs(),
      input('sampleLimit', domainAgentIntegerValueType(1, 20)),
      input('recordLimit', domainAgentIntegerValueType(1, 20)),
    ], service.alarmHistorySummary, 'aggregate'),
    timeScopedReadTool('device_alarm_history_query', [
      input('alarmRecordId', 'string', true), ...pageInputs(),
    ], service.alarmHistoryQuery, 'records'),
    defineClientTool<Record<string, any>, DeviceDetailToolContext, any>({
      id: 'device_alarm_handle',
      description: {
        text: t('tools.device_alarm_handle.description'),
        capabilities: ['subject.alarm.handle'],
        intents: ['处理当前设备的一条告警记录', 'handle one alarm record on the current device'],
        notFor: ['查询告警或自动关闭告警', 'query alarms or close them during diagnosis'],
      },
      presentation: {
        displayName: t('tools.device_alarm_handle.name'),
        progressText: t('tools.device_alarm_handle.progress'),
      },
      inputs: [
        input('alarmRecordId', 'string', true),
        input('describe', 'string', true),
      ],
      consumes: [{
        name: 'alarm-record-id',
        type: 'structured-data',
        mediaType: 'application/json',
        shape: 'alarm.record-ids',
        required: true,
        sourcePolicy: 'EITHER',
        bindArgument: defineClientToolStringArgumentBinding<Record<string, any>>('alarmRecordId'),
      }],
      effect: {
        kind: 'EXTERNAL_ACTION',
        idempotency: 'IDEMPOTENT',
        reversible: false,
        confirmation: localConfirmation('device_alarm_handle'),
      },
      output: clientToolOutput.stateChange({
        name: 'alarm-handle-receipt',
        shape: 'alarm.handle.receipt',
        transition: 'MUTATION',
        select: selectData,
      }),
      owner: { module: 'iot-ui', group: 'device-detail' },
      prepare: args => service.prepareAlarmHandle(args),
      execute: args => executeCommand(() => service.alarmHandle(args)),
    }),
    timeScopedReadTool('device_online_offline_summary', [
      input('type'), input('sampleLimit', domainAgentIntegerValueType(1, 20)),
    ], service.onlineOfflineSummary, 'aggregate'),
    {
      ...timeScopedReadTool('device_logs_summary', [
        ...logFilterInputs(), input('sampleLimit', domainAgentIntegerValueType(1, 20)),
      ], service.logsSummary, 'aggregate'),
      expands: { 'x-model-compatibility': { replacementTool: 'device_logs_query' } },
    },
    logRecordsTool(service),
    readTool('device_access_summary', [], service.accessSummary, 'detail'),
    readTool('device_documents_query', [
      input('documentTypes', domainAgentStringArrayValueType(5)),
      input('keyword'),
      input('limit', domainAgentIntegerValueType(1, 50)),
    ], service.documentsQuery, 'discovery'),
    readTool('device_document_reference', [
      input('fileId', 'string', true),
    ], service.documentReference, 'detail'),
    readTool('device_trace_capture', [
      input('seconds', domainAgentIntegerValueType(1, 60)),
      input('maxEvents', domainAgentIntegerValueType(1, 100)),
    ], service.traceCapture, 'records', 'inline', {
      readOnly: true,
      parallelSafe: false,
      needsApproval: false,
    }),
    {
      id: 'device_open_tab',
      name: 'device_open_tab',
      displayName: t('tools.device_open_tab.name'),
      progressText: t('tools.device_open_tab.progress'),
      description: t('tools.device_open_tab.description'),
      routing: defineAiClientToolRouting('action', TOOL_ROUTING.device_open_tab),
      confirm: {
        title: t('tools.device_open_tab.confirmTitle'),
        content: args => i18n.global.t('IotDeviceDetailAgent.tools.device_open_tab.confirmContent', [String(args.tab || '')]),
        okText: t('tools.device_open_tab.okText'),
        cancelText: i18n.global.t('verify.cancel'),
      },
      inputs: [input('tab', domainAgentEnumValueType(tabs), true)],
      output: domainAgentResultValueType(),
      annotations: { readOnlyHint: false, idempotentHint: true },
      _meta: {
        ownerModule: 'iot-ui',
        capabilityGroup: 'device-detail',
        dataAccessMode: 'detail',
        resultDelivery: 'inline',
        resultBindings: domainResultBindings('device_open_tab'),
      },
      execute: service.openTab,
    },
  ]
  if (isEdgeDiagnosisAccessProvider(options?.accessProvider)) {
    tools.push(...createDeviceDetailEdgeTools(service))
  }
  return defineAiClientTools<DeviceDetailToolContext>(tools)
}
