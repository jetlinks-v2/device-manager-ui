import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getToken } from '@jetlinks-web/utils'
import { useMenuStore } from '@jetlinks-web-core/store'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { aggregateDevices_api, type DeviceLibraryProductFilterOption, type DeviceQueryTerm } from '../../../../api/device'
import { queryDeviceLibraryProductFilterOptions_api } from '../../../../api/device-library'
import { buildIotDeviceDetailPath, getIotDeviceListMenuCode, isIotDeviceListEntry, resolveIotProjectId } from '../hooks/useIotDeviceRouting'
import { getDeviceListScopeTerms, type DeviceListProvider, type UnifiedDevice } from '../../../../deviceListProvider'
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
export function useUnifiedDeviceList(gateway?: DeviceListProvider, video = false) {
  const route = useRoute()
  const router = useRouter()
  const menu = useMenuStore()
  const { t } = useI18n()
  const refreshKey = ref(0)
  const isIotEntry = isIotDeviceListEntry(route)
  const deviceProvider: DeviceListProvider = {
    id: 'device', label: () => t('UnifiedDeviceList.device'), order: 10, menuCode: getIotDeviceListMenuCode(route),
    terms: isIotEntry ? () => [] : getDeviceListScopeTerms, matches: () => true,
    // 详情继承当前物联或资源中心入口，不能再通过另一个入口的菜单 code 查找。
    detailPath: device => ({
      path: buildIotDeviceDetailPath(resolveIotProjectId(route), device.id, undefined, route),
      query: { ...route.query, type: route.query.type || device.category },
    }),
  }
  // 边缘节点页仅可使用已通过服务与菜单检查的 Provider，不回退到设备范围。
  const extensions = gateway ? [gateway] : moduleRegistry.getAllModuleIds().flatMap(id => Object.values(
    moduleRegistry.getResource(id, 'deviceListProviders') || {},
  ) as DeviceListProvider[])
  // 只有历史物联入口和产品创建引导仍需要在设备页解析边缘节点详情。
  const needsGateway = isIotEntry || route.query.onboarding === 'product-created'
  const authorizedProviders = computed(() => gateway ? [gateway] : [
    deviceProvider,
    ...extensions.filter(provider => (provider.id !== 'gateway' || needsGateway) && menu.hasMenu(provider.menuCode)),
  ].sort((a, b) => a.order - b.order))
  const providersPending = ref(false)
  const providers = gateway ? authorizedProviders : useSupportedDeviceListProviders(authorizedProviders, providersPending)
  const activeProvider = computed(() => gateway
    ?? (video ? providers.value.find(provider => provider.id === 'video') : undefined)
    ?? deviceProvider)
  const activeType = computed(() => activeProvider.value.id)
  const baseTerms = computed(() => activeProvider.value.terms())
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
  const filterFields = computed(() => {
    const fields = getDeviceListFilterFields([], [], isPrivateDeployment() ? [] : filterProducts.value, sharedFilterFields.value)
    if (!gateway) return fields
    return fields.map(field => {
      if (field.dataIndex === 'name') return { ...field, title: t('UnifiedDeviceList.gatewayName') }
      if (field.dataIndex === 'id') return { ...field, title: t('UnifiedDeviceList.gatewayId') }
      return field
    })
  })
  const commonFilterFields = computed(() => filterFields.value.map(field => String(field.dataIndex)))
  const searchTerms = ref<ConditionFilterTerm[]>([])
  const statusCounts = ref<Record<string, number>>({})
  const statusCountsLoading = ref(false)
  const statusCountsFailed = ref(false)
  const selectedIds = ref<string[]>([])
  const batchMode = ref(false)
  let statusCountVersion = 0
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
  const classify = (device: UnifiedDevice) => gateway?.id || extensions.find(provider => provider.matches(device))?.id || 'device'
  const providerOf = (device: UnifiedDevice) => providers.value.find(provider => provider.id === device.category)

  const rowState = useUnifiedDeviceRows({ rows,
    prepare: async () => {
      try { await scope.ensureReady() }
      catch { throw new Error(t('UnifiedDeviceList.scopeLoadFailed')) }
    },
    total: computed(() => statusCountsLoading.value || statusCounts.value.all === undefined ? undefined
      : statusCounts.value[status.value]),
    context: () => ({ type: activeType.value, provider: activeProvider.value, terms: filterTerms.value, baseTerms: baseTerms.value }),
    classify, onRows: rememberProductLabels, errorMessage: () => t(gateway ? 'UnifiedDeviceList.gatewayLoadFailed' : 'UnifiedDeviceList.loadFailed'),
  })
  const readingIndex = ref(0)
  const readingOffset = ref(0)
  const cacheIdentity = () => JSON.stringify([getToken(), resolveIotProjectId(route), route.path, activeType.value, route.query.q, status.value,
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
  function refresh() { refreshKey.value++ }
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
  const failures = computed(() => [
    ...(productsFailed.value ? [{ key: 'products', message: t('UnifiedDeviceList.productsFailed'), retry: () => { productRetry.value++ } }] : []),
    ...(statusCountsFailed.value ? [{ key: 'status', message: t(gateway ? 'UnifiedDeviceList.gatewayStatusFailed' : 'UnifiedDeviceList.statusFailed'), retry: loadStatusCounts }] : []),
  ])
  onBeforeUnmount(() => { statusCountVersion++; statusController?.abort() })
  return { ...rowState, failures, productsLoading, providersPending, statusCountsLoading, providers, activeType, activeProvider, scope, baseTerms, filterTerms, filterFields, commonFilterFields, searchTerms, hasSearch, status, rows, statusCounts, selectedIds, batchMode, providerOf, search, changeStatus, refresh, clearBatchSelection, readingIndex, readingOffset, rememberList }
}
