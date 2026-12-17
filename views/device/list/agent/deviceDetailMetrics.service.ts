import {
  createDomainAgentAggregateCardinality,
  createDomainAgentToolResult,
  normalizeDomainAgentMeasurement,
  resolveDomainAgentEnum,
  resolveDomainAgentTimeRange,
} from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import type { IotDevice } from '../types'
import { iotDeviceDetailRealApi } from '../services/iotDeviceDetailReal.service'
import {
  asRecord,
  inputError,
  runDetailTool,
  unwrapResult,
  type DeviceDetailAgentArgs,
} from './deviceDetailAgent.shared'

const METRIC_INTERVALS = ['1h', '1d', '1w'] as const
const INTERVAL_MILLIS = {
  '1h': 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '1w': 7 * 24 * 60 * 60 * 1000,
} as const
const MAX_BUCKETS = 100
const MS_PER_HOUR = 60 * 60 * 1000
const BYTES_PER_MB = 1024 * 1024
const METRIC_SCALE_DECIMALS = 6
/** `formatAggregationTime` always writes `.000`, so query `from` can be up to 999ms before `range.start`. */
const QUERY_FROM_MS_TRUNCATION = 999

type MetricInterval = typeof METRIC_INTERVALS[number]
type MetricColumn = {
  column: string
  alias: string
  aggregation: 'SUM'
}
type MetricPoint = { time: number } & Record<string, number | null>

