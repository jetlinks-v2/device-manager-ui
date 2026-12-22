import i18n from '@jetlinks-web-core/locales'
import {
  withAiClientToolEvidence,
  type AiClientToolEvidence,
  type AiClientToolOrdering,
  type AiClientToolOutputField,
} from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import {
  defineClientToolAnalyticalProducer,
  type ClientToolAnalyticalSemanticIntentBindingDefinition,
  type ClientToolInputAlternative,
  type CompiledClientTool,
} from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import type { ThingModelMetadata } from '@device-manager-ui/views/device/list/services/iotDeviceDetailReal.service'
import {
  IOT_DEVICE_PROPERTY_AGGREGATES,
  IOT_DEVICE_PROPERTY_ANALYSIS_MODES,
  IOT_DEVICE_PROPERTY_INTERVALS,
} from './constants'

export type IotDevicePropertyAggregate = typeof IOT_DEVICE_PROPERTY_AGGREGATES[number]
export type IotDevicePropertyAnalysisMode = typeof IOT_DEVICE_PROPERTY_ANALYSIS_MODES[number]

export const IOT_DEVICE_PROPERTY_STATISTICAL_INTENTS = [
  '分析设备属性的历史趋势或分桶统计',
  'analyze device property history as bucketed statistics or trends',
] as const

export const IOT_DEVICE_PROPERTY_ORDERED_PATH_INTENTS = [
  '分析设备属性的地理位置轨迹',
  'analyze device property history as a geographic path',
] as const

export const IOT_DEVICE_PROPERTY_AGGREGATE_INTENTS = [
  ...IOT_DEVICE_PROPERTY_STATISTICAL_INTENTS,
  ...IOT_DEVICE_PROPERTY_ORDERED_PATH_INTENTS,
] as const

const IOT_DEVICE_PROPERTY_ANALYTICAL_COORDINATE = 'device_property'

export const IOT_DEVICE_PROPERTY_AGGREGATE_ANALYTICAL = defineClientToolAnalyticalProducer<Record<string, any>>({
  producerKey: 'device.property.aggregate',
  factKey: 'device.property.aggregate-values',
  subjects: ['device'],
  measures: [{
    name: IOT_DEVICE_PROPERTY_ANALYTICAL_COORDINATE,
    aggregations: ['count', 'distinct_count', 'avg', 'max', 'min', 'first', 'last'],
    units: [],
  }],
  dimensions: ['time'],
  filters: [],
  grains: [],
  criteria: ['trend'],
  semanticIntentBindings: IOT_DEVICE_PROPERTY_STATISTICAL_INTENTS.map(intent => ({
    intent,
    criterion: 'trend',
    measures: [IOT_DEVICE_PROPERTY_ANALYTICAL_COORDINATE],
    dimensions: ['time'],
  })) as unknown as readonly [
    ClientToolAnalyticalSemanticIntentBindingDefinition,
    ...ClientToolAnalyticalSemanticIntentBindingDefinition[],
  ],
  ordering: [{ axis: 'time', direction: 'asc' }],
  coverage: 'complete-or-partial',
  output: 'property-aggregate',
  outputFields: 'execution-authored',
})

export const IOT_DEVICE_PROPERTY_AGGREGATE_NOT_FOR = [
  '读取未聚合的原始属性明细',
  'read unaggregated raw property records',
] as const

export interface IotDevicePropertyAggregateColumn {
  property: string
  propertyLabel: string
  propertyType: string
  alias: string
  agg: IotDevicePropertyAggregate
  geoPointValue: boolean
  unit?: string
  unitLabel?: string
}

export interface IotDevicePropertyAggregatePlan {
  columns: IotDevicePropertyAggregateColumn[]
  warnings: string[]
}

export type IotDevicePropertyAggregateModeIssue =
  | 'orderedPathSingleProperty'
  | 'orderedPathGeoPointRequired'
  | 'orderedPathAggregateRequired'
  | 'statisticsGeoPointAggregateRequired'

interface AggregateCopy {
  unsupported: (propertyLabel: string, aggregates: readonly IotDevicePropertyAggregate[]) => string
  longitude: (propertyLabel: string) => string
  latitude: (propertyLabel: string) => string
}

const NUMERIC_TYPES = new Set([
  'int', 'long', 'float', 'double', 'number', 'integer', 'short', 'byte', 'decimal',
])
const INTEGER_TYPES = new Set(['int', 'long', 'integer', 'short', 'byte'])
const BOOLEAN_TYPES = new Set(['bool', 'boolean'])
const GEO_POINT_TYPE = 'geopoint'
const NUMERIC_ONLY_AGGREGATES = new Set<IotDevicePropertyAggregate>(['AVG', 'MAX', 'MIN'])
const GEO_POINT_VALUE_AGGREGATES = new Set<IotDevicePropertyAggregate>(['FIRST', 'LAST'])
const PROPERTY_AGGREGATE_INTERVALS = new Set<string>(IOT_DEVICE_PROPERTY_INTERVALS)
const TARGET_ORDERED_PATH_BUCKETS = 1000

