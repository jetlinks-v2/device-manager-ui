import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { queryDetailList } from '@device-manager-ui/api/firmware'
import type { ProTableRequestContext } from '@jetlinks-web-core/components'
import type { ConditionFilterTerm, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import { isFirmwareApiSuccess, type FirmwareApiEnvelope } from '../../../firmwareShared'
import type { FirmwareQuery, FirmwareDeviceChoice } from '../../firmwareTaskTypes'
import { firmwareDeviceColumns, firmwareSelectionTerms, firmwareProductScope, useFirmwareRowSelection } from '../firmwareDeviceSelection'

export const FirmwareDeviceSelectionTableProps = {
  type: { type: String, default: 'Self' },
  data: { type: Array as PropType<ConditionFilterTerm[]>, default: () => [] },
  productId: { type: String, default: '' },
} as const
export type FirmwareDeviceSelectionTableProps = ExtractPropTypes<typeof FirmwareDeviceSelectionTableProps>
export type FirmwareDeviceSelectionTableEvents = ['update:modelValue', 'change']

/** 显式设备与查询范围两种选择保持独立返回契约，筛选态限定在弹窗会话内不污染主路由 URL。 */
export function useFirmwareDeviceSelectionTable(
  props: Readonly<FirmwareDeviceSelectionTableProps>,
  _emit: SetupContext<FirmwareDeviceSelectionTableEvents>['emit'],
) {
  const { t: $t } = useI18n()
  const selection = useFirmwareRowSelection()
  const params = ref<FirmwareQuery>({})
  const tableRef = ref<{ dataSource?: FirmwareDeviceChoice[]; reload?: () => void }>()
  const loadError = ref(false)
  const requesting = ref(false)
  const hasVerifiedData = ref(false)
  let queryGeneration = 0
  let disposed = false

  const defaultParams = computed(() => firmwareProductScope(props.productId))
  const columns = computed(() => firmwareDeviceColumns($t))
  const statusMap = new Map<string, 'processing' | 'error' | 'warning'>([
    ['online', 'processing'],
    ['offline', 'error'],
    ['notActive', 'warning'],
  ])

  // ProTable 在参数变更到请求完成前可能仍展示旧行，不能据此确认新的升级范围。
  function invalidateQuery() {
    queryGeneration++
    hasVerifiedData.value = false
    requesting.value = false
    loadError.value = false
  }

  function handleSearch(query: ConditionFilterLegacySearchPayload) {
    invalidateQuery()
    params.value = { terms: firmwareSelectionTerms(query.terms || []) }
  }

  async function tableRequest(query: FirmwareQuery, context?: ProTableRequestContext) {
    invalidateQuery()
    const current = queryGeneration
    const signal = context?.signal
    const isCurrent = () => !disposed && current === queryGeneration && !signal?.aborted
    requesting.value = true
    try {
      const response = await queryDetailList(query, { permission: 'save' }, { signal }) as FirmwareApiEnvelope
      if (!isFirmwareApiSuccess(response)) {
        if (isCurrent()) loadError.value = true
        return { success: false, result: { data: [], total: 0 } }
      }
      if (isCurrent()) hasVerifiedData.value = true
      return { ...response, success: true }
    } catch (error) {
      const cause = error as { name?: string; code?: string } | null
      const canceled = cause?.name === 'AbortError' || cause?.name === 'CanceledError' || cause?.code === 'ERR_CANCELED'
      if (isCurrent() && !canceled) loadError.value = true
      // 由 ProTable 统一忽略取消异常，其他异常进入 request-error。
      throw error
    } finally {
      if (!disposed && current === queryGeneration) requesting.value = false
    }
  }

  function handleRequestError() {
    if (disposed) return
    hasVerifiedData.value = false
    loadError.value = true
  }

  function handleRetry() {
    invalidateQuery()
    tableRef.value?.reload?.()
  }

  function formatTime(value?: number | string) {
    if (!value) return $t('comm.table.empty-2')
    const parsed = dayjs(value)
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : $t('comm.table.empty-2')
  }

  watch([() => props.data, () => props.productId], ([value]) => {
    const selectedIds = value[0]?.column === 'id' && Array.isArray(value[0].value) ? value[0].value : undefined
    if (props.type === 'All') {
      invalidateQuery()
      // 自选设备的 ID 只用于勾选回显，不带入按条件选择的查询。
      params.value = value.length && !selectedIds ? { terms: firmwareSelectionTerms(value) } : {}
    } else if (selectedIds) {
      selection._selectedRowKeys.value = selectedIds.filter((id: unknown): id is string => typeof id === 'string')
    }
  }, { immediate: true, deep: true })

  async function onSave(): Promise<string[] | FirmwareQuery | false> {
    if (props.type === 'Self' && selection._selectedRowKeys.value.length) return [...selection._selectedRowKeys.value]
    if (
      props.type === 'All' && !disposed && !loadError.value && !requesting.value &&
      hasVerifiedData.value && tableRef.value?.dataSource?.length
    ) return { ...params.value }
    onlyMessage($t('Save.SelectDevices.386303-19'), 'error')
    return false
  }

  onScopeDispose(() => {
    disposed = true
  })

  return {
    ...selection,
    $t,
    params,
    tableRef,
    loadError,
    defaultParams,
    statusMap,
    columns,
    handleSearch,
    handleRequestError,
    handleRetry,
    formatTime,
    onSave,
    tableRequest,
  }
}
