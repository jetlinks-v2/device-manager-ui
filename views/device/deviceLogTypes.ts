export type LogDirection = 'up' | 'down'

// Compatibility for dictionaries published before DeviceLogType exposed direction.
const DOWNLINK_LOG_TYPES = [
  'readProperty',
  'writeProperty',
  'functionInvoke',
  'readFirmware',
  'pullFirmware',
  'upgradeFirmware',
  'stateCheck',
  'disconnect',
  'readCollectorData',
  'writeCollectorData',
] as const

const UPLINK_LOG_TYPES = [
  'event',
  'writePropertyReply',
  'reportProperty',
  'readPropertyReply',
  'child',
  'childReply',
  'functionReply',
  'register',
  'unregister',
  'readFirmwareReply',
  'reportFirmware',
  'pullFirmwareReply',
  'upgradeFirmwareReply',
  'upgradeFirmwareProgress',
  'log',
  'tag',
  'offline',
  'online',
  'other',
  'direct',
  'acknowledge',
  'metadata',
  'stateCheckReply',
  'disconnectReply',
  'reportCollectorData',
  'readCollectorDataReply',
  'writeCollectorDataReply',
  'broadcast',
  'batch',
  'module',
  'unknown',
] as const

export const LOG_TYPES_BY_DIRECTION: Record<LogDirection, readonly string[]> = {
  up: UPLINK_LOG_TYPES,
  down: DOWNLINK_LOG_TYPES,
}
export const DOWNLINK_LOG_TYPE_SET = new Set<string>(DOWNLINK_LOG_TYPES)
export const UPLINK_LOG_TYPE_SET = new Set<string>(UPLINK_LOG_TYPES)

export const DEVICE_LOG_TYPES = [...UPLINK_LOG_TYPES, ...DOWNLINK_LOG_TYPES]

export const logDirectionGroups = (items: unknown) => {
  if (!Array.isArray(items) || !items.length
    || items.some(item => !item?.value || !['up', 'down'].includes(item.direction))) return LOG_TYPES_BY_DIRECTION
  const groups: Record<LogDirection, string[]> = { up: [], down: [] }
  for (const item of items) groups[item.direction as LogDirection].push(String(item.value))
  return groups.up.length && groups.down.length ? groups : LOG_TYPES_BY_DIRECTION
}
