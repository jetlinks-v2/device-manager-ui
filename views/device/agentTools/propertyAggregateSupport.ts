import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import {
  formatIotDevicePropertyAggregateBucketTime,
  normalizeIotDevicePropertyAggregate,
  normalizeIotDevicePropertyAggregateInterval,
  parseIotDevicePropertyQueryPage,
  type IotDevicePropertyAggregate,
} from '@device-manager-ui/agentCapabilities/deviceAnalysis/devicePropertyAggregate.support'
import { isNumericPropertyType, metadataItemId, metadataValueType, propertyUnits } from './deviceMetadata'

export type DevicePropertyAggregateRecord = Record<string, unknown>
export type DevicePropertyAggregate = IotDevicePropertyAggregate
type DevicePropertyAggregateField = Extract<AiClientToolOutputField, { type: string; role: string }>

export interface DevicePropertyAggregateTimeRange {
  start?: number
  end?: number
}

export interface DevicePropertyAggregateColumn {
  property: string
  alias: string
  agg: DevicePropertyAggregate
}

export interface DevicePropertyAggregateCoordinateLabels {
  longitude: (propertyLabel: string) => string
  latitude: (propertyLabel: string) => string
}

const NUMERIC_REQUIRED_AGGREGATES = new Set<DevicePropertyAggregate>(['AVG', 'MAX', 'MIN'])
const INTEGER_PROPERTY_VALUE_TYPES = new Set(['int', 'long', 'integer', 'short', 'byte'])
const BOOLEAN_PROPERTY_VALUE_TYPES = new Set(['bool', 'boolean'])
const GEO_POINT_PROPERTY_VALUE_TYPE = 'geopoint'
const AGGREGATE_DEFAULT_RANGE_MS = 24 * 60 * 60 * 1000
const DEFAULT_INLINE_LIMIT = 200
const MAX_INLINE_LIMIT = 1000
const MAX_ORDERED_PATH_INLINE_RECORDS = 10_000
const TARGET_ORDERED_PATH_BUCKETS = 1000
// 流按 UTF-8 字节预留描述符空间，宿主最终按整份 JSON 的字符数检查回复，两者不能混用。
const MAX_AGGREGATE_INLINE_BYTES = 84 * 1024
const MAX_AGGREGATE_REPLY_LENGTH = 96 * 1024

const asArray = <T = unknown>(value: unknown): T[] => Array.isArray(value) ? value as T[] : []

const asRecord = (value: unknown): DevicePropertyAggregateRecord => (
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as DevicePropertyAggregateRecord
    : {}
)

export const clampDevicePropertyAggregateInlineLimit = (value: unknown) => {
  const number = Number(value)
  return Number.isFinite(number)
    ? Math.min(MAX_INLINE_LIMIT, Math.max(1, Math.floor(number)))
    : DEFAULT_INLINE_LIMIT
}

export const compactDevicePropertyAggregateValue = (value: unknown, maxLength: number) => {
  if (value === undefined || value === null || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    return text.length > maxLength ? `${text.slice(0, maxLength)}...` : value
  } catch {
    return String(value)
  }
}

export const normalizeDevicePropertyIds = (args: DevicePropertyAggregateRecord) => {
  const values: unknown[] = []
  const append = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(append)
      return
    }
    if (value !== undefined && value !== null && value !== '') values.push(value)
  }
  append(args.propertyId ?? args.property)
  append(args.propertyIds ?? args.properties)
  return Array.from(new Set(values
    .flatMap(value => String(value).split(/[\s,，、]+/))
    .map(value => value.trim())
    .filter(Boolean)))
}

export const findDevicePropertyMetadata = (
  metadata: DevicePropertyAggregateRecord,
  propertyId: string,
) => asArray<DevicePropertyAggregateRecord>(metadata.properties)
  .find(property => property && metadataItemId(property) === propertyId)

const propertyValueType = (property: DevicePropertyAggregateRecord | undefined) => {
  const valueType = property && metadataValueType(property)
  return typeof valueType === 'string' ? valueType : asRecord(valueType).type
}

