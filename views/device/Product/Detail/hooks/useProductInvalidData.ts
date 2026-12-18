import { computed, onDeactivated, onActivated, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryInvalidData } from '@device-manager-ui/api/rule-engine/log'
import { invalidRecordDescription } from '../../../components/PropertyRules/invalidRecord'
import { useProductStore } from '@device-manager-ui/store/product'
import { extractRows, formatApiTime } from '@device-manager-ui/utils/managementRecords'

/** 产品领域的状态和请求由 hook 统一持有，组件只组合展示。 */
export function useProductInvalidData() {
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

const { t: $t } = useI18n()
const productStore = useProductStore()
const loading = ref(false)
const failed = ref(false)
let version = 0, active = true
const rows = ref<ProductInvalidDataRow[]>([])
const total = ref(0)
const pageCurrent = ref(1)
const pageSize = ref(10)
const filters = ref<{
  createTime?: [string, string]
  thingName?: string
  value?: string
}>({})

const columns = computed(() => [
  { title: $t('Invalid.index.031367-1'), dataIndex: 'createTime', key: 'createTime', width: 190 },
  { title: $t('Invalid.index.031367-4'), dataIndex: 'thingName', key: 'thingName', ellipsis: true, width: 180 },
  { title: $t('Invalid.index.031367-2'), dataIndex: 'description', key: 'description', ellipsis: true },
  { title: $t('Invalid.index.031367-3'), dataIndex: 'value', key: 'value', ellipsis: true },
])

const pagination = computed(() => ({
  current: pageCurrent.value,
  pageSize: pageSize.value,
  total: total.value,
  showSizeChanger: true,
  showTotal: (value: number) => $t('IotDeviceDetail.common.count.item', { count: value }),
}))

/** Queries invalid payloads under the current product and retains the original product-wide device name filter. */
async function loadRows() {
  const current = ++version
  const productId = productStore.current?.id
  if (!productId) {
    rows.value = []
    total.value = 0
    return
  }
  if (!active) return
  loading.value = true
  failed.value = false
  try {
    const resp = await queryInvalidData({
      pageIndex: pageCurrent.value - 1,
      pageSize: pageSize.value,
      sorts: [{ name: 'createTime', order: 'desc' }],
      terms: buildTerms(productId),
    })
    if (current !== version || !active) return
    if (resp.status !== 200) throw new Error('invalid-data')
    const result = resp?.result ?? resp
    const nextRows = extractRows<ProductInvalidSource>(result).map((item, index) => ({
      id: item.id || `${item.createTime || index}-${item.thingId || productId}`,
      createTime: formatApiTime(item.createTime),
      thingName: item.thingName || item.thingId || '--',
      description: invalidRecordDescription(item, $t),
      value: item.value == null || item.value === '' ? '--' : String(item.value),
    }))
    rows.value = nextRows
    total.value = Number(result?.total ?? result?.page?.total ?? nextRows.length)
  } catch {
    if (current === version && active) failed.value = true
  } finally {
    if (current === version && active) loading.value = false
  }
}

function buildTerms(productId: string) {
  const terms: { column?: string; value?: unknown; termType?: string; type?: string; terms?: { column: string; value: string; termType: string }[] }[] = [{
    terms: [{ column: 'templateId', value: productId, termType: 'eq' }],
    type: 'and',
  }]
  const keywordFields = ['thingName', 'value'] as const
  keywordFields.forEach((field) => {
    const keyword = filters.value[field]?.trim()
    if (keyword) terms.push({ column: field, value: keyword, termType: 'like' })
  })
  if (filters.value.createTime?.length) {
    const [from, to] = filters.value.createTime
    terms.push({ column: 'createTime', value: from, termType: 'gte' })
    terms.push({ column: 'createTime', value: to, termType: 'lte' })
  }
  return terms
}

function onTableChange(nextPagination: { current?: number; pageSize?: number }) {
  pageCurrent.value = Number(nextPagination?.current ?? 1)
  pageSize.value = Number(nextPagination?.pageSize ?? pageSize.value)
  void loadRows()
}

function search() {
  pageCurrent.value = 1
  void loadRows()
}

function resetSearch() {
  filters.value = {}
  search()
}

watch(
  () => productStore.current?.id,
  () => {
    pageCurrent.value = 1
    rows.value = []
    total.value = 0
    void loadRows()
  },
  { immediate: true },
)
onDeactivated(() => { active = false; version++; loading.value = false })
onActivated(() => { if (!active) { active = true; void loadRows() } })
onScopeDispose(() => { active = false; version++ })
return { $t, failed, loading, rows, columns, pagination, filters, search, resetSearch, onTableChange, loadRows }
}
