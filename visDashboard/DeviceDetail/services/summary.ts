import dayjs from 'dayjs'
import { iotDeviceDetailRealApi, formatApiTime } from '../../../views/device/list/services/iotDeviceDetailReal.service'
import type { OverviewSummary, SummaryPoint, SummaryRange, SummarySeries, SummaryWindow } from '../shared'

export const recordOf = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
export const finiteOf = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value !== 'string' || !value.trim()) return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}
export const numberOf = (value: unknown) => finiteOf(value) ?? 0
export const textOf = (value: unknown) => value === undefined || value === null || value === '' ? '--' : String(value)

/** 业务失败必须进入错误态，不能被当作零值或无告警。 */
export function resultOf(response: unknown): unknown {
  const value = recordOf(response)
  if (value.success === false || Number(value.status) >= 400) throw new Error('Device detail query failed')
  return 'result' in value ? value.result : response
}

const rangeDefinitions: Record<SummaryRange, { interval: string; intervalMs: number; limit: number; unit: 'minute' | 'hour' | 'day' }> = {
  '1h': { interval: '1m', intervalMs: 60_000, limit: 60, unit: 'minute' },
  '24h': { interval: '1h', intervalMs: 3_600_000, limit: 24, unit: 'hour' },
  '7d': { interval: '1d', intervalMs: 86_400_000, limit: 7, unit: 'day' },
}

/** Rolling communication views use an explicit range; the legacy dashboard remains a natural-day view. */
export function summaryWindowOf(range: SummaryRange | undefined, now = dayjs()): SummaryWindow | undefined {
  if (!range) return undefined
  const definition = rangeDefinitions[range]
  // DeviceSummaryService indexes overview buckets from the requested `from`. Its persisted
  // snapshots live on natural minute/hour/day boundaries, so an arbitrary rolling timestamp
  // cannot match them and is returned as a server-filled zero bucket. Start on that grid and
  // let `limit` include the current (partial) bucket; `to` stays at the observation time.
  const end = now.startOf(definition.unit)
  return { range, from: end.subtract(definition.limit - 1, definition.unit).valueOf(), to: now.valueOf(), intervalMs: definition.intervalMs }
}

export function buildSummaryParams(deviceId: string, now = dayjs(), range?: SummaryRange) {
  const window = summaryWindowOf(range, now)
  const from = window ? dayjs(window.from) : now.startOf('day')
  const to = window ? dayjs(window.to) : from.add(1, 'day').subtract(1, 'millisecond')
  const definition = range ? rangeDefinitions[range] : rangeDefinitions['24h']
  return {
    columns: ['onlineDuration', 'upstreamMessages', 'downstreamMessages', 'upstreamBytes', 'downstreamBytes']
      .map(column => ({ column, alias: column, aggregation: 'SUM' })),
    groupByTime: { column: 'timestamp', alias: 'time', interval: range ? definition.interval : '1h', format: 'yyyy-MM-dd HH:mm:ss',
      from: `${formatApiTime(from.valueOf(), '')}.000`, to: `${formatApiTime(to.valueOf(), '')}.000` },
    limit: range ? definition.limit : 24, filter: { terms: [{ column: 'deviceId', termType: 'eq', value: deviceId }] },
  }
}

function bucketsOf(value: unknown): SummaryPoint[] {
  return Array.isArray(value) ? value.flatMap(item => {
    const row = recordOf(item), time = row.time
    const measured = finiteOf(typeof item === 'number' ? item : row.value)
    return measured === undefined ? [] : [{ value: measured,
      time: finiteOf(time) }]
  }) : []
}
function fieldBucketsOf(value: unknown, field: string): SummaryPoint[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const row = recordOf(item)
    const measured = Object.prototype.hasOwnProperty.call(row, field) ? finiteOf(row[field]) : undefined
    const time = finiteOf(row.time)
    return measured === undefined || time === undefined ? [] : [{ time, value: measured }]
  }).sort((left, right) => (left.time ?? 0) - (right.time ?? 0))
}
function seriesOf(value: unknown, fallback: SummaryPoint[] = []): SummarySeries {
  const row = recordOf(value)
  const total = finiteOf(row.total), peak = finiteOf(row.peak)
  return { ...(total === undefined ? {} : { total }), ...(peak === undefined ? {} : { peak }),
    buckets: Array.isArray(row.buckets) && row.buckets.length ? bucketsOf(row.buckets) : fallback }
}
function trafficBucketsOf(value: Record<string, unknown>[]): SummaryPoint[] {
  return value.flatMap((row) => {
    const upstream = finiteOf(row.upstreamBytes), downstream = finiteOf(row.downstreamBytes), time = finiteOf(row.time)
    return upstream === undefined || downstream === undefined || time === undefined ? [] : [{ time, value: upstream + downstream }]
  }).sort((left, right) => (left.time ?? 0) - (right.time ?? 0))
}

/** 兼容既有聚合及分离趋势字段，HTTP/业务错误与合法零值分别处理。 */
export function normalizeSummary(response: unknown): OverviewSummary {
  const row = recordOf(resultOf(response))
  if (!['activeDuration', 'upstream', 'downstream', 'traffic', 'messageTrend', 'trafficTrend'].some(key => key in row)) {
    throw new Error('Invalid device overview response')
  }
  const trend = Array.isArray(row.messageTrend) ? row.messageTrend.map(recordOf) : []
  const traffic = recordOf(row.traffic)
  const trafficTrend = Array.isArray(row.trafficTrend) ? row.trafficTrend.map(recordOf) : []
  const upstreamBuckets = fieldBucketsOf(trafficTrend, 'upstreamBytes')
  const downstreamBuckets = fieldBucketsOf(trafficTrend, 'downstreamBytes')
  const upstreamBytes = finiteOf(traffic.upstreamBytes)
  const downstreamBytes = finiteOf(traffic.downstreamBytes)
  return {
    activeDuration: seriesOf(row.activeDuration),
    upstream: seriesOf(row.upstream, fieldBucketsOf(trend, 'upstream')),
    downstream: seriesOf(row.downstream, fieldBucketsOf(trend, 'downstream')),
    traffic: { ...seriesOf(traffic, trafficBucketsOf(trafficTrend)),
      ...(upstreamBytes === undefined ? {} : { upstreamBytes }),
      ...(downstreamBytes === undefined ? {} : { downstreamBytes }),
      ...(upstreamBuckets.length ? { upstreamBuckets } : {}),
      ...(downstreamBuckets.length ? { downstreamBuckets } : {}) },
  }
}
export const loadSummary = async (deviceId: string, range?: SummaryRange) => {
  const now = dayjs(), window = summaryWindowOf(range, now)
  const summary = normalizeSummary(await iotDeviceDetailRealApi.queryOverviewSummary(buildSummaryParams(deviceId, now, range)))
  return window ? { ...summary, window } : summary
}