/** The producer sorts every aggregate row by the canonical time field before delivery. */
export const IOT_DEVICE_PROPERTY_AGGREGATE_ORDERING: AiClientToolOrdering = {
  keys: [{ field: 'time', direction: 'asc' }],
  producerGuaranteed: true,
}

export const IOT_DEVICE_PROPERTY_AGGREGATE_TIME_FIELD: AiClientToolOutputField = {
  name: 'time',
  type: 'timestamp',
  role: 'temporal_dimension',
  axis: 'time',
  encoding: 'date-time',
  format: 'datetime',
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  !!value && typeof value === 'object' && !Array.isArray(value)
)

const asRecord = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {}
const text = (value: unknown) => String(value ?? '').trim()

const normalizedStringList = (...values: unknown[]) => {
  const result: string[] = []
  const append = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(append)
      return
    }
    if (value === undefined || value === null || value === '') return
    result.push(...String(value).split(/[\s,，、]+/).map(item => item.trim()).filter(Boolean))
  }
  values.forEach(append)
  return Array.from(new Set(result))
}

/** Keeps the temporary iot-ui copy compatible with the device-manager single/plural selector contract. */
export const normalizeIotDevicePropertyIds = (args: Record<string, unknown>) => normalizedStringList(
  args.propertyId ?? args.property,
  args.propertyIds ?? args.properties,
)

export const normalizeIotDevicePropertyAggregate = (
  value: unknown,
): IotDevicePropertyAggregate | undefined => {
  const raw = text(value)
  if (!raw) return undefined
  const upper = raw.toUpperCase()
  if (IOT_DEVICE_PROPERTY_AGGREGATES.includes(upper as IotDevicePropertyAggregate)) {
    return upper as IotDevicePropertyAggregate
  }
  const normalized = raw.toLowerCase().replace(/[\s_\-./|,，、]+/g, '')
  return ({
    avg: 'AVG', average: 'AVG', mean: 'AVG', 平均: 'AVG', 平均值: 'AVG', 均值: 'AVG',
    max: 'MAX', maximum: 'MAX', 最大: 'MAX', 最大值: 'MAX', 峰值: 'MAX',
    min: 'MIN', minimum: 'MIN', 最小: 'MIN', 最小值: 'MIN',
    count: 'COUNT', total: 'COUNT', 数量: 'COUNT', 次数: 'COUNT', 条数: 'COUNT', 总数: 'COUNT',
    first: 'FIRST', firstvalue: 'FIRST', earliest: 'FIRST', initial: 'FIRST',
    首个: 'FIRST', 第一个: 'FIRST', 首次: 'FIRST', 最早: 'FIRST', 初始: 'FIRST',
    last: 'LAST', lastvalue: 'LAST', latest: 'LAST', newest: 'LAST', recent: 'LAST',
    最后: 'LAST', 最后一个: 'LAST', 末次: 'LAST', 最新: 'LAST', 最近: 'LAST',
    distinct: 'DISTINCT_COUNT', distinctcount: 'DISTINCT_COUNT', distinctcnt: 'DISTINCT_COUNT',
    uniquecount: 'DISTINCT_COUNT', cardinality: 'DISTINCT_COUNT', 去重: 'DISTINCT_COUNT',
    去重数: 'DISTINCT_COUNT', 去重计数: 'DISTINCT_COUNT', 唯一数量: 'DISTINCT_COUNT',
    不重复数量: 'DISTINCT_COUNT',
  } as Record<string, IotDevicePropertyAggregate | undefined>)[normalized]
}

export const normalizeIotDevicePropertyAggregateInput = (args: Record<string, unknown>) => (
  normalizedStringList(args.agg ?? args.aggregate ?? args.method, args.aggregates)[0]
)

export const normalizeIotDevicePropertyAggregateInputs = (args: Record<string, unknown>) => (
  normalizedStringList(args.agg ?? args.aggregate ?? args.method, args.aggregates)
)

