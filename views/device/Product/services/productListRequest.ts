import { queryDetailList } from '../../../../api/product'

export function queryProductList(params: Record<string, unknown>, options?: { signal?: AbortSignal }) {
  const config = options?.signal ? { signal: options.signal } : undefined
  return queryDetailList(params, config)
}
