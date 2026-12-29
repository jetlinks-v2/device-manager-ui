import dayjs from 'dayjs'
const MIN_TIMESTAMP = 946684800000
export function resolveDeviceTrendLabelFormat(
  start: number | string,
  end: number | string,
  bucket: string,
): string {
  const startTime = toDeviceTrendTimestamp(start)
  const endTime = toDeviceTrendTimestamp(end)
  const unit = String(bucket || '').slice(-1)

  if (unit === 'M') return 'YYYY-MM'
  if (!startTime || !endTime) return unit === 'd' ? 'MM-DD' : 'HH:mm'
  if (dayjs(startTime).year() !== dayjs(endTime).year()) {
    return unit === 'd' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm'
  }
  if (unit === 'd') return 'MM-DD'
  if (!dayjs(startTime).isSame(dayjs(endTime), 'day')) return 'MM-DD HH:mm'
  return 'HH:mm'
}
export function formatDeviceTrendAxisLabels(
  values: readonly (number | string | undefined | null)[],
  bucket = '1h',
): string[] {
  const timestamps = values
    .map(toDeviceTrendTimestamp)
    .filter((value): value is number => value !== undefined)
  const format = timestamps.length
    ? resolveDeviceTrendLabelFormat(Math.min(...timestamps), Math.max(...timestamps), bucket)
    : resolveDeviceTrendLabelFormat('', '', bucket)

  return values.map((value) => {
    const timestamp = toDeviceTrendTimestamp(value)
    if (timestamp === undefined) {
      if (value === undefined || value === null || value === '') return ''
      if (typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value).trim())) return ''
      return String(value)
    }
    return dayjs(timestamp).format(format)
  })
}
export function toDeviceTrendTimestamp(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
    const numeric = Number(value)
    return Number.isFinite(numeric) && numeric >= MIN_TIMESTAMP ? numeric : undefined
  }
  const parsed = dayjs(String(value))
  return parsed.isValid() ? parsed.valueOf() : undefined
}
