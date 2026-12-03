import dayjs from 'dayjs'

export const formatWeatherTime = (value?: number | null) => value == null ? '—' : dayjs(value).format('YYYY-MM-DD HH:mm')

/** Attribution comes from an external source; only HTTP(S) links may become clickable. */
export function safeWeatherUrl(value: string): boolean {
  try { return ['https:', 'http:'].includes(new URL(value).protocol) } catch { return false }
}
