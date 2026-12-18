import { formatApiTime } from '../../../../../utils/managementRecords'
import type { IotDeviceLog } from '../../types'
import type { DeviceLogRecord } from './deviceDetailRecords'

export interface DeviceLogRow {
  id: string
  type: string
  typeText: string
  message: string
  happenedAt: string
  rawContent: string
  raw: DeviceLogRecord | IotDeviceLog
}

/** 接口枚举展示使用 text，筛选仍使用 value，零值不参与空值回退。 */
export function toDeviceLogRow(
  item: DeviceLogRecord,
  index: number,
  labels: { defaultType: string; empty: string },
): DeviceLogRow {
  const type = item.type && typeof item.type === 'object' ? item.type.value : item.type
  const label = item.type && typeof item.type === 'object' ? item.type.text || item.type.label || type : type
  const content = item.content ?? item.message ?? ''
  return {
    id: item.id || `${item.timestamp || item.createTime || index}-${type}`,
    type: String(type ?? label ?? ''),
    typeText: String(label ?? labels.defaultType),
    message: String(content || labels.empty),
    happenedAt: formatApiTime(item.timestamp ?? item.createTime),
    rawContent: content,
    raw: item,
  }
}

/** 历史详情仍可展示宿主已加载的日志，不额外生成服务端记录。 */
export function toFallbackLogRow(log: IotDeviceLog, labels: { defaultType: string; empty: string }): DeviceLogRow {
  return {
    id: `fallback-${log.id}`,
    type: log.title || log.level || 'device-log',
    typeText: log.title || labels.defaultType,
    message: log.message || labels.empty,
    happenedAt: log.happenedAt,
    rawContent: log.message || '',
    raw: log,
  }
}
