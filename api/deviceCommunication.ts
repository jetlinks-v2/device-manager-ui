import { getDebugLogConfig, queryDebugLogList } from './instance'

export interface DeviceCommunicationEntry {
  type: 'data'; traceId: string; spanId: string; parentSpanId?: string; operation: string
  startTime: number; endTime: number; startTimeNano?: string; endTimeNano?: string
  error?: boolean; message?: string; detail?: unknown
}
export const communicationPageSize = 100

async function result<T>(pending: Promise<{ success?: boolean; status?: number; result?: T; message?: string }>): Promise<T> {
  const response = await pending
  if (response.success === false || response.success !== true && response.status !== 200 || response.result === undefined)
    throw Object.assign(new Error(response.message || 'Device communication request failed'), { status: response.status })
  return response.result
}

/** 仅查询已授权设备的精确通信历史；不读取系统调用Trace，不扩大到邻近时间或其他节点。 */
export async function queryDeviceCommunication(deviceId: string, traceId: string, pageIndex: number, signal: AbortSignal, proxyNodeId?: string) {
  const page = await result<{ data: DeviceCommunicationEntry[]; total: number }>(queryDebugLogList(deviceId, {
    pageIndex, pageSize: communicationPageSize,
    terms: [{ column: 'traceId', termType: 'eq', value: traceId }, { column: 'type', termType: 'eq', value: 'data' }],
    sorts: [{ name: 'startTime', order: 'asc' }, { name: 'spanId', order: 'asc' }],
  }, { signal, proxyNodeId, hiddenError: true }))
  if (!Array.isArray(page.data) || !Number.isSafeInteger(page.total) || page.total < 0 || page.data.some(entry =>
    !entry || entry.type !== 'data' || entry.traceId !== traceId || !entry.spanId || !Number.isFinite(entry.startTime) || !Number.isFinite(entry.endTime)))
    throw new Error('Invalid device communication response')
  return { entries: page.data, count: page.data.length, total: page.total }
}

/** 保存开关只解释当前状态，不自动启用，也不否认已经存在的历史。 */
export async function communicationSavingEnabled(deviceId: string, signal: AbortSignal, proxyNodeId?: string) {
  const config = await result<{ enabled: boolean; deviceEnabled: boolean }>(getDebugLogConfig(deviceId, { signal, proxyNodeId, hiddenError: true }))
  return config.enabled === true && config.deviceEnabled === true
}
