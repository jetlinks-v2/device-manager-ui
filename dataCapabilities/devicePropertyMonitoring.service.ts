import i18n from '@jetlinks-web-core/locales'
import type { DataCapabilityRequest, DataSourceResult } from '@jetlinks-web-core/data-capability'
import { request as defaultRequest } from '@jetlinks-web/core'
import { Observable, defer, map } from 'rxjs'
import { queryDeviceInstanceDetail } from '@device-manager-ui/api/deviceInstanceMonitoring'
import {
  queryDevicePropertyAggregation,
  queryDevicePropertyDashboard,
  queryDevicePropertyHistory,
} from '@device-manager-ui/api/devicePropertyMonitoring'
import {
  isKeyMetricProperty,
  resolveEffectiveDeviceThingModel,
} from '@device-manager-ui/utils/deviceThingModel'
import {
  createClientScopedWsSubscriber,
  type DevicePropertyWsSubscriber,
  type DevicePropertyWsSubscription,
  type ManagedWsTransportOptions,
} from './devicePropertyRealtimeWs'
import type {
  DevicePropertyContext,
  DevicePropertyHistoryAgg,
  DevicePropertyHistoryInterval,
  DevicePropertyHistoryQuery,
  DevicePropertyHistoryRow,
  DevicePropertyMeta,
  DevicePropertyOptionQuery,
  DevicePropertyRealtimeQuery,
  DevicePropertyRealtimeResult,
  DevicePropertyRealtimeRow,
} from './devicePropertyMonitoring.types'

export type { DevicePropertyWsSubscriber, DevicePropertyWsSubscription }

type UnknownRecord = Record<string, unknown>

export interface RealtimeStreamOptions {
  live?: boolean
  signal?: AbortSignal
  scopeKey?: string
  throttleMs?: number
  fallbackPollMs?: number
  subscribeWs?: DevicePropertyWsSubscriber
  wsTransportOptions?: ManagedWsTransportOptions
}

const CONTEXT_CACHE_TTL_MS = 30_000
const CONTEXT_CACHE_MAX_ENTRIES = 200
const MAX_REALTIME_PROPERTIES = 50
const DEFAULT_HISTORY_WINDOW_MS = 24 * 60 * 60 * 1000
const MAX_AGGREGATE_POINTS = 500
const DEFAULT_STREAM_THROTTLE_MS = 300
const DEFAULT_FALLBACK_POLL_MS = 10_000
const NUMERIC_DATA_TYPES = new Set(['int', 'long', 'float', 'double', 'number'])
const PURE_NUMERIC_TEXT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i
const LOCAL_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/
const INTERVAL_MS: Record<DevicePropertyHistoryInterval, number> = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '6h': 6 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
}

/** 平台常见物模型单位 ID 到符号的标准映射，避免脱离单位字典接口时输出原始英文 ID。 */
const STANDARD_UNIT_SYMBOLS: Record<string, string> = {
  noUnits: '',
  celsius: '℃',
  fahrenheit: '℉',
  kelvin: 'K',
  percent: '%',
  watts: 'W',
  watt: 'W',
  kwatts: 'kW',
  kiloWatt: 'kW',
  wattshour: 'W·h',
  kWattsHour: 'kW·h',
  volts: 'V',
  volt: 'V',
  milliVolts: 'mV',
  amperes: 'A',
  ampere: 'A',
  milliAmperes: 'mA',
  ohms: 'Ω',
  hertz: 'Hz',
  pascal: 'Pa',
  pascals: 'Pa',
  kilopascals: 'kPa',
  bar: 'bar',
  meters: 'm',
  meter: 'm',
  centimeters: 'cm',
  millimeters: 'mm',
  seconds: 's',
  second: 's',
  minutes: 'min',
  minute: 'min',
  hours: 'h',
  hour: 'h',
  days: 'd',
  day: 'd',
  metersPerSecond: 'm/s',
  metersPerSecondSquared: 'm/s²',
  rpm: 'r/min',
  lux: 'lx',
  decibel: 'dB',
  liters: 'L',
  cubicMeters: 'm³',
  kilograms: 'kg',
  grams: 'g',
}

const contextCacheByClient = new WeakMap<
  DataCapabilityRequest,
  Map<string, { expiresAt: number; value: DevicePropertyContext }>
>()

let wsStreamSequence = 0

const t = (key: string) => String(i18n.global.t(key))

