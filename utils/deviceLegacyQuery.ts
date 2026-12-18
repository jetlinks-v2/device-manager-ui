import { cloneDeep } from 'lodash-es'
import type { DeviceQueryParams, DeviceQueryTerm } from '../api/device'
const queryTerm = (value: unknown): value is DeviceQueryTerm => !!value && typeof value === 'object' && !Array.isArray(value)

/** 保留传统搜索器的资产、产品字段及标签语义，转换过程不修改编辑器提交对象。 */
export function prepareLegacyDeviceSearch(query: DeviceQueryParams): DeviceQueryParams {
  const transform = (source: DeviceQueryTerm): DeviceQueryTerm => {
    const term = cloneDeep(source)
    if (term.terms) return { ...term, terms: term.terms.map(transform) }
    if (term.column === 'id$dim-assets') {
      if (term.termType === 'not' && typeof term.value === 'string') {
        const value: unknown = JSON.parse(term.value)
        if (queryTerm(value)) term.value = JSON.stringify({ ...value, not: true })
      }
      delete term.termType
    }
    if (term.column && ['classifiedId', 'accessId', 'accessProvider'].includes(term.column)) return { type: term.type, column: 'productId$product-info', value: [{ column: term.column, termType: term.termType, value: term.value }] }
    if (term.column === 'id$dev-tag' && Array.isArray(term.value)) return { terms: term.value.filter(queryTerm).map(term => cloneDeep(term)) }
    return term
  }
  return { terms: (query.terms || []).map(transform) }
}
/** 旧批量激活接口继续接收 product-info 条件名，不污染列表的查询条件。 */
export function prepareLegacyDeviceBatch(query: DeviceQueryParams): DeviceQueryParams {
  const transform = (term: DeviceQueryTerm): DeviceQueryTerm => ({ ...cloneDeep(term),
    ...(term.column?.includes('$product-info') ? { column: 'productId', termType: 'product-info' } : {}),
    ...(term.terms ? { terms: term.terms.map(transform) } : {}),
  })
  return { ...cloneDeep(query), terms: (query.terms || []).map(transform) }
}
/** 保留原点号/方括号 URL 编码，0、false、空字符串和空数组不能被真值判断丢弃。 */
export function encodeLegacyDeviceQuery(query: DeviceQueryParams): string {
  const entries: Array<[string, string]> = []
  const visit = (value: object, prefix = '') => {
    for (const [key, entry] of Object.entries(value)) {
      const name = prefix ? `${prefix}.${key}` : key
      if (key === 'terms' && Array.isArray(entry)) entry.forEach((term, index) => { if (queryTerm(term)) visit(term, `${prefix ? prefix + '.' : ''}terms[${index}]`) })
      else if (entry !== undefined && entry !== null) entries.push([name, String(entry)])
    }
  }
  visit(query)
  return new URLSearchParams(entries).toString()
}
