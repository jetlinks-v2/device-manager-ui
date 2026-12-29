import { getToken } from '@jetlinks-web/utils'
import { TOKEN_KEY_URL } from '@jetlinks-web/constants'
import { getBaseApi } from '@jetlinks-web-core/utils'
import { encodeLegacyDeviceQuery, prepareLegacyDeviceBatch } from '../utils/deviceLegacyQuery'
import type { DeviceQueryParams } from './device'

/** 传统设备入口保留原 GET 流接口、认证参数和运行时 API 上下文。 */
export function legacyDeviceBatchUrl(action: 'active' | 'sync', query: DeviceQueryParams): string {
  const path = action === 'active' ? '/device-instance/deploy' : '/device-instance/state/_sync'
  const filter = encodeLegacyDeviceQuery(action === 'active' ? prepareLegacyDeviceBatch(query) : query)
  return `${getBaseApi()}${path}?${TOKEN_KEY_URL}=${getToken()}${filter ? '&' + filter : ''}`
}