function resolveClientIdentityScope(client: DataCapabilityRequest, runtimeScopeKey?: string): string {
  const parts: string[] = []
  if (runtimeScopeKey) parts.push(`ctx:${runtimeScopeKey}`)
  if (typeof client.getWebSocketUrl === 'function') {
    try {
      parts.push(`ws:${client.getWebSocketUrl() || ''}`)
    } catch {
      parts.push('ws:err')
    }
    return parts.join('|')
  }
  if (client === defaultRequest) {
    try {
      const storage = typeof window !== 'undefined' ? window.localStorage : undefined
      const token = storage?.getItem('X-Access-Token') || ''
      const tenant = storage?.getItem('X-Tenant-Domain') || ''
      const host = typeof window !== 'undefined' ? window.location?.host || '' : ''
      const pathname = typeof window !== 'undefined' ? window.location?.pathname || '' : ''
      parts.push(`token:${token}`, `tenant:${tenant}`, `host:${host}`, `path:${pathname}`)
    } catch {
      parts.push('default')
    }
    return parts.join('|')
  }
  return parts.join('|') || 'custom'
}

function pruneContextCache(
  cache: Map<string, { expiresAt: number; value: DevicePropertyContext }>,
  now: number,
) {
  for (const [key, entry] of cache.entries()) {
    if (entry.expiresAt <= now) cache.delete(key)
  }
  while (cache.size >= CONTEXT_CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value
    if (oldestKey === undefined) break
    cache.delete(oldestKey)
  }
}

export async function loadDevicePropertyContext(
  deviceId: string,
  signal?: AbortSignal,
  client: DataCapabilityRequest = defaultRequest,
  runtimeScopeKey?: string,
): Promise<DevicePropertyContext> {
  const now = Date.now()
  let clientCache = contextCacheByClient.get(client)
  if (!clientCache) {
    clientCache = new Map()
    contextCacheByClient.set(client, clientCache)
  }
  const cacheKey = `${resolveClientIdentityScope(client, runtimeScopeKey)}::${deviceId}`
  const cached = clientCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.value
  }

  const response = await queryDeviceInstanceDetail(
    deviceId,
    { signal, hiddenError: true },
    client,
  )
  assertResponseSuccess(response, t('DevicePropertyDataCapability.error.loadFailed'))
  const detail = asRecord(unwrapResult(response))
  if (!Object.keys(detail).length) {
    throw new Error(t('DevicePropertyDataCapability.error.loadFailed'))
  }

  const metadata = resolveEffectiveDeviceThingModel({
    productMetadata: detail.productMetadata ?? detail.deriveMetadata,
    deviceMetadata: detail.metadata,
    independentMetadata: Boolean(detail.independentMetadata),
  })

  const properties: DevicePropertyMeta[] = metadata.properties
    .map((item): DevicePropertyMeta | undefined => {
      const id = textOrNull(item.id)
      if (!id) return undefined
      const valueType = asRecord(item.valueType)
      const dataType = textOrNull(valueType.type) || 'string'
      return {
        id,
        name: textOrNull(item.name) || id,
        unit: resolveDefinitionUnit(valueType),
        dataType,
        valueType,
        isKeyMetric: isKeyMetricProperty(item),
        isNumeric: NUMERIC_DATA_TYPES.has(dataType),
      }
    })
    .filter((item): item is DevicePropertyMeta => Boolean(item))

  const context: DevicePropertyContext = {
    deviceId: textOrNull(detail.id) || deviceId,
    deviceName: textOrNull(detail.name),
    productId: textOrNull(detail.productId),
    properties,
  }
  pruneContextCache(clientCache, now)
  clientCache.set(cacheKey, { expiresAt: now + CONTEXT_CACHE_TTL_MS, value: context })
  return context
}

export async function loadDevicePropertyOptions(
  query: DevicePropertyOptionQuery,
  signal?: AbortSignal,
  client: DataCapabilityRequest = defaultRequest,
  runtimeScopeKey?: string,
): Promise<Array<{ label: string; value: string }>> {
  const deviceId = textOrNull(query.deviceId)
  if (!deviceId) return []

  const context = await loadDevicePropertyContext(deviceId, signal, client, runtimeScopeKey)
  const keyword = textOrNull(query.keyword)?.toLowerCase() || ''
  return context.properties
    .filter(prop => (
      !keyword
      || prop.name.toLowerCase().includes(keyword)
      || prop.id.toLowerCase().includes(keyword)
    ))
    .map(prop => ({
      label: prop.name || prop.id,
      value: prop.id,
    }))
}

