import { computed, onActivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import {
  buildQueryFilter,
  decodeConditionFilterQuery,
  encodeConditionFilterQuery,
  type ConditionFieldSchema,
  type ConditionFilterChangePayload,
  type ConditionTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import type { ProTableQueryParams, ProTableRequestContext } from '@jetlinks-web-core/components'
import { useAuthStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { list, remove } from '../../../../api/link/protocol'
import { getI18nText } from '../../../../utils/i18n'
import { useProtocolTypeProviders } from '../useProtocolTypeProviders'
import {
  getProtocolPackageDisplay,
  getProtocolTypeTone,
  getProtocolVersionDisplay,
  isProtocolResponseSuccess,
  normalizeProtocolType,
} from '../protocolPresentation'

export interface ProtocolTableAction {
  key: 'update' | 'delete'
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

export function useProtocolList() {
  const { t: $t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const authStore = useAuthStore()
  const { typeFilterOptions, typeLabel } = useProtocolTypeProviders()

  const tableRef = ref<{ reload?: (params?: Record<string, any>) => void } | null>(null)
  const filterTerms = ref<ConditionTerm[]>([])
  const submittedRawTerms = ref<ConditionTerm[]>([])
  const submittedQueryTerms = ref<ConditionTerm[]>([])
  const loadedSuccessfully = ref(false)
  const loadError = ref(false)
  const lastFailedFirstPage = ref(false)

  const visible = ref(false)
  const current = ref<Record<string, any>>({})

  let syncingRoute = false
  let retryFirstPagePending = false

  const canCreate = computed(() => authStore.hasPermission('link/Protocol:add'))

  const filterFields = computed<ConditionFieldSchema[]>(() => [
    {
      title: $t('Protocol.index.437945-2'),
      dataIndex: 'name',
      key: 'name',
      search: { type: 'string' },
    },
    {
      title: 'ID',
      dataIndex: 'id',
      key: 'id',
      search: {
        type: 'string',
        defaultTermType: 'eq',
      },
    },
    {
      title: $t('Protocol.index.437945-1'),
      dataIndex: 'type',
      key: 'type',
      search: {
        type: 'select',
        options: typeFilterOptions.value,
      },
    },
    {
      title: $t('Protocol.index.437945-3'),
      dataIndex: 'description',
      key: 'description',
      search: { type: 'string' },
    },
  ])

  const columns = computed(() => [
    {
      title: $t('Protocol.list.colNameId'),
      dataIndex: 'name',
      key: 'name',
      fixed: 'left' as const,
      width: '26%',
      ellipsis: true,
      scopedSlots: true,
    },
    {
      title: $t('Protocol.index.437945-1'),
      dataIndex: 'type',
      key: 'type',
      width: 140,
      scopedSlots: true,
    },
    {
      title: $t('Protocol.list.colPackage'),
      dataIndex: 'package',
      key: 'package',
      width: '22%',
      ellipsis: true,
      scopedSlots: true,
    },
    {
      title: $t('Protocol.list.colVersion'),
      dataIndex: 'version',
      key: 'version',
      width: 112,
      scopedSlots: true,
    },
    {
      title: $t('Protocol.index.437945-3'),
      dataIndex: 'description',
      key: 'description',
      width: '20%',
      ellipsis: true,
      scopedSlots: true,
    },
    {
      title: $t('Protocol.index.437945-4'),
      key: 'action',
      fixed: 'right' as const,
      width: 96,
      align: 'right' as const,
      scopedSlots: true,
    },
  ])

  const defaultParams = {
    sorts: [{ name: 'createTime', order: 'desc' }],
  }

  const tableParams = computed(() => ({
    terms: submittedQueryTerms.value,
  }))

  const loadPage = async (params: ProTableQueryParams, context: ProTableRequestContext) => {
    const requestParams = retryFirstPagePending
      ? { ...params, pageIndex: 0 }
      : params
    retryFirstPagePending = false
    loadError.value = false
    try {
      const res: any = await list(requestParams, { signal: context.signal })
      if (!context.signal.aborted) {
        if (isProtocolResponseSuccess(res)) {
          loadedSuccessfully.value = true
          lastFailedFirstPage.value = false
        } else {
          loadError.value = true
          lastFailedFirstPage.value = (requestParams.pageIndex || 0) === 0
        }
      }
      return res
    } catch (error) {
      if (!isAbortError(error, context.signal)) {
        loadError.value = true
        lastFailedFirstPage.value = (requestParams.pageIndex || 0) === 0
      }
      throw error
    }
  }

  const handleRequestError = () => {
    loadError.value = true
  }

  const retryLoad = () => {
    loadError.value = false
    retryFirstPagePending = lastFailedFirstPage.value
    tableRef.value?.reload?.()
  }

  const refresh = () => {
    loadError.value = false
    retryFirstPagePending = false
    tableRef.value?.reload?.()
  }

  const syncQueryToRoute = () => {
    const q = encodeConditionFilterQuery(submittedRawTerms.value, filterFields.value) || undefined
    const currentQ = typeof route.query.q === 'string' ? route.query.q : undefined
    if (q === currentQ) return

    syncingRoute = true
    const nextQuery: Record<string, any> = { ...route.query }
    if (q) nextQuery.q = q
    else delete nextQuery.q

    router.replace({ query: nextQuery }).finally(() => {
      syncingRoute = false
    })
  }

  const restoreQueryFromRoute = () => {
    if (syncingRoute) return
    const decoded = decodeConditionFilterQuery(route.query.q, filterFields.value)
    const nextTerms = Array.isArray(decoded) ? decoded : []
    const currentEncoded = encodeConditionFilterQuery(submittedRawTerms.value, filterFields.value)
    const nextEncoded = encodeConditionFilterQuery(nextTerms, filterFields.value)
    if (currentEncoded === nextEncoded) return
    filterTerms.value = cloneTerms(nextTerms)
    submittedRawTerms.value = cloneTerms(nextTerms)
    submittedQueryTerms.value = cloneTerms(
      buildQueryFilter(nextTerms, filterFields.value).terms as ConditionTerm[] | undefined,
    )
  }

  const handleFilterChange = (payload: ConditionFilterChangePayload) => {
    const queryTerms = cloneTerms(
      (payload?.filter?.terms ?? payload?.terms) as ConditionTerm[] | undefined,
    )
    const rawTerms = queryTerms.length ? cloneTerms(filterTerms.value) : []
    submittedRawTerms.value = rawTerms
    submittedQueryTerms.value = queryTerms
    syncQueryToRoute()
  }

  const clearAllFilters = () => {
    filterTerms.value = []
    submittedRawTerms.value = []
    submittedQueryTerms.value = []
    syncQueryToRoute()
  }

  const handleAdd = () => {
    if (!canCreate.value) return
    current.value = {}
    visible.value = true
  }

  const handleEdit = (record: Record<string, any>) => {
    current.value = cloneDeep(record)
    visible.value = true
  }

  const saveChange = (saved: boolean) => {
    visible.value = false
    current.value = {}
    if (saved) {
      onlyMessage($t('Protocol.index.437945-8'), 'success')
      tableRef.value?.reload?.()
    }
  }

  const copyId = async (id: string) => {
    if (!id) return
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(id)
      } else {
        const input = document.createElement('textarea')
        input.value = id
        input.style.position = 'fixed'
        input.style.opacity = '0'
        document.body.appendChild(input)
        input.select()
        document.execCommand('copy')
        document.body.removeChild(input)
      }
      onlyMessage($t('Protocol.list.copiedId'), 'success')
    } catch {
      onlyMessage($t('Protocol.list.copyFailed'), 'error')
    }
  }

  const getActions = (record: Partial<Record<string, any>>): ProtocolTableAction[] => {
    if (!record) return []
    const displayName = getI18nText(record, 'name') || record.name || record.id || ''
    return [
      {
        key: 'update',
        text: $t('Protocol.index.437945-5'),
        tooltip: { title: $t('Protocol.index.437945-5') },
        icon: 'EditOutlined',
        common: true,
        onClick: () => handleEdit(record),
      },
      {
        key: 'delete',
        text: $t('Protocol.index.437945-6'),
        tooltip: { title: $t('Protocol.index.437945-6') },
        icon: 'DeleteOutlined',
        danger: true,
        separated: true,
        popConfirm: {
          title: $t('Protocol.list.deleteConfirm', [displayName]),
          onConfirm: async () => {
            try {
              const res: any = await remove(String(record.id))
              if (isProtocolResponseSuccess(res)) {
                onlyMessage($t('Protocol.index.437945-8'), 'success')
                tableRef.value?.reload?.()
              } else {
                onlyMessage(res?.message || $t('Protocol.list.deleteFailed'), 'error')
              }
              return res
            } catch (error: any) {
              onlyMessage(error?.message || $t('Protocol.list.deleteFailed'), 'error')
              return undefined
            }
          },
        },
      },
    ]
  }

  watch(
    () => route.query?.q,
    () => {
      restoreQueryFromRoute()
    },
    { immediate: true },
  )

  watch(
    () => route.query?.save,
    (value) => {
      if (value === 'true' && canCreate.value) {
        handleAdd()
      }
    },
    { immediate: true },
  )

  onActivated(() => {
    restoreQueryFromRoute()
  })

  return {
    tableRef,
    columns,
    filterFields,
    filterTerms,
    submittedTerms: submittedQueryTerms,
    defaultParams,
    tableParams,
    loadedSuccessfully,
    loadError,
    visible,
    current,
    typeLabel,
    normalizeProtocolType,
    getProtocolTypeTone,
    getProtocolPackageDisplay,
    getProtocolVersionDisplay,
    loadPage,
    handleRequestError,
    retryLoad,
    refresh,
    handleFilterChange,
    clearAllFilters,
    handleAdd,
    handleEdit,
    saveChange,
    copyId,
    getActions,
  }
}
