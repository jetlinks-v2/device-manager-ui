import i18n from '@jetlinks-web-core/locales'
import {
  createDomainAgentAggregateCardinality,
  createDomainAgentClaim,
  createDomainAgentErrorResult,
  createDomainAgentRecordSetCardinality,
  createDomainAgentToolResult,
  DomainAgentInputError,
  resolveDomainAgentTimeRange,
  type DomainAgentToolResult,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import {
  getDeviceStateCounts_api,
  queryAllDeviceMetricTrend_api,
  type DeviceGroupTrendPoint,
} from '@device-manager-ui/api/deviceGroup'
import { sumDeviceTrendPoints } from '@device-manager-ui/api/deviceTrend'
import type { DeviceQueryTerm } from '@device-manager-ui/api/device'
import { deviceStateCount, deviceStateScopeNote, deviceStateSummary, formatDeviceInstant } from '../deviceStateFields'
import { buildDeviceAnalysisScope } from './deviceAnalysisScope'

const run = async <T>(
  data: T,
  action: () => Promise<DomainAgentToolResult<T>>,
): Promise<DomainAgentToolResult<T>> => {
  try {
    return await action()
  } catch (error) {
    if (error instanceof DomainAgentInputError) throw error
    return createDomainAgentErrorResult('device', data, error)
  }
}

const trendSummary = (points: DeviceGroupTrendPoint[]) => {
  const first = points[0]
  const last = points.at(-1)
  const peak = points.reduce<DeviceGroupTrendPoint | undefined>((result, point) => (
    !result || point.value > result.value ? point : result
  ), undefined)
  return {
    bucketCount: points.length,
    first: first?.value,
    last: last?.value,
    change: first && last ? last.value - first.value : undefined,
    peak: peak ? { label: peak.label, value: peak.value, timestamp: peak.timestamp } : undefined,
  }
}

const trendInputs = (args: Record<string, unknown>) => resolveDomainAgentTimeRange(args)

/** The health preview and the state summary both use a single authorized state aggregation. */
export const queryDeviceStateMetrics = async (terms: DeviceQueryTerm[]) => {
  const summary = await getDeviceStateCounts_api({ terms })
  const total = deviceStateCount(summary.total ?? summary.deviceCount)
  const online = deviceStateCount(summary.online)
  const offline = deviceStateCount(summary.offline)
  // Older hosts may omit notActive. A separate count would be a different observation.
  const disabled = summary.notActive == null ? undefined : deviceStateCount(summary.notActive)
  return {
    ...deviceStateSummary(total, online, offline, disabled),
    onlineRate: Number(summary.onlineRate ?? (total ? (online / total) * 100 : 0)),
  }
}

export const deviceMetricsService = {
  stateSummary: (args: Record<string, unknown>, locale?: string, timeZone?: string) => run<Record<string, unknown>>({}, async () => {
    const { terms, filters } = await buildDeviceAnalysisScope(args)
    const queriedAt = formatDeviceInstant(Date.now(), timeZone)
    const data = await queryDeviceStateMetrics(terms)
    return createDomainAgentToolResult({
      domain: 'device',
      filters,
      summary: { ...data, deviceScope: 'all', filters, queriedAt, description: deviceStateScopeNote(locale) },
      facts: data,
      claims: [
        createDomainAgentClaim(
          'deviceTotal',
          i18n.global.t('components.AiChat.domainAgent.claims.deviceTotal', {}, { locale }),
          data.total,
          'integer',
          { binding: 'device-state-summary', measure: 'devices', statistic: 'count', unit: 'count' },
        ),
        createDomainAgentClaim(
          'onlineDevices',
          i18n.global.t('components.AiChat.domainAgent.claims.onlineDevices', {}, { locale }),
          data.online,
          'integer',
          { binding: 'device-state-summary', measure: 'online_devices', statistic: 'count', unit: 'count' },
        ),
        createDomainAgentClaim(
          'offlineDevices',
          i18n.global.t('components.AiChat.domainAgent.claims.offlineDevices', {}, { locale }),
          data.offline,
          'integer',
          { binding: 'device-state-summary', measure: 'offline_devices', statistic: 'count', unit: 'count' },
        ),
        createDomainAgentClaim(
          'onlineRate',
          i18n.global.t('components.AiChat.domainAgent.claims.onlineRate', {}, { locale }),
          data.onlineRate,
          'percent',
          { binding: 'device-state-summary', measure: 'online_rate', statistic: 'current', unit: 'percent' },
        ),
      ],
      data,
      total: data.total,
      cardinality: createDomainAgentRecordSetCardinality({ returnedCount: data.total }),
    })
  }),

  onlineRateTrend: (args: Record<string, unknown>) => run<Record<string, unknown>>({}, async () => {
    const timeRange = trendInputs(args)
    const metric = await queryAllDeviceMetricTrend_api('onlineRate', timeRange)
    const summary = trendSummary(metric.points)
    return createDomainAgentToolResult({
      domain: 'device',
      status: metric.points.length ? undefined : 'empty',
      timeRange,
      summary: { metric: 'onlineRate', ...summary },
      facts: { metric: 'onlineRate', ...summary },
      data: { metric: 'onlineRate', points: metric.points },
      cardinality: createDomainAgentAggregateCardinality({
        bucketCount: metric.bucketCount,
        populatedBucketCount: metric.populatedBucketCount,
        measurementCount: metric.points.length,
      }),
      requestSatisfied: true,
      exhaustive: true,
    })
  }),

  messageTrend: (args: Record<string, unknown>, locale?: string) => run<Record<string, unknown>>({}, async () => {
    const timeRange = trendInputs(args)
    const metric = await queryAllDeviceMetricTrend_api('uplink', timeRange)
    const totalMessages = sumDeviceTrendPoints(metric.points)
    const summary = trendSummary(metric.points)
    const totals = totalMessages === undefined ? {} : { totalMessages }
    return createDomainAgentToolResult({
      domain: 'device',
      status: metric.points.length ? undefined : 'empty',
      timeRange,
      summary: { metric: 'uplinkMessages', ...totals, ...summary },
      facts: { metric: 'uplinkMessages', ...totals, ...summary },
      claims: totalMessages === undefined ? [] : [
        createDomainAgentClaim(
          'messageTotal',
          i18n.global.t('components.AiChat.domainAgent.claims.messageTotal', {}, { locale }),
          totalMessages,
          'integer',
          { binding: 'device-message-series', measure: 'uplink_messages', statistic: 'sum', unit: 'count' },
        ),
      ],
      data: { metric: 'uplinkMessages', ...totals, points: metric.points },
      cardinality: createDomainAgentAggregateCardinality({
        bucketCount: metric.bucketCount,
        populatedBucketCount: metric.populatedBucketCount,
        measurementCount: metric.points.length,
      }),
      requestSatisfied: true,
      exhaustive: true,
    })
  }),
}
