import { computed, provide, ref, watch } from 'vue'
import { useInstanceStore } from '../../../../../../store/instance'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { TracePayloadSectionCtx, TraceSection as Section } from '../tracePayloadSectionContext'
import type { TracePayloadFormat } from '../tracePayloadFormat'
import {
  detectPayloadFormat,
  extractDeviceMessageInfo,
  formatHexByteLines,
  isEventRelatedMessage,
  isFunctionRelatedMessage,
  isPropertyRelatedMessage,
  parseNettyHexDumpBytes,
  parseHexPlain,
  prettyJsonString,
  splitTracePayloadSections,
  truncatePayload,
  tryParseJson,
  type DeviceMessageInfo,
} from '../tracePayloadFormat'

export function useTracePayloadViewer(props: Readonly<{ content: string; maxChars: number; hasError: boolean }>) {
  const { t: $t } = useI18n()
  const instanceStore = useInstanceStore()

  /** 结构化属性行数上限，避免超大 properties 对象拖垮渲染 */
  const MAX_PROPERTY_ROWS = 200

  const metadata = computed(() => {
    try {
      return JSON.parse(instanceStore.current?.metadata || '{}') as {
        properties?: { id: string; name: string }[]
        functions?: { id: string; name: string; inputs?: unknown[] }[]
        events?: { id: string; name: string }[]
      }
    } catch {
      return {}
    }
  })

  const sections = computed<Section[]>(() => {
    const rawContent = props.content ?? ''
    const split = splitTracePayloadSections(rawContent)
    const parts = split.length > 0 ? split : [rawContent]
    return parts.map((part) => {
      const { text, truncated } = truncatePayload(part, props.maxChars)
      const format = detectPayloadFormat(text)
      const trimmed = text.trim()
      const parsed = format === 'json' || format === 'json_device' ? tryParseJson(trimmed) : null
      const deviceInfo =
        parsed != null && format === 'json_device' ? extractDeviceMessageInfo(parsed) : null
      return {
        raw: text,
        format: deviceInfo ? 'json_device' : format,
        parsed,
        deviceInfo,
        truncated,
      }
    })
  })

  const sectionModes = ref<Record<number, 'structured' | 'raw'>>({})
  const hexModes = ref<Record<number, 'dump' | 'stream'>>({})

  function setSectionMode(idx: number, v: 'structured' | 'raw') {
    sectionModes.value = { ...sectionModes.value, [idx]: v }
  }

  function setHexMode(idx: number, v: 'dump' | 'stream') {
    hexModes.value = { ...hexModes.value, [idx]: v }
  }

  watch(
    sections,
    (list) => {
      const nextS = { ...sectionModes.value }
      const nextH = { ...hexModes.value }
      list.forEach((_, i) => {
        if (nextS[i] == null) nextS[i] = 'structured'
        if (nextH[i] == null) nextH[i] = 'dump'
      })
      sectionModes.value = nextS
      hexModes.value = nextH
    },
    { immediate: true, deep: true },
  )

  const segmentOptions = computed(() => [
    { label: $t('InstanceDeviceAccess.payloadView.structured'), value: 'structured' },
    { label: $t('InstanceDeviceAccess.payloadView.raw'), value: 'raw' },
  ])

  const hexSegmentOptions = computed(() => [
    { label: $t('InstanceDeviceAccess.payloadView.hexDump'), value: 'dump' },
    { label: $t('InstanceDeviceAccess.payloadView.hexStream'), value: 'stream' },
  ])

  const showErrorHint = computed(() => !!props.hasError)

  function formatTagColor(fmt: TracePayloadFormat): string {
    const map: Partial<Record<TracePayloadFormat, string>> = {
      hex_dump: 'purple',
      hex_plain: 'purple',
      json: 'geekblue',
      json_device: 'blue',
      http: 'orange',
      mqtt_like: 'cyan',
      text: 'default',
    }
    return map[fmt] || 'default'
  }

  function formatLabel(fmt: TracePayloadFormat): string {
    return $t(`InstanceDeviceAccess.payloadFormat.${fmt}`)
  }

  function canStructured(section: Section): boolean {
    return section.format === 'json_device' && !!section.deviceInfo
  }

  function sectionNeedsChrome(section: Section): boolean {
    return (
      (section.deviceInfo != null && canStructured(section)) || section.format === 'hex_dump'
    )
  }

  function propertyDisplayName(id: string): string {
    const p = metadata.value.properties?.find((x) => x.id === id)
    return p?.name || id
  }

  function isPropertyDefinedInModel(id: string): boolean {
    return !!metadata.value.properties?.some((x) => x.id === id)
  }

  function functionDisplayName(id: string): string {
    const f = metadata.value.functions?.find((x) => x.id === id)
    return f?.name || id
  }

  function eventDisplayName(id: string): string {
    const e = metadata.value.events?.find((x) => x.id === id)
    return e?.name || id
  }

  function propertyTableRows(info: DeviceMessageInfo) {
    const props = info.properties
    if (!props || typeof props !== 'object') return []
    const rows = Object.entries(props).map(([id, value]) => ({
      key: id,
      id,
      name: propertyDisplayName(id),
      value: formatValue(value),
      inModel: isPropertyDefinedInModel(id),
    }))
    return rows.length > MAX_PROPERTY_ROWS ? rows.slice(0, MAX_PROPERTY_ROWS) : rows
  }

  function formatValue(v: unknown): string {
    if (v === null || v === undefined) return '—'
    if (typeof v === 'object') return prettyJsonString(v)
    return String(v)
  }

  function prettyJson(obj: unknown): string {
    return prettyJsonString(obj)
  }

  /** 原始报文：若为 JSON 则格式化展示 */
  function displayRawPretty(raw: string): string {
    const t = raw.trim()
    if (!t) return raw
    if (t[0] === '{' || t[0] === '[') {
      try {
        return prettyJsonString(JSON.parse(t))
      } catch {
        return raw
      }
    }
    return raw
  }

  function hexStreamText(raw: string): string {
    const fromDump = parseNettyHexDumpBytes(raw)
    if (fromDump && fromDump.length) return formatHexByteLines(fromDump, 16)
    const plain = parseHexPlain(raw.trim())
    if (plain && plain.length) return formatHexByteLines(plain, 16)
    return raw
  }

  const tracePayloadSectionCtx: TracePayloadSectionCtx = {
    sectionModes,
    hexModes,
    setSectionMode,
    setHexMode,
    segmentOptions,
    hexSegmentOptions,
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
  }
  provide('tracePayloadSection', tracePayloadSectionCtx)

  async function copySection(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      message.success($t('InstanceDeviceAccess.952800-7'))
    } catch {
      message.error('Copy failed')
    }
  }

  return {
    $t, sections, sectionModes, hexModes, setSectionMode, setHexMode, segmentOptions,
    hexSegmentOptions, showErrorHint, formatTagColor, formatLabel, canStructured,
    sectionNeedsChrome, copySection,
  }
}
