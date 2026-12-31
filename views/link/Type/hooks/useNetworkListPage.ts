import { computed, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  decodeConditionFilterQuery,
  encodeConditionFilterQuery,
  type ConditionFieldSchema,
  type ConditionFilterChangePayload,
  type ConditionTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import type { ProTableQueryParams, ProTableRequestContext } from '@jetlinks-web-core/components'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { query, remove, shutdown, start, supports } from '../../../../api/link/type'
import {
  formatNetworkEndpoints,
  getNetworkStatusTone,
  getNetworkTypeDisplayName,
  getNetworkTypeValue,
  getNetworkTypeVisualMeta,
  type NetworkEndpointLabels,
  type NetworkEndpointSummary,
} from '../networkPresentation'

export type NetworkStatusFilter = 'all' | 'enabled' | 'disabled'

export interface NetworkStateCounts {
  all?: number
  enabled?: number
  disabled?: number
}

export interface NetworkTableAction {
  key: 'view' | 'update' | 'action' | 'delete'
  text: string
  icon: string
  common?: boolean
  danger?: boolean
  separated?: boolean
  disabled?: boolean
  tooltip?: Record<string, any>
  popConfirm?: {
    title: string
    onConfirm: () => Promise<any>
  }
  onClick?: () => void
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  const candidate = error as { name?: string; code?: string } | null
  return Boolean(
    signal?.aborted ||
    candidate?.name === 'AbortError' ||
    candidate?.name === 'CanceledError' ||
    candidate?.code === 'ERR_CANCELED',
  )
}

function cloneTerms(terms?: ConditionTerm[]): ConditionTerm[] {
  if (!Array.isArray(terms)) return []
  return JSON.parse(JSON.stringify(terms))
}

export function useNetworkListPage() {
  const { t: $t, locale } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const menuStore = useMenuStore()
  const authStore = useAuthStore()

  const tableRef = ref<{ reload?: (params?: Record<string, any>) => void } | null>(null)
  const statusFilter = ref<NetworkStatusFilter>('all')
  const filterTerms = ref<ConditionTerm[]>([])
  const submittedFilterTerms = ref<ConditionTerm[]>([])
  const loadedSuccessfully = ref(false)
  const loadError = ref(false)
  const lastFailedFirstPage = ref(false)
  const stateCounts = ref<NetworkStateCounts>({})
  const stateCountsLoading = ref(false)
  const drawerOpen = ref(false)
  const drawerRecord = ref<Record<string, any> | null>(null)
  const supportsOptions = ref<Array<{ label: string; value: string }>>([])
  const supportsLoaded = ref(false)

  let countGeneration = 0
  let countController: AbortController | undefined
  let syncingRoute = false

  const canCreate = computed(() => authStore.hasPermission('link/Type:add'))

  const endpointLabels = computed<NetworkEndpointLabels>(() => ({
    publicPrefix: $t('Type.network.publicTag'),
    remotePrefix: $t('Type.network.remoteTag'),
    sharedCluster: $t('Type.index.196842-3'),
  }))

  const loadSupports = async () => {
    if (supportsLoaded.value && supportsOptions.value.length) return supportsOptions.value
    try {
      const res: any = await supports()
      if (res?.success && Array.isArray(res.result)) {
        supportsOptions.value = res.result.map((item: any) => ({
          value: item.id,
          label: item.name,
        }))
        supportsLoaded.value = true
      }
    } catch {
      // 保留空候选项，避免筛选下拉抛错
    }
    return supportsOptions.value
  }

  const filterFields = computed<ConditionFieldSchema[]>(() => {
    const fields: ConditionFieldSchema[] = [
      {
        title: $t('Type.index.196842-5'),
        dataIndex: 'name',
        key: 'name',
        search: { type: 'string' },
      },
      {
        title: $t('Type.index.196842-1'),
        dataIndex: 'type',
        key: 'type',
        search: {
          type: 'select',
          options: loadSupports,
        },
      },
    ]
    if (isNoCommunity) {
      fields.push({
        title: $t('Type.index.196842-6'),
        dataIndex: 'shareCluster',
        key: 'shareCluster',
        search: {
          type: 'select',
          options: [
            { label: $t('Type.index.196842-3'), value: true },
            { label: $t('Type.index.196842-4'), value: false },
          ],
        },
      })
    }
    fields.push(
      {
        title: $t('Type.index.196842-7'),
        dataIndex: 'state',
        key: 'state',
        search: {
          type: 'select',
          options: [
            { label: $t('Type.index.196842-8'), value: 'enabled' },
            { label: $t('Type.index.196842-9'), value: 'disabled' },
          ],
        },
      },
      {
        title: $t('Type.index.196842-10'),
        dataIndex: 'description',
        key: 'description',
        search: { type: 'string' },
      },
    )
    return fields
  })

  const columns = computed(() => {
    const cols: Record<string, any>[] = [
      {
        title: $t('Type.index.196842-5'),
        dataIndex: 'name',
        key: 'name',
        ellipsis: true,
        width: '22%',
        fixed: 'left',
        scopedSlots: true,
      },
      {
        title: $t('Type.index.196842-7'),
        dataIndex: 'state',
        key: 'state',
        width: 100,
        scopedSlots: true,
      },
    ]

    if (isNoCommunity) {
      cols.push({
        title: $t('Type.index.196842-6'),
        dataIndex: 'shareCluster',
        key: 'shareCluster',
        width: 176,
        ellipsis: true,
        scopedSlots: true,
      })
    }

    cols.push(
      {
        title: $t('Type.network.endpointColumn'),
        dataIndex: 'details',
        key: 'details',
        width: '30%',
        scopedSlots: true,
      },
      {
        title: $t('Type.index.196842-10'),
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        width: '18%',
        scopedSlots: true,
      },
      {
        title: $t('Type.index.196842-11'),
        key: 'action',
        fixed: 'right',
        width: 96,
        align: 'right',
        scopedSlots: true,
      },
    )
    return cols
  })

  const defaultParams = {
    sorts: [{ name: 'createTime', order: 'desc' }],
  }

  const submittedTerms = computed<ConditionTerm[]>(() => {
    const base = cloneTerms(submittedFilterTerms.value)
    if (statusFilter.value !== 'all') {
      base.push({
        column: 'state',
        termType: 'eq',
        value: statusFilter.value,
      })
    }
    return base
  })

  const tableParams = computed(() => ({
    terms: submittedTerms.value,
  }))

  const formatNumber = (value: number) => new Intl.NumberFormat(locale.value).format(value)

  const statusSegmentedOptions = computed(() => [
    {
      value: 'all' as const,
      payload: {
        value: 'all' as const,
        label: $t('Type.network.statusAll'),
        count: stateCounts.value.all,
      },
    },
    {
      value: 'enabled' as const,
      payload: {
        value: 'enabled' as const,
        label: $t('Type.index.196842-8'),
        tone: 'success' as const,
        count: stateCounts.value.enabled,
      },
    },
    {
      value: 'disabled' as const,
      payload: {
        value: 'disabled' as const,
        label: $t('Type.index.196842-9'),
        tone: 'disabled' as const,
        count: stateCounts.value.disabled,
      },
    },
  ])

  const queryStateCount = async (
    baseTerms: ConditionTerm[],
    stateValue: 'enabled' | 'disabled' | undefined,
    signal: AbortSignal,
  ): Promise<number | undefined> => {
    const terms = cloneTerms(baseTerms)
    if (stateValue) {
      terms.push({ column: 'state', termType: 'eq', value: stateValue })
    }
    const res: any = await query({ pageIndex: 0, pageSize: 1, terms }, { signal })
    if (res?.success && typeof res?.result?.total === 'number') {
      return res.result.total
    }
    return undefined
  }

  const reloadStateCounts = async () => {
    const id = ++countGeneration
    countController?.abort()
    countController = new AbortController()
    const { signal } = countController
    stateCountsLoading.value = true

    const baseTerms = cloneTerms(submittedFilterTerms.value)
    try {
      const [all, enabled, disabled] = await Promise.all([
        queryStateCount(baseTerms, undefined, signal).catch(() => undefined),
        queryStateCount(baseTerms, 'enabled', signal).catch(() => undefined),
        queryStateCount(baseTerms, 'disabled', signal).catch(() => undefined),
      ])
      if (id !== countGeneration || signal.aborted) return
      stateCounts.value = { all, enabled, disabled }
    } finally {
      if (id === countGeneration && !signal.aborted) {
        stateCountsLoading.value = false
      }
    }
  }

  const loadPage = async (params: ProTableQueryParams, context: ProTableRequestContext) => {
    loadError.value = false
    try {
      const res: any = await query(params, { signal: context.signal })
      if (!context.signal.aborted) {
        if (res?.success) {
          loadedSuccessfully.value = true
          lastFailedFirstPage.value = false
        } else {
          loadError.value = true
          lastFailedFirstPage.value = (params.pageIndex || 0) === 0
        }
      }
      return res
    } catch (error) {
      if (!isAbortError(error, context.signal)) {
        loadError.value = true
        lastFailedFirstPage.value = (params.pageIndex || 0) === 0
      }
      throw error
    }
  }

  const handleRequestError = () => {
    loadError.value = true
  }

  const retryLoad = () => {
    loadError.value = false
    if (lastFailedFirstPage.value) {
      tableRef.value?.reload?.({ pageIndex: 0 })
    } else {
      tableRef.value?.reload?.()
    }
    void reloadStateCounts()
  }

  const refresh = () => {
    loadError.value = false
    tableRef.value?.reload?.()
    void reloadStateCounts()
  }

  const syncQueryToRoute = () => {
    const q = encodeConditionFilterQuery(submittedFilterTerms.value, filterFields.value) || undefined
    const status = statusFilter.value === 'all' ? undefined : statusFilter.value
    const currentQ = typeof route.query.q === 'string' ? route.query.q : undefined
    const currentStatus = typeof route.query.status === 'string' ? route.query.status : undefined
    if (q === currentQ && status === currentStatus) return

    syncingRoute = true
    const nextQuery: Record<string, any> = { ...route.query }
    if (q) nextQuery.q = q
    else delete nextQuery.q
    if (status) nextQuery.status = status
    else delete nextQuery.status

    router.replace({ query: nextQuery }).finally(() => {
      syncingRoute = false
    })
  }

  const restoreFromRoute = () => {
    const decoded = decodeConditionFilterQuery(route.query.q, filterFields.value)
    filterTerms.value = cloneTerms(decoded)
    submittedFilterTerms.value = cloneTerms(decoded)
    const routeStatus = route.query.status
    statusFilter.value =
      routeStatus === 'enabled' || routeStatus === 'disabled' ? routeStatus : 'all'
  }

  const handleFilterChange = (payload: ConditionFilterChangePayload) => {
    const nextTerms = cloneTerms(payload?.filter?.terms)
    submittedFilterTerms.value = nextTerms
    syncQueryToRoute()
    void reloadStateCounts()
  }

  const handleStatusChange = (value: string | number) => {
    const next: NetworkStatusFilter =
      value === 'enabled' || value === 'disabled' ? value : 'all'
    if (statusFilter.value === next) return
    statusFilter.value = next
    syncQueryToRoute()
  }

  const clearAllFilters = () => {
    filterTerms.value = []
    submittedFilterTerms.value = []
    statusFilter.value = 'all'
    syncQueryToRoute()
    void reloadStateCounts()
  }

  const handleAdd = () => {
    menuStore.jumpPage('link/Type/Detail', {
      params: { id: ':id' },
      query: { view: 'false' },
    })
  }

  const handleEdit = (id: string) => {
    menuStore.jumpPage('link/Type/Detail', {
      params: { id },
      query: { view: 'false' },
    })
  }

  const openDetailDrawer = (record: Record<string, any>) => {
    drawerRecord.value = record
    drawerOpen.value = true
  }

  const handleToggleState = async (record: Record<string, any>) => {
    const isEnabled = record?.state?.value === 'enabled'
    try {
      const res: any = isEnabled ? await shutdown(record.id) : await start(record.id)
      if (res?.success) {
        onlyMessage($t('Type.index.196842-16'), 'success')
        refresh()
        return true
      }
      onlyMessage(res?.message || $t('Type.network.operationFailed'), 'error')
      return false
    } catch (error: any) {
      onlyMessage(error?.message || $t('Type.network.operationFailed'), 'error')
      return false
    }
  }

  const handleDelete = async (record: Record<string, any>) => {
    try {
      const res: any = await remove(record.id)
      if (res?.success) {
        onlyMessage($t('Type.index.196842-16'), 'success')
        if (drawerRecord.value?.id === record.id) {
          drawerOpen.value = false
          drawerRecord.value = null
        }
        refresh()
        return true
      }
      onlyMessage(res?.message || $t('Type.network.operationFailed'), 'error')
      return false
    } catch (error: any) {
      onlyMessage(error?.message || $t('Type.network.operationFailed'), 'error')
      return false
    }
  }

  const getActions = (record: Record<string, any>): NetworkTableAction[] => {
    if (!record) return []
    const isEnabled = record.state?.value === 'enabled'
    const toggleLabel = isEnabled ? $t('Type.index.196842-9') : $t('Type.index.196842-12')

    return [
      {
        key: 'update',
        text: $t('Type.index.196842-14'),
        icon: 'EditOutlined',
        common: true,
        tooltip: { title: $t('Type.index.196842-14') },
        onClick: () => handleEdit(record.id),
      },
      {
        key: 'view',
        text: $t('Type.index.196842-13'),
        icon: 'EyeOutlined',
        tooltip: { title: $t('Type.index.196842-13') },
        onClick: () => openDetailDrawer(record),
      },
      {
        key: 'action',
        text: toggleLabel,
        icon: isEnabled ? 'StopOutlined' : 'CheckCircleOutlined',
        tooltip: { title: toggleLabel },
        popConfirm: {
          title: $t('Type.index.196842-15', [toggleLabel]),
          onConfirm: () => handleToggleState(record),
        },
      },
      {
        key: 'delete',
        text: $t('Type.index.196842-17'),
        icon: 'DeleteOutlined',
        danger: true,
        separated: true,
        disabled: isEnabled,
        tooltip: {
          title: isEnabled ? $t('Type.index.196842-18') : $t('Type.index.196842-17'),
        },
        popConfirm: {
          title: $t('Type.index.196842-19'),
          onConfirm: () => handleDelete(record),
        },
      },
    ]
  }

  const copyText = async (text: string, successMessage?: string) => {
    if (!text) return
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      onlyMessage(successMessage || $t('Type.network.copied'), 'success')
    } catch {
      onlyMessage($t('Type.network.copyFailed'), 'error')
    }
  }

  const getEndpointSummary = (record: Record<string, any>): NetworkEndpointSummary =>
    formatNetworkEndpoints(record, endpointLabels.value)

  const getTypeMeta = (record: Record<string, any>) =>
    getNetworkTypeVisualMeta(getNetworkTypeValue(record))

  const getTypeDisplayName = (record: Record<string, any>) =>
    getNetworkTypeDisplayName(record)

  const getStatusTone = (record: Record<string, any>) =>
    getNetworkStatusTone(record?.state?.value)

  watch(
    () => [route.query.q, route.query.status],
    () => {
      if (syncingRoute) return
      restoreFromRoute()
      void reloadStateCounts()
    },
  )

  onMounted(() => {
    restoreFromRoute()
    void reloadStateCounts()
  })

  onActivated(() => {
    void reloadStateCounts()
  })

  onBeforeUnmount(() => {
    countGeneration++
    countController?.abort()
  })

  return {
    tableRef,
    columns,
    defaultParams,
    filterFields,
    filterTerms,
    submittedTerms,
    tableParams,
    statusFilter,
    statusSegmentedOptions,
    stateCountsLoading,
    loadedSuccessfully,
    loadError,
    canCreate,
    drawerOpen,
    drawerRecord,
    endpointLabels,
    formatNumber,
    loadPage,
    handleRequestError,
    retryLoad,
    refresh,
    handleFilterChange,
    handleStatusChange,
    clearAllFilters,
    handleAdd,
    handleEdit,
    openDetailDrawer,
    handleToggleState,
    getActions,
    copyText,
    getEndpointSummary,
    getTypeMeta,
    getTypeDisplayName,
    getStatusTone,
  }
}
