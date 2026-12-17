/** 与 DeviceTraceHelper 的设备及协议订阅前缀一致，不将携带deviceId的Java/SQL调用当作通信。 */
export function isDeviceCommunicationSpan(span: { name: string; attributes?: Record<string, unknown> }, deviceId: string): boolean {
  if (!deviceId) return false
  const path = span.name.split('/')
  const matches = path[0] === '' && (path[1] === 'device' && path[2] === deviceId && path.length > 3
    || path[1] === 'protocol' && path[3] === deviceId && path.length > 4)
  const declared = span.attributes?.deviceId
  return matches && (declared === undefined || declared === deviceId)
}