export const normalizeIotDevicePropertyAggregateInterval = (
  value: unknown,
  range: { start?: number; end?: number },
) => {
  const raw = text(value)
  if (raw && PROPERTY_AGGREGATE_INTERVALS.has(raw)) return raw
  const lower = raw.toLowerCase()
  if (lower && PROPERTY_AGGREGATE_INTERVALS.has(lower)) return lower
  const normalized = lower.replace(/[\s_\-./|,，、]+/g, '')
  const alias = ({
    minute: '1m', minutes: '1m', min: '1m', '1分钟': '1m', 分钟: '1m', 按分钟: '1m',
    hour: '1h', hours: '1h', '1小时': '1h', 小时: '1h', 按小时: '1h',
    day: '1d', days: '1d', '1天': '1d', 天: '1d', 按天: '1d',
    week: '1w', weeks: '1w', '1周': '1w', 周: '1w', 按周: '1w',
    month: '1M', months: '1M', '1月': '1M', 月: '1M', 按月: '1M',
  } as Record<string, string | undefined>)[normalized]
  if (alias && PROPERTY_AGGREGATE_INTERVALS.has(alias)) return alias
  // Keep explicit grain unchanged; syntax and the output point budget are checked separately.
  if (raw) return raw
  const duration = (range.end ?? Date.now()) - (range.start ?? 0)
  if (duration <= 60 * 60 * 1000) return '1m'
  if (duration <= 30 * 24 * 60 * 60 * 1000) return '1h'
  if (duration <= 180 * 24 * 60 * 60 * 1000) return '1d'
  return '1w'
}

type AggregateIntervalUnit = 'm' | 'h' | 'd' | 'w' | 'M'

export const IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT = 5000

export const parseIotDevicePropertyAggregateInterval = (interval: string) => {
  const match = /^([1-9]\d*)([mhdwM])$/.exec(interval)
  if (!match) return undefined
  const amount = Number(match[1])
  return Number.isSafeInteger(amount) && amount <= 2_147_483_647
    ? { amount, unit: match[2] as AggregateIntervalUnit }
    : undefined
}

const truncateBucketStart = (timestamp: number, unit: AggregateIntervalUnit) => {
  const date = new Date(timestamp)
  if (unit === 'm') date.setSeconds(0, 0)
  else if (unit === 'h') date.setMinutes(0, 0, 0)
  else {
    date.setHours(0, 0, 0, 0)
    if (unit === 'w') date.setDate(date.getDate() - (date.getDay() || 7) + 1)
    if (unit === 'M') date.setDate(1)
  }
  return date
}

const advanceBucket = (date: Date, unit: AggregateIntervalUnit, amount: number) => {
  if (unit === 'm') date.setMinutes(date.getMinutes() + amount)
  else if (unit === 'h') date.setHours(date.getHours() + amount)
  else if (unit === 'd') date.setDate(date.getDate() + amount)
  else if (unit === 'w') date.setDate(date.getDate() + 7 * amount)
  else date.setMonth(date.getMonth() + amount)
}

/** Same inclusive, base-unit-aligned domain as the aggregation API, with calendar-aware stepping. */
export const exceedsIotDevicePropertyAggregatePointBudget = (
  interval: string,
  range: { start: number; end: number },
  metricCount: number,
) => {
  const parsed = parseIotDevicePropertyAggregateInterval(interval)!
  const cursor = truncateBucketStart(range.start, parsed.unit)
  const end = truncateBucketStart(range.end, parsed.unit).getTime()
  let points = 0
  while (cursor.getTime() <= end) {
    points += metricCount
    if (points > IOT_DEVICE_PROPERTY_AGGREGATE_POINT_LIMIT) return true
    advanceBucket(cursor, parsed.unit, parsed.amount)
  }
  return false
}

export const createIotDevicePropertyAggregateInputAlternatives = (
  timeAlternatives: readonly ClientToolInputAlternative[],
): ClientToolInputAlternative[] => timeAlternatives.flatMap(timeAlternative => (
  (['propertyId', 'propertyIds'] as const).map((propertyInput) => {
    const sibling = propertyInput === 'propertyId' ? 'propertyIds' : 'propertyId'
    return {
      ...timeAlternative,
      title: `${timeAlternative.title || 'Time range'} / ${propertyInput}`,
      required: [propertyInput, ...timeAlternative.required],
      forbidden: [...(timeAlternative.forbidden || []), sibling],
    }
  })
))

const propertyIdOf = (property: unknown) => {
  const value = asRecord(property)
  return text(value.id || value.property || value.key)
}

const propertyTypeOf = (property: Record<string, unknown>) => {
  const valueType = property.valueType
  return text(typeof valueType === 'string' ? valueType : asRecord(valueType).type || property.dataType).toLowerCase()
}

const propertyUnitOf = (property: Record<string, unknown>) => {
  const valueType = asRecord(property.valueType)
  const expands = asRecord(valueType.expands)
  return text(valueType.unit || expands.unit) || undefined
}

const propertyUnitLabelOf = (property: Record<string, unknown>) => {
  const valueType = asRecord(property.valueType)
  const expands = asRecord(valueType.expands)
  return text(
    valueType.unitName ?? valueType.unitText ?? valueType.unitLabel
      ?? expands.unitName ?? expands.unitText ?? expands.unitLabel,
  ) || undefined
}

const supportedAggregates = (
  propertyType: string,
  requested: readonly IotDevicePropertyAggregate[],
) => {
  if (NUMERIC_TYPES.has(propertyType)) return requested
  return requested.filter(aggregate => !NUMERIC_ONLY_AGGREGATES.has(aggregate))
}

