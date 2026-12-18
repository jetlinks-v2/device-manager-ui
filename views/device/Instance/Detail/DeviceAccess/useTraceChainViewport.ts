import { type TraceListRow } from './traceListUtils'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import type { ComputedRef } from 'vue'
import type { TraceChainListProps, TraceChainListEvents } from './traceChain.types'

export function useTraceChainViewport(options: {
  props: Readonly<TraceChainListProps>
  emit: TraceChainListEvents
  rows: ComputedRef<TraceListRow[]>
}) {
  const { props, emit, rows } = options

  const listRef = ref<HTMLElement | null>(null)
  const listViewportHeight = ref(0)
  const listScrollTop = ref(0)
  const rowHeight = ref(64)
  let listResizeObserver: ResizeObserver | null = null
  const TRACE_ROW_GAP = 6
  const TRACE_ROW_BUFFER = 8
  const itemFullHeight = computed(() => rowHeight.value + TRACE_ROW_GAP)
  const visibleCount = computed(() => {
    const viewport = listViewportHeight.value || itemFullHeight.value * 10
    return Math.max(12, Math.ceil(viewport / itemFullHeight.value) + TRACE_ROW_BUFFER * 2)
  })
  const visibleStartIndex = computed(() =>
    Math.max(0, Math.floor(listScrollTop.value / itemFullHeight.value) - TRACE_ROW_BUFFER),
  )
  const visibleEndIndex = computed(() => Math.min(rows.value.length, visibleStartIndex.value + visibleCount.value))
  const visibleRows = computed(() => rows.value.slice(visibleStartIndex.value, visibleEndIndex.value))
  const virtualOffsetY = computed(() => visibleStartIndex.value * itemFullHeight.value)
  const totalVirtualHeight = computed(() =>
    rows.value.length ? rows.value.length * itemFullHeight.value - TRACE_ROW_GAP : 0,
  )
  function syncListViewport() {
    listViewportHeight.value = listRef.value?.clientHeight || 0
  }
  function onListScroll(event: Event) {
    listScrollTop.value = (event.target as HTMLElement | null)?.scrollTop || 0
    const target = event.target as HTMLElement | null
    if (!target || props.mode !== 'history' || props.historyLoading || !props.historyHasMore) return
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 32) {
      requestHistoryMore()
    }
  }
  function requestHistoryMore() {
    if (props.mode !== 'history' || props.historyLoading || !props.historyHasMore) return
    emit('history-load-more')
  }
  function measureTraceItemHeight() {
    const height = listRef.value?.querySelector<HTMLElement>('.trace-item')?.offsetHeight || 0
    if (height > 0 && Math.abs(height - rowHeight.value) > 1) {
      rowHeight.value = height
    }
  }
  function scheduleListMeasure() {
    void nextTick(() => {
      syncListViewport()
      measureTraceItemHeight()
    })
  }
  function bindListResizeObserver() {
    listResizeObserver?.disconnect()
    listResizeObserver = null
    if (typeof ResizeObserver === 'undefined' || !listRef.value) return
    listResizeObserver = new ResizeObserver(() => {
      syncListViewport()
      measureTraceItemHeight()
    })
    listResizeObserver.observe(listRef.value)
  }
  function scrollTraceRowIntoView(traceKey: string, behavior: ScrollBehavior = 'smooth') {
    const index = rows.value.findIndex((row) => row.traceKey === traceKey)
    if (index < 0 || !listRef.value) return
    const viewport = listViewportHeight.value || listRef.value.clientHeight
    const top = index * itemFullHeight.value
    const bottom = top + itemFullHeight.value
    const viewTop = listRef.value.scrollTop
    const viewBottom = viewTop + viewport
    if (top >= viewTop && bottom <= viewBottom) return
    const nextTop = top < viewTop ? Math.max(0, top - TRACE_ROW_GAP) : Math.max(0, bottom - viewport)
    listRef.value.scrollTo({ top: nextTop, behavior })
  }
  onBeforeUnmount(() => {
    listResizeObserver?.disconnect()
    listResizeObserver = null
  })
  return {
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
  }
}
