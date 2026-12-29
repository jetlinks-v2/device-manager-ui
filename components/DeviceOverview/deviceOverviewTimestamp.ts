import dayjs from 'dayjs'

export function deviceOverviewTimestamp(value: number | string | undefined, now = Date.now()) {
  const time = value === undefined || value === '' ? undefined : dayjs(value)
  if (!time?.isValid()) return undefined
  return { short: time.format(time.isSame(dayjs(now), 'day') ? 'HH:mm:ss' : 'MM-DD HH:mm'),
    full: time.format('YYYY-MM-DD HH:mm:ss'), datetime: time.toISOString() }
}
