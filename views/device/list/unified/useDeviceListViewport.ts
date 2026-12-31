import { computed, nextTick, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import type { UnifiedDeviceResultsModel } from './deviceListPresentation'

type ScrollInstance = { scrollTo: (top: number) => void; getScrollTop?: () => number }
type Range = { start: number; end: number }
export function useDeviceListViewport(
  model: Readonly<Ref<UnifiedDeviceResultsModel>>,
  events: { visible: (ids: string[]) => void; reading: (index: number, offset: number) => void; more: () => void },
) {
  const viewport = ref<HTMLElement>(), table = ref<ScrollInstance>(), cards = ref<ScrollInstance>()
  const { width, height } = useElementSize(viewport)
  // 以表体内容宽度决定拆列，避免占位式纵向滚动条在临界宽度触发额外横滚。
  // 表格与卡片、空态与数据态切换时重新绑定，useElementSize 在作用域销毁时释放观察器。
  const tableBody = shallowRef<HTMLElement | null>(null)
  const { width: bodyWidth } = useElementSize(tableBody)
  const availableWidth = computed(() => bodyWidth.value || width.value)
  const compact = computed(() => width.value > 0 && width.value < 768)
  watch([table, viewport, () => model.value.rows.length > 0, compact], () => {
    tableBody.value = !compact.value && table.value ? viewport.value?.querySelector<HTMLElement>('.ant-table-body') ?? null : null
  }, { immediate: true, flush: 'post' })
  const hasMonitor = computed(() => model.value.activeType === 'gateway' && !!model.value.monitorCell)
  // 虚拟行等高，按最长摘要预留空态、两条读数和“查看全部”，避免滚动位置累积偏差。
  const readingCount = computed(() => {
    let count = -1
    for (const row of model.value.rows) {
      count = Math.max(count, row.latestValues?.length ?? -1)
      if (count >= 3) return 3
    }
    return count
  })
  const tableRowHeight = computed(() => {
    if (readingCount.value === 3) return 144
    if (readingCount.value === 2) return 112
    return hasMonitor.value ? 88 : 72
  })
  const cardHeight = computed(() => {
    // 420px 及以下状态另起一行；选择、操作和范围编辑各留 44px 触控空间。
    const content = width.value <= 420 ? 292 : 240
    // 每条时间详情和“查看全部”各有独立的 44px 点按区域。
    const latest = readingCount.value < 0 ? 0 : [40, 80, 152, 200][readingCount.value]
    return content + (hasMonitor.value ? 80 : 0) + latest
  })
  const headerHeight = 44
  const bodyHeight = computed(() => Math.max(1, height.value - headerHeight))
  let top = 0, restoring = false, restoreVersion = 0
  function visible(range?: Range) {
    const start = range?.start ?? Math.floor(top / tableRowHeight.value)
    const end = range?.end ?? start + Math.ceil(bodyHeight.value / tableRowHeight.value) + 2
    events.visible(model.value.rows.slice(start, end).map(row => row.id))
    if (!restoring) captureReading()
  }
  function captureReading() {
    const height = compact.value ? cardHeight.value : tableRowHeight.value
    const position = compact.value ? cards.value?.getScrollTop?.() ?? top : top
    const index = Math.floor(position / height)
    events.reading(index, (position - index * height) / height)
  }
  function fillViewport() {
    const value = model.value, itemHeight = compact.value ? cardHeight.value : tableRowHeight.value
    if (!value.loading && !value.loadingMore && !value.error && !value.appendError && value.hasMore && value.rows.length * itemHeight <= bodyHeight.value) events.more()
  }
  function tableScroll(event: Event) {
    if (compact.value || restoring || !model.value.rows.length) return
    const target = event.target as HTMLElement | null
    if (!target || target === viewport.value || (tableBody.value && target !== tableBody.value)) return
    if (target.clientHeight <= 0 || target.scrollHeight <= target.clientHeight) return
    top = target.scrollTop; visible()
    if (target.scrollHeight - top - target.clientHeight < tableRowHeight.value * 2 && !model.value.error && !model.value.appendError && model.value.hasMore) events.more()
  }
  function cardRange(range: Range) { visible(range) }
  watch([() => model.value.revision, compact, tableRowHeight, cardHeight, cards, table, height], async () => {
    const version = ++restoreVersion, index = model.value.readingIndex, offset = model.value.readingOffset
    restoring = true
    await nextTick()
    if (version !== restoreVersion) return
    const owner = compact.value ? cards.value : table.value
    // 缓存可先于虚拟容器挂载恢复，尺寸与 ref 就绪后再执行同一锚点。
    if (!owner || height.value <= 0) return
    top = (index + offset) * (compact.value ? cardHeight.value : tableRowHeight.value)
    owner.scrollTo(top)
    await nextTick()
    if (version !== restoreVersion) return
    restoring = false
    if (!compact.value) visible()
    fillViewport()
  }, { immediate: true, flush: 'sync' })
  watch([height, () => model.value.rows, () => model.value.loading, () => model.value.loadingMore], async () => {
    await nextTick()
    if (!compact.value) visible()
    fillViewport()
  }, { flush: 'post' })
  onScopeDispose(() => { restoreVersion++ })
  return { viewport, table, cards, compact, availableWidth, tableRowHeight, cardHeight, headerHeight, bodyHeight, tableScroll, cardRange, captureReading }
}