const numberValue = (value: unknown) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const formatAggregationTime = (timestamp: number) => {
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${String(date.getMilliseconds()).padStart(3, '0')}`
}

export const scaleDeviceMetricValue = (value: number, divisor: number) => {
  if (!Number.isFinite(value) || !Number.isFinite(divisor) || divisor === 0) return 0
  return Number((value / divisor).toFixed(METRIC_SCALE_DECIMALS))
}

export const toDeviceMetricHours = (milliseconds: number) => scaleDeviceMetricValue(milliseconds, MS_PER_HOUR)
export const toDeviceMetricMegabytes = (bytes: number) => scaleDeviceMetricValue(bytes, BYTES_PER_MB)

const scaleMeasurement = (value: number | null | undefined, divisor: number) => (
  value === null || value === undefined ? null : scaleDeviceMetricValue(value, divisor)
)

/** Matches Java `TrendPeriod.bucketStart`: local hour for `1h`, local midnight for `1d`/`1w`. */
export const alignDeviceMetricBucketStart = (timestamp: number, interval: MetricInterval) => {
  const date = new Date(timestamp)
  date.setMinutes(0, 0, 0)
  if (interval !== '1h') {
    date.setHours(0)
  }
  return date.getTime()
}

const countInclusiveDeviceMetricBuckets = (
  range: { start: number; end: number },
  interval: MetricInterval,
) => {
  const alignedStart = alignDeviceMetricBucketStart(range.start, interval)
  const alignedEnd = alignDeviceMetricBucketStart(range.end, interval)
  return Math.floor((alignedEnd - alignedStart) / INTERVAL_MILLIS[interval]) + 1
}

export const resolveDeviceMetricQueryLimit = (
  range: { start: number; end: number },
  interval: MetricInterval,
) => Math.min(MAX_BUCKETS, Math.max(1, countInclusiveDeviceMetricBuckets(range, interval)))

const resolveDeviceMetricClipRange = (
  range: { start: number; end: number },
  interval: MetricInterval,
) => ({
  start: alignDeviceMetricBucketStart(range.start, interval),
  end: range.end,
})

const isDeviceMetricPointInRange = (time: number, range: { start: number; end: number }) => (
  time <= range.end && time >= range.start - QUERY_FROM_MS_TRUNCATION
)

const resolveDefaultDeviceMetricInterval = (range: { start: number; end: number }): MetricInterval => {
  if (countInclusiveDeviceMetricBuckets(range, '1h') <= MAX_BUCKETS) return '1h'
  if (countInclusiveDeviceMetricBuckets(range, '1d') <= MAX_BUCKETS) return '1d'
  return '1w'
}

const resolveInterval = (
  args: DeviceDetailAgentArgs,
  range: { start: number; end: number },
): MetricInterval => {
  const interval = resolveDomainAgentEnum(args.interval, METRIC_INTERVALS, {
    name: 'interval',
    defaultValue: resolveDefaultDeviceMetricInterval(range),
  })
  if (countInclusiveDeviceMetricBuckets(range, interval) > MAX_BUCKETS) {
    throw inputError('DEVICE_METRIC_BUCKET_LIMIT', 'metricBucketLimit', { max: MAX_BUCKETS })
  }
  return interval
}

const scalePointFields = (points: MetricPoint[], fields: string[], divisor: number): MetricPoint[] => (
  points.map((point) => {
    const scaled: MetricPoint = { time: point.time }
    for (const field of fields) {
      scaled[field] = scaleMeasurement(point[field], divisor)
    }
    return scaled
  })
)

const remapTrafficPoints = (points: MetricPoint[]): MetricPoint[] => (
  points.map(point => ({
    time: point.time,
    upstream: scaleMeasurement(point.upstreamBytes, BYTES_PER_MB),
    downstream: scaleMeasurement(point.downstreamBytes, BYTES_PER_MB),
  }))
)

/** Projects bounded buckets while keeping missing values distinct from real zero measurements. */
export const summarizeDeviceMetricPoints = (
  value: unknown,
  fields: string[],
  range?: { start: number; end: number },
) => {
  const rows = Array.isArray(value) ? value : []
  let populatedBucketCount = 0
  let measurementCount = 0
  const points: MetricPoint[] = rows
    .filter((item) => {
      if (!range) return true
      return isDeviceMetricPointInRange(numberValue(asRecord(item).time), range)
    })
    .slice(0, MAX_BUCKETS)
    .map((item) => {
      const row = asRecord(item)
      const measurements: Record<string, number | null> = {}
      let bucketMeasurementCount = 0
      for (const field of fields) {
        const measurement = normalizeDomainAgentMeasurement(row[field])
        measurements[field] = measurement ?? null
        if (measurement !== undefined) bucketMeasurementCount += 1
      }
      if (bucketMeasurementCount > 0) populatedBucketCount += 1
      measurementCount += bucketMeasurementCount
      return {
        time: numberValue(row.time),
        ...measurements,
      }
    })
  return {
    points,
    cardinality: createDomainAgentAggregateCardinality({
      bucketCount: points.length,
      populatedBucketCount,
      measurementCount,
    }),
  }
}

/** Maps the device overview aggregation into hour, message-count, and megabyte contracts. */
export const createDeviceDetailMetricsService = (device: IotDevice) => {
  const queryOverview = async (
    args: DeviceDetailAgentArgs,
    columns: MetricColumn[],
    completedSamples = false,
  ) => {
    const range = resolveDomainAgentTimeRange(args)
    const interval = resolveInterval(args, range)
    const clipRange = resolveDeviceMetricClipRange(range, interval)
    const response = await iotDeviceDetailRealApi.queryOverviewSummary({
      columns,
      groupByTime: {
        column: 'timestamp',
        alias: 'time',
        interval,
        format: 'yyyy-MM-dd HH:mm:ss',
        from: formatAggregationTime(clipRange.start),
        to: formatAggregationTime(range.end),
      },
      limit: resolveDeviceMetricQueryLimit(range, interval),
      // The overview service keys its buckets from the aligned origin. Restrict the
      // underlying measurements separately so the first bucket cannot widen the query.
      filter: {
        terms: [
          { column: 'deviceId', termType: 'eq', value: device.id },
          { column: 'timestamp', termType: 'btw', value: [range.start, range.end] },
        ],
      },
    }, completedSamples)
    return { range, interval, clipRange, overview: asRecord(unwrapResult(response)) }
  }

  const activityAggregate = (args: DeviceDetailAgentArgs) => runDetailTool<Record<string, unknown>>({}, async () => {
    const { range, interval, clipRange, overview } = await queryOverview(args, [
      { column: 'onlineDuration', alias: 'onlineDuration', aggregation: 'SUM' },
    ])
    const active = asRecord(overview.activeDuration)
    const { points: rawPoints, cardinality } = summarizeDeviceMetricPoints(active.buckets, ['value'], clipRange)
    const rangeActiveDurationRaw = rawPoints.reduce((total, point) => total + numberValue(point.value), 0)
    const points = scalePointFields(rawPoints, ['value'], MS_PER_HOUR)
    const data = {
      lifetimeActiveDuration: toDeviceMetricHours(numberValue(active.total)),
      rangeActiveDuration: toDeviceMetricHours(rangeActiveDurationRaw),
      peakActiveDuration: toDeviceMetricHours(numberValue(active.peak)),
      interval,
      points,
    }
    return createDomainAgentToolResult({
      domain: 'device',
      subject: { type: 'device', id: device.id },
      timeRange: range,
      summary: { deviceId: device.id, ...data, points: undefined },
      data,
      cardinality,
      requestSatisfied: true,
      exhaustive: true,
    })
  })

  const messageAggregate = (args: DeviceDetailAgentArgs) => runDetailTool<Record<string, unknown>>({}, async () => {
    const { range, interval, clipRange, overview } = await queryOverview(args, [
      { column: 'upstreamMessages', alias: 'upstreamMessages', aggregation: 'SUM' },
      { column: 'downstreamMessages', alias: 'downstreamMessages', aggregation: 'SUM' },
    ], true)
    const upstream = asRecord(overview.upstream)
    const downstream = asRecord(overview.downstream)
    const { points, cardinality } = summarizeDeviceMetricPoints(
      overview.messageTrend,
      ['upstream', 'downstream'],
      clipRange,
    )
    if (!cardinality.measurementCount) {
      // A disabled legacy overview returns an empty placeholder with zero totals.
      return createDomainAgentToolResult({
        domain: 'device', subject: { type: 'device', id: device.id },
        timeRange: range, status: 'unavailable', data: {}, summary: {},
      })
    }
    const upstreamTotal = normalizeDomainAgentMeasurement(upstream.total)
    const downstreamTotal = normalizeDomainAgentMeasurement(downstream.total)
    const data = {
      upstreamTotal,
      downstreamTotal,
      total: upstreamTotal === undefined || downstreamTotal === undefined ? undefined : upstreamTotal + downstreamTotal,
      upstreamPeak: normalizeDomainAgentMeasurement(upstream.peak),
      downstreamPeak: normalizeDomainAgentMeasurement(downstream.peak),
      sampledThrough: overview.sampledThrough,
      sampleIntervalMillis: overview.sampleIntervalMillis,
      interval,
      points,
    }
    return createDomainAgentToolResult({
      domain: 'device',
      subject: { type: 'device', id: device.id },
      timeRange: range,
      summary: { deviceId: device.id, ...data, points: undefined },
      data,
      cardinality,
      requestSatisfied: true,
      exhaustive: true,
    })
  })

  const trafficAggregate = (args: DeviceDetailAgentArgs) => runDetailTool<Record<string, unknown>>({}, async () => {
    const { range, interval, clipRange, overview } = await queryOverview(args, [
      { column: 'upstreamBytes', alias: 'upstreamBytes', aggregation: 'SUM' },
      { column: 'downstreamBytes', alias: 'downstreamBytes', aggregation: 'SUM' },
    ])
    const traffic = asRecord(overview.traffic)
    const { points: rawPoints, cardinality } = summarizeDeviceMetricPoints(
      overview.trafficTrend,
      ['upstreamBytes', 'downstreamBytes'],
      clipRange,
    )
    const points = remapTrafficPoints(rawPoints)
    const data = {
      upstreamTotal: toDeviceMetricMegabytes(numberValue(traffic.upstreamBytes)),
      downstreamTotal: toDeviceMetricMegabytes(numberValue(traffic.downstreamBytes)),
      total: toDeviceMetricMegabytes(numberValue(traffic.total)),
      peak: toDeviceMetricMegabytes(numberValue(traffic.peak)),
      interval,
      points,
    }
    return createDomainAgentToolResult({
      domain: 'device',
      subject: { type: 'device', id: device.id },
      timeRange: range,
      summary: { deviceId: device.id, ...data, points: undefined },
      data,
      cardinality,
      requestSatisfied: true,
      exhaustive: true,
    })
  })

  return { activityAggregate, messageAggregate, trafficAggregate }
}
