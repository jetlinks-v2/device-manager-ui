import type { LatestPageValue } from '../../../../api/deviceLatestData'

const timestamp = (value: number | undefined) => value != null && value > 0 && Number.isFinite(new Date(value).getTime()) ? value : undefined
const range = (start?: number, end?: number) => timestamp(start) !== undefined && timestamp(end) !== undefined && end! >= start! ? [start!, end!] : undefined

/** 只使用返回的时间事实；页面读取时间只用于日期排版和明确有效期的判断。 */
export function latestValueTime(reading: LatestPageValue, now: number) {
  const metadata = reading.attributes
  const evaluatedAt = timestamp(metadata?.evaluationTime)
  const recordedAt = evaluatedAt ?? timestamp(reading.timestamp)
  const startedAt = timestamp(reading.valueSince ?? undefined)
  const validUntil = timestamp(metadata?.quality?.attributes?.validUntil)
  return {
    timestamp: recordedAt,
    evaluated: evaluatedAt !== undefined,
    // 时间显示到秒，同秒起点不重复展示记录时间；计算截点仍独立保留。
    showTimestamp: evaluatedAt !== undefined || startedAt === undefined || recordedAt === undefined
      || Math.floor(recordedAt / 1000) !== Math.floor(startedAt / 1000),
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
  if (full) {
    const text = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23' }).format(date)
    const zone = new Intl.DateTimeFormat(locale, { timeZoneName: 'short' }).formatToParts(date).find(part => part.type === 'timeZoneName')?.value
    return zone ? `${text} (${zone})` : text
  }
  return new Intl.DateTimeFormat(locale, {
    ...(!sameDay ? { year: 'numeric', month: '2-digit', day: '2-digit' } as const : {}),
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(date)
}