// 首帧、推送与降级轮询按同一规则逐属性合并，缺失的属性保留原值。
function mergeRealtimeSamples(
  samples: UnknownRecord[],
  rowMap: Map<string, DevicePropertyRealtimeRow>,
  metaMap: Map<string, DevicePropertyMeta>,
) {
  let changed = false
  for (const sample of samples) {
    const key = textOrNull(sample.property)?.toLowerCase()
    if (!key) continue
    const row = rowMap.get(key)
    if (row && applyPropertySampleToRow(row, sample, metaMap.get(key))) changed = true
  }
  return changed
}

async function loadRealtimeSamples(
  context: DevicePropertyContext,
  targetPropertyIds: string[],
  signal: AbortSignal | undefined,
  client: DataCapabilityRequest,
): Promise<UnknownRecord[]> {
  const response = await queryDevicePropertyDashboard(
    [
      {
        dashboard: 'device',
        object: context.productId,
        measurement: 'properties',
        dimension: 'history',
        params: {
          deviceId: context.deviceId,
          history: 1,
          properties: targetPropertyIds,
        },
      },
    ],
    { signal, hiddenError: true },
    client,
  )
  assertResponseSuccess(response, t('DevicePropertyDataCapability.error.loadFailed'))
  const rawResult = unwrapResult(response)
  const entries = Array.isArray(rawResult) ? rawResult : []

  return entries.map(extractDashboardPropertySample).filter((sample): sample is UnknownRecord => !!sample)
}

export async function loadDeviceRealtimePropertySnapshot(
  query: DevicePropertyRealtimeQuery,
  signal?: AbortSignal,
  client: DataCapabilityRequest = defaultRequest,
  runtimeScopeKey?: string,
): Promise<{
  context: DevicePropertyContext
  targetPropertyIds: string[]
  rows: DevicePropertyRealtimeRow[]
  result: DevicePropertyRealtimeResult
}> {
  const context = await loadDevicePropertyContext(query.deviceId, signal, client, runtimeScopeKey)
  const metaMap = new Map(context.properties.map(item => [item.id.toLowerCase(), item]))
  const targetPropertyIds = resolveTargetPropertyIds(context, query.propertyIds)

  if (!targetPropertyIds.length) {
    return {
      context,
      targetPropertyIds: [],
      rows: [],
      result: buildRealtimeResult(context, []),
    }
  }

  const rows = targetPropertyIds.map(propertyId => (
    createEmptyRealtimeRow(context, propertyId, metaMap.get(propertyId.toLowerCase()))
  ))

  if (!context.productId) {
    return {
      context,
      targetPropertyIds,
      rows,
      result: buildRealtimeResult(context, rows),
    }
  }

  const rowMap = new Map(rows.map(row => [row.property.toLowerCase(), row]))

  const samples = await loadRealtimeSamples(context, targetPropertyIds, signal, client)
  mergeRealtimeSamples(samples, rowMap, metaMap)

  return {
    context,
    targetPropertyIds,
    rows,
    result: buildRealtimeResult(context, rows),
  }
}

/**
 * 单次查询 / 轮询只走 HTTP；stream 模式先发 HTTP 首帧快照（零等待不超时），
 * 再叠加按运行时身份隔离的 WS 增量推送；若 WS 不可用、断连或报错，平滑降级为 HTTP 定时拉取。
 */
