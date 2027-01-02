import i18n from '@jetlinks-web-core/locales'
import { propertyUnits } from '../../views/device/agentTools/deviceMetadata'
import { withDevicePropertyAggregateTimeZone } from '../../views/device/agentTools/propertyAggregateTimeZone'
import { formatDeviceInstant } from '../deviceStateFields'
import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { reportDeviceSnapshot } from '../deviceGuidance/receipt'
import {
  createDomainAgentAggregateCardinality,
  createDomainAgentClaim,
  createDomainAgentInputError,
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  resolveDomainAgentEnum,
  resolveDomainAgentInteger,
  resolveDomainAgentStringList,
  resolveDomainAgentTimeRange,
  resolveDomainAgentMessage,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import {
  createAiClientToolNdjsonSource,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolNdjsonSource'
import {
  createAiClientToolRecordStream,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolResultDelivery'
import {
  buildDevicePropertyNoPagingUrl,
  extractRows,
  iotDeviceDetailRealApi,
  parseMetadata,
} from '@device-manager-ui/views/device/list/services/iotDeviceDetailReal.service'
import {
  IOT_DEVICE_PROPERTY_AGGREGATES,
  IOT_DEVICE_PROPERTY_ANALYSIS_MODES,
} from './constants'
import {
  aggregateIotDeviceGeoPointHistory,
  collectBoundedIotDevicePropertyHistory,
  createIotDevicePropertyAggregateFields,
  createIotDevicePropertyAggregatePlan,
  createIotDevicePropertyAggregateTransport,
  exceedsIotDevicePropertyAggregatePointBudget,
  GEO_POINT_HISTORY_RECORD_LIMIT,
  IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT,
  mergeIotDevicePropertyAggregateRows,
  normalizeIotDevicePropertyAggregate,
  normalizeIotDevicePropertyAggregateInputs,
  normalizeIotDevicePropertyAggregateInterval,
  normalizeIotDevicePropertyIds,
  normalizeIotDevicePropertyAggregateRows,
  normalizeIotDevicePropertyAnalysisMode,
  parseIotDevicePropertyAggregateInterval,
  parseIotDevicePropertyQueryPage,
  refineIotDevicePropertyOrderedPathInterval,
  resolveIotDevicePropertyAggregateModeIssue,
  resolveIotDevicePropertyAggregateObservedRange,
} from './devicePropertyAggregate.support'
import {
  asRecord,
  findProperty,
  getMetadata,
  getRawDevice,
  inputError,
  isRecord,
  normalizeText,
  runDeviceTool,
  runDeviceToolExecution,
  unwrapResult,
  type DeviceMetadataResolver,
} from './deviceAnalysis.shared'

type Aggregate = typeof IOT_DEVICE_PROPERTY_AGGREGATES[number]

interface PropertyHistoryRecord {
  deviceId: string
  propertyId: string
  timestamp?: unknown
  value?: unknown
  formatValue?: unknown
}

const PROPERTY_HISTORY_SCHEMA = {
  type: 'object',
  properties: {
    deviceId: { type: 'string', 'x-ai-role': 'identifier' },
    propertyId: { type: 'string', 'x-ai-role': 'identifier' },
    timestamp: { type: 'number', 'x-ai-role': 'timestamp' },
    value: {},
    formatValue: {},
  },
}

const mapLatestDashboardValue = (input: unknown) => {
  const item = asRecord(input)
  const itemData = asRecord(item.data)
  const value = asRecord(itemData.value || item.value)
  return {
    property: value.property,
    value: value.value,
    formatValue: value.formatValue ?? value.value,
    timestamp: itemData.timestamp ?? value.timestamp,
    timeString: itemData.timeString ?? value.timeString,
  }
}

const mapPropertyHistoryRecord = (
  input: unknown,
  deviceId: string,
  propertyId: string,
): PropertyHistoryRecord => {
  const row = asRecord(input)
  const value = isRecord(row.value) ? row.value : row
  return {
    deviceId,
    propertyId,
    value: value.value ?? row.value,
    formatValue: value.formatValue ?? row.formatValue ?? value.value ?? row.value,
    timestamp: row.timestamp ?? value.timestamp,
  }
}

export const devicePropertyService = {
  latestProperties: (args: Record<string, unknown>, call?: AiClientToolCall) => runDeviceTool<Array<Record<string, unknown>>>([], async () => {
    const deviceIds = resolveDomainAgentStringList(args.deviceIds ?? args.deviceId, { name: 'deviceIds', max: 20 })
    const propertyIds = resolveDomainAgentStringList(args.propertyIds, { name: 'propertyIds', max: 20 })
    if (!deviceIds.length || !propertyIds.length) {
      throw inputError('DEVICE_PROPERTY_REQUIRED', 'devicePropertiesRequired')
    }
    const devices = await Promise.all(deviceIds.map(getRawDevice))
    const units = new Map(devices.map((device) => {
      const metadata = parseMetadata(device.metadata || device.deriveMetadata || device.productMetadata)
      return [device.id, new Map(propertyIds.map(id => [id, propertyUnits(findProperty(metadata, id))]))] as const
    }))
    const response = await iotDeviceDetailRealApi.queryDashboard(devices.map(device => ({
      dashboard: 'device',
      object: device.productId || device.id,
      measurement: 'properties',
      dimension: 'history',
      group: device.id,
      params: { deviceId: device.id, history: 1, properties: propertyIds },
    })))
    if (isRecord(response) && (response.success === false || Number(response.status) >= 400)) {
      throw Object.assign(new Error('Property snapshot unavailable'), { status: response.status })
    }
    const rows = extractRows(unwrapResult<unknown>(response)) as unknown[]
    const data = rows.map((item) => {
      const deviceId = normalizeText(asRecord(item).group)
      const point = mapLatestDashboardValue(item)
      const unit = units.get(deviceId)?.get(normalizeText(point.property))
      if (!unit) throw new Error('Property snapshot does not match the requested device and property')
      return { deviceId, ...point, ...unit }
    })
    const queriedAt = Date.now()
    const timeZone = call?.environment?.timeZone
    const facts = {
      deviceCount: deviceIds.length, propertyCount: propertyIds.length, returned: data.length, queriedAt,
      ...(timeZone ? { timeZone, queriedAtText: formatDeviceInstant(queriedAt, timeZone) } : {}),
    }
    reportDeviceSnapshot(call, queriedAt, data)
    return createDomainAgentToolResult({
      domain: 'device',
      summary: {
        ...facts,
        description: i18n.global.t('IotGeneralAgent.snapshotCoverage', {}, { locale: call?.executionContext?.locale }),
      },
      facts, supportsAbsenceClaim: false,
      data,
      total: data.length,
      cardinality: createDomainAgentRecordSetCardinality({ returnedCount: data.length }),
    })
  }),

  propertyHistory: (
    args: Record<string, unknown>,
    resolveMetadata: DeviceMetadataResolver = getMetadata,
    timeZone?: string,
  ) => runDeviceTool<Array<Record<string, unknown>>>([], async () => {
    const deviceId = normalizeText(args.deviceId)
    const propertyId = normalizeText(args.propertyId)
    if (!deviceId || !propertyId) throw inputError('DEVICE_PROPERTY_REQUIRED', 'devicePropertyRequired')
    const range = resolveDomainAgentTimeRange(args)
    const pageIndex = resolveDomainAgentInteger(args.pageIndex, { name: 'pageIndex', defaultValue: 0, min: 0, max: 10000 })
    const pageSize = resolveDomainAgentInteger(args.pageSize ?? args.limit, { name: 'pageSize', defaultValue: 20, min: 1, max: 50 })
    const { metadata } = await resolveMetadata(deviceId)
    const units = propertyUnits(findProperty(metadata, propertyId))
    const response = await iotDeviceDetailRealApi.queryPropertyData(deviceId, propertyId, {
      pageIndex,
      pageSize,
      sorts: [{ name: 'timestamp', order: 'desc' }],
      terms: [{ terms: [{ column: 'timestamp', termType: 'btw', value: [range.start, range.end] }] }],
    })
    const { records, total } = parseIotDevicePropertyQueryPage(response)
    const data = records.map((input) => {
      const row = asRecord(input)
      const value = isRecord(row.value) ? row.value : row
      return {
        value: value.value ?? row.value,
        formatValue: value.formatValue ?? row.formatValue ?? value.value ?? row.value,
        timestamp: row.timestamp ?? value.timestamp,
      }
    })
    const summary = { deviceId, propertyId, ...units, queriedAt: Date.now(), returned: data.length }
    const timeRange = withDevicePropertyAggregateTimeZone(range, timeZone)
    if (total === undefined || (data.length && total < pageIndex * pageSize + data.length)) {
      return createDomainAgentToolResult({
        domain: 'device', timeRange, status: 'partial', data, summary, facts: summary,
        supportsAbsenceClaim: false,
      })
    }
    return createDomainAgentToolResult({
      domain: 'device',
      timeRange,
      summary: { ...summary, total },
      facts: { ...summary, total },
      claims: [createDomainAgentClaim(
        'recordCount',
        resolveDomainAgentMessage('components.AiChat.domainAgent.claims.recordCount'),
        total,
        'integer',
      )],
      data,
      total,
      cardinality: createDomainAgentRecordSetCardinality({
        returnedCount: data.length,
        totalCount: total,
      }),
      truncated: (pageIndex + 1) * pageSize < total,
      nextPage: (pageIndex + 1) * pageSize < total ? pageIndex + 1 : undefined,
      supportsAbsenceClaim: pageIndex === 0 && total === 0 && data.length === 0,
    })
  }),

  propertyHistoryRecords: (
    args: Record<string, unknown>,
    resolveMetadata: DeviceMetadataResolver = getMetadata,
    locale?: string,
    timeZone?: string,
  ) => runDeviceToolExecution([], async () => {
    const deviceId = normalizeText(args.deviceId)
    const propertyId = normalizeText(args.propertyId)
    if (!deviceId || !propertyId) throw inputError('DEVICE_PROPERTY_REQUIRED', 'devicePropertyRequired')
    const range = resolveDomainAgentTimeRange(args)
    const timeRange = withDevicePropertyAggregateTimeZone(range, timeZone)
    const { metadata } = await resolveMetadata(deviceId)
    const facts = { deviceId, propertyId, ...propertyUnits(findProperty(metadata, propertyId)), queriedAt: Date.now() }
    return createDomainAgentToolResult({
      domain: 'device',
      timeRange,
      summary: {
        ...facts,
        description: i18n.global.t('IotGeneralAgent.historyRecordCoverage', {}, { locale }),
      },
      facts,
      // 流式接口只返回记录，没有独立的时段总数。
      supportsAbsenceClaim: false,
      data: createAiClientToolRecordStream({
        source: createAiClientToolNdjsonSource({
          url: buildDevicePropertyNoPagingUrl(deviceId, propertyId),
          data: {
            paging: false,
            sorts: [{ name: 'timestamp', order: 'asc' }],
            terms: [{ terms: [{ column: 'timestamp', termType: 'btw', value: [range.start, range.end] }] }],
          },
          mapRow: row => mapPropertyHistoryRecord(row, deviceId, propertyId),
        }),
        schema: PROPERTY_HISTORY_SCHEMA,
        timeRange: { ...timeRange },
      }),
    })
  }),

  // 详情注入当前设备的模型，通用入口按获准的设备 ID 读取。先校验模式和点数，再查标量、
  // 分配轨迹预算。拒绝或缺失回执交给 runDeviceTool 处理，已知总数有缺口时只交付部分证据。
  propertyAggregate: (
    args: Record<string, unknown>,
    resolveMetadata: DeviceMetadataResolver = getMetadata,
    locale?: string,
    timeZone?: string,
  ) => runDeviceTool<Array<Record<string, unknown>>>([], async () => {
    const aggregateText = (key: string, params?: Record<string, unknown>) => (
      i18n.global.t(`IotGeneralAgent.propertyAggregate.${key}`, params || {}, { locale })
    )
    const deviceId = normalizeText(args.deviceId)
    const propertyIds = resolveDomainAgentStringList(normalizeIotDevicePropertyIds(args), {
      name: 'propertyIds',
      max: 10,
    })
    if (!deviceId || !propertyIds.length) throw inputError('DEVICE_PROPERTY_REQUIRED', 'devicePropertyListRequired')
    const aggregates = resolveDomainAgentStringList(normalizeIotDevicePropertyAggregateInputs(args), {
      name: 'aggregates',
      max: IOT_DEVICE_PROPERTY_AGGREGATES.length,
    }).map(aggregateInput => resolveDomainAgentEnum(
      normalizeIotDevicePropertyAggregate(aggregateInput) ?? aggregateInput.toUpperCase(),
      IOT_DEVICE_PROPERTY_AGGREGATES,
      { name: 'aggregate' },
    ) as Aggregate)
    const analysisMode = resolveDomainAgentEnum(
      normalizeIotDevicePropertyAnalysisMode(args.analysisMode) ?? normalizeText(args.analysisMode),
      IOT_DEVICE_PROPERTY_ANALYSIS_MODES,
      { name: 'analysisMode' },
    )
    const range = resolveDomainAgentTimeRange(args)
    const interval = normalizeIotDevicePropertyAggregateInterval(args.interval, range)
    const parsedInterval = parseIotDevicePropertyAggregateInterval(interval)
    if (!parsedInterval) throw createDomainAgentInputError(
      'AGGREGATE_INTERVAL_INVALID', 'IotGeneralAgent.propertyAggregate.invalidInterval', { interval },
    )
    const { metadata } = await resolveMetadata(deviceId)
    propertyIds.forEach(propertyId => findProperty(metadata, propertyId))
    const modeIssue = (aggregates.length ? aggregates : [undefined]).map(aggregate => (
      resolveIotDevicePropertyAggregateModeIssue(metadata, propertyIds, aggregate, analysisMode)
    )).find(Boolean)
    if (modeIssue) {
      throw inputError(
        `DEVICE_PROPERTY_${modeIssue.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}`,
        modeIssue,
      )
    }
    const plan = createIotDevicePropertyAggregatePlan(
      metadata,
      propertyIds,
      aggregates,
      analysisMode,
      {
        unsupported: (propertyLabel, ignored) => aggregateText('unsupported', {
          property: propertyLabel,
          aggregates: ignored.join(', '),
        }),
      },
    )
    const scalarColumns = plan.columns.filter(column => !column.geoPointValue)
    const geoPointColumns = plan.columns.filter(column => column.geoPointValue)
    const metricCount = plan.columns.reduce((count, column) => count + (column.geoPointValue ? 2 : 1), 0)
    if (analysisMode === 'statistics' && exceedsIotDevicePropertyAggregatePointBudget(interval, range, metricCount)) {
      throw createDomainAgentInputError(
        'AGGREGATE_POINT_LIMIT', 'IotGeneralAgent.propertyAggregate.pointLimit',
        { limit: IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT }, 'terminal',
      )
    }
    const aggregateRows = scalarColumns.length
      ? await iotDeviceDetailRealApi.queryPropertyAggregation(deviceId, {
          columns: scalarColumns.map(({ property, alias, agg }) => ({ property, alias, agg })),
          query: {
            interval,
            format: ['d', 'w', 'M'].includes(parsedInterval.unit)
              ? 'yyyy-MM-dd'
              : 'yyyy-MM-dd HH:mm:ss',
            from: range.start,
            to: range.end,
          },
        }).then((response: unknown) => normalizeIotDevicePropertyAggregateRows(
          parseIotDevicePropertyQueryPage(response).records,
          scalarColumns,
        ))
      : []
    const geoPointPropertyIds = Array.from(new Set(geoPointColumns.map(column => column.property)))
    const geoPointRecords: Record<string, readonly unknown[]> = {}
    let remainingRecordBudget = GEO_POINT_HISTORY_RECORD_LIMIT
    let rawRecordCount = 0
    let historyTruncated = false
    for (const [index, propertyId] of geoPointPropertyIds.entries()) {
      // 按剩余属性均分可用记录数。固定页宽可多取尾页，只把实际保留的记录计入共享预算。
      const remainingProperties = geoPointPropertyIds.length - index
      const propertyLimit = Math.max(1, Math.floor(remainingRecordBudget / remainingProperties))
      const history = await collectBoundedIotDevicePropertyHistory(
        (pageIndex, pageSize) => iotDeviceDetailRealApi.queryPropertyData(deviceId, propertyId, {
          paging: true,
          pageIndex,
          pageSize,
          sorts: [{ name: 'timestamp', order: 'asc' }],
          terms: [{ terms: [{ column: 'timestamp', termType: 'btw', value: [range.start, range.end] }] }],
        }),
        propertyLimit,
      )
      geoPointRecords[propertyId] = history.records
      rawRecordCount += history.records.length
      remainingRecordBudget -= history.records.length
      historyTruncated ||= history.truncated
    }
    // 请求范围可能大部分为空，按实际观测跨度细化轨迹粒度。
    const effectiveInterval = analysisMode === 'ordered_path'
      ? refineIotDevicePropertyOrderedPathInterval(interval, geoPointRecords)
      : interval
    const geoPointRows = aggregateIotDeviceGeoPointHistory(
      geoPointRecords,
      geoPointColumns,
      effectiveInterval,
      range.start,
    )
    const resolutionAdjusted = effectiveInterval !== interval
    const warnings = [
      ...plan.warnings,
      ...(resolutionAdjusted
        ? [aggregateText('pathResolutionAdjusted', { requested: interval, resolved: effectiveInterval })]
        : []),
      ...(historyTruncated ? [aggregateText('truncated')] : []),
    ]
    const fields = createIotDevicePropertyAggregateFields(plan.columns, {
      longitude: propertyLabel => aggregateText('longitude', { property: propertyLabel }),
      latitude: propertyLabel => aggregateText('latitude', { property: propertyLabel }),
    })
    // 驱动可能附带额外列，只合并按查询声明投影的标量和坐标。
    const mergedRows = mergeIotDevicePropertyAggregateRows([aggregateRows, geoPointRows])
    const transport = createIotDevicePropertyAggregateTransport(mergedRows, fields)
    const {
      data,
      bucketCount,
      populatedBucketCount,
      measurementCount,
      missingBucketCount,
      samplingSemantics,
    } = transport
    const cardinality = createDomainAgentAggregateCardinality({
      bucketCount,
      populatedBucketCount,
      measurementCount,
    })
    const facts = {
      deviceId,
      propertyIds,
      queriedAt: Date.now(),
      analysisMode,
      aggregates: Array.from(new Set(plan.columns.map(column => column.agg))),
      interval: effectiveInterval,
      requestedInterval: resolutionAdjusted ? interval : undefined,
      resolutionAdjusted: resolutionAdjusted || undefined,
      rawRecordCount: rawRecordCount || undefined,
      bucketCount,
      populatedBucketCount,
      aggregateValueCount: measurementCount,
      missingBucketCount,
      samplingSemantics,
    }
    const result = createDomainAgentToolResult({
      domain: 'device',
      timeRange: withDevicePropertyAggregateTimeZone(range, timeZone),
      summary: { ...facts, description: aggregateText('bucketCoverage') },
      facts,
      claims: [],
      data,
      cardinality,
      truncated: historyTruncated,
      // 统计值个数不是上报条数。没有返回桶时，即使查询的是 COUNT，也没有观测到计数。
      supportsAbsenceClaim: false,
      warnings,
    })
    const observedRange = resolveIotDevicePropertyAggregateObservedRange(data)
    if (result.evidence) {
      if (observedRange) result.evidence.observedRange = withDevicePropertyAggregateTimeZone(observedRange, timeZone)
      if (historyTruncated) result.evidence.limitReason = 'records'
    }
    // 动态列由本次查询决定，绑定名称、路径和形状由工具声明统一维护。
    return { ...result, outputFields: fields }
  }),
}