const isNumericProperty = (property: DevicePropertyAggregateRecord | undefined) => (
  isNumericPropertyType(String(propertyValueType(property) || ''))
)

const isGeoPointProperty = (property: DevicePropertyAggregateRecord | undefined) => (
  String(propertyValueType(property) || '').toLowerCase() === GEO_POINT_PROPERTY_VALUE_TYPE
)

const isGeoPointValueAggregate = (
  property: DevicePropertyAggregateRecord | undefined,
  aggregate: DevicePropertyAggregate,
) => isGeoPointProperty(property) && (aggregate === 'FIRST' || aggregate === 'LAST')

const finiteCoordinate = (value: unknown, min: number, max: number) => {
  if (value === undefined || value === null || value === '') return undefined
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined
}

const normalizeGeoPoint = (value: unknown): { longitude: number; latitude: number } | undefined => {
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return undefined
    try {
      return normalizeGeoPoint(JSON.parse(text))
    } catch {
      const [longitude, latitude] = text.split(',').map(item => item.trim())
      const lng = finiteCoordinate(longitude, -180, 180)
      const lat = finiteCoordinate(latitude, -90, 90)
      return lng === undefined || lat === undefined ? undefined : { longitude: lng, latitude: lat }
    }
  }
  if (Array.isArray(value) && value.length >= 2) {
    const longitude = finiteCoordinate(value[0], -180, 180)
    const latitude = finiteCoordinate(value[1], -90, 90)
    return longitude === undefined || latitude === undefined ? undefined : { longitude, latitude }
  }
  const point = asRecord(value)
  const longitude = finiteCoordinate(point.lon ?? point.lng ?? point.longitude, -180, 180)
  const latitude = finiteCoordinate(point.lat ?? point.latitude, -90, 90)
  return longitude === undefined || latitude === undefined
    ? undefined
    : { longitude, latitude }
}

const isSingleOrderedPathColumn = (
  metadata: DevicePropertyAggregateRecord,
  columns: DevicePropertyAggregateColumn[],
) => columns.length === 1 && isGeoPointValueAggregate(
  findDevicePropertyMetadata(metadata, columns[0].property),
  columns[0].agg,
)

const coordinateFieldName = (
  metadata: DevicePropertyAggregateRecord,
  columns: DevicePropertyAggregateColumn[],
  propertyId: string,
  coordinate: 'longitude' | 'latitude',
) => isSingleOrderedPathColumn(metadata, columns)
  ? coordinate === 'longitude' ? 'x' : 'y'
  : `${propertyId}_${coordinate}`

export const isDevicePropertyAggregateGeoPointValueColumn = (
  metadata: DevicePropertyAggregateRecord,
  column: DevicePropertyAggregateColumn,
) => isGeoPointValueAggregate(
  findDevicePropertyMetadata(metadata, column.property),
  column.agg,
)

// 传统入口只接收单个方法，不能让数组经字符串转换后被误认成合法别名。
export const normalizeDevicePropertyAggregate = (value: unknown): DevicePropertyAggregate | undefined => {
  if (typeof value !== 'string') return undefined
  const method = normalizeIotDevicePropertyAggregate(value)
  return typeof method === 'string' ? method : undefined
}

// Core 会把预设绑定为毫秒值。显式日期还要校验原始日历日，避免 Date 将 2 月 30 日滚到 3 月。
export const isDevicePropertyAggregateBoundary = (value: unknown) => {
  if (typeof value === 'number' || (typeof value === 'string' && /^-?\d+$/.test(value.trim()))) {
    return Number.isSafeInteger(Number(value)) && Number.isFinite(new Date(Number(value)).getTime())
  }
  if (typeof value !== 'string') return false
  const text = value.trim()
  const date = text.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i)?.[1]
  if (!date || !Number.isFinite(Date.parse(text))) return false
  return new Date(date).toISOString().slice(0, 10) === date
}