export function createDeviceRealtimePropertiesStream(
  query: DevicePropertyRealtimeQuery,
  options: RealtimeStreamOptions = {},
  client: DataCapabilityRequest = defaultRequest,
): Observable<DataSourceResult<DevicePropertyRealtimeResult>> {
  if (!options.live) {
    return defer(() => loadDeviceRealtimePropertySnapshot(query, options.signal, client, options.scopeKey))
      .pipe(map(snapshot => ({ data: snapshot.result })))
  }

  const throttleMs = options.throttleMs ?? DEFAULT_STREAM_THROTTLE_MS
  const fallbackPollMs = options.fallbackPollMs ?? DEFAULT_FALLBACK_POLL_MS
  const subscribeWs = options.subscribeWs
    ?? createClientScopedWsSubscriber(client, options.wsTransportOptions)

  return new Observable<DataSourceResult<DevicePropertyRealtimeResult>>((subscriber) => {
    let disposed = false
    let wsSub: DevicePropertyWsSubscription | undefined
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined
    let fallbackAbort: AbortController | undefined
    let fallbackActive = false

    const cleanup = () => {
      if (disposed) return
      disposed = true
      if (flushTimer) clearTimeout(flushTimer)
      flushTimer = undefined
      if (fallbackTimer) clearTimeout(fallbackTimer)
      fallbackTimer = undefined
      fallbackAbort?.abort()
      fallbackAbort = undefined
      try {
        wsSub?.unsubscribe()
      } catch {
        // ignore unsubscribe error during teardown
      }
      wsSub = undefined
      options.signal?.removeEventListener('abort', onAbort)
    }

    const onAbort = () => {
      cleanup()
      subscriber.complete()
    }
    if (options.signal?.aborted) {
      cleanup()
      subscriber.complete()
      return cleanup
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    void (async () => {
      try {
        const snapshot = await loadDeviceRealtimePropertySnapshot(
          query,
          options.signal,
          client,
          options.scopeKey,
        )
        if (disposed) return

        const rows = snapshot.rows.map(row => ({ ...row }))
        const rowMap = new Map(rows.map(row => [row.property.toLowerCase(), row]))
        const metaMap = new Map(snapshot.context.properties.map(item => [item.id.toLowerCase(), item]))

        subscriber.next({ data: buildRealtimeResult(snapshot.context, rows) })

        if (!snapshot.context.productId || !snapshot.targetPropertyIds.length) {
          cleanup()
          subscriber.complete()
          return
        }

        const scheduleFlush = () => {
          if (disposed || flushTimer) return
          flushTimer = setTimeout(() => {
            flushTimer = undefined
            if (disposed) return
            subscriber.next({ data: buildRealtimeResult(snapshot.context, rows) })
          }, throttleMs)
        }

        const startFallbackPolling = () => {
          if (disposed || fallbackActive) return
          fallbackActive = true
          const schedule = () => {
            if (disposed) return
            fallbackTimer = setTimeout(async () => {
              fallbackTimer = undefined
              if (disposed) return
              fallbackAbort?.abort()
              fallbackAbort = new AbortController()
              try {
                const samples = await loadRealtimeSamples(
                  snapshot.context,
                  snapshot.targetPropertyIds,
                  fallbackAbort.signal,
                  client,
                )
                if (!disposed && mergeRealtimeSamples(samples, rowMap, metaMap)) {
                  subscriber.next({ data: buildRealtimeResult(snapshot.context, rows) })
                }
              } catch {
                // 降级轮询偶发失败保留上一次成功快照，等待下个周期重试。
              } finally {
                if (!disposed) schedule()
              }
            }, fallbackPollMs)
          }
          schedule()
        }

        let wsEndedSync = false
        const requestId = `cap-device-prop-${snapshot.context.deviceId}-${snapshot.context.productId}-${++wsStreamSequence}`
        const topic = `/dashboard/device/${snapshot.context.productId}/properties/realTime`
        const subscription = subscribeWs(
          requestId,
          topic,
          {
            deviceId: snapshot.context.deviceId,
            properties: snapshot.targetPropertyIds,
            history: 1,
          },
          {
            next(payload) {
              if (disposed) return
              const updates = normalizeRealtimeWsPayload(payload, snapshot.targetPropertyIds)
              if (mergeRealtimeSamples(updates, rowMap, metaMap)) scheduleFlush()
            },
            error() {
              wsEndedSync = true
              wsSub = undefined
              startFallbackPolling()
            },
            complete() {
              wsEndedSync = true
              wsSub = undefined
              startFallbackPolling()
            },
          },
        )

        if (disposed) {
          try {
            subscription?.unsubscribe()
          } catch {
            // ignore teardown error
          }
          return
        }
        if (wsEndedSync || !subscription) {
          try {
            subscription?.unsubscribe()
          } catch {
            // ignore teardown error
          }
          startFallbackPolling()
          return
        }
        wsSub = subscription
      } catch (error) {
        if (!disposed) subscriber.error(error)
      }
    })()

    return cleanup
  })
}

export async function loadDevicePropertyHistory(
  query: DevicePropertyHistoryQuery,
  signal?: AbortSignal,
  client: DataCapabilityRequest = defaultRequest,
  runtimeScopeKey?: string,
): Promise<DevicePropertyHistoryRow[]> {
  const endTime = query.endTime ?? Date.now()
  const startTime = query.startTime ?? (endTime - DEFAULT_HISTORY_WINDOW_MS)
  if (startTime > endTime) {
    throw new Error(t('DevicePropertyDataCapability.error.invalidTimeRange'))
  }

  const context = await loadDevicePropertyContext(query.deviceId, signal, client, runtimeScopeKey)
  const propMeta = context.properties.find(item => item.id === query.propertyId)
  const propertyName = propMeta?.name || query.propertyId
  const unit = propMeta?.unit || ''

  if (query.agg === 'RAW') {
    const response = await queryDevicePropertyHistory(
      context.deviceId,
      query.propertyId,
      {
        paging: true,
        pageIndex: 0,
        pageSize: query.limit,
        sorts: [{ name: 'timestamp', order: 'desc' }],
        terms: [
          {
            terms: [{ column: 'timestamp', termType: 'btw', value: [startTime, endTime] }],
          },
        ],
      },
      { signal, hiddenError: true },
      client,
    )
    assertResponseSuccess(response, t('DevicePropertyDataCapability.error.loadFailed'))
    const rawRecords = extractRows(unwrapResult(response))

    return rawRecords
      .map((record): DevicePropertyHistoryRow => {
        const timestamp = toTimestamp(record.timestamp ?? record.createTime)
        const rawValue = record.value !== undefined ? record.value : record.numberValue
        const numberValue = toFiniteNumber(record.numberValue ?? rawValue)
        const explicitFormat = textOrNull(record.formatValue)
        const formatValue = formatPropertyDisplayValue(explicitFormat, rawValue, unit)
        return {
          deviceId: context.deviceId,
          deviceName: context.deviceName,
          property: query.propertyId,
          propertyName,
          time: textOrNull(record.timeString) || formatTimestampText(timestamp),
          timestamp,
          value: rawValue ?? null,
          numberValue,
          formatValue,
          unit,
        }
      })
      .sort((left, right) => (left.timestamp ?? 0) - (right.timestamp ?? 0))
  }

  if (query.agg !== 'COUNT' && propMeta && !propMeta.isNumeric) {
    throw new Error(t('DevicePropertyDataCapability.error.nonScalarAggregation'))
  }

  const interval = query.interval ?? resolveAdaptiveInterval(startTime, endTime)
  const estimatedPoints = Math.ceil(Math.max(1, endTime - startTime) / INTERVAL_MS[interval])
  if (estimatedPoints > MAX_AGGREGATE_POINTS) {
    throw new Error(t('DevicePropertyDataCapability.error.pointLimitExceeded'))
  }

  const format = interval === '1d' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss'
  const response = await queryDevicePropertyAggregation(
    context.deviceId,
    {
      columns: [{ property: query.propertyId, alias: 'value', agg: query.agg }],
      query: {
        interval,
        format,
        from: startTime,
        to: endTime,
      },
    },
    { signal, hiddenError: true },
    client,
  )
  assertResponseSuccess(response, t('DevicePropertyDataCapability.error.loadFailed'))
  const rows = extractRows(unwrapResult(response))
  const effectiveUnit = query.agg === 'COUNT' ? '' : unit

  return rows
    .map((record, index) => {
      const sourceTime = record.time ?? record.timestamp ?? record.createTime
      const timestamp = toTimestamp(sourceTime)
      const timeText = typeof sourceTime === 'string' && sourceTime.trim()
        ? sourceTime.trim()
        : formatTimestampText(timestamp)
      const rawValue = resolveAggregationValue(record, query.propertyId, query.agg)
      const numberValue = toFiniteNumber(rawValue)
      const normalizedValue = numberValue !== null ? numberValue : (rawValue ?? null)
      return {
        index,
        row: {
          deviceId: context.deviceId,
          deviceName: context.deviceName,
          property: query.propertyId,
          propertyName,
          time: timeText,
          timestamp,
          value: normalizedValue,
          numberValue,
          formatValue: formatPropertyDisplayValue(null, normalizedValue, effectiveUnit),
          unit: effectiveUnit,
        } satisfies DevicePropertyHistoryRow,
      }
    })
    .sort((left, right) => {
      if (left.row.timestamp !== null && right.row.timestamp !== null) {
        return left.row.timestamp - right.row.timestamp
      }
      // 平台聚合接口默认按时间倒序返回，缺失时间戳时反转恢复时间正序。
      return right.index - left.index
    })
    .slice(-query.limit)
    .map(item => item.row)
}

function buildRealtimeResult(
  context: DevicePropertyContext,
  rows: DevicePropertyRealtimeRow[],
): DevicePropertyRealtimeResult {
  const cloned = rows.map(row => ({ ...row }))
  const first = cloned[0]
  return {
    deviceId: context.deviceId,
    deviceName: context.deviceName,
    property: first?.property ?? null,
    propertyName: first?.propertyName ?? null,
    value: first ? first.value : null,
    numberValue: first ? first.numberValue : null,
    formatValue: first ? first.formatValue : '--',
    unit: first ? first.unit : '',
    timestamp: first ? first.timestamp : null,
    items: cloned,
  }
}

function resolveTargetPropertyIds(
  context: DevicePropertyContext,
  requestedIds?: string[],
): string[] {
  if (requestedIds?.length) {
    return Array.from(new Set(requestedIds)).slice(0, MAX_REALTIME_PROPERTIES)
  }
  const focused = context.properties.filter(item => item.isKeyMetric)
  const source = focused.length ? focused : context.properties
  return source.slice(0, MAX_REALTIME_PROPERTIES).map(item => item.id)
}

function createEmptyRealtimeRow(
  context: DevicePropertyContext,
  propertyId: string,
  meta?: DevicePropertyMeta,
): DevicePropertyRealtimeRow {
  return {
    deviceId: context.deviceId,
    deviceName: context.deviceName,
    property: meta?.id || propertyId,
    propertyName: meta?.name || propertyId,
    value: null,
    numberValue: null,
    formatValue: '--',
    unit: meta?.unit || '',
    timestamp: null,
  }
}

function isPropertyValueEnvelope(value: unknown): value is UnknownRecord {
  if (!isRecord(value)) return false
  return 'property' in value || 'formatValue' in value || 'numberValue' in value
}

function extractDashboardPropertySample(entry: unknown): UnknownRecord | undefined {
  const entryRecord = asRecord(entry)
  const data = asRecord(entryRecord.data)
  const dataValue = data.value
  const nested = isPropertyValueEnvelope(dataValue) ? dataValue : undefined
  const property = textOrNull(data.property ?? nested?.property ?? nested?.id)
  if (!property) return undefined

  const sample: UnknownRecord = {
    property,
    propertyName: nested?.propertyName ?? data.propertyName,
    unit: nested?.unit ?? data.unit,
    formatValue: nested?.formatValue ?? data.formatValue,
    numberValue: nested?.numberValue ?? data.numberValue,
    timestamp: nested?.timestamp ?? data.timestamp ?? entryRecord.timestamp,
    createTime: nested?.createTime ?? data.createTime,
  }
  if (nested) {
    if ('value' in nested) sample.value = nested.value
  } else if ('value' in data) {
    sample.value = data.value
  }
  return sample
}

function applyPropertySampleToRow(
  target: DevicePropertyRealtimeRow,
  sample: UnknownRecord,
  meta?: DevicePropertyMeta,
): boolean {
  const timestamp = toTimestamp(sample.timestamp ?? sample.createTime)
  if (timestamp !== null && target.timestamp !== null && timestamp < target.timestamp) {
    return false
  }

  const hasRawValue = 'value' in sample && sample.value !== undefined
  const hasNumberValue = 'numberValue' in sample && sample.numberValue !== undefined
  const rawValue = hasRawValue ? sample.value : (hasNumberValue ? sample.numberValue : undefined)
  const explicitUnit = normalizeUnitSymbol(textOrNull(sample.unit))
  const unit = explicitUnit || meta?.unit || target.unit
  const propertyName = textOrNull(sample.propertyName) || meta?.name || target.propertyName
  const explicitFormat = textOrNull(sample.formatValue)
  const nextNumberValue = rawValue !== undefined ? toFiniteNumber(sample.numberValue ?? rawValue) : target.numberValue
  const nextFormatValue = rawValue !== undefined || explicitFormat !== null
    ? formatPropertyDisplayValue(explicitFormat, rawValue !== undefined ? rawValue : target.value, unit)
    : target.formatValue
  const nextValue = rawValue !== undefined ? rawValue : target.value
  const nextTimestamp = timestamp !== null ? timestamp : target.timestamp

  const changed = (
    target.propertyName !== propertyName
    || target.unit !== unit
    || target.timestamp !== nextTimestamp
    || target.numberValue !== nextNumberValue
    || target.formatValue !== nextFormatValue
    || !samePropertyValue(target.value, nextValue)
  )
  if (!changed) return false

  target.propertyName = propertyName
  target.unit = unit
  target.value = nextValue
  target.numberValue = nextNumberValue
  target.formatValue = nextFormatValue
  target.timestamp = nextTimestamp
  return true
}

function samePropertyValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    try {
      return JSON.stringify(left) === JSON.stringify(right)
    } catch {
      return false
    }
  }
  return false
}

