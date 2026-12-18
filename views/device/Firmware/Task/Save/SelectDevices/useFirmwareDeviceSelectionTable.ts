import { computed, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import { queryDetailList } from '@device-manager-ui/api/firmware'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import { onlyMessage } from '@jetlinks-web/utils'
import { useRouteQuery } from '@vueuse/router/index'
import type { ConditionFilterTerm, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareQuery, FirmwareDeviceChoice } from '../../firmwareTaskTypes'
import { firmwareDeviceColumns, firmwareSelectionTerms, firmwareProductScope, useFirmwareRowSelection } from '../firmwareDeviceSelection'
export const FirmwareDeviceSelectionTableProps = { type: { type: String, default: 'Self' }, data: { type: Array as PropType<ConditionFilterTerm[]>, default: () => [] }, productId: { type: String, default: '' } } as const
export type FirmwareDeviceSelectionTableProps = ExtractPropTypes<typeof FirmwareDeviceSelectionTableProps>
export type FirmwareDeviceSelectionTableEvents = ['update:modelValue', 'change']

/** 显式设备与查询范围两种选择保持独立返回契约，沿原 URL 搜索回显。 */
export function useFirmwareDeviceSelectionTable(props: Readonly<FirmwareDeviceSelectionTableProps>, _emit: SetupContext<FirmwareDeviceSelectionTableEvents>['emit']) {
  const { t: $t } = useI18n(), selection = useFirmwareRowSelection()
  const params = ref<FirmwareQuery>({}), tableRef = ref<{ dataSource?: FirmwareDeviceChoice[] }>()
  const search = useRouteQuery('q'), searchTarget = useRouteQuery('target')
  const defaultParams = computed(() => firmwareProductScope(props.productId)), columns = computed(() => firmwareDeviceColumns($t))
  const statusMap = new Map<string, 'processing' | 'error' | 'warning'>([['online', 'processing'], ['offline', 'error'], ['notActive', 'warning']])
  function handleSearch(query: ConditionFilterLegacySearchPayload) { params.value = { terms: firmwareSelectionTerms(query.terms || []) } }
  function tableRequest(query: FirmwareQuery) { return queryDetailList(query, { permission: 'save' }) }
  watch(() => props.data, value => {
    if (!value.length) return
    if (value[0]?.column === 'id' && Array.isArray(value[0].value)) selection._selectedRowKeys.value = value[0].value.filter((id: unknown): id is string => typeof id === 'string')
    else { search.value = encodeURI(JSON.stringify({ val: value })); searchTarget.value = 'firmware-search-select-device' + props.type }
  }, { immediate: true, deep: true })
  async function onSave(): Promise<string[] | FirmwareQuery | false> {
    if (props.type === 'Self' && selection._selectedRowKeys.value.length) return [...selection._selectedRowKeys.value]
    if (props.type === 'All' && tableRef.value?.dataSource?.length) return { ...params.value }
    onlyMessage($t('Save.SelectDevices.386303-19'), 'error'); return false
  }
  return { ...selection, dayjs, $t, params, tableRef, search, defaultParams, statusMap, columns, handleSearch, onSave, tableRequest }
}
