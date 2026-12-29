interface InklingResponse<T> {
  success?: boolean
  status?: number
  message?: string
  result?: T
}

/**
 * 命令、设备页与绑定列表仅在缺少 success 时兼容 HTTP 200，显式失败必须拒收整页。
 * 只解包，不转换字符串 ID、总数 0 或设备扩展字段；缺省结果由各调用方按页或列表处理。
 */
export function inklingResult<T>(response: InklingResponse<T>): T | undefined {
  if (response.success === true || (response.success === undefined && response.status === 200)) return response.result
  throw new Error(response.message || `HTTP ${response.status || 500}`)
}