function normalizeRealtimeWsPayload(payload: unknown, properties: string[]): UnknownRecord[] {
  const propertySet = new Map(properties.map(item => [item.toLowerCase(), item]))
  const parsed = parseJsonIfString(payload)
  const list = Array.isArray(parsed) ? parsed : [parsed]

  return list
    .flatMap((row): unknown[] => {
      const record = asRecord(row)
      if (Array.isArray(record.data)) return record.data
      if (Array.isArray(record.result)) return record.result
      const dataRecord = asRecord(record.data)
      const fromDataValue = expandPropertyMap(dataRecord.value, propertySet, record)
      if (fromDataValue.length) return fromDataValue
      const fromValue = expandPropertyMap(record.value, propertySet, record)
      if (fromValue.length) return fromValue
      const fromDirect = expandPropertyMap(record, propertySet, record)
      if (fromDirect.length) return fromDirect
      return [record]
    })
    .map((entry): UnknownRecord | undefined => {
      const record = asRecord(entry)
      const dataRecord = asRecord(record.data)
      const hasDataValue = 'value' in dataRecord
      const valueCandidate = hasDataValue ? dataRecord.value : record.value
      const valueEnvelope = isPropertyValueEnvelope(valueCandidate) ? valueCandidate : undefined

      // 优先读取外层显式 property，避免对象类型属性内部的 id/key 误判为属性标识。
      const property = textOrNull(
        dataRecord.property
        ?? record.property
        ?? valueEnvelope?.property
        ?? valueEnvelope?.id
        ?? record.id
        ?? record.key,
      )
      if (!property) return undefined

      const sample: UnknownRecord = {
        property,
        propertyName: valueEnvelope?.propertyName ?? dataRecord.propertyName ?? record.propertyName,
        unit: valueEnvelope?.unit ?? dataRecord.unit ?? record.unit,
        formatValue: valueEnvelope?.formatValue ?? dataRecord.formatValue ?? record.formatValue,
        numberValue: valueEnvelope?.numberValue ?? dataRecord.numberValue ?? record.numberValue,
        timestamp: valueEnvelope?.timestamp ?? dataRecord.timestamp ?? record.timestamp,
        createTime: valueEnvelope?.createTime ?? dataRecord.createTime ?? record.createTime,
      }
      if (valueEnvelope) {
        if ('value' in valueEnvelope) sample.value = valueEnvelope.value
      } else if (hasDataValue || 'value' in record) {
        sample.value = valueCandidate
      }
      return sample
    })
    .filter((item): item is UnknownRecord => Boolean(item))
}

