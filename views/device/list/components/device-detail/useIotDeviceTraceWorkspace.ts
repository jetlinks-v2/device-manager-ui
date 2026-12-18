import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIotDeviceTraceLog } from './useIotDeviceTraceLog'
import { useIotDeviceTracePresentation } from './useIotDeviceTracePresentation'
import { useIotDeviceTraceHistory } from './useIotDeviceTraceHistory'
import type { TraceProps, TraceGroupView } from './iotDeviceTrace.types'
/** 追踪页只持有订阅、列表选择和消息关联，历史与调试表单各有独立会话。 */
export function useIotDeviceTraceWorkspace(props: Readonly<TraceProps>) {
  const { t: $t } = useI18n()
  const subscribed = ref(true)
  const active = ref(true)
  const traceReceivedTotal = ref(0)
  const seenTraceKeys = new Set<string>()
  const matchedTraceKey = ref('')
  const detailOpen = ref(false)
  const detailGroup = ref<TraceGroupView | null>(null)
  const deviceIdRef = computed(() => props.device.id || undefined)
  const { traceGroups: realtimeTraceGroups, subscribe, unsubscribe, clear } = useIotDeviceTraceLog(deviceIdRef)
  const pendingMessageId = ref<string>()
  let matchedTimer: ReturnType<typeof setTimeout> | undefined
  const presentation = useIotDeviceTracePresentation(props)
  const { buildTraceGroupView } = presentation
  const history = useIotDeviceTraceHistory(deviceIdRef)
  const { traceMode, historyTraceGroups, resetHistoryTrace } = history
  const refreshKey = computed(() => realtimeTraceGroups.value.map((group) => group.key + ':' + group.version).join('|'))
  const activeTraceGroups = computed(() =>
    traceMode.value === 'history' ? historyTraceGroups.value : realtimeTraceGroups.value,
  )
  const displayedTraceTotal = computed(() =>
    traceMode.value === 'history' ? historyTraceGroups.value.length : traceReceivedTotal.value,
  )
  const sortedGroups = computed<TraceGroupView[]>(() =>
    activeTraceGroups.value.map(buildTraceGroupView).sort((a, b) => b.lastTime - a.lastTime),
  )
  function startSubscribe() {
    if (!active.value || !subscribed.value || !props.device.id) return
    subscribe()
  }
  function stopSubscribe() {
    unsubscribe()
  }
  function toggleSubscribe() {
    subscribed.value = !subscribed.value
  }
  function clearTraces() {
    if (traceMode.value === 'history') {
      resetHistoryTrace()
      detailOpen.value = false
      detailGroup.value = null
      return
    }
    clear()
    pendingMessageId.value = undefined
    traceReceivedTotal.value = 0
    seenTraceKeys.clear()
    detailOpen.value = false
    detailGroup.value = null
  }
  function openDetail(group: TraceGroupView) {
    detailGroup.value = group
    detailOpen.value = true
  }
  function normalizeMessageId(value: unknown) {
    return String(value ?? '').trim()
  }
  function focusMessageTrace(messageId: string) {
    const normalized = normalizeMessageId(messageId)
    if (!normalized) return
    const group = sortedGroups.value.find((item) => normalizeMessageId(item.source.messageId) === normalized)
    if (!group) {
      pendingMessageId.value = normalized
      return
    }
    pendingMessageId.value = undefined
    matchedTraceKey.value = group.key
    openDetail(group)
    if (matchedTimer) clearTimeout(matchedTimer)
    matchedTimer = setTimeout(() => {
      matchedTraceKey.value = ''
    }, 1800)
  }
  function ingestNewTraceKeys() {
    for (const group of realtimeTraceGroups.value) {
      if (seenTraceKeys.has(group.key)) continue
      seenTraceKeys.add(group.key)
      traceReceivedTotal.value += 1
    }
  }
  watch(
    deviceIdRef,
    () => {
      stopSubscribe()
      clear()
      traceReceivedTotal.value = 0
      seenTraceKeys.clear()
      pendingMessageId.value = undefined
      matchedTraceKey.value = ''
      detailGroup.value = null
      detailOpen.value = false
      if (matchedTimer) clearTimeout(matchedTimer)
    },
    { immediate: true, flush: 'sync' },
  )
  watch(refreshKey, () => {
    ingestNewTraceKeys()
    if (pendingMessageId.value) {
      focusMessageTrace(pendingMessageId.value)
    }
  })
  // 激活状态与设备 ID 共同持有订阅，首次 KeepAlive 激活不会重复建立连接。
  watch(
    [deviceIdRef, active, subscribed],
    () => {
      stopSubscribe()
      startSubscribe()
    },
    { immediate: true, flush: 'sync' },
  )
  onActivated(() => {
    active.value = true
  })
  onDeactivated(() => {
    active.value = false
  })
  onScopeDispose(() => {
    stopSubscribe()
    if (matchedTimer) clearTimeout(matchedTimer)
  })
  return {
    $t,
    ...presentation,
    ...history,
    subscribed,
    activeTraceGroups,
    displayedTraceTotal,
    sortedGroups,
    detailOpen,
    detailGroup,
    matchedTraceKey,
    refreshKey,
    toggleSubscribe,
    clearTraces,
    openDetail,
    focusMessageTrace,
  }
}
