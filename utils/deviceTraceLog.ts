/**
 * TraceLog 两个领域会话共用的纯数据工具。
 * 这里只处理载荷解析、时间轴格式化和容量裁剪，不持有 Vue 状态、订阅或设备上下文。
 * 文案和环境值由调用方继续注入，生命周期仍由各自 Hook 负责。
 */
import { readTraceObservation, type TraceObservation } from './deviceTraceObservation'

export type TraceLogEventShape = {
  key?: string
  traceId?: string
  type?: string
  logLevel?: string
  operation?: string
  observation?: TraceObservation
  startTime?: number
  endTime?: number
  startTimeNano?: string | number | bigint
  endTimeNano?: string | number | bigint
  detail?: string
  message?: string
  error?: boolean
  upstream?: boolean
  downstream?: boolean
  [key: string]: unknown
}

export type TraceLogGroupShape<E extends TraceLogEventShape = TraceLogEventShape> = {
  key: string
  traceId: string
  traceIds?: string[]
  messageId?: string
  upstream?: boolean
  downstream?: boolean
  version?: number
  events: E[]
}

type Dict = Record<string, unknown>

export const MAX_TRACE_GROUPS = 200
export const MAX_EVENTS_PER_TRACE_GROUP = 300
export const MAX_REASONABLE_SPAN_NS = 3600n * 1_000_000_000n