function expandPropertyMap(
  candidate: unknown,
  propertySet: Map<string, string>,
  envelope: UnknownRecord,
): UnknownRecord[] {
  if (!isRecord(candidate)) return []
  if ('property' in candidate || 'id' in candidate || 'key' in candidate) return []
  const matched: UnknownRecord[] = []
  for (const [key, value] of Object.entries(candidate)) {
    const canonical = propertySet.get(key.toLowerCase())
    if (!canonical) continue
    const isNestedEnvelope = isRecord(value) && ('value' in value || 'formatValue' in value || 'numberValue' in value)
    matched.push({
      ...(isNestedEnvelope ? value : { value }),
      property: canonical,
      timestamp: asRecord(envelope.data).timestamp ?? envelope.timestamp,
    })
  }
  return matched
}

function resolveAggregationValue(
  record: UnknownRecord,
  propertyId: string,
  agg: DevicePropertyHistoryAgg,
): unknown {
  const lowerAgg = agg.toLowerCase()
  const candidates = [
    'value',
    propertyId,
    `${propertyId}_${agg}`,
    `${propertyId}$${agg}`,
    `${propertyId}_${lowerAgg}`,
    `${propertyId}$${lowerAgg}`,
    agg,
    lowerAgg,
    'numberValue',
  ]
  for (const key of candidates) {
    const value = record[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

function resolveAdaptiveInterval(startTime: number, endTime: number): DevicePropertyHistoryInterval {
  const span = Math.max(0, endTime - startTime)
  if (span <= 2 * 60 * 60 * 1000) return '5m'
  if (span <= 24 * 60 * 60 * 1000) return '1h'
  if (span <= 7 * 24 * 60 * 60 * 1000) return '6h'
  return '1d'
}

function normalizeUnitSymbol(raw: string | null): string {
  if (!raw) return ''
  if (Object.prototype.hasOwnProperty.call(STANDARD_UNIT_SYMBOLS, raw)) {
    return STANDARD_UNIT_SYMBOLS[raw]
  }
  return raw
}

function resolveDefinitionUnit(valueType: UnknownRecord): string {
  for (const key of ['unitName', 'unitText', 'unitLabel']) {
    const explicit = textOrNull(valueType[key])
    if (explicit) return explicit
  }
  if (typeof valueType.unit === 'string') {
    return normalizeUnitSymbol(textOrNull(valueType.unit))
  }
  const nested = asRecord(valueType.unit)
  for (const key of ['symbol', 'text', 'name', 'label']) {
    const explicit = textOrNull(nested[key])
    if (explicit) return explicit
  }
  return normalizeUnitSymbol(textOrNull(nested.id))
}

function formatPropertyDisplayValue(
  explicitFormat: string | null,
  rawValue: unknown,
  unit: string,
): string {
  if (explicitFormat !== null) {
    if (!unit || explicitFormat.endsWith(unit)) return explicitFormat
    // 后端已带单位或枚举文本时不再拼接单位，避免出现“25°C℃”或“开启℃”。
    if (!PURE_NUMERIC_TEXT_RE.test(explicitFormat)) return explicitFormat
    return `${explicitFormat}${unit}`
  }
  if (rawValue === undefined || rawValue === null || rawValue === '') return '--'
  if (typeof rawValue === 'object') {
    try {
      return JSON.stringify(rawValue)
    } catch {
      return String(rawValue)
    }
  }
  const textValue = String(rawValue)
  if (!unit || textValue.endsWith(unit)) return textValue
  if (typeof rawValue === 'boolean') return textValue
  return `${textValue}${unit}`
}

function formatTimestampText(timestamp: number | null): string {
  if (timestamp === null) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function assertResponseSuccess(response: unknown, fallbackMessage: string) {
  if (!isRecord(response)) return
  if (response.success === false || (response.status !== undefined && Number(response.status) !== 200)) {
    throw new Error(textOrNull(response.message) || fallbackMessage)
  }
}

function unwrapResult(value: unknown): unknown {
  return isRecord(value) && 'result' in value ? value.result : value
}

function extractRows(value: unknown): UnknownRecord[] {
  if (Array.isArray(value)) return value.filter(isRecord)
  const record = asRecord(value)
  const rows = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.records)
      ? record.records
      : []
  return rows.filter(isRecord)
}

function parseJsonIfString(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function toTimestamp(value: unknown): number | null {
  const raw = isRecord(value) ? value.value : value
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 1_000_000_000_000) return raw
    if (raw > 1_000_000_000) return raw * 1000
    return raw
  }
  const text = String(raw).trim()
  if (!text) return null
  if (/^\d+$/.test(text)) {
    const numeric = Number(text)
    if (!Number.isFinite(numeric)) return null
    if (numeric > 1_000_000_000_000) return numeric
    if (numeric > 1_000_000_000) return numeric * 1000
    return numeric
  }
  // 显式按本地时间解析 YYYY-MM-DD[ HH:mm:ss]，兼容 Safari/WebKit 并与按天/按时口径一致。
  const localMatch = LOCAL_DATE_TIME_RE.exec(text)
  if (localMatch) {
    const [, y, m, d, hh = '0', mm = '0', ss = '0', ms = '0'] = localMatch
    const parsedLocal = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
      Number(ms.padEnd(3, '0')),
    ).getTime()
    return Number.isFinite(parsedLocal) ? parsedLocal : null
  }
  const parsed = Date.parse(text)
  return Number.isFinite(parsed) ? parsed : null
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const num = Number(trimmed)
    return Number.isFinite(num) ? num : null
  }
  return null
}

function textOrNull(value: unknown): string | null {
  if (value === undefined || value === null) return null
  const str = String(value).trim()
  return str || null
}

function asRecord(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {}
}

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