export const normalizeDevicePropertyAggregateTimeRange = (
  range: DevicePropertyAggregateTimeRange,
) => {
  const now = Date.now()
  // Missing ranges stay bounded so a weak model cannot accidentally trigger an unbounded aggregate query.
  const end = range.end ?? now
  const start = range.start ?? Math.max(0, end - AGGREGATE_DEFAULT_RANGE_MS)
  return start > end ? { start: end, end: start } : { start, end }
}

export const normalizeDevicePropertyAggregateInterval = (
  value: unknown,
  range: DevicePropertyAggregateTimeRange,
) => normalizeIotDevicePropertyAggregateInterval(value, range)

export const devicePropertyAggregateTimeFormat = (interval: string) => (
  ['d', 'w', 'M'].includes(interval.slice(-1))
    ? 'yyyy-MM-dd'
    : 'yyyy-MM-dd HH:mm:ss'
)

export const DEVICE_PROPERTY_AGGREGATE_TIME_FIELD: DevicePropertyAggregateField = {
  name: 'time',
  type: 'timestamp',
  role: 'temporal_dimension',
  axis: 'time',
  encoding: 'date-time',
  format: 'datetime',
}

const timeSortValue = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  // SQL 的日桶和轨迹桶均按本地日历分桶，裸日期直接交给 Date.parse 会被当成 UTC 午夜。
  const text = String(value || '').trim().replace(' ', 'T')
  const parsed = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(text) ? text + 'T00:00:00' : text)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** Converts the producer timestamp to the exact encoding declared by the canonical time field. */
export const normalizeDevicePropertyAggregateTimestamp = (value: unknown) => {
  const timestamp = timeSortValue(value)
  if (timestamp === undefined) return undefined
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

export const createDevicePropertyAggregateColumns = (
  metadata: DevicePropertyAggregateRecord,
  propertyIds: string[],
  requested: DevicePropertyAggregate | undefined,
  nonNumericWarning: (propertyId: string) => string,
) => {
  const warnings: string[] = []
  const columns = propertyIds.map((propertyId): DevicePropertyAggregateColumn => {
    const property = findDevicePropertyMetadata(metadata, propertyId)
    const numeric = property ? isNumericProperty(property) : true
    const aggregate = requested && NUMERIC_REQUIRED_AGGREGATES.has(requested) && !numeric
      ? 'COUNT'
      : requested ?? (numeric ? 'AVG' : isGeoPointProperty(property) ? 'LAST' : 'COUNT')
    if (aggregate === 'COUNT' && requested && NUMERIC_REQUIRED_AGGREGATES.has(requested) && !numeric) {
      warnings.push(nonNumericWarning(propertyId))
    }
    return { property: propertyId, alias: propertyId, agg: aggregate }
  })
  return { columns, warnings }
}

const aggregateRowTime = (row: DevicePropertyAggregateRecord) => row.time ?? row.timestamp ?? row.createTime

const isCountAggregation = (method?: string) => {
  const value = method?.toLowerCase()
  return value === 'count' || value === 'distinct_count'
}

/** Only a single ungrouped response can prove a whole-range value. Never format an invalid operand. */
export const readDevicePropertyAggregateSummary = (
  response: unknown,
  fields: readonly DevicePropertyAggregateField[],
) => {
  const { records, total } = parseIotDevicePropertyQueryPage(response)
  if (records.length > 1 || (total !== undefined && total !== records.length)) return undefined
  const [row] = records
  if (!row) return []
  if (aggregateRowTime(row) != null || fields.some(field => !Object.hasOwn(row, field.name))) return undefined
  const readings = []
  for (const field of fields) {
    const value = row[field.name]
    if (value == null) continue
    const counted = isCountAggregation(field.aggregation)
    if (field.type === 'integer') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || (counted && value < 0)) return undefined
    } else if (typeof value !== field.type || (field.type === 'number' && !Number.isFinite(value))) {
      return undefined
    }
    readings.push({ field, value, counted })
  }
  return readings
}

