import { getPropertiesInfo, getPropertyData } from '@device-manager-ui/api/instance'
import {
  createAiClientToolArrayRecordSource,
  createAiClientToolRecordStream,
  withAiClientToolEvidence,
  type AiClientToolEvidence,
} from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import {
  type ClientToolInput,
  type CompiledClientTool,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { resolveAiClientToolBindingPath } from '@jetlinks-web-core/layout/components/AiChat/clientToolBindingPath'
import { isCanonicalAiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolResult'
import { createDomainAgentInputError, createDomainAgentTimeScopeContract } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import {
  assertPropertyQuerySuccess,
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
  devicePropertyAggregateTimeFormat,
  findDevicePropertyMetadata,
  fitsDevicePropertyAggregateInlineBytes,
  isDevicePropertyAggregateGeoPointValueColumn,
  mergeDevicePropertyAggregateRows,
  normalizeDevicePropertyAggregate,
  normalizeDevicePropertyAggregateData,
  normalizeDevicePropertyAggregateInterval,
  normalizeDevicePropertyAggregateTimeRange,
  normalizeDevicePropertyIds,
  refineDevicePropertyOrderedPathInterval,
  resolveDevicePropertyAggregateObservedRange,
  shouldInlineDevicePropertyAggregate,
  type DevicePropertyAggregateTimeRange,
  type DevicePropertyAggregateRecord,
} from './propertyAggregateSupport'
import { withDevicePropertyAggregateTimeZone } from './propertyAggregateTimeZone'
import { createDeviceSubjectRequiredError } from './deviceSubjectContract'

export {
  DEVICE_PROPERTY_ANALYSIS_OUTPUTS,
} from './devicePropertyAnalysisTools'
export type { DevicePropertyAggregateTimeRange } from './propertyAggregateSupport'

type JsonRecord = DevicePropertyAggregateRecord
type MaybePromise<T> = T | Promise<T>

export interface DevicePropertyAggregateSubject {
  deviceId: string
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
      const requested = normalizeDevicePropertyAggregate(args.agg ?? args.aggregate ?? args.method)
      const range = normalizeDevicePropertyAggregateTimeRange(dependencies.resolveTimeRange(args))
      const requestedInterval = normalizeDevicePropertyAggregateInterval(args.interval, range)
      if (!parseIotDevicePropertyAggregateInterval(requestedInterval)) throw createDomainAgentInputError(
        'AGGREGATE_INTERVAL_INVALID', 'IotGeneralAgent.propertyAggregate.invalidInterval', { interval: requestedInterval },
      )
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
      if (!orderedPath && exceedsIotDevicePropertyAggregatePointBudget(requestedInterval, range, metricCount)) {
        throw createDomainAgentInputError('AGGREGATE_POINT_LIMIT', 'IotGeneralAgent.propertyAggregate.pointLimit',
          { limit: IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT }, 'terminal')
      }
      const scalarResponse = scalarColumns.length
        ? await getPropertiesInfo(deviceId, {
            columns: scalarColumns,
            query: {
              interval: requestedInterval,
              format: devicePropertyAggregateTimeFormat(requestedInterval),
              from: range.start,
              to: range.end,
            },
          })
        : []
      assertPropertyQuerySuccess(scalarResponse)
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
        // Share one hard record budget across every complex property so adding fields cannot create
        // an unbounded fan-out. Unused capacity rolls forward to the remaining properties.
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
      // Closed paths use the finer of the requested and observed-safe buckets. Coarse calendar
      // ranges otherwise collapse a dense movement path into one or two statistically valid points.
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
      const data = normalizeDevicePropertyAggregateData(
        mergedResponse,
        subject.metadata,
        columns,
        compactValue,
      )
      const aggregates = new Map(columns.map(column => [column.property, column.agg]))
      const base = {
        deviceId,
        propertyIds,
        properties: propertyIds.map((propertyId) => {
          const property = findDevicePropertyMetadata(subject.metadata, propertyId)
          return {
            id: propertyId,
            name: property?.name,
            valueType: dependencies.dataTypeText(property?.valueType),
            aggregate: aggregates.get(propertyId),
          }
        }),
        interval,
        format,
        timeRange: dependencies.describeTimeRange(range),
        total: data.length,
        rawRecordCount: geoPointRecordCount || undefined,
        requestedInterval: resolutionAdjusted ? requestedInterval : undefined,
        resolutionAdjusted: resolutionAdjusted || undefined,
        warnings: aggregateWarnings.length ? aggregateWarnings : undefined,
      }
      const fields = createDevicePropertyAggregateFields(subject.metadata, columns, {
        longitude: copy.longitudeLabel,
        latitude: copy.latitudeLabel,
      })
      // 动态指标需要逐行校验。将流描述符当作记录交给编译器会丢失整个输出绑定。
      return devicePropertyAnalysisResult({ records: data, fields }, {
        status: data.length ? 'ok' : 'empty',
        complete: !geoPointHistoryTruncated,
        truncated: geoPointHistoryTruncated,
        limitReason: geoPointHistoryTruncated ? 'records' : undefined,
        requestedRange: withDevicePropertyAggregateTimeZone(range, call.environment?.timeZone),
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
      const binding = result.evidence.outputBindings?.find(item => item.name === DEVICE_PROPERTY_ANALYSIS_OUTPUTS.aggregate.name)
      // 编译器允许省略无法通过字段校验的可选输出。已查到桶却没有可交付的绑定时，
      // 仅保留事实和范围，不能推断查询为空或交付完整，也不能回退到未经校验的原始行。
      if (!binding && Number(result.summary?.total) > 0) {
        return withAiClientToolEvidence({ status: 'partial', summary: result.summary }, {
          ...result.evidence,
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
      // model-evidence 的记录流只保留字节预算内的样本。超预算时让 core 用原始 JSON 绑定
      // 自动写完整文件；失败由回复守卫标为 partial。部分历史保留原始 limitReason 和时间范围。
      if (!path && (!binding.complete || shouldInlineDevicePropertyAggregate(rows, binding.fields, limit)
        || !fitsDevicePropertyAggregateInlineBytes(rows))) return result

      // 超出行数或显式指定流路径时，只转交已经校验的记录，由运行时消费并重绑位置。
      // 上游缺页时，即使流成功写完也不能把样本提升为完整证据。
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
