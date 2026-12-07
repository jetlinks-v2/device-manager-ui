import type { LatestPageValue } from '../../../../api/deviceLatestData'

const timestamp = (value: number | undefined) => value != null && value > 0 && Number.isFinite(new Date(value).getTime()) ? value : undefined
const range = (start?: number, end?: number) => timestamp(start) !== undefined && timestamp(end) !== undefined && end! >= start! ? [start!, end!] : undefined

/** 只使用返回的时间事实；页面读取时间只用于日期排版和明确有效期的判断。 */
export function latestValueTime(reading: LatestPageValue, now: number) {
  const metadata = reading.attributes
  const evaluatedAt = timestamp(metadata?.evaluationTime)
  const validUntil = timestamp(metadata?.quality?.attributes?.validUntil)
  return {
    timestamp: evaluatedAt ?? timestamp(reading.timestamp),
    evaluated: evaluatedAt !== undefined,
    window: range(metadata?.windowStart, metadata?.windowEnd),
    inputs: range(metadata?.inputTimeStart, metadata?.inputTimeEnd),
    validUntil,
    expired: metadata?.quality?.stale === true || metadata?.reason === 'inputExpired' || validUntil !== undefined && now > validUntil,
    estimated: metadata?.quality?.estimated === true,
  }
}

export function latestValueTimeText(value: number, locale: string, now: number, full = false) {
  const date = new Date(value), today = new Date(now)
  const sameDay = date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate()
  return new Intl.DateTimeFormat(locale, {
    ...(full || !sameDay ? { year: 'numeric', month: '2-digit', day: '2-digit' } as const : {}),
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    ...(full ? { timeZoneName: 'short' } as const : {}),
  }).format(date)
}
