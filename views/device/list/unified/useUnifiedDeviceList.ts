import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getToken } from '@jetlinks-web/utils'
import { useMenuStore } from '@jetlinks-web-core/store'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { aggregateDevices_api, countDevice_api, type DeviceLibraryProductFilterOption, type DeviceQueryTerm } from '../../../../api/device'
import { queryDeviceLibraryProductFilterOptions_api } from '../../../../api/device-library'
import { buildIotDeviceDetailPath, getIotDeviceListMenuCode, isIotDeviceListEntry, resolveIotProjectId } from '../hooks/useIotDeviceRouting'
import type { DeviceListProvider, UnifiedDevice } from '../../../../deviceListProvider'
import { useDeviceScope } from '../../../../deviceScope'
import { decodeConditionFilterQuery, encodeConditionFilterQuery, type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { getDeviceListCommonFilterFields, getDeviceListFilterFields, getDeviceListSearchTerms } from '../../../../deviceListFilter'
import { hasDeviceListStateTerm, splitDeviceListStatus } from '../../../../deviceListStatusFilter'
import { useSupportedDeviceListProviders } from '../hooks/useSupportedDeviceListProviders'
import { useUnifiedDeviceRows, type DeviceRowsSnapshot } from './useUnifiedDeviceRows'
import { scopeDeviceQueryTerms } from '../../../../api/deviceQueryTerms'
import { collapseStateDurationTerms, expandStateDurationTerms } from '../hooks/latestStateDuration'

let retainedList: { identity: string; snapshot: DeviceRowsSnapshot; readingIndex: number; readingOffset: number } | undefined

/** 单一设备实例集合，类型 Provider 仅提供限定和字段补充。 */
export function useUnifiedDeviceList() {
  const route = useRoute()
  const router = useRouter()
  const menu = useMenuStore()
  const { t } = useI18n()
  const refreshKey = ref(0)
  const isIotEntry = computed(() => isIotDeviceListEntry(route))
  const deviceProvider: DeviceListProvider = {
    id: 'device', label: () => t('UnifiedDeviceList.device'), order: 10, menuCode: getIotDeviceListMenuCode(route),
    terms: () => [], matches: () => true,
    // 详情继承当前物联或资源中心入口，不能再通过另一个入口的菜单 code 查找。
    detailPath: device => ({
      path: buildIotDeviceDetailPath(resolveIotProjectId(route), device.id, undefined, route),
      query: { ...route.query, type: route.query.type || device.category },
    }),
  }
  const extensions = moduleRegistry.getAllModuleIds().flatMap(id => Object.values(
    moduleRegistry.getResource(id, 'deviceListProviders') || {},
  ) as DeviceListProvider[])
  const authorizedProviders = computed(() => [deviceProvider, ...extensions].filter(provider => provider.id === 'device' || menu.hasMenu(provider.menuCode)).sort((a, b) => a.order - b.order))
  const providersPending = ref(false)
  const providers = useSupportedDeviceListProviders(authorizedProviders, providersPending)
  // 资源中心的旧 type=device 链接沿用“全部”；只有后端支持且已授权的扩展可以切换分类。
  const activeType = computed(() => {
    if (isIotEntry.value) return 'device'
    const requested = route.query.type || (route.path.endsWith('/gateway') ? 'gateway' : route.path.endsWith('/video') ? 'video' : 'all')
    return providers.value.some(provider => provider.id !== 'device' && provider.id === requested) ? String(requested) : 'all'
  })
  const activeProvider = computed(() => providers.value.find(provider => provider.id === activeType.value))
  // 当前分类条件同时传入分页、状态统计与左侧范围统计，保持各处统计口径一致。
  const baseTerms = computed(() => activeType.value === 'all' ? [] : (activeProvider.value?.terms() || []))
  const rows = ref<UnifiedDevice[]>([])
  const submittedSearchTerms = computed(() => getDeviceListSearchTerms(route.query.q))
  const stateSelection = computed(() => splitDeviceListStatus(submittedSearchTerms.value))
  const status = computed(() => String(route.query.status || stateSelection.value.status || 'all'))
  const queryConditions = computed<DeviceQueryTerm[]>(() => {
    const terms: DeviceQueryTerm[] = stateSelection.value.terms.length ? [{ terms: stateSelection.value.terms }] : []
    if (status.value !== 'all') terms.push({ column: 'state', termType: 'eq', value: status.value === 'disabled' ? 'notActive' : status.value })
    return terms
  })
  // 侧栏比较各范围中的匹配数量，不叠加当前选中的空间或分组。
  const scopeCountTerms = computed(() => scopeDeviceQueryTerms(queryConditions.value, baseTerms.value))
  const scope = useDeviceScope(scopeCountTerms, refreshKey, rows)
  const products = ref<DeviceLibraryProductFilterOption[]>([])
  const productLabels = ref<Record<string, string>>({})
  const filterProducts = computed<DeviceLibraryProductFilterOption[]>(() => [
    ...products.value,
    ...Object.entries(productLabels.value).map(([productId, productName]) => ({
      templateId: productId,
      productId,
      productName,
    })),
  ])
  const filterProjectId = computed(() => resolveIotProjectId(route))
  const sharedFilterFields = computed(() => {
    filterProjectId.value
    return getDeviceListCommonFilterFields()
  })
  // 产品选项刷新不重建公共字段，保留用户刚选择的归属名称与候选缓存。
  const filterFields = computed(() => isPrivateDeployment()
    ? getDeviceListFilterFields([], [], [], sharedFilterFields.value)
    : getDeviceListFilterFields([], [], filterProducts.value, sharedFilterFields.value))
  const commonFilterFields = computed(() => filterFields.value.map(field => String(field.dataIndex)))
  const searchTerms = ref<ConditionFilterTerm[]>([])
  const counts = ref<Record<string, number>>({})
  const pendingCounts = ref<string[]>([])
  const failedCounts = ref<string[]>([])
  const countsLoading = computed(() => pendingCounts.value.length > 0)
  const tabProviders = computed(() => providers.value.filter(provider => provider.id !== 'device' && provider.showInTabs !== false))
  const tabs = computed(() => [
    { key: 'all', label: t('UnifiedDeviceList.all'), count: counts.value.all ?? '—', countLoading: pendingCounts.value.includes('all') },
    ...tabProviders.value.map(provider => ({
      key: provider.id, label: provider.label(), count: counts.value[provider.id] ?? '—', countLoading: pendingCounts.value.includes(provider.id),
    })),
  ])
  const statusCounts = ref<Record<string, number>>({})
  const statusCountsLoading = ref(false)
  const statusCountsFailed = ref(false)
  const selectedIds = ref<string[]>([])
  const batchMode = ref(false)
  let countVersion = 0
  let statusCountVersion = 0
  let countController: AbortController | undefined
  let statusController: AbortController | undefined

  // 搜索以已提交路由条件为准，固定所属范围和输入草稿不影响空态操作。
  const hasSearch = computed(() => submittedSearchTerms.value.length > 0 || status.value !== 'all')
  const scopeSearchTerms = computed<DeviceQueryTerm[]>(() => {
    const terms: DeviceQueryTerm[] = [...scope.terms.value]
    const conditions = stateSelection.value.terms
    if (conditions.length) terms.push({ terms: conditions })
    return terms
  })
  const filterTerms = computed<DeviceQueryTerm[]>(() => [...scope.terms.value, ...queryConditions.value])
  const classify = (device: UnifiedDevice) => extensions.find(provider => provider.matches(device))?.id || 'device'
  const providerOf = (device: UnifiedDevice) => providers.value.find(provider => provider.id === device.category)

  const rowState = useUnifiedDeviceRows({ rows,
    prepare: async () => {
      try { await scope.ensureReady() }
      catch { throw new Error(t('UnifiedDeviceList.scopeLoadFailed')) }
    },
    total: computed(() => statusCountsLoading.value || statusCounts.value.all === undefined ? undefined
      : statusCounts.value[status.value]),
    context: () => ({ type: activeType.value, provider: activeProvider.value, terms: filterTerms.value, baseTerms: baseTerms.value }),
    classify, onRows: rememberProductLabels, errorMessage: () => t('UnifiedDeviceList.loadFailed'),
  })
  const readingIndex = ref(0)
  const readingOffset = ref(0)
  const cacheIdentity = () => JSON.stringify([getToken(), resolveIotProjectId(route), activeType.value, route.query.q, status.value,
    scope.scopeType.value, scope.scopeId.value, authorizedProviders.value.map(provider => provider.id)])
  function load(retain = false) {
    clearBatchSelection()
    if (!retain) {
      readingIndex.value = 0; readingOffset.value = 0
      if (retainedList && retainedList.identity === cacheIdentity()) {
        readingIndex.value = retainedList.readingIndex; readingOffset.value = retainedList.readingOffset; rowState.restore(retainedList.snapshot)
        retainedList = undefined; retain = true
      }
    }
    void rowState.reload(retain)
  }
  // 打开设备详情或路由编辑页前保留一份内存快照；返回后后台重验，不跨登录上下文复用。
  function rememberList() {
    retainedList = { identity: cacheIdentity(), snapshot: rowState.snapshot(), readingIndex: readingIndex.value, readingOffset: readingOffset.value }
  }
  async function loadCounts(retryFailed = false) {
    countController?.abort()
    const controller = countController = new AbortController()
    const version = ++countVersion
    const categories = tabProviders.value
    // “全部”统计不能继承任何分类条件。局部重试保留其余分类已返回的数量（含 0）。
    const keys = isIotEntry.value ? [] : retryFailed ? failedCounts.value : ['all', ...categories.map(item => item.id)]
    if (!retryFailed) counts.value = {}
    failedCounts.value = []
    pendingCounts.value = [...keys]
    await Promise.all(keys.map(async key => {
      try {
        const provider = categories.find(item => item.id === key)
        const count = await countDevice_api({}, provider?.terms(), controller.signal)
        if (version === countVersion) counts.value[key] = count
      } catch {
        if (version === countVersion) failedCounts.value.push(key)
      } finally {
        if (version === countVersion) pendingCounts.value = pendingCounts.value.filter(item => item !== key)
      }
    }))
  }
  // 快捷状态的数量统计整个筛选范围，不受当前页和已点击的状态按钮限制。
  async function loadStatusCounts() {
    statusController?.abort()
    const controller = statusController = new AbortController()
    const version = ++statusCountVersion
    statusCountsLoading.value = true
    statusCountsFailed.value = false
    statusCounts.value = {}
    try {
      await scope.ensureReady()
      if (version !== statusCountVersion || controller.signal.aborted) return
      const terms = scopeSearchTerms.value
      const fixedTerms = baseTerms.value
      const values = await aggregateDevices_api({ filter: { terms }, groupBy: [{ column: 'state' }],
        columns: [{ column: 'id', alias: 'total', aggregation: 'COUNT' }] }, fixedTerms, controller.signal)
      const grouped = new Map(values.map(row => {
        const state = row.state
        const value = state && typeof state === 'object' && 'value' in state ? state.value : state
        return [String(value), Number(row.total)] as const
      }))
      if (version === statusCountVersion) statusCounts.value = {
        all: values.reduce((sum, row) => sum + Number(row.total), 0),
        online: grouped.get('online') ?? 0, offline: grouped.get('offline') ?? 0, disabled: grouped.get('notActive') ?? 0,
      }
    } catch { if (version === statusCountVersion && !scope.loadError.value) statusCountsFailed.value = true }
    finally { if (version === statusCountVersion) statusCountsLoading.value = false }
  }
  function changeType(type: string) {
    clearBatchSelection()
    void router.replace({ query: { ...route.query, type } })
  }

  // 批量命令结束后同时清空表格选中态和操作条开关，避免残留“已选 0 台”。
  function clearBatchSelection() {
    selectedIds.value = []
    batchMode.value = false
  }

  // 设备库选项只覆盖已安装模板；列表响应中的产品名称可为详情跳转的任意产品补齐筛选标签。
  function rememberProductLabels(data: UnifiedDevice[]) {
    const labels = { ...productLabels.value }
    data.forEach((device) => {
      const productId = String(device.productId ?? '').trim()
      const productName = String(device.productName ?? '').trim()
      if (productId && productName && productName !== '--') labels[productId] = productName
    })
    productLabels.value = labels
  }

  function search() {
    // 普通字段保存编辑态，状态时长沿原复合协议分享，避免 like 查询值被再次转义。
    const q = encodeConditionFilterQuery(expandStateDurationTerms(searchTerms.value), filterFields.value) || undefined
    const nextStatus = hasDeviceListStateTerm(searchTerms.value) ? undefined : route.query.status
    // 同条件再次搜索仍需重新请求，供用户刷新可能发生变化的设备数据。
    if (q === (route.query.q || undefined) && nextStatus === route.query.status && !route.query.keyword) {
      refresh()
      return
    }
    void router.replace({ query: { ...route.query, keyword: undefined, q, status: nextStatus } })
  }
  // 再次点击已选状态即取消，其他搜索条件及左侧范围保持不变。
  function changeStatus(value: string) {
    const remaining = splitDeviceListStatus(decodeConditionFilterQuery(route.query.q, filterFields.value)).terms
    const q = encodeConditionFilterQuery(expandStateDurationTerms(remaining), filterFields.value) || undefined
    void router.replace({ query: { ...route.query, q, status: value === status.value ? undefined : value } })
  }
  function refresh() { refreshKey.value++; void loadCounts() }
  // 产品与接入方式共用原设备列表的选项接口，区域和分组直接复用侧栏数据。
  const productRetry = ref(0)
  const productsLoading = ref(false)
  const productsFailed = ref(false)
  watch([filterProjectId, productRetry], async ([projectId], previous, onCleanup) => {
    let cancelled = false
    onCleanup(() => { cancelled = true })
    if (previous[0] !== projectId) {
      products.value = []
      productLabels.value = {}
    }
    productsFailed.value = false
    productsLoading.value = false
    if (!projectId || isPrivateDeployment()) return
    productsLoading.value = true
    try {
      const options = await queryDeviceLibraryProductFilterOptions_api(projectId)
      if (!cancelled) products.value = options
    } catch {
      if (!cancelled) productsFailed.value = true
    } finally {
      if (!cancelled) productsLoading.value = false
    }
  }, { immediate: true })
  watch([activeType, () => route.query.q, status, scope.scopeType, scope.scopeId, () => resolveIotProjectId(route), refreshKey], (current, previous) => {
    searchTerms.value = collapseStateDurationTerms(decodeConditionFilterQuery(route.query.q, filterFields.value))
    const sameQuery = previous?.length && current.slice(0, -1).every((value, index) => value === previous[index])
    load(Boolean(sameQuery))
  }, { immediate: true })
  watch([baseTerms, () => route.query.q, scope.scopeType, scope.scopeId, () => resolveIotProjectId(route), refreshKey], () => {
    void loadStatusCounts()
  }, { immediate: true })
  watch([isIotEntry, providers, filterProjectId], () => { void loadCounts() }, { immediate: true })
  const failures = computed(() => [
    ...(productsFailed.value ? [{ key: 'products', message: t('UnifiedDeviceList.productsFailed'), retry: () => { productRetry.value++ } }] : []),
    ...(failedCounts.value.length && !countsLoading.value ? [{
      key: 'categories',
      message: t('UnifiedDeviceList.countsFailed', { categories: tabs.value.filter(tab => failedCounts.value.includes(tab.key)).map(tab => tab.label).join(', ') }),
      retry: () => loadCounts(true),
    }] : []),
    ...(statusCountsFailed.value ? [{ key: 'status', message: t('UnifiedDeviceList.statusFailed'), retry: loadStatusCounts }] : []),
  ])
  onBeforeUnmount(() => { countVersion++; statusCountVersion++; countController?.abort(); statusController?.abort() })
  return { ...rowState, failures, productsLoading, providersPending, countsLoading, statusCountsLoading, providers, isIotEntry, tabs, activeType, activeProvider, scope, baseTerms, filterTerms, filterFields, commonFilterFields, searchTerms, hasSearch, status, rows, counts, statusCounts, selectedIds, batchMode, providerOf, changeType, search, changeStatus, refresh, clearBatchSelection, readingIndex, readingOffset, rememberList }
}
