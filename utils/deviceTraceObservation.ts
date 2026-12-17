export type TraceObservation = Partial<Record<
  'protocol' | 'operation' | 'boundary' | 'http.status' | 'http.retry' |
  'sip.status' | 'sip.callId' | 'sip.cseq' | 'sip.method' | 'onvif.requestId' | 'onvif.action' | 'channelId' | 'snapshot.requestId' |
  'media.code' | 'media.serverId' | 'media.protocol' | 'error.type',
  string | number | boolean
>>

type ObservedEvent = { operation?: string; type?: string; observation?: TraceObservation }
type Translate = (key: string) => string

const attributeKeys = [
  'protocol', 'operation', 'boundary', 'http.status', 'http.retry',
  'sip.status', 'sip.callId', 'sip.cseq', 'sip.method', 'onvif.requestId', 'onvif.action', 'channelId', 'snapshot.requestId',
  'media.code', 'media.serverId', 'media.protocol', 'error.type',
] as const

function record(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

/** 仅保留标准 TraceData 属性中的通信字段，避免将报文、URL 或凭据混入属性面板。 */
export function readTraceObservation(detail: unknown, previous?: TraceObservation): TraceObservation | undefined {
  let parsed = detail
  if (typeof detail === 'string') {
    try { parsed = JSON.parse(detail) } catch { parsed = undefined }
  }
  const envelope = record(parsed)
  const attrs = record(envelope?.attrs) || record(envelope?.attributes) || previous
  if (!attrs) return undefined
  const result: TraceObservation = {}
  for (const key of attributeKeys) {
    const value = attrs[key]
    if (typeof value === 'string' && value.trim()) result[key] = value.trim().slice(0, 256)
    else if (typeof value === 'boolean') result[key] = value
    else if (typeof value === 'number' && Number.isFinite(value)) result[key] = value
  }
  return Object.keys(result).length ? result : undefined
}

const actionKeys: Record<string, string> = {
  'media.pull': 'mediaPull', 'media.close': 'mediaClose',
  'media.record.start': 'recordStart', 'media.record.stop': 'recordStop',
  'snapshot.command': 'snapshotCommand', 'snapshot.wait': 'snapshotWait',
  'snapshot.upload': 'snapshotUpload', 'snapshot.read': 'snapshotRead',
  'snapshot.save': 'snapshotSave', 'snapshot.relay': 'snapshotRelay',
  'snapshot.stream': 'snapshotStream', 'snapshot.getSnap': 'snapshotGetSnap',
}

export function traceActionLabel(value: unknown, t: Translate): string {
  if (typeof value !== 'string') return ''
  return actionKeys[value] ? t(`DeviceTraceObservation.action.${actionKeys[value]}`) : value
}

/** 响应码表示对端响应事实；401 挑战等不能覆盖后端的成功、失败与取消语义。 */
function statusLabel(attrs?: TraceObservation): string {
  if (!attrs) return ''
  const labels: string[] = []
  for (const [key, protocol] of [['sip.status', 'SIP'], ['http.status', 'HTTP']] as const) {
    const code = Number(attrs[key])
    if (Number.isInteger(code) && code >= 100 && code <= 699) labels.push(`${protocol} ${code}`)
  }
  // ZLM 业务返回码与 HTTP 状态独立，保留 0 和负数，不在前端另行判定调用成败。
  if (attrs.protocol === 'ZLM' && attrs['media.code'] !== undefined) {
    const code = Number(attrs['media.code'])
    if (Number.isInteger(code)) labels.push(`ZLM ${code}`)
  }
  return labels.join(' · ')
}

export function traceObservationStepLabel(event: ObservedEvent, opLabel: (op?: string) => string, t: Translate): string {
  const direction = opLabel(event.operation || event.type)
  if (event.type === 'log') return direction
  const attrs = event.observation
  const action = traceActionLabel(attrs?.operation, t)
  return [direction, action && action !== direction ? action : '', statusLabel(attrs)].filter(Boolean).join(' · ')
}

const boundaryKeys: Record<string, string> = {
  'media-server': 'mediaServer', 'snapshot-service': 'snapshotService',
  'file-manager': 'fileManager', proxy: 'proxy',
}

export function traceObservationItems(attrs: TraceObservation | undefined, t: Translate) {
  if (!attrs) return []
  const items: { key: string; label: string; value: string }[] = []
  const add = (key: keyof TraceObservation, label: string, value = attrs[key]) => {
    if (value !== undefined && value !== '') items.push({ key, label: t(`DeviceTraceObservation.${label}`), value: String(value) })
  }
  add('protocol', 'protocol')
  add('operation', 'operation', traceActionLabel(attrs.operation, t))
  const status = statusLabel(attrs)
  if (status) items.push({ key: 'status', label: t('DeviceTraceObservation.status'), value: status })
  const boundary = attrs.boundary
  add('boundary', 'boundary', typeof boundary === 'string' && boundaryKeys[boundary]
    ? t(`DeviceTraceObservation.boundary.${boundaryKeys[boundary]}`) : boundary)
  if (attrs['http.retry'] !== undefined) {
    const retry = attrs['http.retry'] === true || attrs['http.retry'] === 'true'
    add('http.retry', 'retry', t(`DeviceTraceObservation.${retry ? 'yes' : 'no'}`))
  }
  add('channelId', 'channel')
  add('media.serverId', 'mediaServerId')
  add('media.protocol', 'mediaProtocol')
  add('error.type', 'errorType')
  add('snapshot.requestId', 'snapshotRequestId')
  add('sip.callId', 'callId')
  add('sip.cseq', 'cseq')
  add('sip.method', 'sipMethod')
  add('onvif.requestId', 'onvifRequestId')
  add('onvif.action', 'onvifAction')
  return items
}
