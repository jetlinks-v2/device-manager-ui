import { getPropertiesInfo, getPropertyData } from '@device-manager-ui/api/instance'
import {
  createAiClientToolArrayRecordSource,
  createAiClientToolRecordStream,
  deliverAiClientToolResult,
  isCanonicalAiClientToolOutputField,
  resolveAiClientToolBindingPath,
  withAiClientToolEvidence,
  type AiClientToolEvidence,
  type ClientToolInput,
  type CompiledClientTool,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import {
  createDomainAgentInputError,
  createDomainAgentTimeScopeContract,
  DOMAIN_AGENT_TIME_PRESETS,
  resolveDomainAgentEnum,
  resolveDomainAgentTimeRange,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { IOT_DEVICE_PROPERTY_AGGREGATES } from '@device-manager-ui/agentCapabilities/deviceAnalysis/constants'
import {
  collectBoundedIotDevicePropertyHistory,
  exceedsIotDevicePropertyAggregatePointBudget,
  GEO_POINT_HISTORY_RECORD_LIMIT,
  IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT,
  parseIotDevicePropertyAggregateInterval,
} from '@device-manager-ui/agentCapabilities/deviceAnalysis/devicePropertyAggregate.support'
import {
  createDevicePropertyAggregateDefinition,
  createDevicePropertySelectorAlternatives,
  devicePropertyAnalysisResult,
  DEVICE_PROPERTY_ANALYSIS_OUTPUTS,
} from './devicePropertyAnalysisTools'
import {
  aggregateDevicePropertyGeoPointHistory,
  clampDevicePropertyAggregateInlineLimit,
  compactDevicePropertyAggregateValue,
  createDevicePropertyAggregateColumns,
  createDevicePropertyAggregateFields,
  createDevicePropertyAggregateRecordSchema,
  devicePropertyAggregateFileBudget,
  devicePropertyAggregateTimeFormat,
  findDevicePropertyMetadata,
  fitsDevicePropertyAggregateInlineBytes,
  isDevicePropertyAggregateBoundary,
  isDevicePropertyAggregateGeoPointValueColumn,
  mergeDevicePropertyAggregateRows,
  normalizeDevicePropertyAggregate,
  normalizeDevicePropertyAggregateData,
  normalizeDevicePropertyAggregateInterval,
  normalizeDevicePropertyAggregateTimeRange,
  normalizeDevicePropertyIds,
  readDevicePropertyAggregateSummary,
  refineDevicePropertyOrderedPathInterval,
  resolveDevicePropertyAggregateObservedRange,
  shouldInlineDevicePropertyAggregate,
  type DevicePropertyAggregateTimeRange,
  type DevicePropertyAggregateRecord,
} from './propertyAggregateSupport'
import { withDevicePropertyAggregateTimeZone } from './propertyAggregateTimeZone'
import { metadataValueType } from './deviceMetadata'
import { formatPropertyReadingValue } from './propertyHistoryRead'
import { createDeviceSubjectRequiredError } from './deviceSubjectContract'

export {
  DEVICE_PROPERTY_ANALYSIS_OUTPUTS,
} from './devicePropertyAnalysisTools'
export type { DevicePropertyAggregateTimeRange } from './propertyAggregateSupport'

type JsonRecord = DevicePropertyAggregateRecord
type MaybePromise<T> = T | Promise<T>

export interface DevicePropertyAggregateSubject {
  deviceId: string
  deviceName?: string
  metadata: JsonRecord
}

export interface DevicePropertyAggregateCopy {
  description: string
  help: string
  propertyId: string
  propertyIds: string
  aggregation: string
  interval: string
  startTime: string
  endTime: string
  timeRange: string
  limit: string
  deviceIdMissing: string
  propertyIdMissing: string
  nonNumericWarning: (propertyId: string) => string
  longitudeLabel: (propertyLabel: string) => string
  latitudeLabel: (propertyLabel: string) => string
  pathResolutionAdjusted: (requested: string, resolved: string) => string
  truncated: string
}

export interface DevicePropertyAggregateToolDependencies<TContext> {
  copy: DevicePropertyAggregateCopy
  resolveSubject: (
    args: JsonRecord,
    context: TContext,
  ) => MaybePromise<DevicePropertyAggregateSubject>
  resolveTimeRange: (args: JsonRecord) => DevicePropertyAggregateTimeRange
  describeTimeRange: (range: DevicePropertyAggregateTimeRange) => JsonRecord | undefined
  dataTypeText: (valueType: unknown) => string
  compactValue?: (value: unknown, maxLength: number) => unknown
  decorateInputs?: (inputs: ClientToolInput[]) => ClientToolInput[]
  resolveRecordPath?: (args: JsonRecord) => string | undefined
  displayName?: string
  progressText?: string
}

/**
 * 传统详情绑定页面设备，Domain 先校验菜单和显式主体。两者共用时间、列与预算校验；
 * 先查标量，再按剩余属性数分配共享的 10,000 条历史预算。最终返回的桶数与原始记录数分开计。
 */
export const createDevicePropertyAggregateTool = <TContext>(
  dependencies: DevicePropertyAggregateToolDependencies<TContext>,
): CompiledClientTool<TContext> => {
  const { copy } = dependencies
  const timeScope = createDomainAgentTimeScopeContract({
    timeRange: copy.timeRange,
    startTime: copy.startTime,
    endTime: copy.endTime,
  })
  const baseInputs: ClientToolInput[] = [
    { id: 'propertyId', name: 'propertyId', description: copy.propertyId, required: false, valueType: 'string' },
    {
      id: 'propertyIds',
      name: 'propertyIds',
      description: copy.propertyIds,
      required: false,
      valueType: { type: 'array', elementType: { type: 'string' } },
    },
    { id: 'agg', name: 'agg', description: copy.aggregation, required: false, valueType: 'string' },
    { id: 'interval', name: 'interval', description: copy.interval, required: false, valueType: 'string' },
    ...timeScope.inputs,
    { id: 'limit', name: 'limit', description: copy.limit, required: false, valueType: 'int' },
  ]
  const tool = createDevicePropertyAggregateDefinition<TContext>({
    copy: {
      description: copy.description,
      help: copy.help,
      displayName: dependencies.displayName,
      progressText: dependencies.progressText,
    },
    inputs: dependencies.decorateInputs ? dependencies.decorateInputs(baseInputs) : baseInputs,
    inputAlternatives: createDevicePropertySelectorAlternatives(timeScope.inputAlternatives),
    temporal: timeScope.temporal,
    execute: async (args, context, call) => {
      const subject = await dependencies.resolveSubject(args, context)
      const deviceId = String(subject.deviceId || '').trim()
      if (!deviceId) throw createDeviceSubjectRequiredError('deviceId', copy.deviceIdMissing)
      const propertyIds = normalizeDevicePropertyIds(args)
      if (!propertyIds.length) throw new Error(copy.propertyIdMissing)
      // 只有省略方法才按类型推断。非法方法不能回落到 GeoPoint 默认 LAST 并触发历史读取。
      const method = [args.agg, args.aggregate, args.method].find(value => value !== undefined)
      const requested = method === undefined ? undefined : resolveDomainAgentEnum(
        normalizeDevicePropertyAggregate(method), IOT_DEVICE_PROPERTY_AGGREGATES, { name: 'agg' },
      )
      if (Array.isArray(subject.metadata.properties)) {
        const propertyId = propertyIds.find(id => !findDevicePropertyMetadata(subject.metadata, id))
        if (propertyId) throw createDomainAgentInputError(
          'PROPERTY_NOT_FOUND', 'IotGeneralAgent.errors.propertyNotFound', { propertyId },
        )
      }
      // Core 在轮次开始时冻结预设，传入 custom 和双边界。正式分支拒绝缺失、倒置和冲突，
      // 只有旧宿主的非声明表达式和无判别词输入才沿用补齐边界的兼容行为。
      const preset = typeof args.timeRange === 'string' ? args.timeRange.trim() : undefined
      if (preset === 'custom' && [args.startTime, args.endTime].some(value =>
        value != null && value !== '' && !isDevicePropertyAggregateBoundary(value))) {
        throw createDomainAgentInputError('TIME_RANGE_INVALID_VALUE', 'components.AiChat.domainAgent.errors.timeRangeInvalidValue')
      }
      const range = DOMAIN_AGENT_TIME_PRESETS.some(value => value === preset)
        ? resolveDomainAgentTimeRange(args)
        : normalizeDevicePropertyAggregateTimeRange(dependencies.resolveTimeRange(args))
      const requestedInterval = normalizeDevicePropertyAggregateInterval(args.interval, range)
      const whole = requestedInterval === 'whole'
      const { columns, warnings } = createDevicePropertyAggregateColumns(
        subject.metadata,
        propertyIds,
        requested,
        copy.nonNumericWarning,
      )
      const scalarColumns = columns.filter(column => (
        !isDevicePropertyAggregateGeoPointValueColumn(subject.metadata, column)
      ))
      const geoPointColumns = columns.filter(column => (
        isDevicePropertyAggregateGeoPointValueColumn(subject.metadata, column)
      ))
      const metricCount = scalarColumns.length + geoPointColumns.length * 2
      const orderedPath = columns.length === 1 && geoPointColumns.length === 1
      if (whole ? geoPointColumns.length > 0 : !parseIotDevicePropertyAggregateInterval(requestedInterval)) {
        throw createDomainAgentInputError('AGGREGATE_INTERVAL_INVALID',
          'IotGeneralAgent.propertyAggregate.invalidInterval', { interval: requestedInterval })
      }
      if (whole ? metricCount > IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT
        : !orderedPath && exceedsIotDevicePropertyAggregatePointBudget(requestedInterval, range, metricCount)) {
        throw createDomainAgentInputError('AGGREGATE_POINT_LIMIT', 'IotGeneralAgent.propertyAggregate.pointLimit',
          { limit: IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT }, 'terminal')
      }
      const scalarResponse = scalarColumns.length
        ? await getPropertiesInfo(deviceId, {
            columns: scalarColumns,
            query: {
              ...(whole ? { interval: null } : {
                interval: requestedInterval,
                format: devicePropertyAggregateTimeFormat(requestedInterval),
              }),
              from: range.start,
              to: range.end,
            },
          })
        : []
      const fields = createDevicePropertyAggregateFields(subject.metadata, columns, {
        longitude: copy.longitudeLabel,
        latitude: copy.latitudeLabel,
      })
      const indicators = fields.filter(field => field.role !== 'temporal_dimension')
      const requestedRange = withDevicePropertyAggregateTimeZone(range, call.environment?.timeZone)
      const aggregates = new Map(columns.map(column => [column.property, column.agg]))
      const subjectSummary = {
        deviceId,
        propertyIds,
        properties: propertyIds.map((propertyId) => {
          const property = findDevicePropertyMetadata(subject.metadata, propertyId)
          return {
            id: propertyId,
            name: property?.name,
            valueType: dependencies.dataTypeText(property && metadataValueType(property)),
            aggregate: aggregates.get(propertyId),
          }
        }),
        timeRange: dependencies.describeTimeRange(range),
      }
      if (whole) {
        const readings = readDevicePropertyAggregateSummary(scalarResponse, indicators)
        const data = readings?.flatMap(({ field, value, counted }) => {
          const formattedValue = formatPropertyReadingValue(value, counted ? {} : field)
          return formattedValue === undefined ? [] : [{
            propertyId: field.name, propertyName: field.label, value, formattedValue,
            unit: field.unit, unitLabel: field.unitLabel,
          }]
        }) ?? []
        const complete = readings !== undefined && (readings.length === 0 || data.length === indicators.length)
        return devicePropertyAnalysisResult({
          deviceName: subject.deviceName, whole: data.length ? { data } : undefined, fields: indicators,
        }, {
          status: complete ? data.length ? 'ok' : 'empty' : 'partial',
          complete,
          requestedRange,
          summary: { ...subjectSummary, interval: requestedInterval, total: data.length },
          facts: { deviceId, propertyCount: propertyIds.length, interval: requestedInterval },
          warnings,
        })
      }
      const scalarResult = scalarColumns.length
        ? normalizeDevicePropertyAggregateData(
            scalarResponse,
            subject.metadata,
            scalarColumns,
            dependencies.compactValue || compactDevicePropertyAggregateValue,
          ).reverse()
        : []
      const geoPointPropertyIds = Array.from(new Set(geoPointColumns.map(column => column.property)))
      const geoPointHistory: Record<string, readonly unknown[]> = {}
      let remainingRecordBudget = GEO_POINT_HISTORY_RECORD_LIMIT
      let geoPointRecordCount = 0
      let geoPointHistoryTruncated = false
      for (const [index, propertyId] of geoPointPropertyIds.entries()) {
        // 均分剩余配额，前一属性未用完的额度可结转。固定页宽多取的尾部不参与分桶和计数。
        const remainingProperties = geoPointPropertyIds.length - index
        const propertyLimit = Math.max(1, Math.floor(remainingRecordBudget / remainingProperties))
        const history = await collectBoundedIotDevicePropertyHistory(
          (pageIndex, pageSize) => getPropertyData(deviceId, propertyId, {
            paging: true,
            pageIndex,
            pageSize,
            sorts: [{ name: 'timestamp', order: 'asc' }],
            terms: [{
              column: 'timestamp',
              termType: 'btw',
              value: [range.start, range.end],
            }],
          }),
          propertyLimit,
        )
        geoPointHistory[propertyId] = history.records
        geoPointRecordCount += history.records.length
        remainingRecordBudget -= history.records.length
        geoPointHistoryTruncated ||= history.truncated
      }
      // 只有独立轨迹可按观测跨度细化粒度，混合指标仍按请求粒度对齐。
      const interval = columns.length === 1 && geoPointColumns.length === 1
        ? refineDevicePropertyOrderedPathInterval(requestedInterval, geoPointHistory)
        : requestedInterval
      const geoPointResult = aggregateDevicePropertyGeoPointHistory(
        geoPointHistory,
        geoPointColumns,
        interval,
        range.start,
      )
      const resolutionAdjusted = interval !== requestedInterval
      const aggregateWarnings = [
        ...warnings,
        ...(resolutionAdjusted
          ? [copy.pathResolutionAdjusted(requestedInterval, interval)]
          : []),
        ...(geoPointHistoryTruncated ? [copy.truncated] : []),
      ]
      const format = devicePropertyAggregateTimeFormat(interval)
      const mergedResponse = mergeDevicePropertyAggregateRows([scalarResult, geoPointResult])
      const compactValue = dependencies.compactValue || compactDevicePropertyAggregateValue
      // 两个来源可能互补，必须合并后才判定空桶。只看声明列，保留零值、false 和显式可空的状态。
      const data = normalizeDevicePropertyAggregateData(
        mergedResponse,
        subject.metadata,
        columns,
        compactValue,
      ).filter(row => indicators.some(({ name, role }) =>
        row[name] != null || (role === 'state' && row[name] === null)))
      const missingIndicators = data.length < mergedResponse.length
      const base = {
        ...subjectSummary,
        interval,
        format,
        total: data.length,
        rawRecordCount: geoPointRecordCount || undefined,
        requestedInterval: resolutionAdjusted ? requestedInterval : undefined,
        resolutionAdjusted: resolutionAdjusted || undefined,
        warnings: aggregateWarnings.length ? aggregateWarnings : undefined,
      }
      // 动态指标需要逐行校验。将流描述符当作记录交给编译器会丢失整个输出绑定。
      return devicePropertyAnalysisResult({ records: data, fields }, {
        status: missingIndicators ? 'partial' : data.length ? 'ok' : 'empty',
        complete: !geoPointHistoryTruncated && !missingIndicators,
        truncated: geoPointHistoryTruncated,
        limitReason: geoPointHistoryTruncated ? 'records' : undefined,
        requestedRange,
        observedRange: withDevicePropertyAggregateTimeZone(
          resolveDevicePropertyAggregateObservedRange(data),
          call.environment?.timeZone,
        ),
        summary: base,
        facts: {
          deviceId,
          propertyCount: propertyIds.length,
          bucketCount: data.length,
          rawRecordCount: geoPointRecordCount || undefined,
          interval,
          requestedInterval: resolutionAdjusted ? requestedInterval : undefined,
          resolutionAdjusted: resolutionAdjusted || undefined,
        },
        warnings: aggregateWarnings,
      })
    },
  })

  return {
    ...tool,
    async execute(args, context, call) {
      const result: { success: boolean; status: string; summary?: JsonRecord; evidence?: AiClientToolEvidence } =
        await tool.execute(args, context, call)
      if (!result.success || !result.evidence) return result
      if (result.evidence.outputBindings?.some(item => item.name === DEVICE_PROPERTY_ANALYSIS_OUTPUTS.historySummary.name)) {
        return result
      }
      const binding = result.evidence.outputBindings?.find(item => item.name === DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.name)
      // 非空桶未通过编译校验，或合并后所有桶都缺少指标时，仅保留事实和范围。
      // 后者即使编译出了空数组绑定，也不能用它证明没有观测值。
      if ((!binding && Number(result.summary?.total) > 0)
        || (result.status === 'partial' && result.summary?.total === 0)) {
        return withAiClientToolEvidence({ status: 'partial', summary: result.summary }, {
          ...result.evidence,
          outputBindings: [],
          resultStatus: 'partial',
          requestSatisfied: false,
          exhaustive: false,
          supportsAbsenceClaim: false,
        })
      }
      if (!binding?.path || !binding.fields?.every(isCanonicalAiClientToolOutputField)) return result
      const [rows] = resolveAiClientToolBindingPath(result, binding.path).values
      if (!Array.isArray(rows)) return result
      const path = dependencies.resolveRecordPath?.(args)
      const limit = clampDevicePropertyAggregateInlineLimit(args.limit)
      if (!path) {
        // 保留原绑定让宿主按 JSON 内容自动转存。仅整份回复超限时提前按剩余额度调用同一交付器，
        // 文件引用、摘要和失败回退仍由 Core 处理，不把上游缺页提升为完整证据。
        if (call.sessionFiles && binding.type === 'structured-data' && binding.mediaType === 'application/json'
          && binding.audience === 'model-evidence') {
          const budget = devicePropertyAggregateFileBudget(result, rows)
          if (budget !== undefined) return deliverAiClientToolResult(result, {
            call,
            replyMaxJsonLength: budget,
            outputs: [{
              name: binding.name, shape: binding.shape, type: binding.type,
              audience: binding.audience, mediaType: binding.mediaType, delivery: 'auto',
            }],
          })
        }
        if (!binding.complete || shouldInlineDevicePropertyAggregate(rows, binding.fields, limit)
          || !fitsDevicePropertyAggregateInlineBytes(rows)) return result
      }

      // model-evidence 流只保留预算内样本。显式路径仅传给流描述符，不能强制运行时写文件。
      const data = createAiClientToolRecordStream({
        source: createAiClientToolArrayRecordSource(rows),
        schema: createDevicePropertyAggregateRecordSchema(binding.fields),
        bindingName: binding.name,
        bindingLabel: binding.label,
        outputShape: binding.shape,
        recordPath: binding.recordPath,
        fields: binding.fields,
        ordering: binding.ordering,
        timeRange: binding.requestedRange,
        summary: result.summary,
        path,
        ...(!binding.complete ? { requestSatisfied: false, exhaustive: false, displayTruncated: true } : {}),
        limits: { fallbackSampleLimit: Math.min(20, limit), previewLimit: Math.min(3, limit) },
      })
      return withAiClientToolEvidence({ status: result.status, summary: result.summary, data },
        { ...result.evidence, outputBindings: [] })
    },
  }
}
