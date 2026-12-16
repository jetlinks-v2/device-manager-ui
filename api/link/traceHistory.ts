import { getDebugLogConfig, queryDebugLogList } from '../instance'
import type { RawSpan } from './diagnostics'

interface SavedDeviceSpan {
  type: string; traceId: string; spanId: string; parentSpanId?: string; operation?: string
  startTime?: number; endTime?: number; startTimeNano?: string | number; endTimeNano?: string | number
  detail?: unknown
}
export interface TraceHistoryPage { spans: RawSpan[]; total: number; count: number }
export const traceHistoryPageSize = 100

async function historyResult<T>(pending: Promise<{ success?: boolean; status?: number; result?: T; message?: string }>): Promise<T> {
  const response = await pending
  if (response.success === false || (response.success !== true && response.status !== 200) || response.result === undefined)
    throw Object.assign(new Error(response.message || 'Device history request failed'), { status: response.status })
  return response.result
}

/** 旧历史把 epoch 纳秒作为 JSON Number 返回；不把已丢精度的数值伪装为精确纳秒。 */
function nanos(value: string | number | undefined, millis: number | undefined): string {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value
  if (typeof value === 'number' && value > 0 && Number.isSafeInteger(value)) return String(value)
  if (typeof millis === 'number' && Number.isSafeInteger(millis)) return String(BigInt(millis) * 1_000_000n)
  throw new Error('Invalid device trace time')
}
function detail(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') { try { value = JSON.parse(value) } catch { return {} } }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

/** 只读已保存的设备 Span；精确设备/Trace 和来源固定，不能扫描邻近时间补配。 */
export async function queryTraceHistory(deviceId: string, traceId: string, pageIndex: number, signal: AbortSignal, proxyNodeId?: string): Promise<TraceHistoryPage> {
  const page = await historyResult<{ data: SavedDeviceSpan[]; total: number }>(queryDebugLogList(deviceId, {
    pageIndex, pageSize: traceHistoryPageSize,
    terms: [{ column: 'traceId', termType: 'eq', value: traceId }, { column: 'type', termType: 'eq', value: 'data' }],
    sorts: [{ name: 'startTime', order: 'asc' }, { name: 'spanId', order: 'asc' }],
  }, { signal, proxyNodeId, hiddenError: true }))
  if (!Array.isArray(page.data) || !Number.isSafeInteger(page.total) || page.total < 0
    || page.data.some(value => !value || value.type !== 'data' || value.traceId !== traceId || !value.spanId))
    throw new Error('Invalid device trace history response')
  const spans = page.data.map(value => {
    const saved = detail(value.detail)
    return {
      traceId: value.traceId, spanId: value.spanId, parentSpanId: value.parentSpanId, name: value.operation || 'Span',
      startWithNanos: nanos(value.startTimeNano, value.startTime), endWithNanos: nanos(value.endTimeNano, value.endTime),
      attributes: saved.attrs && typeof saved.attrs === 'object' && !Array.isArray(saved.attrs) ? saved.attrs as Record<string, unknown> : {},
      events: Array.isArray(saved.events) ? saved.events : [],
      ...(proxyNodeId ? { edgeSource: { key: `device:${proxyNodeId}`, thingType: 'device', thingId: proxyNodeId } } : {}),
    }
  })
  return { spans, total: page.total, count: page.data.length }
}

/** 当前保存开关仅解释当前状态，关闭不表示过去从未保存，也不阻止查询已有历史。 */
export async function traceHistorySavingEnabled(deviceId: string, signal: AbortSignal, proxyNodeId?: string): Promise<boolean> {
  const config = await historyResult<{ enabled: boolean; deviceEnabled: boolean }>(getDebugLogConfig(deviceId, { signal, proxyNodeId, hiddenError: true }))
  return config.enabled === true && config.deviceEnabled === true
}
