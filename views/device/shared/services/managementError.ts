/** 保留接口错误文案，并为网络失败提供当前语言的回退消息。 */
export function managementErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback
  if ('response' in error && error.response && typeof error.response === 'object' && 'data' in error.response) {
    const data = error.response.data
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') return data.message
  }
  return 'message' in error && typeof error.message === 'string' ? error.message : fallback
}
