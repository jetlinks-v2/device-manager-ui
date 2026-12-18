import type { TraceEventItem, TraceGroup } from './composables/useDeviceTraceLog'
import {
  computeGroupWallElapsedMs,
  createTraceOperationLabel,
  formatDisplayEventTime,
  formatTraceDurationParen,
  formatWallElapsedLabel,
} from './traceOperationLabels'
import { antTagColorForLogLevel, normalizeLogLevel } from './traceLogLevel'
import { sortedEvents, summarizeTraceGroup } from './traceListUtils'
import {
  countPropertyEntriesFromDeviceInfo,
  extractAttrsSessionFromTraceDetail,
  formatSessionAddressDisplay,
  formatSessionAttrsDisplay,
  getFirstSectionPayloadMeta,
  isEventRelatedMessage,
  isPropertyRelatedMessage,
  parseFirstSectionDevicePayload,
} from './tracePayloadFormat'
import type { TracePayloadFormat } from './tracePayloadFormat'
import { useInstanceStore } from '../../../../../store/instance'
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { traceObservationStepLabel } from '../../../../../utils/deviceTraceObservation'

export type TraceChainDetailDrawerProps = {
  open: boolean
  group: TraceGroup | null
  deviceId?: string
}
export type TraceChainDetailDrawerEvents = {
  (e: 'update:open', v: boolean): void
}