function isPlainObject(value: unknown): value is Dict {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function firstNonEmptyString(values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

export function normalizeTraceKey(value: unknown): string | undefined {
  if (value == null) return undefined
  const text = String(value).trim()
  return text ? text.toLowerCase() : undefined
}

function toDisplayText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  return safeStringify(value)
}

function tryParseJsonObject(value: unknown): Dict | undefined {
  if (isPlainObject(value)) return value
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text || (text[0] !== '{' && text[0] !== '[')) return undefined
  try {
    const parsed = JSON.parse(text) as unknown
    return isPlainObject(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

export function formatTraceSessionAddress(session: unknown): string {
  if (session == null) return ''
  if (typeof session === 'string') return session.trim()
  if (!isPlainObject(session)) return ''
  const address = session.address ?? session.serverAddress ?? session.remoteAddress
  if (typeof address === 'string') return address.trim()
  return address != null && typeof address !== 'object' ? String(address).trim() : ''
}

function extractPayloadText(attrs: Dict | undefined): string {
  if (!attrs) return ''
  const message = toDisplayText(attrs.message)
  const response = toDisplayText(attrs.response)
  if (message && response) return `${message}\n\n${response}`
  if (message) return message
  if (response) return response
  return firstNonEmptyString([toDisplayText(attrs.payload), toDisplayText(attrs.request)]) || ''
}

function extractErrorText(events: unknown): string | undefined {
  if (!isPlainObject(events)) return undefined
  const readError = (object: Dict): string | undefined => {
    const attrs = isPlainObject(object.attributes) ? object.attributes : object
    return firstNonEmptyString([
      attrs.exception_message,
      attrs.exceptionMessage,
      attrs.message,
      attrs.reason,
      attrs.exception_stacktrace,
      attrs.stackTrace,
      attrs.stacktrace,
    ])
  }
  const direct = readError(events)
  if (direct) return direct
  for (const value of Object.values(events)) {
    if (isPlainObject(value)) {
      const hit = readError(value)
      if (hit) return hit
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isPlainObject(item)) {
          const hit = readError(item)
          if (hit) return hit
        }
      }
    }
  }
  return undefined
}

export function normalizeTraceDetail(detail: unknown): { detailText: string; fallbackMessage?: string } {
  if (detail == null) return { detailText: '' }
  if (typeof detail === 'string') return { detailText: detail }
  if (!isPlainObject(detail)) return { detailText: '' }

  const attrs = isPlainObject(detail.attrs)
    ? detail.attrs
    : isPlainObject(detail.attributes)
      ? detail.attributes
      : undefined
  const fallbackMessage = extractErrorText(detail.events)
  if (attrs?.session != null) {
    return { detailText: formatTraceSessionAddress(attrs.session), fallbackMessage }
  }
  return { detailText: extractPayloadText(attrs), fallbackMessage }
}

function pickMessageIdFromPayloadLike(object: Dict | undefined): string | undefined {
  if (!object) return undefined
  const direct = normalizeTraceKey(firstNonEmptyString([object.messageId, object.message_id, object.msgId]))
  if (direct) return direct
  const headers = tryParseJsonObject(object.headers)
  const fromHeaders = normalizeTraceKey(firstNonEmptyString([headers?.messageId, headers?.message_id, headers?.msgId]))
  if (fromHeaders) return fromHeaders
  const message = tryParseJsonObject(object.message)
  return normalizeTraceKey(firstNonEmptyString([message?.messageId, message?.message_id, message?.msgId]))
}

export function extractTraceMessageId(detail: unknown, payload: TraceLogEventShape): string | undefined {
  const direct = normalizeTraceKey(firstNonEmptyString([payload.messageId, payload.message_id, payload.msgId]))
  if (direct) return direct
  if (isPlainObject(detail)) {
    const self = pickMessageIdFromPayloadLike(detail)
    if (self) return self
    const attrs = isPlainObject(detail.attrs)
      ? detail.attrs
      : isPlainObject(detail.attributes)
        ? detail.attributes
        : undefined
    if (attrs) {
      const fromAttrs = pickMessageIdFromPayloadLike(attrs)
      if (fromAttrs) return fromAttrs
      const fromMessage = pickMessageIdFromPayloadLike(tryParseJsonObject(attrs.message))
      if (fromMessage) return fromMessage
      const fromResponse = pickMessageIdFromPayloadLike(tryParseJsonObject(attrs.response))
      if (fromResponse) return fromResponse
    }
  }
  const detailObject = tryParseJsonObject(detail)
  return detailObject ? pickMessageIdFromPayloadLike(detailObject) : undefined
}

export function normalizeTraceLogLevel(level?: string | null): string {
  if (level == null || level === '') return ''
  const text = String(level).trim()
  return text ? text.toUpperCase() : ''
}

export function resolveTraceLogLevel(payload: unknown): string {
  if (!isPlainObject(payload)) return ''
  const raw = payload.logLevel ?? payload.log_level ?? payload.level
  return typeof raw === 'string' && raw.trim() ? normalizeTraceLogLevel(raw) : ''
}

export function normalizeTraceEventFields(
  payload: TraceLogEventShape,
  detail: unknown = payload.detail,
): {
  detail: string
  observation?: TraceObservation
  message?: string
  messageId?: string
  logLevel?: string
} {
  const messageId = extractTraceMessageId(detail, payload)
  const normalized = normalizeTraceDetail(detail)
  const message = firstNonEmptyString([payload.message, payload.errorMessage, normalized.fallbackMessage])
  const logLevel = resolveTraceLogLevel(payload)
  return {
    detail: normalized.detailText,
    observation: readTraceObservation(detail, payload.observation),
    ...(messageId ? { messageId } : {}),
    ...(message ? { message } : {}),
    ...(logLevel ? { logLevel } : {}),
  }
}

export function parseTraceNano(value: unknown): bigint | null {
  if (value == null || value === '') return null
  if (typeof value === 'bigint') return value === 0n ? null : value
  try {
    const text = typeof value === 'string' ? value.trim() : String(value)
    if (!text || text === 'NaN') return null
    const result = BigInt(text)
    return result === 0n ? null : result
  } catch {
    return null
  }
}

function eventSortKeyNs(event: TraceLogEventShape): bigint {
  const startNano = parseTraceNano(event.startTimeNano)
  if (startNano != null) return startNano
  if (event.startTime != null && !Number.isNaN(event.startTime) && event.startTime > 0) {
    return BigInt(Math.trunc(event.startTime)) * 1_000_000n
  }
  const endNano = parseTraceNano(event.endTimeNano)
  if (endNano != null) return endNano
  if (event.endTime != null && !Number.isNaN(event.endTime) && event.endTime > 0) {
    return BigInt(Math.trunc(event.endTime)) * 1_000_000n
  }
  return 0n
}

export function compareTraceLogEvents(a: TraceLogEventShape, b: TraceLogEventShape): number {
  const left = eventSortKeyNs(a)
  const right = eventSortKeyNs(b)
  return left < right ? -1 : left > right ? 1 : 0
}

export function eventMaxTraceTimeMs(event: TraceLogEventShape): number {
  const values: number[] = []
  const startNano = parseTraceNano(event.startTimeNano)
  const endNano = parseTraceNano(event.endTimeNano)
  if (startNano != null) values.push(Number(startNano / 1_000_000n))
  if (endNano != null) values.push(Number(endNano / 1_000_000n))
  if (event.startTime != null && event.startTime > 0) values.push(event.startTime)
  if (event.endTime != null && event.endTime > 0) values.push(event.endTime)
  return values.length ? Math.max(...values) : 0
}

function trimDurationNumber(value: number): string {
  const text = value.toFixed(3).replace(/\.?0+$/, '')
  return text || '0'
}

export function formatTraceDuration(event: TraceLogEventShape): string {
  const startNano = parseTraceNano(event.startTimeNano)
  const endNano = parseTraceNano(event.endTimeNano)
  if (startNano != null && endNano != null) {
    const delta = endNano - startNano
    const absolute = delta < 0n ? -delta : delta
    if (delta > 0n && absolute <= MAX_REASONABLE_SPAN_NS) {
      if (absolute >= 1_000_000_000n) return `${trimDurationNumber(Number(absolute) / 1e9)}s`
      if (absolute >= 1_000_000n) return `${trimDurationNumber(Number(absolute) / 1e6)}ms`
      if (absolute >= 1_000n) return `${trimDurationNumber(Number(absolute) / 1e3)}µs`
      return `${absolute}ns`
    }
  }
  if (
    event.startTime != null &&
    event.endTime != null &&
    !Number.isNaN(event.startTime) &&
    !Number.isNaN(event.endTime) &&
    event.endTime > event.startTime
  ) {
    const delta = Math.trunc(event.endTime - event.startTime)
    return delta >= 1000 ? `${trimDurationNumber(delta / 1000)}s` : `${delta}ms`
  }
  return ''
}

export function trimTraceGroupEvents<E extends TraceLogEventShape>(events: E[]): E[] {
  if (events.length <= MAX_EVENTS_PER_TRACE_GROUP) return events
  return [...events].sort(compareTraceLogEvents).slice(-MAX_EVENTS_PER_TRACE_GROUP)
}

export function trimTraceGroups<E extends TraceLogGroupShape>(groups: E[]): E[] {
  if (groups.length <= MAX_TRACE_GROUPS) return groups
  return [...groups]
    .map((group) => ({ group, last: group.events.reduce((max, event) => Math.max(max, eventMaxTraceTimeMs(event)), 0) }))
    .sort((left, right) => right.last - left.last)
    .slice(0, MAX_TRACE_GROUPS)
    .map(({ group }) => group)
}

export function traceEventFingerprint(event: TraceLogEventShape): string {
  const core = [
    event.type || '',
    event.operation || '',
    String(event.startTimeNano ?? ''),
    String(event.endTimeNano ?? ''),
    String(event.startTime ?? ''),
    String(event.endTime ?? ''),
    String(event.messageId ?? ''),
    event.message || '',
    event.detail || '',
    JSON.stringify(event.observation || {}),
  ].join('|')
  const span = firstNonEmptyString([event.spanId, event.span_id])
  return span ? `${span}|${core}` : core
}

export function dedupeTraceEvents<E extends TraceLogEventShape>(events: E[]): E[] {
  const seen = new Set<string>()
  return events.filter((event) => {
    const fingerprint = traceEventFingerprint(event)
    if (seen.has(fingerprint)) return false
    seen.add(fingerprint)
    return true
  })
}

export function normalizeTraceIdText(value: unknown): string {
  return String(value ?? '').replace(/[^0-9a-fA-F]/g, '').toLowerCase()
}

export function collectTraceIds(...values: Array<string | undefined | string[] | null>): string[] {
  const ids = new Set<string>()
  for (const value of values) {
    const list = Array.isArray(value) ? value : [value]
    for (const item of list) {
      const normalized = normalizeTraceIdText(item)
      if (normalized) ids.add(normalized)
    }
  }
  return [...ids]
}

export function hasTraceSpanRelation<E extends TraceLogEventShape>(
  left: TraceLogGroupShape<E>,
  right: TraceLogGroupShape<E>,
): boolean {
  const leftSpan = new Set<string>()
  const leftParent = new Set<string>()
  const rightSpan = new Set<string>()
  const rightParent = new Set<string>()
  const collect = (events: E[], span: Set<string>, parent: Set<string>) => {
    for (const event of events) {
      const current = firstNonEmptyString([event.spanId, event.span_id])
      const parentId = firstNonEmptyString([event.parentSpanId, event.parent_span_id])
      if (current) span.add(current)
      if (parentId) parent.add(parentId)
    }
  }
  collect(left.events, leftSpan, leftParent)
  collect(right.events, rightSpan, rightParent)
  if (!leftSpan.size || !rightSpan.size) return false
  for (const span of leftSpan) if (rightParent.has(span)) return true
  for (const span of rightSpan) if (leftParent.has(span)) return true
  return false
}
