import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TracePayloadSectionCtx, TraceSection } from './tracePayloadSectionContext'
import {
  countPropertyEntriesFromDeviceInfo,
  extractTimestampMsFromDevicePayload,
  formatDevicePayloadTimestamp,
} from './tracePayloadFormat'

export type TracePayloadSectionInnerProps = {
  section: TraceSection
  sIdx: number
}

/** 管理TracePayloadSectionInner的响应式展示状态与交互。 */
export function useTracePayloadSectionInner(props: Readonly<TracePayloadSectionInnerProps>) {
  const { t } = useI18n()
  const ctx = inject<TracePayloadSectionCtx>('tracePayloadSection')
  if (!ctx) {
    throw new Error('TracePayloadSectionInner: missing tracePayloadSection provide')
  }
  const {
    sectionModes,
    hexModes,
    propertyTableRows,
    propertyDisplayName,
    isPropertyDefinedInModel,
    functionDisplayName,
    eventDisplayName,
    formatValue,
    prettyJson,
    displayRawPretty,
    hexStreamText,
    canStructured,
    isPropertyRelatedMessage,
    isFunctionRelatedMessage,
    isEventRelatedMessage,
  } = ctx
  function buildStructuredSummary(section: TraceSection): string {
    const info = section.deviceInfo
    const parsed = section.parsed
    if (!info || parsed == null || typeof parsed !== 'object') return ''

    const tsMs = extractTimestampMsFromDevicePayload(parsed)
    const timeStr = tsMs != null ? formatDevicePayloadTimestamp(tsMs) : ''

    if (isPropertyRelatedMessage(info)) {
      const n = countPropertyEntriesFromDeviceInfo(info)
      if (n > 0 && timeStr) {
        return t('InstanceDeviceAccess.payloadHint.propertyWithTime', { count: n, time: timeStr })
      }
      if (n > 0) {
        return t('InstanceDeviceAccess.payloadHint.propertyOnly', { count: n })
      }
      if (timeStr) {
        return t('InstanceDeviceAccess.payloadHint.labelWithTime', {
          label: t('InstanceDeviceAccess.payloadView.properties'),
          time: timeStr,
        })
      }
      return ''
    }

    if (isFunctionRelatedMessage(info) || isEventRelatedMessage(info)) {
      return timeStr ? t('InstanceDeviceAccess.payloadHint.structuredTime', { time: timeStr }) : ''
    }

    return ''
  }
  const structuredSummary = computed(() => {
    const sec = props.section
    if (!sec.deviceInfo || !canStructured(sec)) return ''
    const mode = sectionModes.value[props.sIdx] ?? 'structured'
    if (mode !== 'structured') return ''
    return buildStructuredSummary(sec)
  })
  return {
    t,
    sectionModes,
    hexModes,
    propertyTableRows,
    propertyDisplayName,
    isPropertyDefinedInModel,
    functionDisplayName,
    eventDisplayName,
    formatValue,
    prettyJson,
    displayRawPretty,
    hexStreamText,
    canStructured,
    isPropertyRelatedMessage,
    isFunctionRelatedMessage,
    isEventRelatedMessage,
    structuredSummary,
  }
}
