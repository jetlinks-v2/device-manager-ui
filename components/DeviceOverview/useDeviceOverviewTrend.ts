import dayjs from 'dayjs'
import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'
import { extractRows, iotDeviceDetailRealApi } from '../../views/device/list/services/iotDeviceDetailReal.service'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'
import { recordOf, resultOf } from '../../visDashboard/DeviceDetail/services/summary'
import { deviceOverviewTrendSignature, isDeviceOverviewTrendProperty } from './deviceOverviewPropertySemantics'
import { deviceOverviewAggregation, type DeviceOverviewAggregationSelection } from './deviceOverviewAggregation'

export type DeviceOverviewTrendRange = '1h' | '24h' | '7d'
export interface DeviceOverviewTrendPoint { time: number | string; value: number | null }

interface TrendQueryRange { from: number; to: number; interval: '1m' | '1h' | '1d'; format: string }

export function isDeviceOverviewNumericProperty(property?: RealtimePropertyRow) {
  return isDeviceOverviewTrendProperty(property)
}

export function deviceOverviewTrendRange(range: DeviceOverviewTrendRange, now = Date.now()): TrendQueryRange {
  if (range === '1h') return { from: dayjs(now).subtract(1, 'hour').valueOf(), to: now, interval: '1m', format: 'yyyy-MM-dd HH:mm:ss' }
  if (range === '7d') return { from: dayjs(now).subtract(7, 'day').valueOf(), to: now, interval: '1d', format: 'yyyy-MM-dd' }
  return { from: dayjs(now).subtract(24, 'hour').valueOf(), to: now, interval: '1h', format: 'yyyy-MM-dd HH:mm:ss' }
}

// Aggregation already returns typed values; formatted device strings are never used as chart data.
export function deviceOverviewTrendPoints(rows: unknown[], property: string, range?: TrendQueryRange): DeviceOverviewTrendPoint[] {
  const points = rows
    .map((item) => {
      const row = recordOf(item)
      const time = row.time ?? row.timestamp ?? row.createTime
      if (typeof time !== 'number' && (typeof time !== 'string' || !time.trim())) return undefined
      const value = row[property]
      const timestamp = dayjs(time).valueOf()
      return !Number.isFinite(timestamp) || (range && (timestamp < range.from || timestamp > range.to)) ? undefined : {
        time,
        value: typeof value === 'number' && Number.isFinite(value) ? value : null,
      }
    })
    .filter((row): row is DeviceOverviewTrendPoint => Boolean(row))
    .sort((left, right) => dayjs(left.time).valueOf() - dayjs(right.time).valueOf())
  if (!range || points.length < 2) return points
  const interval = range.interval === '1m' ? 60_000 : range.interval === '1h' ? 3_600_000 : 86_400_000
  const maxGaps = range.interval === '1m' ? 60 : range.interval === '1h' ? 24 : 7
  const expanded: DeviceOverviewTrendPoint[] = [points[0]]
  for (const point of points.slice(1)) {
    const previous = dayjs(expanded.at(-1)?.time).valueOf()
    const current = dayjs(point.time).valueOf()
    let inserted = 0
    for (let time = previous + interval; time < current && inserted < maxGaps; time += interval, inserted += 1) expanded.push({ time, value: null })
    expanded.push(point)
  }
  return expanded
}

export function useDeviceOverviewTrend(
  deviceId: ComputedRef<string>,
  properties: ComputedRef<RealtimePropertyRow[]>,
  range: Ref<DeviceOverviewTrendRange>,
  scope: ComputedRef<string>,
  preview: ComputedRef<boolean>,
  aggregations?: Readonly<Ref<DeviceOverviewAggregationSelection>>,
) {
  const points = ref<Record<string, DeviceOverviewTrendPoint[]>>({})
  const queryRange = ref<TrendQueryRange>(deviceOverviewTrendRange(range.value))
  const loading = ref(false)
  const error = ref(false)
  const pendingProperties = ref<string[]>([]), failedProperties = ref<string[]>([])
  const cache = new Map<string, { signature: string; points: DeviceOverviewTrendPoint[] }>()
  let context = ''
  let requestTicket = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function scheduleLoad() {
    const ticket = ++requestTicket
    if (timer) clearTimeout(timer)
    loading.value = false; error.value = false; pendingProperties.value = []; failedProperties.value = []
    const key = JSON.stringify([deviceId.value, range.value, scope.value, preview.value])
    if (key !== context) { context = key; cache.clear(); queryRange.value = deviceOverviewTrendRange(range.value) }
    const numeric = properties.value.filter(row => isDeviceOverviewNumericProperty(row) && deviceOverviewAggregation(row, aggregations?.value))
    const signatures = new Map(numeric.map(row => [row.identifier, JSON.stringify([deviceOverviewTrendSignature(row), deviceOverviewAggregation(row, aggregations?.value)])]))
    points.value = Object.fromEntries(numeric.flatMap(row => cache.get(row.identifier)?.signature === signatures.get(row.identifier)
      ? [[row.identifier, cache.get(row.identifier)!.points]] : []))
    if (preview.value) {
      const factors = [0.92, 0.98, 0.95, 1.02, 0.99, 1]
      // Preview points are isolated fixtures; live readings never enter this branch.
      points.value = Object.fromEntries(numeric.map(property => [property.identifier,
        typeof property.rawValue === 'number' && Number.isFinite(property.rawValue)
          ? factors.map((factor, index) => ({ time: queryRange.value.from + (queryRange.value.to - queryRange.value.from) * index / (factors.length - 1), value: Number(property.rawValue) * factor }))
          : []]))
      return
    }
    if (!deviceId.value || !numeric.length) return
    const missing = numeric.filter(row => !Object.hasOwn(points.value, row.identifier))
    if (!missing.length) return
    loading.value = true
    pendingProperties.value = missing.map(row => row.identifier)
    timer = setTimeout(() => { timer = undefined; void load(missing, signatures, ticket) }, 120)
  }

  async function load(numeric: RealtimePropertyRow[], signatures: Map<string, string>, currentTicket: number) {
    try {
      const response = await iotDeviceDetailRealApi.queryPropertyAggregation(deviceId.value, {
        columns: numeric.map(property => ({ property: property.identifier, alias: property.identifier, agg: deviceOverviewAggregation(property, aggregations?.value) })),
        query: { ...queryRange.value },
      })
      if (currentTicket !== requestTicket) return
      const rows = extractRows(resultOf(response))
      const next = Object.fromEntries(numeric.map(property => [property.identifier, deviceOverviewTrendPoints(rows, property.identifier, queryRange.value)]))
      numeric.forEach(property => cache.set(property.identifier, { signature: signatures.get(property.identifier)!, points: next[property.identifier] }))
      points.value = { ...points.value, ...next }
    } catch {
      if (currentTicket !== requestTicket) return
      error.value = true
      failedProperties.value = numeric.map(property => property.identifier)
    } finally {
      if (currentTicket === requestTicket) { loading.value = false; pendingProperties.value = [] }
    }
  }

  watch([deviceId, () => JSON.stringify(properties.value.map(row => [deviceOverviewTrendSignature(row), deviceOverviewAggregation(row, aggregations?.value)])), range, scope, preview], scheduleLoad, { immediate: true })
  onScopeDispose(() => { if (timer) clearTimeout(timer); ++requestTicket })

  return { points, queryRange, loading, error, pendingProperties, failedProperties, retry: scheduleLoad }
}
