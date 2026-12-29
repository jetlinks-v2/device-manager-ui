import { getToken } from '@jetlinks-web/utils'
import { TOKEN_KEY } from '@jetlinks-web/constants'
import { getBaseApi } from '@jetlinks-web-core/utils'

/** 每个下载批次固定设备和认证头，响应体交由调用方流式读取并报告进度。 */
export function createRemoteFileDownloadTransport(deviceId: string) {
  const baseUrl = getBaseApi().replace(/\/$/, '')
  const token = getToken()
  const headers: Record<string, string> = token ? { [TOKEN_KEY]: token } : {}
  return (fileName: string, signal: AbortSignal): Promise<Response> =>
    fetch(`${baseUrl}/edge/device/${deviceId}/_/file/system/download?fileName=${encodeURIComponent(fileName)}`, {
      method: 'GET',
      headers,
      credentials: 'include',
      signal,
    })
}