/** 管理TraceChainDetailDrawer的响应式展示状态与交互。 */
export function useTraceChainDetailDrawer(
  props: Readonly<TraceChainDetailDrawerProps>,
  emit: TraceChainDetailDrawerEvents,
) {
  const { t: $t } = useI18n()
  const instanceStore = useInstanceStore()
  const thingMetadata = computed(() => {
    // 从外部通信记录打开时，全局实例可能仍指向上一台设备。
    if (props.deviceId && instanceStore.current?.id !== props.deviceId) return {}
    try {
      return JSON.parse(instanceStore.current?.metadata || '{}') as {
        events?: { id: string; name: string }[]
      }
    } catch {
      return {}
    }
  })
  function eventDisplayName(id: string): string {
    const e = thingMetadata.value.events?.find((x) => x.id === id)
    return e?.name || id
  }
  const drawerWidth = computed(() => {
    if (typeof window === 'undefined') return 720
    return Math.min(720, window.innerWidth - 48)
  })
  const labelOp = createTraceOperationLabel($t)
  const summary = computed(() => {
    if (!props.group) {
      return {
        hasError: false,
        isUpstream: null as boolean | null,
        spanCount: 0,
        logCount: 0,
      }
    }
    return summarizeTraceGroup(props.group, labelOp, $t)
  })
  const groupWallElapsedLabel = computed(() => {
    if (!props.group?.events?.length) return ''
    const ms = computeGroupWallElapsedMs(props.group.events)
    if (ms == null) return ''
    return formatWallElapsedLabel(ms)
  })
  const eventsSorted = computed(() => (props.group ? sortedEvents(props.group) : []))
  const panelActiveKeys = reactive<Record<string, string[]>>({})
  const LAZY_STEP_THRESHOLD = 20
  function stepPanelExpanded(evKey: string): boolean {
    return panelActiveKeys[evKey]?.includes(evKey) === true
  }
  watch(
    () => props.group,
    (g) => {
      Object.keys(panelActiveKeys).forEach((k) => {
        delete panelActiveKeys[k]
      })
      if (g) {
        const evs = sortedEvents(g)
        const collapseDefault = evs.length > LAZY_STEP_THRESHOLD
        evs.forEach((e) => {
          panelActiveKeys[e.key] = collapseDefault ? [] : [e.key]
        })
      }
    },
    { immediate: true },
  )
  function payloadTagColor(detail: string): string {
    const { format } = getFirstSectionPayloadMeta(detail)
    const map: Partial<Record<TracePayloadFormat, string>> = {
      hex_dump: 'purple',
      hex_plain: 'purple',
      json: 'geekblue',
      json_device: 'blue',
      http: 'orange',
      mqtt_like: 'cyan',
      text: 'default',
    }
    return map[format] || 'default'
  }
  function payloadFormatLabel(detail: string): string {
    const { format } = getFirstSectionPayloadMeta(detail)
    return $t(`InstanceDeviceAccess.payloadFormat.${format}`)
  }
  function showPayloadFormatTag(detail: string | undefined, operation?: string): boolean {
    if (!detail) return false
    const { format } = getFirstSectionPayloadMeta(detail)
    if (operation === 'handle' && format === 'json_device') return false
    return true
  }
  function deviceHintParts(detail: string | undefined): { primary: string; suffix: string } {
    if (!detail) return { primary: '', suffix: '' }
    const hit = parseFirstSectionDevicePayload(detail)
    if (!hit) {
      const { format, messageType } = getFirstSectionPayloadMeta(detail)
      if (format !== 'json_device' || !messageType) return { primary: '', suffix: '' }
      const mtKey = `InstanceDeviceAccess.msgType.${messageType}`
      const mtTr = $t(mtKey)
      const primary = mtTr !== mtKey ? mtTr : messageType
      return { primary, suffix: '' }
    }
    const { info } = hit
    const mtKey = `InstanceDeviceAccess.msgType.${info.messageType}`
    const mtTr = $t(mtKey)
    const mtLabel = mtTr !== mtKey ? mtTr : info.messageType

    if (isPropertyRelatedMessage(info)) {
      const n = countPropertyEntriesFromDeviceInfo(info)
      if (n > 0) {
        return {
          primary: mtLabel,
          suffix: $t('InstanceDeviceAccess.traceTitle.propertyCount', { n }),
        }
      }
      return { primary: mtLabel, suffix: '' }
    }

    if (isEventRelatedMessage(info) && info.event) {
      const name = eventDisplayName(info.event)
      return {
        primary: mtLabel,
        suffix: `${name}(${info.event})`,
      }
    }

    return { primary: mtLabel, suffix: '' }
  }
  function logLevelTagText(ev: { logLevel?: string }): string {
    const lv = normalizeLogLevel(ev.logLevel)
    return lv || $t('InstanceDeviceAccess.952800-10')
  }
  function logLevelTagColor(ev: { logLevel?: string }): string {
    const lv = normalizeLogLevel(ev.logLevel)
    return lv ? antTagColorForLogLevel(lv) : 'default'
  }
  const SESSION_RELATED_OPERATIONS = new Set(['connection', 'disconnect', 'sessionCreated', 'sessionClosed'])
  function isLikelyHexOrBinaryPayload(t: string): boolean {
    const s = t.trim()
    if (s.length < 32) return false
    return /^[0-9a-fA-F\s]+$/i.test(s)
  }
  function sessionBlockText(ev: TraceEventItem): string | null {
    const detail = ev.detail
    if (!detail?.trim()) return null
    if (ev.type === 'log') return null

    const op = ev.operation

    const fromAttrs = extractAttrsSessionFromTraceDetail(detail)
    if (fromAttrs != null) {
      const line = formatSessionAddressDisplay(fromAttrs).trim()
      if (line) return line
      if (op && SESSION_RELATED_OPERATIONS.has(op)) {
        const full = formatSessionAttrsDisplay(fromAttrs).trim()
        if (full) return full
      }
    }

    const t = detail.trim()
    if (t.startsWith('{') || t.startsWith('[')) return null

    if (op && SESSION_RELATED_OPERATIONS.has(op)) {
      if (t.length <= 512 && !/\r|\n/.test(t) && !isLikelyHexOrBinaryPayload(t)) {
        return t
      }
    }
    return null
  }
  function hidePayloadWhenSessionLineShown(ev: TraceEventItem): boolean {
    const line = sessionBlockText(ev)
    const d = ev.detail?.trim()
    return !!(line && d === line)
  }
  function resolveTraceErrorText(ev: Record<string, any>): string {
    if (!ev?.error) return ''
    const direct = [ev.errorMessage, ev.message, ev.reason, ev.cause, ev.exception, ev.stackTrace].find(
      (v) => typeof v === 'string' && v.trim(),
    )
    if (direct) return String(direct).trim()

    const d = ev.detail
    if (typeof d === 'string' && d.trim()) {
      const t = d.trim()
      try {
        const parsed = JSON.parse(t) as Record<string, unknown>
        const fromJson = [parsed.errorMessage, parsed.message, parsed.reason, parsed.cause, parsed.exception].find(
          (v) => typeof v === 'string' && String(v).trim(),
        )
        if (fromJson) return String(fromJson).trim()
      } catch {
        // detail 不是 JSON 时忽略
      }
    }
    return ''
  }
  return {
    traceObservationStepLabel,
    formatDisplayEventTime,
    formatTraceDurationParen,
    $t,
    drawerWidth,
    labelOp,
    summary,
    groupWallElapsedLabel,
    eventsSorted,
    panelActiveKeys,
    stepPanelExpanded,
    payloadTagColor,
    payloadFormatLabel,
    showPayloadFormatTag,
    deviceHintParts,
    logLevelTagText,
    logLevelTagColor,
    sessionBlockText,
    hidePayloadWhenSessionLineShown,
    resolveTraceErrorText,
  }
}
