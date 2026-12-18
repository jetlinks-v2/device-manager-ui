type MessageResponse = {
  status?: number
  success?: boolean
  result?: unknown
  data?: unknown
}

function record(value: unknown): MessageResponse | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as MessageResponse : undefined
}

/** HTTP 接收成功不能覆盖设备失败应答；只检查应答本身，不解释业务 output 或属性值。 */
export function isDeviceMessageResponseSuccessful(response: unknown): boolean {
  const outer = record(response)
  if (!outer || outer.success === false || (outer.status !== undefined && outer.status >= 400)) return false
  const nested = record(outer.data)
  const envelope = outer.result === undefined && nested && ('result' in nested || 'status' in nested)
    ? nested : outer
  if (envelope.success === false || (envelope.status !== undefined && envelope.status >= 400)) return false
  const payload = envelope.result ?? envelope.data ?? envelope
  const replies = Array.isArray(payload) ? payload : [payload]
  return (envelope.success === true || envelope.status === 200 || outer.status === 200)
    && replies.every(reply => record(reply)?.success !== false)
}
