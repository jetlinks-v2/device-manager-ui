import { resolveDomainAgentEnum } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { DEVICE_LOG_TYPES, LOG_TYPES_BY_DIRECTION, logDirectionGroups } from '../deviceLogTypes'

const DEVICE_ONLINE_OFFLINE_TYPES = ['online', 'offline'] as const

const normalizeDeviceLogTypeToken = (value: unknown, legacyAliases: boolean) => {
  const raw = String(value ?? '').trim()
  if (!raw) return undefined
  const normalized = raw.toLowerCase().replace(/[\s_\-./|,，、]+/g, '')
  const alias = ({
    online: 'online',
    on: 'online',
    ...(legacyAliases ? { up: 'online', down: 'offline', disconnect: 'offline' } : {}),
    connect: 'online',
    connected: 'online',
    '上线': 'online',
    '在线': 'online',
    '接入': 'online',
    offline: 'offline',
    off: 'offline',
    disconnected: 'offline',
    '离线': 'offline',
    '下线': 'offline',
    '断开': 'offline',
  } as Record<string, string>)[normalized]
  if (alias) return alias
  if (['上下线', '上线离线', '在线离线', '上下线记录', '上下线日志', 'onlineoffline', 'both'].includes(normalized)) {
    return DEVICE_ONLINE_OFFLINE_TYPES
  }
  return raw
}

const normalizeDeviceLogTypes = (value: unknown, legacyAliases: boolean) => {
  const values = Array.isArray(value)
    ? value
    : String(value ?? '')
      .split(/[,\s，、/|]+/)
      .filter(Boolean)
  const normalized = values.flatMap((item) => {
    const type = normalizeDeviceLogTypeToken(item, legacyAliases)
    return Array.isArray(type) ? type : (type ? [type] : [])
  })
  return Array.from(new Set(normalized))
}

export const normalizeOnlineOfflineTypes = (value: unknown) => {
  const types = normalizeDeviceLogTypes(value, true)
  return types.length
    ? types.map(type => resolveDomainAgentEnum(type, DEVICE_ONLINE_OFFLINE_TYPES, { name: 'type' }))
    : [...DEVICE_ONLINE_OFFLINE_TYPES]
}

const resolveTypes = (args: Record<string, unknown>, legacyAliases: boolean, groups = LOG_TYPES_BY_DIRECTION) => {
  const direction = args.direction === undefined
    ? undefined
    : resolveDomainAgentEnum(args.direction, ['up', 'down'] as const, { name: 'direction' })
  const allowed = direction ? groups[direction] : DEVICE_LOG_TYPES
  const types = normalizeDeviceLogTypes(args.type ?? args.types, legacyAliases && !direction)
  if (!types.length) return direction ? [...allowed] : []
  return types.map(type => resolveDomainAgentEnum(type, allowed, { name: 'type' }))
}

export const resolveLogTypes = (args: Record<string, unknown>) => resolveTypes(args, false)
// The original instance tool used up/down/disconnect as connection state aliases.
export const resolveLegacyLogTypes = (args: Record<string, unknown>) => resolveTypes(args, true)

export const resolveLogOrder = (args: Record<string, unknown>) =>
  resolveDomainAgentEnum(args.order, ['asc', 'desc'] as const, { name: 'order', defaultValue: 'desc' })

export const logSorts = (args: Record<string, unknown>) => [
  { name: 'timestamp', order: resolveLogOrder(args) },
  { name: 'id', order: 'asc' },
]

export const buildLogTerms = (
  args: Record<string, unknown>,
  range: { start: number; end: number },
  types: string[],
) => {
  const terms: Array<Record<string, unknown>> = [
    { column: 'timestamp', termType: 'btw', value: [range.start, range.end] },
  ]
  if (types.length) {
    terms.push({ column: 'type', termType: types.length > 1 ? 'in' : 'eq', value: types.length > 1 ? types : types[0] })
  }
  const keyword = String(args.keyword || '').trim()
  if (keyword) terms.push({ column: 'content', termType: 'like', value: keyword })
  return terms
}

export const logPageQuery = (
  args: Record<string, unknown>,
  range: { start: number; end: number },
  pageIndex: number,
  pageSize: number,
  types: string[],
) => ({ paging: true, pageIndex, pageSize, sorts: logSorts(args), terms: buildLogTerms(args, range, types) })

/** Resolve the dictionary once per directional read, including every page and boundary row. */
export const resolveQueryLogTypes = async (
  args: Record<string, unknown>,
  dictionary: () => Promise<unknown>,
  legacyAliases = false,
) => {
  if (args.direction === undefined) return resolveTypes(args, legacyAliases)
  const response = await Promise.resolve().then(dictionary).catch(() => undefined)
  const items = response && typeof response === 'object' && 'result' in response ? response.result : response
  return resolveTypes(args, legacyAliases, logDirectionGroups(items))
}
