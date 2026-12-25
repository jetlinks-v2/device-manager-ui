import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { queryDetailList } from '@device-manager-ui/api/firmware'
import type { ConditionFilterTerm, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import { isFirmwareApiSuccess } from '../../../firmwareShared'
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
  let disposed = false

  const defaultParams = computed(() => firmwareProductScope(props.productId))
  const columns = computed(() => firmwareDeviceColumns($t))
  const statusMap = new Map<string, 'processing' | 'error' | 'warning'>([
    ['online', 'processing'],
    ['offline', 'error'],
    ['notActive', 'warning'],
  ])

  function handleSearch(query: ConditionFilterLegacySearchPayload) {
    loadError.value = false
    params.value = { terms: firmwareSelectionTerms(query.terms || []) }
  }

  async function tableRequest(query: FirmwareQuery) {
    loadError.value = false
    const response = (await queryDetailList(query, { permission: 'save' })) as { status?: number; success?: boolean; message?: string }
    if (!isFirmwareApiSuccess(response)) {
      if (!disposed) loadError.value = true
      throw new Error(response?.message || 'firmware-device-query-failed')
    }
    return response
  }

  function handleRequestError() {
    if (!disposed) loadError.value = true
  }

  function handleRetry() {
    loadError.value = false
    tableRef.value?.reload?.()
  }

  function formatTime(value?: number | string) {
    if (!value) return $t('comm.table.empty-2')
    const parsed = dayjs(value)
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : $t('comm.table.empty-2')
  }

  watch(() => props.data, (value) => {
    if (!value.length) return
    if (value[0]?.column === 'id' && Array.isArray(value[0].value)) {
      selection._selectedRowKeys.value = value[0].value.filter((id: unknown): id is string => typeof id === 'string')
    } else if (props.type === 'All') {
      params.value = { terms: firmwareSelectionTerms(value) }
    }
  }, { immediate: true, deep: true })

  async function onSave(): Promise<string[] | FirmwareQuery | false> {
    if (props.type === 'Self' && selection._selectedRowKeys.value.length) return [...selection._selectedRowKeys.value]
    if (props.type === 'All' && tableRef.value?.dataSource?.length) return { ...params.value }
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
