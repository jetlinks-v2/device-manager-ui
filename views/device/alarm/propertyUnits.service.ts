import { getUnit } from '@device-manager-ui/api/instance'
import type { PropertyUnitSymbols } from './utils'
import type { UnitType } from '../Product/typings'

let cached: Promise<PropertyUnitSymbols | undefined> | undefined

/**
 * 协议单位是平台字典，编辑器和只读设备分析共用一次请求，不按卡片重复读取。
 * 只保留成功的请求，显式刷新直接替换；旧失败不能清除新请求。可选资源失败允许下次进入重试。
 */
export function getPropertyUnitDictionary(refresh = false): Promise<PropertyUnitSymbols | undefined> {
  if (!refresh && cached) return cached
  const request = (async () => {
    const response: { success?: boolean; result?: UnitType[] } = await getUnit()
    if (!response.success || !Array.isArray(response.result)) return undefined
    // 空字符串是已注册的无单位标记；不得按真值过滤，否则会把内部 ID 当作符号展示。
    return new Map(response.result
      .filter(unit => typeof unit?.id === 'string' && typeof unit.symbol === 'string')
      .map(unit => [unit.id, unit.symbol.trim()] as const))
  })().catch(() => undefined)
  cached = request
  void request.then(result => { if (!result && cached === request) cached = undefined })
  return request
}