const defaultAggregates = (propertyType: string): readonly IotDevicePropertyAggregate[] => (
  NUMERIC_TYPES.has(propertyType)
    ? ['AVG']
    : ['COUNT']
)

export const normalizeIotDevicePropertyAnalysisMode = (
  value: unknown,
): IotDevicePropertyAnalysisMode | undefined => {
  const normalized = text(value).toLowerCase().replace(/[\s_\-./|,，、]+/g, '')
  return ({
    statistics: 'statistics', statistic: 'statistics', stats: 'statistics', aggregate: 'statistics', aggregation: 'statistics',
    统计: 'statistics', 统计分析: 'statistics', 聚合: 'statistics', 趋势: 'statistics', 趋势分析: 'statistics',
    orderedpath: 'ordered_path', path: 'ordered_path', trajectory: 'ordered_path', route: 'ordered_path', track: 'ordered_path',
    有序路径: 'ordered_path', 路径: 'ordered_path', 轨迹: 'ordered_path', 轨迹路线: 'ordered_path', 路线: 'ordered_path',
  } as Record<string, IotDevicePropertyAnalysisMode | undefined>)[normalized]
}

/** Validates semantic intent before selecting a producer strategy; no field-name or page heuristic participates. */
export const resolveIotDevicePropertyAggregateModeIssue = (
  metadata: ThingModelMetadata,
  propertyIds: readonly string[],
  requested: IotDevicePropertyAggregate | undefined,
  analysisMode: IotDevicePropertyAnalysisMode,
): IotDevicePropertyAggregateModeIssue | undefined => {
  const properties = new Map(metadata.properties.map((property) => {
    const record = asRecord(property)
    return [propertyIdOf(record), record]
  }))
  if (analysisMode === 'ordered_path') {
    if (propertyIds.length !== 1) return 'orderedPathSingleProperty'
    if (propertyTypeOf(properties.get(propertyIds[0]) || {}) !== GEO_POINT_TYPE) {
      return 'orderedPathGeoPointRequired'
    }
    if (requested && !GEO_POINT_VALUE_AGGREGATES.has(requested)) {
      return 'orderedPathAggregateRequired'
    }
    return undefined
  }
  const geoPointSelected = propertyIds.some(propertyId => (
    propertyTypeOf(properties.get(propertyId) || {}) === GEO_POINT_TYPE
  ))
  if (geoPointSelected && requested && GEO_POINT_VALUE_AGGREGATES.has(requested)) {
    return 'statisticsGeoPointAggregateRequired'
  }
  return undefined
}

/** Builds one type-aware query plan without coupling the tool contract to a concrete property id. */
export const createIotDevicePropertyAggregatePlan = (
  metadata: ThingModelMetadata,
  propertyIds: readonly string[],
  requested: IotDevicePropertyAggregate | readonly IotDevicePropertyAggregate[] | undefined,
  analysisMode: IotDevicePropertyAnalysisMode,
  copy: Pick<AggregateCopy, 'unsupported'>,
): IotDevicePropertyAggregatePlan => {
  const properties = new Map(metadata.properties.map((property) => {
    const record = asRecord(property)
    return [propertyIdOf(record), record]
  }))
  const warnings: string[] = []
  const columns = propertyIds.flatMap((propertyId) => {
    const property = properties.get(propertyId) || {}
    const propertyLabel = text(property.name) || propertyId
    const propertyType = propertyTypeOf(property)
    const modeDefault = analysisMode === 'ordered_path' ? ['LAST'] as const : defaultAggregates(propertyType)
    const requestedAggregates = requested
      ? Array.from(new Set(typeof requested === 'string' ? [requested] : requested))
      : []
    const selected = requestedAggregates.length ? supportedAggregates(propertyType, requestedAggregates) : modeDefault
    const aggregates = selected.length ? selected : modeDefault
    const ignored = requestedAggregates.filter(agg => !aggregates.includes(agg))
    if (ignored.length) warnings.push(copy.unsupported(propertyLabel, ignored))
    return aggregates.map(agg => ({
      property: propertyId,
      propertyLabel,
      propertyType,
      alias: '',
      agg,
      geoPointValue: analysisMode === 'ordered_path'
        && propertyType === GEO_POINT_TYPE
        && GEO_POINT_VALUE_AGGREGATES.has(agg),
      unit: propertyUnitOf(property),
      unitLabel: propertyUnitLabelOf(property),
    }))
  })
  const countByProperty = new Map<string, number>()
  columns.forEach(column => countByProperty.set(column.property, (countByProperty.get(column.property) || 0) + 1))
  columns.forEach((column) => {
    column.alias = countByProperty.get(column.property) === 1
      ? column.property
      : `${column.property}_${column.agg.toLowerCase()}`
  })
  return { columns, warnings }
}