export const normalizeDevicePropertyAggregateData = (
  response: unknown,
  metadata: DevicePropertyAggregateRecord,
  columns: DevicePropertyAggregateColumn[],
  compactValue: (value: unknown, maxLength: number) => unknown,
) => {
  const orderedPath = isSingleOrderedPathColumn(metadata, columns)
  return parseIotDevicePropertyQueryPage(response).records
    .map((item) => {
      const sourceTime = aggregateRowTime(item)
      const record: DevicePropertyAggregateRecord = {
        [DEVICE_PROPERTY_AGGREGATE_TIME_FIELD.name]: (
          normalizeDevicePropertyAggregateTimestamp(sourceTime) ?? sourceTime
        ),
      }
      columns.forEach(({ property: propertyId, agg }) => {
        const property = findDevicePropertyMetadata(metadata, propertyId)
        if (isGeoPointValueAggregate(property, agg)) {
          // Geo values remain canonical at the query boundary, then become renderer-neutral scalar roles here.
          const point = normalizeGeoPoint(item[propertyId])
          if (point) {
            record[coordinateFieldName(metadata, columns, propertyId, 'longitude')] = point.longitude
            record[coordinateFieldName(metadata, columns, propertyId, 'latitude')] = point.latitude
          }
          return
        }
        record[propertyId] = compactValue(item[propertyId], 1000)
        const formatted = item[`${propertyId}_format`]
        if (formatted !== undefined) record[`${propertyId}_format`] = compactValue(formatted, 1000)
      })
      return record
    })
    // A closed path cannot contain a timestamp-only row. Mixed aggregates keep their other measures.
    .filter(record => !orderedPath || ('x' in record && 'y' in record))
    .reverse()
}

const rawPropertyHistoryValue = (input: unknown) => {
  const row = asRecord(input)
  const nested = asRecord(row.value)
  return {
    timestamp: timeSortValue(row.timestamp ?? nested.timestamp ?? row.createTime),
    value: 'value' in nested ? nested.value : row.value,
  }
}

/**
 * Selects the finest supported bucket that keeps an observed ordered path near the inline budget.
 * Requested time ranges can be mostly empty, so path resolution is based on observed timestamps.
 */
