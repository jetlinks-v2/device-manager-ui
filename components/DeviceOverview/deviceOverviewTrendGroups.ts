import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'
import type { DeviceOverviewTrendPoint } from './useDeviceOverviewTrend'

export interface DeviceOverviewTrendSeries {
  property: RealtimePropertyRow
  points: DeviceOverviewTrendPoint[]
  colorIndex: number
}
export interface DeviceOverviewTrendGroup { shared: boolean; series: DeviceOverviewTrendSeries[] }

const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''

/** Display fallbacks such as valueType.name or row.unit cannot establish unit identity. */
export function declaredDeviceOverviewUnit(property: RealtimePropertyRow): string {
  const type = property.valueType
  const raw = type?.unit
  if (typeof raw === 'string' && text(raw)) return text(raw)
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const unit = raw as Record<string, unknown>
    const declared = text(unit.id) || text(unit.symbol) || text(unit.name) || text(unit.text) || text(unit.label)
    if (declared) return declared
  }
  return text(type?.unitName) || text(type?.unitText) || text(type?.unitLabel)
}

function comparable(series: DeviceOverviewTrendSeries[]) {
  const peaks = series.map(item => Math.max(
    typeof item.property.rawValue === 'number' && Number.isFinite(item.property.rawValue) ? Math.abs(item.property.rawValue) : 0,
    ...item.points.map(point => typeof point.value === 'number' && Number.isFinite(point.value) ? Math.abs(point.value) : 0),
  )).filter(value => value > 0)
  // A hundredfold difference makes the smaller series effectively flat on a common axis.
  return peaks.length < 2 || Math.max(...peaks) / Math.min(...peaks) <= 100
}

export function deviceOverviewTrendGroups(
  rows: RealtimePropertyRow[],
  points: Record<string, DeviceOverviewTrendPoint[]>,
  matches: (left: string, right: string) => boolean | undefined,
): DeviceOverviewTrendGroup[] {
  const buckets: DeviceOverviewTrendSeries[][] = []
  rows.forEach((property, colorIndex) => {
    const unit = declaredDeviceOverviewUnit(property)
    const existing = unit && buckets.find(items => {
      if (items.length >= 4) return false
      const previous = declaredDeviceOverviewUnit(items[0].property)
      return previous && matches(previous, unit) === true
    })
    const item = { property, points: points[property.identifier] ?? [], colorIndex }
    if (existing) existing.push(item)
    else buckets.push([item])
  })
  return buckets.flatMap(series => comparable(series)
    ? [{ shared: series.length > 1, series }]
    : series.map(item => ({ shared: false, series: [item] })))
}