const finiteCoordinate = (value: unknown, min: number, max: number) => {
  if (value === undefined || value === null || value === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined
}

const parseGeoPoint = (value: unknown): { longitude: number; latitude: number } | undefined => {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return undefined
    try {
      return parseGeoPoint(JSON.parse(trimmed))
    } catch {
      const [longitude, latitude] = trimmed.split(',').map(item => item.trim())
      const lng = finiteCoordinate(longitude, -180, 180)
      const lat = finiteCoordinate(latitude, -90, 90)
      return lng === undefined || lat === undefined ? undefined : { longitude: lng, latitude: lat }
    }
  }
  const point = asRecord(value)
  const longitude = finiteCoordinate(point.lon ?? point.lng ?? point.longitude, -180, 180)
  const latitude = finiteCoordinate(point.lat ?? point.latitude, -90, 90)
  if (longitude !== undefined && latitude !== undefined) return { longitude, latitude }
  if (Array.isArray(value) && value.length >= 2) {
    const lng = finiteCoordinate(value[0], -180, 180)
    const lat = finiteCoordinate(value[1], -90, 90)
    return lng === undefined || lat === undefined ? undefined : { longitude: lng, latitude: lat }
  }
  return undefined
}

const coordinateField = (alias: string, coordinate: 'longitude' | 'latitude') => `${alias}_${coordinate}`

