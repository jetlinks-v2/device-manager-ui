import dayjs from 'dayjs'
export interface PropertyMetric { id?: string; name?: string; range?: boolean; value: unknown[]; [key: string]: unknown }
export function propertyMetricDrafts(source: unknown, type?: string): PropertyMetric[] {
  if (!Array.isArray(source)) return []
  return source.map((item: Record<string, unknown>) => {
    const value = Array.isArray(item.value) ? [...item.value] : item.value === null || item.value === undefined ? [] : typeof item.value === 'string' ? item.value.split(',') : [item.value]
    return { ...item, value: value.map(entry => type === 'date' ? dayjs(entry as string | number) : type === 'boolean' ? String(entry) : entry) }
  })
}
export const serializePropertyMetrics = (rows: PropertyMetric[], type?: string) => rows.map(row => ({ ...row, value: row.value.map(value => type === 'date' ? dayjs(value as string | number).format('YYYY-MM-DD HH:mm:ss') : value).join(',') }))
