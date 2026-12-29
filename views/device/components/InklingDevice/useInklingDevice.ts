import { computed, nextTick, onActivated, onDeactivated, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ConditionFieldSchema, ConditionTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { loadInklingCommands, type InklingDeviceOption } from '../../../../api/inklingDevice'
import { loadInklingDevices } from '../../../../services/inklingDevice'
import { useDeviceRequestSession } from '../../list/hooks/useDeviceRequestSession'

export interface InklingDeviceProps {
  value?: string | string[]
  accessId?: string
  multiple?: boolean
  locked?: boolean
  pluginId?: string
  type?: string
  internalId?: string
}
export interface InklingDeviceEmit {
  (event: 'update:value', value: string | string[]): void
  (event: 'change', value: InklingDeviceOption | InklingDeviceOption[]): void
}

/**
 * 选择器写入当前接入的查询条件、分页和跨页勾选。切接入、重试、恢复时先查命令再取首页；
 * 搜索与翻页只重查列表。两个请求会话各自拒收旧响应，停用和卸载时同时中断跨阶段续查。
 * 同接入恢复保留完整行，卸载后随作用域释放；受控 value 只决定 ID，不触发网络查询。
 */
export function useInklingDevice(props: Readonly<InklingDeviceProps>, emit: InklingDeviceEmit) {
  const { t } = useI18n()
  const metadata = useDeviceRequestSession(() => t('AgentMapping.loadFailed'))
  const listing = useDeviceRequestSession(() => t('AgentMapping.loadFailed'))
  const deviceList = ref<InklingDeviceOption[]>([])
  const disabledKeys = ref<string[]>([])
  const checkKeys = ref<string[]>([])
  const checkCache = reactive(new Map<string, InklingDeviceOption>())
  const showPage = ref(false)
  const columns = ref<ConditionFieldSchema[]>([])
  const pageData = reactive({ pageSize: 10, pageIndex: 0, total: 0 })
  const terms = ref<ConditionTerm[]>([])
  const error = computed(() => metadata.error.value || listing.error.value)
  const eligible = computed(() =>
    deviceList.value.filter((item) => !item.disabled && !disabledKeys.value.includes(item.id)),
  )
  const checkAll = computed(
    () => eligible.value.length > 0 && eligible.value.every((item) => checkKeys.value.includes(item.id)),
  )
  let active = true
  let disposed = false
  let initializeVersion = 0

  // === 1. ID 用于跨页高亮，完整行用于批量导入；只按选中范围剪枝，不能按可见页剪枝。 ===
  function reconcileSelection() {
    const selected = new Set(checkKeys.value)
    for (const id of checkCache.keys()) if (!selected.has(id)) checkCache.delete(id)
    let refreshed = false
    for (const item of deviceList.value) {
      if (!selected.has(item.id) || checkCache.get(item.id) === item) continue
      checkCache.set(item.id, item)
      refreshed = true
    }
    return refreshed
  }
  function emitSelection(idsChanged = true) {
    if (idsChanged) emit('update:value', [...checkKeys.value])
    emit('change', checkKeys.value.flatMap(id => checkCache.get(id) ?? []))
  }
  // inert 阻断鼠标和键盘；程序化事件同样不能越过保存锁修改本地草稿。
  const interactive = () => active && !disposed && !props.locked
  function checkChange(event: { target: { checked: boolean } }) {
    if (!interactive()) return
    const selected = new Set(checkKeys.value)
    for (const item of eligible.value) {
      if (event.target.checked) {
        selected.add(item.id)
        checkCache.set(item.id, item)
      } else {
        selected.delete(item.id)
        checkCache.delete(item.id)
      }
    }
    if (selected.size === checkKeys.value.length) return
    checkKeys.value = [...selected]
    emitSelection()
  }
  function deviceClick(item: InklingDeviceOption) {
    if (!interactive() || item.disabled || disabledKeys.value.includes(item.id)) return
    if (!props.multiple) {
      checkKeys.value = [item.id]
      emit('update:value', item.id)
      emit('change', item)
      return
    }
    const selected = new Set(checkKeys.value)
    if (selected.has(item.id)) {
      selected.delete(item.id)
      checkCache.delete(item.id)
    } else {
      selected.add(item.id)
      checkCache.set(item.id, item)
    }
    checkKeys.value = [...selected]
    emitSelection()
  }

  // === 2. 页和绑定共同生效。失败时清除旧页及其禁选，不动其他页已选草稿。 ===
  function clearPage() {
    deviceList.value = []
    disabledKeys.value = []
    pageData.total = 0
  }
  watch(listing.error, message => {
    if (message) clearPage()
  }, { flush: 'sync' })

  // 保存前发出的翻页可能在锁内返回。解锁时才把该页的禁用项和最新整行一起同步给向导。
  // 已映射单选只做回显；多选同 ID 换行只发 change，避免受控 value 被重复写回。
  watch([deviceList, disabledKeys, () => props.locked], () => {
    if (!interactive() || !props.multiple || !deviceList.value.length || !checkKeys.value.length) return
    const unavailable = new Set(disabledKeys.value)
    for (const item of deviceList.value) if (item.disabled) unavailable.add(item.id)
    const remaining = checkKeys.value.filter(id => !unavailable.has(id))
    const idsChanged = remaining.length !== checkKeys.value.length
    if (idsChanged) checkKeys.value = remaining
    const refreshed = reconcileSelection()
    if (idsChanged || refreshed) emitSelection(idsChanged)
  })

  async function getDeviceList() {
    const accessId = props.accessId
    if (!accessId || !active || disposed) return
    await listing.run(
      () =>
        loadInklingDevices(accessId, {
          pageIndex: pageData.pageIndex,
          pageSize: pageData.pageSize,
          terms: terms.value,
        }),
      (result) => {
        deviceList.value = result.devices
        disabledKeys.value = result.disabledKeys
        pageData.total = result.total
      },
    )
  }
  async function initialize() {
    if (!active || disposed) return
    const version = ++initializeVersion
    metadata.invalidate()
    listing.invalidate()
    metadata.error.value = ''
    listing.error.value = ''
    clearPage()
    columns.value = []
    showPage.value = false
    pageData.pageIndex = 0
    terms.value = []
    const accessId = props.accessId
    if (!accessId) return
    await metadata.run(
      () => loadInklingCommands(accessId),
      (commands) => {
        const query = commands.find((item) => item.id === 'QueryDevicePage')
        showPage.value = Boolean(query)
        columns.value = (query?.expands?.terms || []).map((term) => ({
          title: term.name,
          dataIndex: term.id,
          search: { type: term.valueType.type },
        }))
      },
    )
    // 命令会话结束与续查之间可能已停用、销毁或换接入，不能依赖下一次 run 才判旧。
    if (active && !disposed && version === initializeVersion && accessId === props.accessId && !metadata.error.value)
      await getDeviceList()
  }
  function handleSearch(query: { terms?: ConditionTerm[] }) {
    if (!interactive()) return
    terms.value = query.terms || []
    pageData.pageIndex = 0
    void getDeviceList()
  }
  function pageChange(page: number, pageSize: number) {
    if (!interactive()) return
    pageData.pageSize = pageSize
    pageData.pageIndex = page - 1
    void getDeviceList()
  }

  // === 3. 首次激活由立即监听负责。停用时保留选中，换接入才隔离同名外部 ID。 ===
  watch(
    () => props.value,
    (value) => {
      checkKeys.value = typeof value === 'string' ? [value] : [...(value || [])]
      reconcileSelection()
    },
    { immediate: true, deep: true },
  )
  watch(
    () => props.accessId,
    () => {
      checkCache.clear()
      if (props.value === undefined) checkKeys.value = []
      void initialize()
    },
    { immediate: true, flush: 'sync' },
  )
  onDeactivated(() => {
    active = false
    initializeVersion++
  })
  onActivated(() => {
    if (active || disposed) return
    active = true
    // 嵌套在 KeepAlive 的子树里时，外层激活可能先于两个请求会话；等本轮激活结束再发首查。
    const version = initializeVersion
    void nextTick(() => {
      if (version === initializeVersion && active && !disposed) void initialize()
    })
  })
  onScopeDispose(() => {
    disposed = true
    initializeVersion++
    checkCache.clear()
  })
  return {
    spinning: metadata.loading,
    deviceSpinning: listing.loading,
    error,
    retry: () => interactive() ? initialize() : undefined,
    deviceList,
    disabledKeys,
    checkKeys,
    showPage,
    columns,
    pageData,
    checkAll,
    checkChange,
    deviceClick,
    handleSearch,
    pageChange,
  }
}
