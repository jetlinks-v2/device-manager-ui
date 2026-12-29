import type { DeviceCommunicationEntry } from '../../api/deviceCommunication'
import { normalizeDeviceTraceEvent, type TraceGroup } from '../../views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog'

/** 快照和已有通信历史使用同一设备报文格式；不接受或转换系统调用Span。 */
export function communicationGroups(entries: DeviceCommunicationEntry[], deviceId: string, traceId: string): TraceGroup[] {
  const events = entries.filter(entry => entry.type === 'data' && entry.traceId === traceId).map(entry => {
    const downstream = ['downstream', 'encode', 'request'].includes(entry.operation)
    return normalizeDeviceTraceEvent({ ...entry, key: entry.spanId, downstream, upstream: !downstream,
      // 旧接口的JSON Number纳秒可能已丢精度，不伪装成精确时间。
      startTimeNano: typeof entry.startTimeNano === 'string' ? entry.startTimeNano : undefined,
      endTimeNano: typeof entry.endTimeNano === 'string' ? entry.endTimeNano : undefined, detail: undefined }, entry.detail)
  })
  return events.length ? [{ key: `${deviceId}:${traceId}`, traceId, events }] : []
}
