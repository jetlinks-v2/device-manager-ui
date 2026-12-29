import { useTraceChainViewport } from './useTraceChainViewport'
import type { TraceGroup } from './composables/useDeviceTraceLog'
import { createTraceOperationLabel } from './traceOperationLabels'
import { antTagColorForLogLevel } from './traceLogLevel'
import {
  buildTraceRows,
  cloneTraceGroup,
  findGroupByKey,
  pickRawPayloadDetail,
  sortedEvents,
  type TraceListRow,
} from './traceListUtils'
import dayjs from 'dayjs'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TraceChainListProps, TraceChainListEvents } from './traceChain.types'
export type { TraceChainListProps, TraceChainListEvents } from './traceChain.types'
/** 管理TraceChainList的响应式展示状态与交互。 */
export function useTraceChainList(props: Readonly<TraceChainListProps>, emit: TraceChainListEvents) {
  const { t: $t } = useI18n()
  const detailOpen = ref(false)
  const detailGroup = ref<TraceGroup | null>(null)
  const selectedKey = ref<string | null>(null)
  const selectedTraceId = ref<string | null>(null)
  const pendingTraceIds = ref<string[]>([])
  const matchedFlashKey = ref<string | null>(null)
  let matchedFlashTimer: ReturnType<typeof setTimeout> | null = null
  onBeforeUnmount(() => {
    if (matchedFlashTimer) clearTimeout(matchedFlashTimer)
    matchedFlashTimer = null
  })
  const labelOp = createTraceOperationLabel($t)
  const rows = computed(() => buildTraceRows(props.traceGroups, labelOp, $t))
  const {
    listRef,
    listViewportHeight,
    listScrollTop,
    rowHeight,
    TRACE_ROW_GAP,
    TRACE_ROW_BUFFER,
    itemFullHeight,
    visibleCount,
    visibleStartIndex,
    visibleEndIndex,
    visibleRows,
    virtualOffsetY,
    totalVirtualHeight,
    syncListViewport,
    onListScroll,
    requestHistoryMore,
    measureTraceItemHeight,
    scheduleListMeasure,
    bindListResizeObserver,
    scrollTraceRowIntoView,
  } = useTraceChainViewport({ props, emit, rows })
  const traceGroupsToken = computed(() =>
    props.traceGroups.map((group) => `${group.key}:${group.version ?? 0}`).join('|'),
  )
  function updateDetailGroup(group: TraceGroup | null) {
    detailGroup.value = group ? cloneTraceGroup(group) : null
  }
  const messageTypeLabel = (row: TraceListRow): string => {
    if (!row.messageTypeRaw) return ''
    const key = `InstanceDeviceAccess.msgType.${row.messageTypeRaw}`
    const tr = $t(key)
    return tr !== key ? tr : row.messageTypeRaw
  }
  const listPrimaryLine = (row: TraceListRow): string => {
    const chain = row.spanChainText?.trim()
    const hasChain = chain && chain !== '—'
    const mt = messageTypeLabel(row)
    if (hasChain && mt) return `${chain} · ${mt}`
    if (hasChain) return chain as string
    if (mt) return mt
    return '—'
  }
  const payloadOrHintLine = (row: TraceListRow): string => {
    const p = row.payloadPreview?.trim()
    if (p) return p
    const mt = messageTypeLabel(row)
    const first = row.firstOpLabel && row.firstOpLabel !== '—' ? row.firstOpLabel : ''
    if (first && mt) return `${first} · ${mt}`
    if (mt) return mt
    if (first) return first
    if (row.lastOpLabel && row.lastOpLabel !== '—') return row.lastOpLabel
    return '—'
  }
  const flowAriaLabel = (row: TraceListRow): string => {
    if (row.flowKind === 'uplink') return $t('InstanceDeviceAccess.flowUplink')
    if (row.flowKind === 'downlink') return $t('InstanceDeviceAccess.flowDownlink')
    return $t('InstanceDeviceAccess.flowUnknown')
  }
  const lastLogLevelLabel = (row: TraceListRow): string => {
    return row.lastLogLevel || $t('InstanceDeviceAccess.952800-10')
  }
  const lastLogLevelTagColor = (row: TraceListRow): string => {
    return row.lastLogLevel ? antTagColorForLogLevel(row.lastLogLevel) : 'default'
  }
  const formatTime = (t: number) => {
    if (!t) return '—'
    return dayjs(t).format('HH:mm:ss')
  }
  const fullPayloadTitle = (row: TraceListRow) => {
    if (row.payloadPreview?.trim()) {
      const g = findGroupByKey(props.traceGroups, row.traceKey)
      if (!g) return row.payloadPreview
      const nonLog = sortedEvents(g).filter((e) => e.type !== 'log')
      const raw = pickRawPayloadDetail(nonLog, row.flowKind)
      return raw ? String(raw) : row.payloadPreview
    }
    return payloadOrHintLine(row)
  }
  const openDetail = (traceKey: string) => {
    selectedKey.value = traceKey
    const g = findGroupByKey(props.traceGroups, traceKey) || null
    if (!g) return
    updateDetailGroup(g)
    selectedTraceId.value = normalizeTraceId(g.traceId) || null
    detailOpen.value = true
  }
  function flashMatched(traceKey: string) {
    matchedFlashKey.value = traceKey
    if (matchedFlashTimer) clearTimeout(matchedFlashTimer)
    matchedFlashTimer = setTimeout(() => {
      if (matchedFlashKey.value === traceKey) {
        matchedFlashKey.value = null
      }
    }, 1800)
  }
  async function focusMatchedGroup(group: TraceGroup, byTraceId?: string) {
    selectedKey.value = group.key
    updateDetailGroup(group)
    selectedTraceId.value = normalizeTraceId(byTraceId || group.traceId) || null
    detailOpen.value = true
    flashMatched(group.key)
    await nextTick()
    scrollTraceRowIntoView(group.key)
  }
  function normalizeTraceId(v: string | undefined): string {
    if (!v) return ''
    const text = String(v).trim()
    if (!text || text === '_no_trace_') return ''
    return text.replace(/[^0-9a-fA-F]/g, '').toLowerCase()
  }
  function findGroupByTraceId(traceId: string): TraceGroup | null {
    const normalized = normalizeTraceId(traceId)
    if (!normalized) return null
    const found = props.traceGroups.find((g) => {
      if (normalizeTraceId(g.traceId) === normalized) return true
      const extra = g.traceIds || []
      return extra.some((id) => normalizeTraceId(id) === normalized)
    })
    return found || null
  }
  function onTraceMatch(traceId: string) {
    const g = findGroupByTraceId(traceId)
    if (!g) {
      const normalized = normalizeTraceId(traceId)
      if (!normalized) return
      if (!pendingTraceIds.value.includes(normalized)) {
        pendingTraceIds.value.push(normalized)
      }
      return
    }
    const normalized = normalizeTraceId(traceId)
    if (normalized) {
      pendingTraceIds.value = pendingTraceIds.value.filter((id) => id !== normalized)
    }
    focusMatchedGroup(g, normalized || undefined)
  }
  watch(detailOpen, (v) => {
    if (!v) {
      selectedKey.value = null
      selectedTraceId.value = null
      detailGroup.value = null
    }
  })
  watch(
    traceGroupsToken,
    () => {
      if (!rows.value.length) {
        listScrollTop.value = 0
      }
      scheduleListMeasure()
      if (pendingTraceIds.value.length) {
        let matchedGroup: TraceGroup | null = null
        const remain: string[] = []
        for (const tid of pendingTraceIds.value) {
          const g = findGroupByTraceId(tid)
          if (g && !matchedGroup) {
            matchedGroup = g
            continue
          }
          if (!g) remain.push(tid)
        }
        pendingTraceIds.value = remain
        if (matchedGroup) {
          focusMatchedGroup(matchedGroup)
        }
      }
      if (!props.traceGroups.length && detailOpen.value) {
        detailOpen.value = false
        return
      }
      if (detailOpen.value && selectedKey.value) {
        const byKey = findGroupByKey(props.traceGroups, selectedKey.value) || null
        if (byKey) {
          updateDetailGroup(byKey)
        } else if (selectedTraceId.value) {
          // 分组合并后 key 可能变化，按 traceId 重新定位当前选中链路
          const relocated = findGroupByTraceId(selectedTraceId.value)
          if (relocated) {
            selectedKey.value = relocated.key
            updateDetailGroup(relocated)
            flashMatched(relocated.key)
            void nextTick(() => scrollTraceRowIntoView(relocated.key, 'auto'))
          }
        }
      }
    },
    { immediate: true },
  )
  watch(
    () => props.deviceId,
    () => {
      listScrollTop.value = 0
      if (!detailOpen.value) {
        detailGroup.value = null
        selectedKey.value = null
        selectedTraceId.value = null
        return
      }
      detailOpen.value = false
    },
  )
  watch(
    () => rows.value.length,
    () => {
      if (!rows.value.length && listRef.value) {
        listRef.value.scrollTop = 0
      }
      scheduleListMeasure()
    },
    { flush: 'post' },
  )
  watch(listRef, () => {
    bindListResizeObserver()
    scheduleListMeasure()
  })
  onMounted(() => {
    syncListViewport()
    bindListResizeObserver()
    scheduleListMeasure()
  })
  return {
    $t,
    detailOpen,
    detailGroup,
    selectedKey,
    matchedFlashKey,
    listRef,
    rows,
    visibleRows,
    virtualOffsetY,
    totalVirtualHeight,
    onListScroll,
    requestHistoryMore,
    listPrimaryLine,
    payloadOrHintLine,
    flowAriaLabel,
    lastLogLevelLabel,
    lastLogLevelTagColor,
    formatTime,
    fullPayloadTitle,
    openDetail,
    onTraceMatch,
  }
}
