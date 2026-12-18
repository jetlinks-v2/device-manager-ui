import dayjs from 'dayjs'
import type { MetadataItem, MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
export interface HistoryProperty extends MetadataItem { valueType?: MetadataValueType }
export interface PropertyHistoryProps { data: HistoryProperty; time: number[] }
export interface PropertyHistoryRecord { id?: string; value?: unknown; formatValue?: unknown; timestamp?: number; propertyName?: string; [key: string]: unknown }
export interface PropertyHistoryPage { pageIndex: number; pageSize: number; total: number; data: PropertyHistoryRecord[] }
export interface ChartPoint { year?: string | number; value: unknown; type: string }
export const numericProperty = (type?: string) => ['int', 'float', 'double', 'long'].includes(type || '')
export function historyPeriods(time: number[], numeric: boolean) {
  const minutes = dayjs(time[1]).diff(dayjs(time[0]), 'minute')
  return minutes < 60 ? (numeric ? ['*', '1m'] : ['1m']) : minutes < 1440 ? (numeric ? ['*', '1m', '1h'] : ['1m', '1h']) : minutes < 43200 ? ['1h', '1d'] : ['1d', '1w']
}
/** 补齐时间边界后总是返回新序列，即使服务端已同时返回两个端点。 */
export function historyChartPoints(rows: PropertyHistoryRecord[], property: HistoryProperty, time: number[], cycle: string, aggregate: boolean): ChartPoint[] {
  if (!rows.length) return []
  const values = rows.map(row => ({ year: (aggregate ? row.time : row.timestamp) as string | number | undefined, value: aggregate ? Number(row[property.id || '']) : row.value, type: property.name || '' }))
  if (aggregate) values.reverse()
  const boundary = (value: number | undefined) => aggregate ? dayjs(value).format(cycle === '1d' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss') : value
  if (values[0]?.year !== boundary(time[0])) values.unshift({ year: time[0], value: undefined, type: property.name || '' })
  if (values.at(-1)?.year !== boundary(time[1])) values.push({ year: time[1], value: undefined, type: property.name || '' })
  return values
}
export function propertyHistoryPage(value: unknown, pageIndex = 0, pageSize = 12): PropertyHistoryPage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { pageIndex, pageSize, total: 0, data: [] }
  const page = value as Partial<PropertyHistoryPage>
  return { pageIndex: page.pageIndex ?? pageIndex, pageSize: page.pageSize ?? pageSize, total: page.total ?? 0, data: Array.isArray(page.data) ? page.data : [] }
}
