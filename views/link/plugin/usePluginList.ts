import { computed, ref, shallowRef } from 'vue'
import { useElementSize } from '@vueuse/core'
import { map } from 'rxjs'
import { useStreamList } from '@jetlinks-web-core/hooks/useStreamList'
import { getRequestHeaders } from '@jetlinks-web-core/utils/request-context'
import { streamPlugins } from '../../../api/link/plugin'
import type { PluginDriverRecord } from '../../../api/link/pluginRuntime'
import { pluginListBatchSize, type PluginListCursor, type PluginListQuery } from '../../../api/link/pluginListQuery'
import { pluginRuntimeError } from './runtimeState'

function readRootFontScale() {
  if (typeof document === 'undefined' || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return 1
  }
  const size = Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize)
  return Number.isFinite(size) && size > 0 ? size / 16 : 1
}

export function usePluginList() {
  const viewport = ref<HTMLElement>()
  const scroll = ref<{ scrollTo(top: number): void }>()
  const { width } = useElementSize(viewport)
  const rootScale = computed(() => {
    void width.value
    return readRootFontScale()
  })
  const columns = computed(() => {
    const scale = rootScale.value
    const gap = 16 * scale
    const stride = 296 * scale
    return Math.max(1, Math.floor((width.value + gap) / stride))
  })
  const rowHeight = computed(() => Math.round(192 * rootScale.value))
  const state = useStreamList<PluginDriverRecord, PluginListQuery, PluginListCursor>({
    query: {}, key: item => item.id,
    context: () => JSON.stringify(getRequestHeaders()),
    load(query, cursor) {
      let count = 0
      return streamPlugins(query, cursor).pipe(map(item => ({
        items: [item], hasMore: ++count === pluginListBatchSize,
        cursor: item.createTime == null ? undefined : { createTime: item.createTime, id: item.id },
      })))
    },
  })
  const renderedRange = shallowRef({ start: 0, end: 0 })
  const rows = computed(() => {
    const grouped: Array<{ id: string; plugins: PluginDriverRecord[] }> = []
    for (let offset = 0; offset < state.items.value.length; offset += columns.value)
      grouped.push({ id: state.items.value[offset].id, plugins: state.items.value.slice(offset, offset + columns.value) })
    return grouped
  })
  const visibleItems = computed(() => rows.value.slice(renderedRange.value.start, renderedRange.value.end).flatMap(row => row.plugins))
  const errorMessage = computed(() => pluginRuntimeError(state.error.value) || '')
  function setRange(range: { start: number; end: number }) { renderedRange.value = range }
  function refresh(filter: PluginListQuery = state.query.value) {
    renderedRange.value = { start: 0, end: 0 }
    scroll.value?.scrollTo(0)
    return state.refresh(filter)
  }
  return { ...state, viewport, scroll, columns, rows, rowHeight, visibleItems, setRange, refresh,
    more: state.hasMore, error: computed(() => state.error.value !== undefined), errorMessage }
}
