import type { TraceSpan } from '@jetlinks-web-core/components/RuntimeDiagnostics'
import type { RawSpan } from '../../api/link/diagnostics'
import { normalizeDeviceTraceEvent, type TraceGroup } from '../../views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog'
import { isDeviceCommunicationSpan } from '../../api/link/deviceCommunication'

export type CommunicationSpan = RawSpan | TraceSpan

function time(value: string | number | undefined) {
  if (typeof value === 'string' && /^\d{1,19}$/.test(value)) return { nanos: value, millis: Number(BigInt(value) / 1_000_000n) }
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return {
    nanos: Number.isSafeInteger(value) ? value : undefined, millis: Math.floor(value / 1_000_000),
  }
  return { nanos: undefined, millis: 0 }
}

/** 历史接口已经按精确设备和Trace授权过滤，其name只有operation，不补造系统调用路径。 */
export function communicationGroups(spans: CommunicationSpan[], deviceId: string, traceId: string, deviceHistory = false): TraceGroup[] {
  const events = spans.filter(span => span.traceId === traceId && (deviceHistory || isDeviceCommunicationSpan(span, deviceId)))
    .map(span => {
      const id = 'spanId' in span ? span.spanId : span.id
      const start = time('startWithNanos' in span ? span.startWithNanosText || span.startWithNanos : span.startNanos)
      const end = time('endWithNanos' in span ? span.endWithNanosText || span.endWithNanos : span.endNanos)
      const operation = span.name.split('/').at(-1) || ''
      const errors = (span.events || []).filter(event => !!event && typeof event === 'object' && 'name' in event && event.name === 'exception') as { attributes?: Record<string, unknown> }[]
      const downstream = ['downstream', 'encode', 'request'].includes(operation)
      return normalizeDeviceTraceEvent({ key: id, spanId: id, traceId, type: 'data', operation,
        parentSpanId: 'parentSpanId' in span ? span.parentSpanId : 'parentId' in span ? span.parentId : undefined,
        startTimeNano: start.nanos, endTimeNano: end.nanos, startTime: start.millis, endTime: end.millis,
        error: errors.length > 0, message: String(errors[0]?.attributes?.['exception.message'] || ''),
        downstream, upstream: !downstream }, { attrs: span.attributes || {}, events: span.events || [] })
    })
  return events.length ? [{ key: `${deviceId}:${traceId}`, traceId, events }] : []
}
