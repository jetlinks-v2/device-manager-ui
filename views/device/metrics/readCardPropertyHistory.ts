import type { MetricContext, MetricValue } from '@rule-engine-manager-ui/metric'
import { getPropertyData } from '../../../api/propertyHistory'

/** Plot original device-property observations; never backfill from a metric evaluation. */
export const readCardPropertyHistory: NonNullable<MetricContext['readCardInputHistory']> = async (mapping, target, bounds) => {
  if (mapping.kind !== 'property' || (mapping.thingType && mapping.thingType !== 'device') || mapping.valuePath?.length) return { values: [] }
  const limit = 200
  const response = await getPropertyData(mapping.thingId || target, mapping.id, {
    paging: true, pageIndex: 0, pageSize: limit, sorts: [{ name: 'timestamp', order: 'desc' }],
    terms: [{ column: 'timestamp', termType: 'btw', value: bounds }],
  })
  if (response.status >= 400 || !Array.isArray(response.result?.data)) throw new Error('Property history unavailable')
  const values = new Map<number, MetricValue>()
  for (const row of response.result.data) {
    const time = Number(row.timestamp)
    if (!Number.isFinite(time) || time < bounds[0] || time > bounds[1] || values.has(time)) continue
    // Property history can return a value column or a column named after the property ID.
    const reading = [row.value, row.numberValue, Object.hasOwn(row, mapping.id) ? row[mapping.id] : undefined]
      .map(candidate => {
        const raw = candidate && typeof candidate === 'object' ? candidate.value : candidate
        return typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN
      }).find(Number.isFinite)
    values.set(time, { metricId: mapping.id, eventTime: time, timestamp: time, value: reading ?? null })
  }
  return { values: [...values.values()], limited: response.result.data.length >= limit }
}
