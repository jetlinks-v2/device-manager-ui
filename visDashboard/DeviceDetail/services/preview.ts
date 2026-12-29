import type { OverviewSummary, AlarmOverview, RealtimePropertyRow, SummaryRange } from '../shared'
import { summaryWindowOf } from './summary'

/** 设计态使用独立样例，不查真实设备或写入宿主数据。 */
export function previewSummary(range?: SummaryRange): OverviewSummary {
  const now = new Date()
  const window = summaryWindowOf(range)
  const start = window ? window.from : new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const intervalMs = window?.intervalMs ?? 3_600_000
  const count = window ? Math.round((window.to - window.from) / intervalMs) : now.getHours() + 1
  const buckets = Array.from({ length: count }, (_, i) => ({ time: start + i * intervalMs, value: 10 + i * 3 }))
  const series = (points: typeof buckets) => ({ total: points.reduce((sum, item) => sum + item.value, 0), peak: Math.max(...points.map(item => item.value)), buckets: points })
  const downstream = buckets.map(item => ({ ...item, value: Math.round(item.value * .15) }))
  const upstreamBuckets = buckets.map(item => ({ ...item, value: item.value * 2048 }))
  const downstreamBuckets = buckets.map(item => ({ ...item, value: item.value * 512 }))
  return { activeDuration: { total: 965400000, buckets: [] }, upstream: series(buckets), downstream: series(downstream),
    traffic: { ...series(buckets.map((item, index) => ({ ...item, value: upstreamBuckets[index].value + downstreamBuckets[index].value }))),
      upstreamBytes: series(upstreamBuckets).total, downstreamBytes: series(downstreamBuckets).total, upstreamBuckets, downstreamBuckets },
    ...(window ? { window } : {}) }
}
export function previewProperties(): RealtimePropertyRow[] {
  const sample = (id: string, name: string, rawValue: number, unit: string, groupId: string, groupName: string, focused = false): RealtimePropertyRow => ({
    id, identifier: id, name, value: String(rawValue), rawValue, hasValue: true, unit, dataType: 'double',
    valueType: { type: 'double', unit }, accessMode: 'read', writable: false, updatedAt: '--', groupId, groupName,
    description: '', tone: 'normal', focused,
  })
  return [
    sample('temperature', 'Temperature', 26, '℃', 'environment', 'Environment', true),
    sample('enclosureTemperature', 'Enclosure temperature', 31.2, '℃', 'environment', 'Environment', true),
    sample('humidity', 'Humidity', 46, '%', 'environment', 'Environment'),
    sample('voltage', 'Voltage', 220.4, 'V', 'power', 'Power', true),
    sample('current', 'Current', 1.8, 'A', 'power', 'Power'),
  ]
}
export function previewAlarms(): AlarmOverview {
  return { currentTotal: 1, current: [{ id: 'sample-current-alarm', title: 'Data collection delay', time: '12:34', duration: '2 min',
    level: 'Warning', levelValue: 3, trigger: 'Reporting interval exceeded', summary: 'Device reporting is delayed' }] }
}