const timeSortValue = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const normalized = text(value).replace(' ', 'T')
  const parsed = Date.parse(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** Converts the exact producer-declared timestamp value to the canonical transport encoding used by typed outputs. */
export const normalizeIotDevicePropertyTimestamp = (value: unknown) => {
  const timestamp = timeSortValue(value)
  if (timestamp === undefined) return undefined
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

const padTimePart = (value: number) => String(value).padStart(2, '0')

export const formatIotDevicePropertyAggregateBucketTime = (timestamp: number, interval: string, origin: number) => {
  const { amount, unit } = parseIotDevicePropertyAggregateInterval(interval)!
  const date = truncateBucketStart(origin, unit)
  const value = new Date(timestamp)
  // SQL stores local timestamps; compare calendar coordinates before stepping from the query origin.
  const localMillis = (time: Date) => Date.UTC(time.getFullYear(), time.getMonth(), time.getDate(),
    time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds())
  const elapsed = unit === 'M'
    ? (value.getFullYear() - date.getFullYear()) * 12 + value.getMonth() - date.getMonth()
    : (localMillis(value) - localMillis(date)) / ({ m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }[unit])
  advanceBucket(date, unit, Math.floor(elapsed / amount) * amount)
  return `${date.getFullYear()}-${padTimePart(date.getMonth() + 1)}-${padTimePart(date.getDate())}`
    + (unit === 'd' || unit === 'w' || unit === 'M'
      ? ''
      : ` ${padTimePart(date.getHours())}:${padTimePart(date.getMinutes())}:00`)
}

const rawPropertyValue = (input: unknown) => {
  const row = asRecord(input)
  const nested = asRecord(row.value)
  return {
    timestamp: timeSortValue(row.timestamp ?? nested.timestamp ?? row.createTime),
    value: 'value' in nested ? nested.value : row.value,
  }
}

interface IotDevicePropertyQueryPage {
  records: Record<string, unknown>[]
  total?: number
}

// 多个 GeoPoint 共享原始记录预算，和聚合后的桶数、输出样本上限分别计量。
export const GEO_POINT_HISTORY_RECORD_LIMIT = 10_000
const GEO_POINT_HISTORY_PAGE_SIZE = 1000

const finiteRecordCount = (value: unknown) => {
  // 空白、空值和布尔值不代表已知总数。误转成 0 会跳过后续页，并错误声称结果完整。
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return undefined
  const count = Number(value)
  return Number.isFinite(count) && count >= 0 ? Math.floor(count) : undefined
}

/**
 * 四入口只接受记录数组或明确的列表信封。每层先检查拒绝回执，抵达数组即停止解包，
 * 行内的 status、success 可能是用户属性。缺页和无法识别的载荷不能当作查询成功的空数组。
 */
export const parseIotDevicePropertyQueryPage = (response: unknown): IotDevicePropertyQueryPage => {
  let payload = response
  let total: number | undefined
  // 兼容请求层、业务 result 和分页 data 的嵌套，同时限制异常信封的解包深度。
  for (let depth = 0; depth < 4 && isRecord(payload); depth++) {
    const { status, success, message } = payload
    if (success === false || (typeof status === 'number' && !(status >= 200 && status < 300))) {
      throw Object.assign(new Error(String(message || payload.result || 'request failed')), { status })
    }
    const count = finiteRecordCount(payload.total ?? payload.count)
    if (count !== undefined) total = Math.max(total ?? 0, count)
    payload = 'result' in payload ? payload.result : 'records' in payload ? payload.records : payload.data
  }
  if (!Array.isArray(payload) || !payload.every(isRecord)) throw new Error('Invalid device property query response')
  return { records: payload, total }
}

/**
 * 页偏移由 pageIndex × pageSize 决定，同一属性从第 0 页起固定页宽，尾页只在本地按剩余配额裁剪。
 * 后页总数不能消除已知缺口。短页不足、实际裁剪和未知总数撞限都只能作为部分证据。
 */
export const collectBoundedIotDevicePropertyHistory = async (
  queryPage: (pageIndex: number, pageSize: number) => Promise<unknown>,
  maxRecords: number,
  pageSize = GEO_POINT_HISTORY_PAGE_SIZE,
) => {
  const records: Record<string, unknown>[] = []
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) throw new RangeError('Invalid property history page size')
  const width = Math.min(pageSize, GEO_POINT_HISTORY_PAGE_SIZE, maxRecords)
  let total: number | undefined
  let truncated = false
  for (let pageIndex = 0; records.length < maxRecords; pageIndex++) {
    const page = parseIotDevicePropertyQueryPage(await queryPage(pageIndex, width))
    const remaining = Math.min(width, maxRecords - records.length)
    // 即使刚好凑足旧总数，倒退也意味着分页快照不一致，不能证明记录完整。
    truncated = page.records.length > remaining
      || (total !== undefined && page.total !== undefined && page.total < total)
    if (page.total !== undefined) total = Math.max(total ?? 0, page.total)
    records.push(...page.records.slice(0, remaining))
    if (truncated || page.records.length < width || (total !== undefined && records.length >= total)) break
  }
  return {
    records,
    total,
    truncated: truncated || (total === undefined ? records.length >= maxRecords : records.length < total),
  }
}

/** Uses observed timestamps because a mostly empty requested range must not collapse a path. */
export const resolveIotDevicePropertyOrderedPathInterval = (
  recordsByProperty: Readonly<Record<string, readonly unknown[]>>,
) => {
  const timestamps = Object.values(recordsByProperty)
    .flatMap(records => records.map(record => rawPropertyValue(record).timestamp))
    .filter((timestamp): timestamp is number => timestamp !== undefined)
  if (timestamps.length < 2) return '1m'
  const duration = Math.max(...timestamps) - Math.min(...timestamps)
  if (duration <= TARGET_ORDERED_PATH_BUCKETS * 60 * 1000) return '1m'
  if (duration <= TARGET_ORDERED_PATH_BUCKETS * 60 * 60 * 1000) return '1h'
  if (duration <= TARGET_ORDERED_PATH_BUCKETS * 24 * 60 * 60 * 1000) return '1d'
  if (duration <= TARGET_ORDERED_PATH_BUCKETS * 7 * 24 * 60 * 60 * 1000) return '1w'
  return '1M'
}

const ORDERED_PATH_INTERVAL_RANK = new Map([
  ['1m', 0],
  ['1h', 1],
  ['1d', 2],
  ['1w', 3],
  ['1M', 4],
])

export const refineIotDevicePropertyOrderedPathInterval = (
  requested: string,
  recordsByProperty: Readonly<Record<string, readonly unknown[]>>,
) => {
  const observed = resolveIotDevicePropertyOrderedPathInterval(recordsByProperty)
  return (ORDERED_PATH_INTERVAL_RANK.get(observed) ?? Number.MAX_SAFE_INTEGER)
    < (ORDERED_PATH_INTERVAL_RANK.get(requested) ?? Number.MAX_SAFE_INTEGER)
    ? observed
    : requested
}

/**
 * Some storage adapters cannot aggregate complex GeoPoint values. This bounded fallback keeps the
 * same public aggregate contract while selecting FIRST/LAST from the requested raw time range.
 */
export const aggregateIotDeviceGeoPointHistory = (
  recordsByProperty: Readonly<Record<string, readonly unknown[]>>,
  columns: readonly IotDevicePropertyAggregateColumn[],
  interval: string,
  origin?: number,
) => {
  const buckets = new Map<string, Record<string, unknown>>()
  const byProperty = new Map<string, IotDevicePropertyAggregateColumn[]>()
  columns.forEach((column) => {
    const current = byProperty.get(column.property) || []
    current.push(column)
    byProperty.set(column.property, current)
  })
  byProperty.forEach((propertyColumns, propertyId) => {
    const records = [...(recordsByProperty[propertyId] || [])]
      .map(rawPropertyValue)
      .filter((record): record is { timestamp: number; value: unknown } => record.timestamp !== undefined)
      .sort((left, right) => left.timestamp - right.timestamp)
    records.forEach((record) => {
      const time = formatIotDevicePropertyAggregateBucketTime(record.timestamp, interval, origin ?? records[0].timestamp)
      const bucket = buckets.get(time) || { time }
      propertyColumns.forEach((column) => {
        if (column.agg === 'FIRST') {
          if (bucket[column.alias] === undefined) bucket[column.alias] = record.value
        } else {
          bucket[column.alias] = record.value
        }
      })
      buckets.set(time, bucket)
    })
  })
  return normalizeIotDevicePropertyAggregateRows([...buckets.values()], columns)
}

export const mergeIotDevicePropertyAggregateRows = (
  groups: readonly (readonly Record<string, unknown>[])[],
) => {
  const merged = new Map<string, Record<string, unknown>>()
  groups.flat().forEach((row) => {
    const key = text(row.time)
    if (!key) return
    merged.set(key, { ...(merged.get(key) || {}), ...row, time: row.time })
  })
  return [...merged.values()].sort((left, right) => (
    (timeSortValue(left.time) ?? Number.MAX_SAFE_INTEGER)
    - (timeSortValue(right.time) ?? Number.MAX_SAFE_INTEGER)
  ))
}

export interface IotDevicePropertyAggregateTransport {
  data: Record<string, unknown>[]
  bucketCount: number
  populatedBucketCount: number
  measurementCount: number
  missingBucketCount: number
  samplingSemantics: 'observed_only'
}

/**
 * 只省略全部指标缺失的桶，单独保留已评估的桶数。此处统计非空观测，不做类型转换或补零。
 * 非空但不符合字段类型的值也要交给 Core 校验，提前滤掉会把异常结果误判为完整空集。
 */
export const createIotDevicePropertyAggregateTransport = (
  rows: readonly Record<string, unknown>[],
  fields: readonly AiClientToolOutputField[],
): IotDevicePropertyAggregateTransport => {
  const measureFields = fields.filter(field => field.role !== 'temporal_dimension')
  let measurementCount = 0
  const data = rows.filter((row) => {
    const count = measureFields.reduce((total, field) => (
      total + (row[field.name] == null ? 0 : 1)
    ), 0)
    measurementCount += count
    return count > 0
  })
  return {
    data,
    bucketCount: rows.length,
    populatedBucketCount: data.length,
    measurementCount,
    missingBucketCount: rows.length - data.length,
    samplingSemantics: 'observed_only',
  }
}

export const normalizeIotDevicePropertyAggregateRows = (
  rows: readonly unknown[],
  columns: readonly IotDevicePropertyAggregateColumn[],
) => {
  const propertyCounts = new Map<string, number>()
  columns.forEach(({ property }) => propertyCounts.set(property, (propertyCounts.get(property) ?? 0) + 1))
  return rows
    .filter(isRecord)
    .map((row, index) => {
      const sourceTime = row.time ?? row.timestamp ?? row.createTime
      const record: Record<string, unknown> = {
        time: normalizeIotDevicePropertyTimestamp(sourceTime) ?? sourceTime,
      }
      columns.forEach((column) => {
        // A legacy property key is unambiguous only when one measure was selected for that property.
        const value = row[column.alias] ?? (propertyCounts.get(column.property) === 1 ? row[column.property] : undefined)
        if (column.geoPointValue) {
          const point = parseGeoPoint(value)
          if (point) {
            record[coordinateField(column.alias, 'longitude')] = point.longitude
            record[coordinateField(column.alias, 'latitude')] = point.latitude
          }
          return
        }
        if (value !== undefined) record[column.alias] = value
      })
      return { record, index, order: timeSortValue(record.time) }
    })
    .sort((left, right) => {
      if (left.order === undefined && right.order === undefined) return left.index - right.index
      if (left.order === undefined) return 1
      if (right.order === undefined) return -1
      return left.order - right.order
    })
    .map(item => item.record)
}

export const createIotDevicePropertyAggregateFields = (
  columns: readonly IotDevicePropertyAggregateColumn[],
  copy: Pick<AggregateCopy, 'longitude' | 'latitude'>,
): AiClientToolOutputField[] => [
  { ...IOT_DEVICE_PROPERTY_AGGREGATE_TIME_FIELD },
  ...columns.flatMap((column): AiClientToolOutputField[] => {
    if (column.geoPointValue) {
      return [
        {
          name: coordinateField(column.alias, 'longitude'),
          type: 'number',
          role: 'longitude',
          label: copy.longitude(column.propertyLabel),
          measure: column.alias,
          aggregation: column.agg.toLowerCase(),
        },
        {
          name: coordinateField(column.alias, 'latitude'),
          type: 'number',
          role: 'latitude',
          label: copy.latitude(column.propertyLabel),
          measure: column.alias,
          aggregation: column.agg.toLowerCase(),
        },
      ]
    }
    const counted = column.agg === 'COUNT' || column.agg === 'DISTINCT_COUNT'
    const numeric = NUMERIC_TYPES.has(column.propertyType) || counted
    if (numeric) {
      return [{
        name: column.alias,
        type: counted || (column.agg !== 'AVG' && INTEGER_TYPES.has(column.propertyType)) ? 'integer' : 'number',
        role: 'measure',
        label: column.propertyLabel,
        measure: column.alias,
        aggregation: column.agg.toLowerCase(),
        ...(counted
          ? { unit: 'count', unitLabel: String(i18n.global.t('IotDeviceGroups.unit.count')) }
          : column.unit ? { unit: column.unit } : {}),
        ...(!counted && column.unitLabel ? { unitLabel: column.unitLabel } : {}),
      }]
    }
    return [{
      name: column.alias,
      type: BOOLEAN_TYPES.has(column.propertyType) ? 'boolean' : 'string',
      role: BOOLEAN_TYPES.has(column.propertyType) ? 'state' : 'label',
      label: column.propertyLabel,
    }]
  }),
]

/**
 * 统一详情与通用分析共用编译后检查。Core 要求每行提供全部 measure，稀疏桶或类型不符会跳过可选绑定。
 * 保留原有统计和范围，既不补零，也不把未交付的观测值声明为完整证据。
 */
export const withIotDevicePropertyAggregateBinding = <TContext>(
  tool: CompiledClientTool<TContext>,
): CompiledClientTool<TContext> => ({
  ...tool,
  async execute(args, context, call) {
    const result: { success: boolean; summary?: Record<string, unknown>; evidence?: AiClientToolEvidence } =
      await tool.execute(args, context, call)
    if (!result.success || !result.evidence || !Number(result.summary?.aggregateValueCount)) return result
    const binding = result.evidence.outputBindings?.find(item => item.name === 'property-aggregate')
    if (binding?.fields?.length && (binding.path || binding.ref)) return result
    return withAiClientToolEvidence({ status: 'partial', summary: result.summary }, {
      ...result.evidence,
      outputBindings: [],
      resultStatus: 'partial',
      requestSatisfied: false,
      exhaustive: false,
      supportsAbsenceClaim: false,
    })
  },
})

export const resolveIotDevicePropertyAggregateFields = (result: unknown): readonly AiClientToolOutputField[] => {
  const record = asRecord(result)
  return Array.isArray(record.outputFields) ? record.outputFields as AiClientToolOutputField[] : []
}

export type IotDevicePropertyAggregateOutputLabelKind =
  | 'avg'
  | 'max'
  | 'min'
  | 'first'
  | 'last'
  | 'count'
  | 'distinct_count'
  | 'value'
  | 'ordered_path'

/**
 * Resolves an execution label only from producer-declared field labels, aggregation, canonical roles and ordering.
 * Stable binding identity remains static, and no property key or sample value participates in this decision.
 */
export const resolveIotDevicePropertyAggregateOutputLabel = (
  fields: readonly AiClientToolOutputField[],
  ordering: AiClientToolOrdering | undefined,
  format: (kind: IotDevicePropertyAggregateOutputLabelKind, labels: readonly string[]) => string,
) => {
  const normalizedFields = fields || []
  const labels = (selected: readonly AiClientToolOutputField[]) => Array.from(new Set(
    selected.map(field => text(field.label)).filter(Boolean),
  )).slice(0, 4)
  const longitude = normalizedFields.filter(field => field.role === 'longitude')
  const latitude = normalizedFields.filter(field => field.role === 'latitude')
  const timestampNames = new Set(
    normalizedFields.filter(field => field.role === 'temporal_dimension').map(field => field.name),
  )
  const orderedByTimestamp = !!ordering?.producerGuaranteed
    && ordering.keys.some(key => timestampNames.has(key.field))
  if (longitude.length === 1
    && latitude.length === 1
    && text(longitude[0].measure)
    && text(longitude[0].measure).toLowerCase() === text(latitude[0].measure).toLowerCase()
    && orderedByTimestamp) {
    const coordinateLabels = labels([...longitude, ...latitude])
    return coordinateLabels.length ? format('ordered_path', coordinateLabels) : undefined
  }

  const values = normalizedFields.filter(field => field.role === 'measure')
  const valueLabels = labels(values)
  if (!values.length || !valueLabels.length) return undefined
  const aggregations = Array.from(new Set(values.map(field => text(field.aggregation).toLowerCase()).filter(Boolean)))
  if (aggregations.length !== 1) return format('value', valueLabels)
  const aggregation = aggregations[0] as IotDevicePropertyAggregateOutputLabelKind
  const supported: readonly IotDevicePropertyAggregateOutputLabelKind[] = [
    'avg', 'max', 'min', 'first', 'last', 'count', 'distinct_count',
  ]
  return format(supported.includes(aggregation) ? aggregation : 'value', valueLabels)
}

export const resolveIotDevicePropertyAggregateObservedRange = (
  data: readonly Record<string, unknown>[],
) => {
  let start: number | undefined
  let end: number | undefined
  data.forEach((item) => {
    const timestamp = timeSortValue(item.time)
    if (timestamp === undefined) return
    start = start === undefined ? timestamp : Math.min(start, timestamp)
    end = end === undefined ? timestamp : Math.max(end, timestamp)
  })
  return start === undefined || end === undefined ? undefined : { start, end }
}
