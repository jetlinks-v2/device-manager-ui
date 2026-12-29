import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { type ConditionFilterField, type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { extractRows, formatApiTime, iotDeviceDetailRealApi } from '../services/iotDeviceDetailReal.service'
import type { IotDevice } from '../types'
import { invalidRecordDescription } from '../../components/PropertyRules/invalidRecord'

interface InvalidDataRow {
  id: string
  createTime: string
  description: string
  value: string
}

interface TablePagination {
  current?: number
  pageSize?: number
}

/**
 * 管理设备详情无效数据的统一条件筛选与分页查询。
 *
 * 设备范围始终从详情上下文追加，筛选器只负责用户输入的字段条件。
 */
export function useIotDeviceInvalidData(getDevice: () => IotDevice) {
  const { t: $t } = useI18n()
  const loading = ref(false)
  const loadError = ref('')
  const rows = ref<InvalidDataRow[]>([])
  const total = ref(0)
  const totalKnown = ref(true)
  const pageCurrent = ref(1)
  const pageSize = ref(12)
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const submittedTerms = ref<ConditionFilterTerm[]>([])
  const filterCommonFields = ['description', 'value']
  const hasSearch = computed(() => submittedTerms.value.length > 0)
  let requestVersion = 0
  let disposed = false

  onScopeDispose(() => {
    disposed = true
    requestVersion += 1
  })

  const columns = computed(() => [
    {
      title: $t('IotDeviceDetail.runtime.time'),
      dataIndex: 'createTime',
      key: 'createTime',
      width: 190,
    },
    {
      title: $t('IotDeviceDetail.threshold.description'),
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
    },
    {
      title: $t('IotDeviceDetail.trace.value'),
      dataIndex: 'value',
      key: 'value',
      ellipsis: true,
    },
  ])

  const filterFields = computed<ConditionFilterField[]>(() => [
    { title: $t('IotDeviceDetail.runtime.time'), dataIndex: 'createTime', search: { type: 'date' } },
    { title: $t('IotDeviceDetail.threshold.description'), dataIndex: 'description', search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] } },
    { title: $t('IotDeviceDetail.trace.value'), dataIndex: 'value', search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] } },
  ])

  const pagination = computed(() => ({
    current: pageCurrent.value,
    pageSize: pageSize.value,
    total: total.value,
    showSizeChanger: true,
    showTotal: (value: number) => $t('IotDeviceDetail.common.count.item', { count: value }),
  }))

  async function loadRows() {
    const version = ++requestVersion
    const device = getDevice()
    const deviceId = device.id
    const isCurrent = () => !disposed && version === requestVersion && getDevice().id === deviceId
    if (!deviceId) {
      rows.value = []
      total.value = 0
      loadError.value = ''
      loading.value = false
      return
    }

    loading.value = true
    loadError.value = ''
    try {
      const resp: any = await iotDeviceDetailRealApi.queryInvalidData({
        pageIndex: pageCurrent.value - 1,
        pageSize: pageSize.value,
        sorts: [{ name: 'createTime', order: 'desc' }],
        terms: buildQueryTerms(deviceId),
      })
      if (!isCurrent()) return
      if (resp?.success === false || (resp?.status !== undefined && resp.status !== 200)) {
        throw new Error(resp?.message || $t('UnifiedDeviceList.loadFailed'))
      }
      const result = resp?.result ?? resp
      const nextRows = extractRows(result).map((item: any, index) => ({
        id: item.id || `${item.createTime || index}-${item.thingId || deviceId}`,
        createTime: formatApiTime(item.createTime),
        description: invalidRecordDescription(item, $t),
        value: item.value == null || item.value === '' ? '--' : String(item.value),
      }))
      const rawTotal = result?.total ?? result?.page?.total
      const hasKnownTotal = rawTotal !== undefined && rawTotal !== null && rawTotal !== '' && Number.isFinite(Number(rawTotal))
      const resolvedPageIndex = Number(result?.pageIndex ?? pageCurrent.value - 1)
      const resolvedPageSize = Number(result?.pageSize ?? pageSize.value) || 12
      if (!nextRows.length && pageCurrent.value > 1) {
        const fallbackPage = hasKnownTotal
          ? Math.max(1, Math.ceil(Number(rawTotal) / resolvedPageSize))
          : pageCurrent.value - 1
        const nextPage = Math.min(pageCurrent.value - 1, fallbackPage)
        if (nextPage < pageCurrent.value) {
          pageCurrent.value = nextPage
          void loadRows()
          return
        }
      }
      rows.value = nextRows
      totalKnown.value = hasKnownTotal
      total.value = hasKnownTotal
        ? Number(rawTotal)
        : nextRows.length >= resolvedPageSize
          ? (resolvedPageIndex + 2) * resolvedPageSize
          : resolvedPageIndex * resolvedPageSize + nextRows.length
    } catch (error) {
      if (!isCurrent()) return
      rows.value = []
      total.value = 0
      totalKnown.value = true
      loadError.value = error instanceof Error ? error.message : $t('UnifiedDeviceList.loadFailed')
    } finally {
      if (isCurrent()) loading.value = false
    }
  }

  function buildQueryTerms(deviceId: string) {
    // change 事件已输出可直接请求的条件，不能再次转换 like 条件以免重复转义通配符。
    return [
      {
        terms: [{ column: 'thingId', value: deviceId, termType: 'eq' }],
        type: 'and',
      },
      ...submittedTerms.value,
    ]
  }

  function onPageChange(page: number, size: number) {
    pageCurrent.value = page
    pageSize.value = size
    void loadRows()
  }

  function onTableChange(nextPagination: TablePagination) {
    onPageChange(Number(nextPagination.current ?? 1), Number(nextPagination.pageSize ?? pageSize.value))
  }

  function handleSearch(payload: { terms: ConditionFilterTerm[] }) {
    submittedTerms.value = payload.terms
    pageCurrent.value = 1
    void loadRows()
  }

  function retry() {
    void loadRows()
  }

  watch(
    () => getDevice().id,
    () => {
      pageCurrent.value = 1
      rows.value = []
      total.value = 0
      loadError.value = ''
      void loadRows()
    },
    { immediate: true },
  )

  return {
    columns,
    filterCommonFields,
    filterFields,
    filterTerms,
    handleSearch,
    hasSearch,
    loadError,
    loading,
    onPageChange,
    onTableChange,
    pageCurrent,
    pageSize,
    pagination,
    retry,
    rows,
    total,
    totalKnown,
  }
}
