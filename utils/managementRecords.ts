import i18n from '@jetlinks-web-core/locales'

/** 管理接口兼容数组、data、records 与 result 四种列表信封，不更改行数据。 */
export function extractRows<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) return result
  if (!result || typeof result !== 'object') return []
  if ('data' in result && Array.isArray(result.data)) return result.data
  if ('records' in result && Array.isArray(result.records)) return result.records
  if ('result' in result && Array.isArray(result.result)) return result.result
  return []
}

/** 按浏览器时区展示接口时间；0 是有效 Unix 时间，布尔值和无法解析的值保留原文。 */
export function formatApiTime(value: unknown, fallback = i18n.global.t('comm.table.empty-2')): string {
  if (value === undefined || value === null || value === '') return fallback
  const date = new Date(typeof value === 'number' ? value : String(value))
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (input: number) => String(input).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
