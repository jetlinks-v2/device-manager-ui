import dayjs from 'dayjs'
import { queryDefaultAlarmLevels } from '../../../views/device/alarm/api'
import { iotDeviceDetailRealApi, formatApiTime } from '../../../views/device/list/services/iotDeviceDetailReal.service'
import { recordOf, resultOf, textOf } from './summary'
import type { AlarmOverview, RecentAlarmRecord } from '../shared'

export function buildAlarmQuery(deviceId: string, limit: number) {
  return { pageIndex: 0, pageSize: limit, sorts: [{ name: 'alarmTime', order: 'desc' }],
    terms: [{ terms: [{ column: 'sourceId', value: deviceId, termType: 'eq' },
      { column: 'targetType', value: 'device', termType: 'eq' }], type: 'and' }] }
}

export function buildCurrentAlarmQuery(deviceId: string, limit: number) {
  const query = buildAlarmQuery(deviceId, limit)
  query.terms[0].terms.push({ column: 'state', value: 'warning', termType: 'eq' })
  return query
}

function durationOf(row: Record<string, unknown>) {
  const start = dayjs(row.alarmTime as string), state = recordOf(row.state).value ?? row.state
  const end = state === 'warning' ? dayjs() : dayjs(row.handleTime as string)
  if (!start.isValid() || !end.isValid() || end.isBefore(start)) return '--'
  const seconds = end.diff(start, 'second')
  return seconds < 60 ? `${seconds.toFixed(1)} s` : seconds < 3600 ? `${(seconds / 60).toFixed(1)} min` : `${(seconds / 3600).toFixed(1)} h`
}

function totalOf(value: unknown, minimum: number): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return undefined
  const total = Number(value)
  return Number.isFinite(total) && Number.isInteger(total) && total >= minimum && total >= 0 ? total : undefined
}

function rowsAndTotal(response: unknown): { rows: Record<string, unknown>[]; total?: number } {
  const result = resultOf(response)
  if (Array.isArray(result)) {
    const rows = result.map(recordOf)
    return { rows, total: rows.length ? undefined : 0 }
  }
  const page = recordOf(result), rows = page.data
  if (!Array.isArray(rows)) throw new Error('Invalid alarm response')
  const records = rows.map(recordOf)
  return { rows: records, total: totalOf(page.total, records.length) ?? (records.length ? undefined : 0) }
}

function mapAlarmRows(rows: Record<string, unknown>[], levels: { value: number; label: string }[]): RecentAlarmRecord[] {
  return rows.map(recordOf).filter(row => row.id || row.alarmRecordId || row.alarmTime).map(row => {
    const rawLevel = row.level ?? row.alarmLevel, level = recordOf(rawLevel)
    const levelValue = Number(level.value ?? rawLevel)
    return { id: textOf(row.id || row.alarmRecordId || row.alarmTime), title: textOf(row.alarmName),
      time: formatApiTime(row.alarmTime), duration: durationOf(row),
      levelValue,
      level: levels.find(item => item.value === levelValue)?.label || textOf(level.text ?? level.value ?? rawLevel),
      trigger: textOf(row.triggerDesc), summary: textOf(row.actualDesc || row.triggerDesc) }
  })
}

/** 当前告警与近期历史独立读取；字典失败沿用接口文案。 */
export async function loadAlarmOverview(deviceId: string, limit: number): Promise<AlarmOverview> {
  const [currentResponse, recentResponse, levels] = await Promise.all([
    iotDeviceDetailRealApi.queryAlarmByDevice(buildCurrentAlarmQuery(deviceId, limit)),
    iotDeviceDetailRealApi.queryAlarmByDevice(buildAlarmQuery(deviceId, limit)),
    queryDefaultAlarmLevels().catch(() => []),
  ])
  const current = rowsAndTotal(currentResponse), recent = rowsAndTotal(recentResponse)
  return { current: mapAlarmRows(current.rows, levels), currentTotal: current.total, recent: mapAlarmRows(recent.rows, levels) }
}

/** 保留列表消费者的既有最近告警读取契约。 */
export async function loadAlarms(deviceId: string, limit: number): Promise<RecentAlarmRecord[]> {
  const [response, levels] = await Promise.all([
    iotDeviceDetailRealApi.queryAlarmByDevice(buildAlarmQuery(deviceId, limit)),
    queryDefaultAlarmLevels().catch(() => []),
  ])
  return mapAlarmRows(rowsAndTotal(response).rows, levels)
}
