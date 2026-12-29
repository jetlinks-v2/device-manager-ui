import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ContextMenu from '../components/ContextMenu'
import { useRightMenuContext } from '../context'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
interface RowSelection { selectedRowKeys?: Array<string | number>; onSelect?: (record: MetadataItem, selected: boolean) => void }
interface ViewportProps {
  dataSource: MetadataItem[]; height: number; cellHeight: number; rowKey: string
  disableMenu: boolean; rowSelection?: RowSelection; groupKey?: string | number; openGroup: boolean
}

/** 管理旧虚拟表格视口与菜单资源，渲染标识保存在 WeakMap，避免写入父级模型。 */
export function useLegacyTableViewport(props: ViewportProps, emit: (event: 'scrollDown', amount?: number) => void) {
  const viewScrollRef = ref<HTMLElement>(), tableCenterRef = ref<HTMLElement>()
  const virtualRang = reactive({ start: 0, end: 15 })
  const selectedRowKeys = ref<Array<string | number>>([])
  const context = useRightMenuContext()
  const maxLen = computed(() => Math.trunc(props.height / props.cellHeight))
  const virtualData = computed(() => props.dataSource.slice(virtualRang.start, virtualRang.end))
  const containerStyle = computed(() => ({ height: `${props.dataSource.length * props.cellHeight}px` }))
  const centerStyle = computed(() => ({ transform: `translate3d(0, ${virtualRang.start * props.cellHeight}px, 0)` }))
  const keys = new WeakMap<MetadataItem, number>()
  let seed = 0, scrollLock = false, menuInstance: ReturnType<typeof ContextMenu> | undefined
  const rowIdentity = (row: MetadataItem) => {
    if (!keys.has(row)) keys.set(row, ++seed)
    return row.__key ?? keys.get(row)
  }
  const onScroll = () => {
    const element = viewScrollRef.value
    if (!element) return
    const start = Math.max(0, Math.round(element.scrollTop / props.cellHeight) - 1)
    virtualRang.start = start
    virtualRang.end = start + maxLen.value + 4
    if (element.scrollTop + element.clientHeight >= props.dataSource.length * props.cellHeight && !scrollLock) {
      scrollLock = true
      emit('scrollDown')
    }
  }
  const scrollTo = (index: number) => { if (viewScrollRef.value) viewScrollRef.value.scrollTop = Math.max(0, index) * props.cellHeight }
  const showContextMenu = (event: MouseEvent, record: MetadataItem, index: number) => {
    event.preventDefault()
    if (props.disableMenu) menuInstance = ContextMenu(event, { ...record, __index: index }, context)
  }
  const updateSelectedKeys = (keys: Array<string | number>) => { selectedRowKeys.value = [...keys] }
  const rowClick = (record: MetadataItem) => {
    if (!props.rowSelection?.selectedRowKeys) return
    const keys = new Set(selectedRowKeys.value), key: string | number = record[props.rowKey], selected = !keys.has(key)
    // 选择与取消的本地集合必须和通知给宿主的 selected 保持一致。
    if (selected) keys.add(key)
    else keys.delete(key)
    updateSelectedKeys([...keys])
    props.rowSelection.onSelect?.(record, selected)
  }
  watch(() => props.rowSelection?.selectedRowKeys, keys => updateSelectedKeys(keys ?? []), { immediate: true, deep: true })
  watch(() => props.dataSource.length, length => {
    scrollLock = false
    virtualRang.start = Math.min(virtualRang.start, Math.max(0, length - 1))
    if (length <= maxLen.value) emit('scrollDown', maxLen.value - length + 3)
  }, { immediate: true })
  watch(() => props.groupKey, () => { if (props.openGroup) { virtualRang.start = 0; scrollTo(0) } })
  onMounted(() => { void nextTick(onScroll) })
  onBeforeUnmount(() => { menuInstance?.destroy(); menuInstance?.cleanCopy() })
  return { viewScrollRef, tableCenterRef, virtualRang, virtualData, containerStyle, centerStyle,
    selectedRowKeys, rowIdentity, onScroll, scrollTo, showContextMenu, rowClick, updateSelectedKeys }
}
