import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import i18n from '@jetlinks-web-core/locales'
import type { useDeviceAlarmPage } from './useDeviceAlarmPage'
import { useMetricAlarmRuleList } from './useMetricAlarmRuleList'
import { changeMetricAlarmState, deleteMetricAlarm, queryMetricAlarmCapabilities } from '../../../../api/metricAlarm'
import { metricAlarmEnabled } from '../metricAlarm'
import { queryActiveRuleCounts } from '../workspaceApi'
import type { DeviceAlarmRow } from '../types'

/**
 * 工作区只写联动选择、计数与互斥状态。入口平级创建属性会话，搜索或写后刷新触发对应加载。
 * 换页及卸载时作废旧列表与计数，局部刷新不清掉其他页；组件销毁时一并释放监听。
 */
export function useDeviceAlarmWorkspace(page: Pick<ReturnType<typeof useDeviceAlarmPage>,
  'submittedKeyword' | 'pageSize' | 'saving' | 'rows' | 'total' | 'invalidateList' | 'tableRequest' | 'appendRulePage'
  | 'reloadRuleRange' | 'remove' | 'openCreate' | 'searchKey' | 'reloadKey'>) {
  const metricRules = useMetricAlarmRuleList(() => page.submittedKeyword.value, () => page.pageSize.value)
  const metricAvailable = ref(false)
  const metricWritable = ref(false)
  let metricDiscovery: ReturnType<typeof queryMetricAlarmCapabilities> | undefined
  async function loadMetricRules(reset: boolean) {
    if (!metricAlarmEnabled) return
    // 部署未启用指标或当前用户无指标权限时，属性规则与历史记录独立可用。
    metricDiscovery ??= queryMetricAlarmCapabilities().catch(() => {
      metricDiscovery = undefined
      return { available: false, writable: false }
    })
    const capabilities = await metricDiscovery
    metricAvailable.value = capabilities.available
    metricWritable.value = capabilities.writable
    if (capabilities.available) await metricRules.load(reset)
  }
  const selected = ref<DeviceAlarmRow>()
  const ruleId = computed(() => selected.value?.id)
  const activeCounts = ref<Record<string, number>>()
  const statusError = ref(false)
  const listError = ref(false)
  const loading = ref(false)
  const running = ref(false)
  const busy = computed(() => running.value || page.saving.value)
  const creating = ref(false)
  const loadingMore = ref(false)
  const loadMoreError = ref(false)
  // 服务端返回空页时立即停止滚动加载，避免偏移分页在总数不一致时反复请求。
  const exhausted = ref(false)
  const hasMoreProperties = computed(() => !exhausted.value && page.rows.value.length < page.total.value)
  const hasMore = computed(() => hasMoreProperties.value || metricRules.hasMore.value)
  let sequence = 0
  let countSequence = 0

  function currentRuleIds() {
    return [...page.rows.value, ...metricRules.rules.value].map(row => row.id).filter((id): id is string => Boolean(id))
  }

  /** 只保留当前列表仍显示的规则，追加页的并发结果不会被更早的全量结果抹掉。 */
  function mergeCounts(counts: Record<string, number>) {
    const merged = { ...(activeCounts.value ?? {}), ...counts }
    const visible = new Set(currentRuleIds())
    activeCounts.value = Object.fromEntries(Object.entries(merged).filter(([id]) => visible.has(id)))
  }

  async function loadCounts() {
    const current = ++countSequence
    statusError.value = false
    try {
      const counts = await queryActiveRuleCounts(currentRuleIds())
      if (current === countSequence) mergeCounts(counts)
    } catch {
      if (current === countSequence) statusError.value = true
    }
  }

  function syncSelected() {
    // 左侧搜索/翻页不得悄悄改变右侧范围；仅刷新已选规则的配置快照。
    const updated = page.rows.value.find(row => row.id === selected.value?.id)
    if (updated && selected.value) selected.value = updated
  }

  async function load(index = 0, size = page.pageSize.value) {
    const current = ++sequence
    countSequence += 1
    activeCounts.value = undefined
    exhausted.value = false
    loadMoreError.value = false
    loadingMore.value = false
    page.invalidateList()
    loading.value = true
    listError.value = false
    try {
      const result = await Promise.allSettled([page.tableRequest({ pageIndex: index, pageSize: size }), loadMetricRules(true)])
      if (current !== sequence) return
      listError.value = result.some(item => item.status === 'rejected')
      syncSelected()
      void loadCounts()
    } catch {
      if (current === sequence) listError.value = true
    } finally {
      if (current === sequence) loading.value = false
    }
  }

  /** 滚动到底部时追加下一页；失败保留已加载列表，由页脚重试。 */
  async function loadMore() {
    if (loading.value || loadingMore.value || !hasMore.value) return
    const current = sequence
    loadingMore.value = true
    loadMoreError.value = false
    try {
      const result = await Promise.allSettled([
        hasMoreProperties.value ? page.appendRulePage() : undefined,
        metricRules.loadMore(),
      ])
      if (current !== sequence) return
      loadMoreError.value = result.some(item => item.status === 'rejected')
      const [properties] = result
      if (properties.status === 'fulfilled' && properties.value && !properties.value.stale && !properties.value.received) exhausted.value = true
      syncSelected()
      void loadCounts()
    } finally {
      if (current === sequence) loadingMore.value = false
    }
  }

  /** 编辑/删除后重取已加载页范围，保留用户的滚动深度。 */
  async function reloadLoaded() {
    const current = ++sequence
    countSequence += 1
    loadingMore.value = false
    loadMoreError.value = false
    page.invalidateList()
    loading.value = true
    listError.value = false
    try {
      const results = await Promise.allSettled([page.reloadRuleRange(), loadMetricRules(false)])
      if (current !== sequence) return
      listError.value = results.some(item => item.status === 'rejected')
      syncSelected()
      void loadCounts()
    } catch {
      if (current === sequence) listError.value = true
    } finally {
      if (current === sequence) loading.value = false
    }
  }

  function select(row: DeviceAlarmRow) { if (row.id) selected.value = row }
  function showAllRecords() { selected.value = undefined }
  async function remove(row: DeviceAlarmRow) {
    await page.remove(row)
    if (row.id === selected.value?.id) showAllRecords()
  }
  async function toggleMetricRule(id: string, enabled: boolean) {
    await changeMetricAlarmState(id, enabled)
    await reloadLoaded()
  }

  async function removeMetricRule(id: string) {
    await deleteMetricAlarm(id)
    if (selected.value?.id === id) showAllRecords()
    await reloadLoaded()
  }

  async function run<Args extends unknown[]>(action: (...args: Args) => Promise<unknown>, ...args: Args) {
    if (busy.value) return
    running.value = true
    try {
      await action(...args)
    } catch (error) {
      // HTTP 4xx/5xx 由请求层统一通知；HTTP 200 业务失败需在此反馈给用户，避免静默无提示。
      if (!(error && typeof error === 'object' && 'isAxiosError' in error)) {
        const raw = error instanceof Error ? error.message : ''
        message.error(raw && raw !== 'PropertyRules.saveFailed' ? raw : i18n.global.t('PropertyRules.saveFailed'))
      }
    } finally {
      running.value = false
    }
  }
  function create() {
    return run(async () => {
      // 操作互斥继续使用 busy，新增加载动画只跟随新增动作。
      creating.value = true
      try { await page.openCreate() } finally { creating.value = false }
    })
  }
  // 搜索/首次加载回到第一页；编辑/删除只重取已加载范围。
  watch(page.searchKey, () => { void load(0) }, { immediate: true })
  watch(page.reloadKey, () => { void reloadLoaded() })
  onBeforeUnmount(() => { sequence += 1; countSequence += 1 })
  return { selected, ruleId, activeCounts, statusError, listError, loading, busy, creating,
    loadingMore, loadMoreError, hasMore, load, loadMore, loadCounts, select, showAllRecords, remove, run, create, reloadLoaded, toggleMetricRule, removeMetricRule,
    metricAvailable, metricWritable, metricRules: metricRules.rules, metricTotal: metricRules.total }
}
