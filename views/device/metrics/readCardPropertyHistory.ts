import type { MetricContext, MetricValue } from '@rule-engine-manager-ui/metric'
import { getPropertyData } from '../../../api/propertyHistory'

/** Plot original device-property observations; never backfill from a metric evaluation. */
export const readCardPropertyHistory: NonNullable<MetricContext['readCardInputHistory']> = async (mapping, target, bounds) => {
  if (mapping.kind !== 'property' || (mapping.thingType && mapping.thingType !== 'device') || mapping.valuePath?.length) return { values: [] }
  const limit = 200
  const response = await getPropertyData(mapping.thingId || target, mapping.id, {
    pageIndex: 0, pageSize: limit, sorts: [{ name: 'timestamp', order: 'desc' }],
    terms: [{ column: 'timestamp', termType: 'btw', value: bounds }],
  })
  if (response.status >= 400 || !Array.isArray(response.result?.data)) throw new Error('Property history unavailable')
  const values = new Map<number, MetricValue>()
  for (const row of response.result.data) {
    const time = Number(row.timestamp)
    if (!Number.isFinite(time) || time < bounds[0] || time > bounds[1] || values.has(time)) continue
    const raw = (row.value && typeof row.value === 'object' ? row.value.value : row.value) ?? row.numberValue
    const number = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN
    values.set(time, { metricId: mapping.id, eventTime: time, timestamp: time, value: Number.isFinite(number) ? number : null })
  }
  return { values: [...values.values()], limited: response.result.data.length >= limit }
}
