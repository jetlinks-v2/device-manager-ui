import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { formatApiTime } from '../../services/iotDeviceDetailReal.service'
import {
  compareIotTraceEvents,
  formatIotTraceEventDuration,
  formatIotTraceEventTime,
  iotTraceGroupLastTime,
  type IotTraceEventItem,
  type IotTraceGroup,
} from './useIotDeviceTraceLog'
import type {
  TraceProps,
  TraceGroupView,
  DeviceMessageInfo,
  TracePropertyRow,
  PayloadSectionRow,
} from './iotDeviceTrace.types'
import { traceObservationStepLabel } from '../../../../../utils/deviceTraceObservation'

/** useIotDeviceTracePresentation 管理独立的设备调试状态。 */
export function useIotDeviceTracePresentation(props: Readonly<TraceProps>) {
  const { t: $t } = useI18n()
  const OPERATION_LABELS = computed<Record<string, string>>(() => ({
    connection: $t('IotDeviceDetail.trace.operation.connection'),
    disconnect: $t('IotDeviceDetail.trace.operation.disconnect'),
    sessionCreated: $t('IotDeviceDetail.trace.operation.sessionCreated'),
    sessionClosed: $t('IotDeviceDetail.trace.operation.sessionClosed'),
    auth: $t('IotDeviceDetail.trace.operation.auth'),
    principal: $t('IotDeviceDetail.trace.operation.principal'),
    decode: $t('IotDeviceDetail.trace.operation.decode'),
    encode: $t('IotDeviceDetail.trace.operation.encode'),
    request: $t('IotDeviceDetail.trace.operation.request'),
    response: $t('IotDeviceDetail.trace.operation.response'),
    downstream: $t('IotDeviceDetail.trace.operation.downstream'),
    upstream: $t('IotDeviceDetail.trace.operation.upstream'),
    handle: $t('IotDeviceDetail.trace.operation.handle'),
    log: $t('IotDeviceDetail.trace.operation.log'),
  }))
  const MESSAGE_TYPE_LABELS = computed<Record<string, string>>(() => ({
    REPORT_PROPERTY: $t('IotDeviceDetail.trace.messageType.reportProperty'),
    READ_PROPERTY: $t('IotDeviceDetail.trace.messageType.readProperty'),
    READ_PROPERTY_REPLY: $t('IotDeviceDetail.trace.messageType.readPropertyReply'),
    WRITE_PROPERTY: $t('IotDeviceDetail.trace.messageType.writeProperty'),
    WRITE_PROPERTY_REPLY: $t('IotDeviceDetail.trace.messageType.writePropertyReply'),
    INVOKE_FUNCTION: $t('IotDeviceDetail.trace.messageType.invokeFunction'),
    INVOKE_FUNCTION_REPLY: $t('IotDeviceDetail.trace.messageType.invokeFunctionReply'),
    EVENT: $t('IotDeviceDetail.trace.messageType.event'),
    EVENT_REPORT: $t('IotDeviceDetail.trace.messageType.event'),
    ONLINE: $t('IotDeviceDetail.trace.messageType.online'),
    OFFLINE: $t('IotDeviceDetail.trace.messageType.offline'),
    REGISTER: $t('IotDeviceDetail.trace.messageType.register'),
    CHILD: $t('IotDeviceDetail.trace.messageType.child'),
    CHILD_DEVICE_MESSAGE: $t('IotDeviceDetail.trace.messageType.child'),
  }))
  const MESSAGE_TYPE_NORMALIZE: Record<string, string> = {
    EVENT_REPORT: 'EVENT',
    CHILD_DEVICE_MESSAGE: 'CHILD',
  }
  function operationLabel(operation?: string) {
    if (!operation) return $t('IotDeviceDetail.trace.operation.traceEvent')
    return OPERATION_LABELS.value[operation] || operation
  }
  function normalizeMessageType(raw?: unknown) {
    if (!raw) return ''
    const key = String(raw)
      .trim()
      .replace(/[\s-]+/g, '_')
      .toUpperCase()
    return MESSAGE_TYPE_NORMALIZE[key] || key
  }
  function messageTypeLabel(raw?: string) {
    const key = normalizeMessageType(raw)
    return key ? MESSAGE_TYPE_LABELS.value[key] || key : ''
  }
  function tryParseJson(text: string) {
    const value = text.trim()
    if (!value || (value[0] !== '{' && value[0] !== '[')) return undefined
    try {
      return JSON.parse(value)
    } catch {
      return undefined
    }
  }
  function payloadSections(detail?: string) {
    if (!detail) return []
    const sections = String(detail)
      .split(/\n{2,}/)
      .map((item) => item.trim())
      .filter(Boolean)
    return sections.length ? sections : [String(detail)]
  }
  function formatPayloadSection(section: string): PayloadSectionRow {
    const text = String(section)
    const parsed = tryParseJson(text)
    if (parsed !== undefined) {
      return {
        text: JSON.stringify(parsed, null, 2),
        format: 'json',
        label: 'JSON',
      }
    }
    return {
      text,
      format: 'text',
      label: $t('IotDeviceDetail.trace.text'),
    }
  }
  function payloadSectionRows(detail?: string): PayloadSectionRow[] {
    return payloadSections(detail).map(formatPayloadSection)
  }
  function parseDeviceMessageFromDetail(detail?: string): DeviceMessageInfo | undefined {
    if (!detail) return undefined
    for (const section of payloadSections(detail)) {
      const parsed = tryParseJson(section)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
      const messageType = normalizeMessageType(parsed.messageType || parsed.message_type || parsed.message?.messageType)
      if (!messageType) continue
      return {
        messageType,
        deviceId: parsed.deviceId,
        properties:
          parsed.properties && typeof parsed.properties === 'object' && !Array.isArray(parsed.properties)
            ? parsed.properties
            : undefined,
        propertyIds: Array.isArray(parsed.properties)
          ? parsed.properties.filter((item: unknown) => typeof item === 'string')
          : Array.isArray(parsed.propertyIds)
            ? parsed.propertyIds.filter((item: unknown) => typeof item === 'string')
            : undefined,
        functionId: parsed.functionId,
        inputs: parsed.inputs,
        event: parsed.event,
      }
    }
    return undefined
  }
  function eventMessageInfo(event: IotTraceEventItem): DeviceMessageInfo | undefined {
    const fromFields = normalizeMessageType(
      (event as Record<string, unknown>).messageType || (event as Record<string, unknown>).message_type,
    )
    if (fromFields) return { messageType: fromFields }
    return parseDeviceMessageFromDetail(event.detail)
  }
  function pickMessageType(events: IotTraceEventItem[]) {
    for (const event of events) {
      const info = eventMessageInfo(event)
      if (info?.messageType) return info.messageType
    }
    return ''
  }
  function propertyName(id: string) {
    return props.properties.find((item) => item.identifier === id)?.name || id
  }
  function formatPayloadValue(value: unknown) {
    if (value == null) return '-'
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value)
      } catch {
        return String(value)
      }
    }
    return String(value)
  }
  function propertyRows(event: IotTraceEventItem): TracePropertyRow[] {
    const info = eventMessageInfo(event)
    if (!info?.properties) return []
    return Object.entries(info.properties).map(([id, value]) => ({
      id,
      name: propertyName(id),
      value: formatPayloadValue(value),
    }))
  }
  function deviceHintParts(event: IotTraceEventItem) {
    const info = eventMessageInfo(event)
    if (!info) return { primary: '', suffix: '' }
    const primary = messageTypeLabel(info.messageType)
    if (info.properties) {
      const count = Object.keys(info.properties).length
      return { primary, suffix: count ? $t('IotDeviceDetail.trace.propertyCount', { count }) : '' }
    }
    if (info.propertyIds?.length)
      return { primary, suffix: $t('IotDeviceDetail.trace.propertyCount', { count: info.propertyIds.length }) }
    if (info.functionId) return { primary, suffix: info.functionId }
    if (info.event) return { primary, suffix: info.event }
    return { primary, suffix: '' }
  }
  function rawPayloadPreview(events: IotTraceEventItem[]) {
    const preferred = [...events].reverse().find((event) => {
      if (!event.detail) return false
      return ['decode', 'encode', 'request', 'response'].includes(String(event.operation))
    })
    const raw = preferred?.detail || [...events].reverse().find((event) => event.detail)?.detail
    if (!raw) return '-'
    const firstLine = String(raw)
      .split(/\r?\n/)
      .find((line) => line.trim())
    return firstLine?.trim() || '-'
  }
  function groupElapsed(events: IotTraceEventItem[]) {
    const starts = events.map((event) => Number(event.startTime || 0)).filter((item) => item > 0)
    const ends = events.map((event) => Number(event.endTime || event.startTime || 0)).filter((item) => item > 0)
    if (!starts.length || !ends.length) return ''
    const elapsed = Math.max(...ends) - Math.min(...starts)
    if (!Number.isFinite(elapsed) || elapsed < 0) return ''
    if (elapsed >= 1000) return `${(elapsed / 1000).toFixed(3).replace(/\.?0+$/, '')}s`
    return `${Math.round(elapsed)}ms`
  }
  function resolveDirection(group: IotTraceGroup): 'uplink' | 'downlink' {
    if (typeof group.upstream === 'boolean') return group.upstream ? 'uplink' : 'downlink'
    if (typeof group.downstream === 'boolean') return group.downstream ? 'downlink' : 'uplink'
    const sorted = [...group.events].sort(compareIotTraceEvents)
    const first = sorted.find((event) => event.type !== 'log') || sorted[0]
    if (first?.operation === 'request' || first?.operation === 'encode' || first?.downstream) return 'downlink'
    return 'uplink'
  }
  function resolveTraceTitle(events: IotTraceEventItem[]) {
    const chain = events
      .filter((event) => event.type !== 'log')
      .map((event) => traceObservationStepLabel(event, operationLabel, $t))
      .filter(Boolean)
      .join(' → ')
    const type = messageTypeLabel(pickMessageType(events))
    if (chain && type) return `${chain} · ${type}`
    return chain || type || $t('IotDeviceDetail.trace.message')
  }
  function buildTraceGroupView(group: IotTraceGroup): TraceGroupView {
    const events = [...group.events].sort(compareIotTraceEvents)
    const spanCount = events.filter((event) => event.type !== 'log').length
    const logCount = events.filter((event) => event.type === 'log').length
    return {
      key: group.key,
      traceId: group.traceId,
      direction: resolveDirection(group),
      title: resolveTraceTitle(events),
      preview: rawPayloadPreview(events),
      hasError: events.some((event) => event.error),
      lastTime: iotTraceGroupLastTime(group),
      spanCount,
      logCount,
      elapsed: groupElapsed(events),
      events,
      source: group,
    }
  }
  function formatTime(value: unknown) {
    return formatApiTime(value, '-')
  }
  function formatEventTime(event: IotTraceEventItem) {
    return formatIotTraceEventTime(event)
  }
  function formatEventDuration(event: IotTraceEventItem) {
    return formatIotTraceEventDuration(event)
  }
  function formatShortTime(value: unknown) {
    const full = formatTime(value)
    return full.length > 8 ? full.slice(-8) : full
  }

  return {
    operationLabel,
    payloadSectionRows,
    propertyRows,
    deviceHintParts,
    buildTraceGroupView,
    formatTime,
    formatEventTime,
    formatEventDuration,
    formatShortTime,
  }
}
