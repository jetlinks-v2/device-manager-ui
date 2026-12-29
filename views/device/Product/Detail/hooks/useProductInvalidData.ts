import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryInvalidData } from '@device-manager-ui/api/rule-engine/log'
import { invalidRecordDescription } from '../../../components/PropertyRules/invalidRecord'
import { useProductStore } from '@device-manager-ui/store/product'
import { extractRows, formatApiTime } from '@device-manager-ui/utils/managementRecords'

interface ProductInvalidSource {
  id?: string
  createTime?: string | number
  thingId?: string
  thingName?: string
  value?: unknown
  [key: string]: unknown
}

interface ProductInvalidDataRow {
  id: string
  createTime: string
  thingName: string
  description: string
  value: string
}

interface ProductInvalidFilters {
  createTime?: [string, string]
  thingName?: string
  value?: string
}

/** 产品领域的状态和请求由 hook 统一持有，组件只组合展示。 */
export function useProductInvalidData() {
  const { t: $t } = useI18n()
  const productStore = useProductStore()
  const tableRef = ref<{ reload?: () => void }>()
  const failed = ref(false)
  const loadedSuccessfully = ref(false)
  const totalKnown = ref(true)
  const filters = ref<ProductInvalidFilters>({})
  const submittedFilters = ref<ProductInvalidFilters>({})
  const searchRevision = ref(0)
  let active = true
  let disposed = false

  const columns = computed(() => [
    { title: $t('Invalid.index.031367-1'), dataIndex: 'createTime', key: 'createTime', scopedSlots: true, width: 190 },
    { title: $t('Invalid.index.031367-4'), dataIndex: 'thingName', key: 'thingName', scopedSlots: true, ellipsis: true, width: 180 },
    { title: $t('Invalid.index.031367-2'), dataIndex: 'description', key: 'description', scopedSlots: true, ellipsis: true },
    { title: $t('Invalid.index.031367-3'), dataIndex: 'value', key: 'value', scopedSlots: true, ellipsis: true },
  ])

  const hasSubmittedFilters = computed(() =>
    Boolean(
      submittedFilters.value.createTime?.length ||
      submittedFilters.value.thingName?.trim() ||
      submittedFilters.value.value?.trim(),
    ),
  )

  const tableParams = computed(() => ({
    _productId: productStore.current?.id || '',
    _rev: searchRevision.value,
  }))

  function cloneFilters(source: ProductInvalidFilters): ProductInvalidFilters {
    return {
      createTime: source.createTime ? [source.createTime[0], source.createTime[1]] : undefined,
      thingName: source.thingName,
      value: source.value,
    }
  }

  function buildTerms(productId: string) {
    const terms: { column?: string; value?: unknown; termType?: string; type?: string; terms?: { column: string; value: string; termType: string }[] }[] = [{
      terms: [{ column: 'templateId', value: productId, termType: 'eq' }],
      type: 'and',
    }]
    const keywordFields = ['thingName', 'value'] as const
    keywordFields.forEach((field) => {
      const keyword = submittedFilters.value[field]?.trim()
      if (keyword) terms.push({ column: field, value: keyword, termType: 'like' })
    })
    if (submittedFilters.value.createTime?.length) {
      const [from, to] = submittedFilters.value.createTime
      terms.push({ column: 'createTime', value: from, termType: 'gte' })
      terms.push({ column: 'createTime', value: to, termType: 'lte' })
    }
    return terms
  }

  /** Queries invalid payloads under the current product and retains the original product-wide device name filter. */
  async function queryRows(queryParams: Record<string, unknown>, context?: { signal?: AbortSignal }) {
    const productId = productStore.current?.id
    const pageIndex = Number(queryParams.pageIndex ?? 0)
    const pageSize = Number(queryParams.pageSize ?? 12)
    if (!productId || !active) {
      return {
        success: true,
        result: { data: [], total: 0, pageIndex, pageSize },
      }
    }
    if (!disposed && !context?.signal?.aborted) {
      failed.value = false
    }
    const resp = await queryInvalidData({
      pageIndex,
      pageSize,
      sorts: [{ name: 'createTime', order: 'desc' }],
      terms: buildTerms(productId),
    })
    if (resp?.status !== 200 || resp?.success === false) {
      throw new Error(resp?.message || 'invalid-data')
    }
    const result = resp?.result ?? resp
    const nextRows: ProductInvalidDataRow[] = extractRows<ProductInvalidSource>(result).map((item, index) => ({
      id: item.id || `${item.createTime || index}-${item.thingId || productId}`,
      createTime: formatApiTime(item.createTime),
      thingName: item.thingName || item.thingId || '--',
      description: invalidRecordDescription(item, $t),
      value: item.value == null || item.value === '' ? '--' : String(item.value),
    }))
    const rawTotal = result?.total ?? result?.page?.total
    const hasKnownTotal = rawTotal !== undefined && rawTotal !== null && rawTotal !== '' && Number.isFinite(Number(rawTotal))
    const resolvedPageIndex = Number(result?.pageIndex ?? pageIndex)
    const resolvedPageSize = Number(result?.pageSize ?? pageSize) || 12
    // 未知总数时不伪造为 nextRows.length；满页时按下一页边界提供翻页，并通过 totalKnown=false 隐藏总数文案。
    const paginationTotal = hasKnownTotal
      ? Number(rawTotal)
      : nextRows.length >= resolvedPageSize
        ? (resolvedPageIndex + 2) * resolvedPageSize
        : resolvedPageIndex * resolvedPageSize + nextRows.length
    if (!disposed && active && !context?.signal?.aborted) {
      totalKnown.value = hasKnownTotal
      loadedSuccessfully.value = true
      failed.value = false
    }
    return {
      success: true,
      result: {
        data: nextRows,
        total: paginationTotal,
        pageIndex: resolvedPageIndex,
        pageSize: resolvedPageSize,
      },
    }
  }

  function handleRequestError() {
    if (!disposed && active) failed.value = true
  }

  function loadRows() {
    failed.value = false
    tableRef.value?.reload?.()
  }

  function search() {
    failed.value = false
    submittedFilters.value = cloneFilters(filters.value)
    searchRevision.value += 1
  }

  function resetSearch() {
    filters.value = {}
    search()
  }

  watch(
    () => productStore.current?.id,
    () => {
      loadedSuccessfully.value = false
      failed.value = false
      totalKnown.value = true
      filters.value = {}
      submittedFilters.value = {}
    },
  )

  onDeactivated(() => {
    active = false
  })
  onActivated(() => {
    if (!active) {
      active = true
      loadRows()
    }
  })
  onScopeDispose(() => {
    disposed = true
    active = false
  })

  return {
    $t,
    tableRef,
    failed,
    loadedSuccessfully,
    totalKnown,
    columns,
    tableParams,
    filters,
    hasSubmittedFilters,
    queryRows,
    handleRequestError,
    search,
    resetSearch,
    loadRows,
  }
}