export const resolveDevicePropertyOrderedPathInterval = (
  recordsByProperty: Readonly<Record<string, readonly unknown[]>>,
) => {
  const timestamps = Object.values(recordsByProperty)
    .flatMap(records => records.map(record => rawPropertyHistoryValue(record).timestamp))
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

export const refineDevicePropertyOrderedPathInterval = (
  requested: string,
  recordsByProperty: Readonly<Record<string, readonly unknown[]>>,
) => {
  const observed = resolveDevicePropertyOrderedPathInterval(recordsByProperty)
  return (ORDERED_PATH_INTERVAL_RANK.get(observed) ?? Number.MAX_SAFE_INTEGER)
    < (ORDERED_PATH_INTERVAL_RANK.get(requested) ?? Number.MAX_SAFE_INTEGER)
    ? observed
    : requested
}

/**
 * Complex values are not uniformly supported by storage aggregation adapters. This fallback keeps
 * the aggregate contract stable by selecting FIRST/LAST inside the requested, already bounded rows.
 */
export const aggregateDevicePropertyGeoPointHistory = (
  recordsByProperty: Readonly<Record<string, readonly unknown[]>>,
  columns: readonly DevicePropertyAggregateColumn[],
  interval: string,
  origin?: number,
) => {
  const buckets = new Map<string, DevicePropertyAggregateRecord>()
  const columnsByProperty = new Map<string, DevicePropertyAggregateColumn[]>()
  columns.forEach((column) => {
    columnsByProperty.set(column.property, [
      ...(columnsByProperty.get(column.property) || []),
      column,
    ])
  })
  columnsByProperty.forEach((propertyColumns, propertyId) => {
    const records = [...(recordsByProperty[propertyId] || [])]
      .map(rawPropertyHistoryValue)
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
  // normalizeDevicePropertyAggregateData accepts storage-order rows and returns chronological rows.
  return [...buckets.values()].sort((left, right) => (
    (timeSortValue(right.time) ?? Number.MIN_SAFE_INTEGER)
    - (timeSortValue(left.time) ?? Number.MIN_SAFE_INTEGER)
  ))
}

export const mergeDevicePropertyAggregateRows = (
  groups: readonly (readonly DevicePropertyAggregateRecord[])[],
) => {
  const merged = new Map<string, DevicePropertyAggregateRecord>()
  groups.flat().forEach((row) => {
    // 标量已经转为 ISO，轨迹仍是本地时间。先统一到同一瞬间，再合并原始坐标并展开。
    const key = normalizeDevicePropertyAggregateTimestamp(row.time) ?? String(row.time ?? '').trim()
    if (!key) return
    merged.set(key, { ...merged.get(key), ...row, time: key })
  })
  return [...merged.values()].sort((left, right) => (
    (timeSortValue(right.time) ?? Number.MIN_SAFE_INTEGER)
    - (timeSortValue(left.time) ?? Number.MIN_SAFE_INTEGER)
  ))
}

export const createDevicePropertyAggregateFields = (
  metadata: DevicePropertyAggregateRecord,
  columns: DevicePropertyAggregateColumn[],
  coordinateLabels: DevicePropertyAggregateCoordinateLabels,
): DevicePropertyAggregateField[] => [
  { ...DEVICE_PROPERTY_AGGREGATE_TIME_FIELD },
  ...columns.flatMap(({ property: propertyId, agg }): DevicePropertyAggregateField[] => {
    const property = findDevicePropertyMetadata(metadata, propertyId)
    if (isGeoPointValueAggregate(property, agg)) {
      const propertyLabel = String(property?.name || propertyId)
      return [
        {
          name: coordinateFieldName(metadata, columns, propertyId, 'longitude'),
          type: 'number',
          role: 'longitude',
          label: coordinateLabels.longitude(propertyLabel),
          measure: propertyId,
          aggregation: agg.toLowerCase(),
        },
        {
          name: coordinateFieldName(metadata, columns, propertyId, 'latitude'),
          type: 'number',
          role: 'latitude',
          label: coordinateLabels.latitude(propertyLabel),
          measure: propertyId,
          aggregation: agg.toLowerCase(),
        },
      ]
    }
    const counted = isCountAggregation(agg)
    const numeric = isNumericProperty(property) || counted
    if (!numeric) {
      const boolean = BOOLEAN_PROPERTY_VALUE_TYPES.has(String(propertyValueType(property) || '').toLowerCase())
      return [{
        name: propertyId,
        type: boolean ? 'boolean' : 'string',
        role: boolean ? 'state' : 'label',
        ...(property?.name ? { label: String(property.name) } : {}),
      }]
    }
    const propertyType = String(propertyValueType(property) || '').toLowerCase()
    const { unit, unitLabel } = counted
      ? { unit: 'count', unitLabel: undefined }
      : propertyUnits(property ?? {})
    return [{
      name: propertyId,
      type: counted || (agg !== 'AVG' && INTEGER_PROPERTY_VALUE_TYPES.has(propertyType)) ? 'integer' : 'number',
      role: 'measure',
      ...(property?.name ? { label: String(property.name) } : {}),
      measure: propertyId,
      aggregation: agg.toLowerCase(),
      ...(unit ? { unit } : {}),
      ...(unitLabel ? { unitLabel } : {}),
    }]
  }),
]

const normalizedFieldText = (value: unknown) => String(value || '').trim().toLowerCase()

export const isDevicePropertyAggregateOrderedPath = (
  fields: readonly DevicePropertyAggregateField[],
) => {
  const timestamps = fields.filter(field => field.role === 'temporal_dimension')
  const longitudes = fields.filter(field => field.role === 'longitude')
  const latitudes = fields.filter(field => field.role === 'latitude')
  if (timestamps.length + longitudes.length + latitudes.length !== fields.length
    || timestamps.length !== 1
    || longitudes.length !== 1
    || latitudes.length !== 1) return false
  const longitude = longitudes[0]
  const latitude = latitudes[0]
  const measure = normalizedFieldText(longitude.measure)
  const aggregation = normalizedFieldText(longitude.aggregation)
  return !!measure
    && measure === normalizedFieldText(latitude.measure)
    && aggregation === normalizedFieldText(latitude.aggregation)
    && (aggregation === 'first' || aggregation === 'last')
}

/**
 * Core 的 auto 只比较记录 JSON。仅在记录能放下、连同绑定和证据却超限时，
 * 从回复上限扣除实际信封长度。记录自身已超限的仍由宿主交付，避免拒写时重复上传。
 */
export const devicePropertyAggregateFileBudget = (result: unknown, rows: readonly DevicePropertyAggregateRecord[]) => {
  try {
    const replyLength = JSON.stringify(result).length
    if (replyLength <= MAX_AGGREGATE_REPLY_LENGTH) return undefined
    const length = JSON.stringify(rows).length
    if (length > MAX_AGGREGATE_REPLY_LENGTH) return undefined
    return Math.max(1, MAX_AGGREGATE_REPLY_LENGTH - (replyLength - length))
  } catch {
    // 序列化异常交给宿主的回复守卫处理。
  }
  return undefined
}

export const fitsDevicePropertyAggregateInlineBytes = (rows: readonly DevicePropertyAggregateRecord[]) => {
  try {
    return new TextEncoder().encode(JSON.stringify(rows)).byteLength <= MAX_AGGREGATE_INLINE_BYTES
  } catch {
    return false
  }
}

/**
 * Small aggregates follow the caller's normal inline limit. A closed ordered path may exceed that
 * bucket limit only while it remains below the shared record and WebSocket byte budgets, allowing
 * the canonical compiler to materialize the line presentation without a second model-authored chart.
 */
export const shouldInlineDevicePropertyAggregate = (
  data: readonly DevicePropertyAggregateRecord[],
  fields: readonly DevicePropertyAggregateField[],
  inlineLimit: number,
) => data.length <= inlineLimit || (
  data.length <= MAX_ORDERED_PATH_INLINE_RECORDS
  && isDevicePropertyAggregateOrderedPath(fields)
  && fitsDevicePropertyAggregateInlineBytes(data)
)

const devicePropertyAggregateSchemaType = (field: DevicePropertyAggregateField) => {
  if (field.type === 'timestamp' || field.type === 'string') return 'string'
  if (field.type === 'duration') return 'number'
  return field.type
}

export const createDevicePropertyAggregateRecordSchema = (fields: DevicePropertyAggregateField[]) => ({
  type: 'object',
  properties: Object.fromEntries(fields.map(field => [field.name, {
    type: devicePropertyAggregateSchemaType(field),
    'x-ai-role': field.role,
    ...(field.type === 'timestamp' && field.encoding === 'date-time' ? { format: 'date-time' } : {}),
    ...(field.label ? { label: field.label } : {}),
    ...(field.measure ? { 'x-ai-measure': field.measure } : {}),
    ...(field.unit ? { 'x-ai-unit': field.unit } : {}),
    ...(field.aggregation ? { 'x-ai-aggregation': field.aggregation } : {}),
  }])),
})

const finiteTimestamp = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const timestamp = new Date(String(value || '')).getTime()
  return Number.isFinite(timestamp) ? timestamp : undefined
}

export const resolveDevicePropertyAggregateObservedRange = (
  data: DevicePropertyAggregateRecord[],
) => {
  let start: number | undefined
  let end: number | undefined
  data.forEach((item) => {
    const timestamp = finiteTimestamp(item.time ?? item.t)
    if (timestamp === undefined) return
    start = start === undefined ? timestamp : Math.min(start, timestamp)
    end = end === undefined ? timestamp : Math.max(end, timestamp)
  })
  return start === undefined || end === undefined ? undefined : { start, end }
}
