import { computed, ref, type ExtractPropTypes, type PropType } from 'vue'
import { queryDetailList } from '@device-manager-ui/api/firmware'
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import type { ConditionFilterTerm, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareQuery } from '../../firmwareTaskTypes'
import { firmwareDeviceColumns, firmwareSelectionTerms, firmwareProductScope, useFirmwareRowSelection } from '../firmwareDeviceSelection'
export const FirmwareCandidateDevicesProps = { data: { type: Array as PropType<ConditionFilterTerm[]>, default: () => [] }, productId: { type: String, default: '' } } as const
export type FirmwareCandidateDevicesProps = ExtractPropTypes<typeof FirmwareCandidateDevicesProps>

/** 保留旧候选表格入口，列、版本条件和选择操作与固件选择器复用。 */
export function useFirmwareCandidateDevices(props: Readonly<FirmwareCandidateDevicesProps>) {
  const { t: $t } = useI18n(), selection = useFirmwareRowSelection(), params = ref<FirmwareQuery>({})
  const checkAllData = ref<string[]>([])
  const state = computed(() => ({ checkAll: !!checkAllData.value.length && selection._selectedRowKeys.value.length === checkAllData.value.length, indeterminate: !!selection._selectedRowKeys.value.length && selection._selectedRowKeys.value.length < checkAllData.value.length }))
  const columns = computed(() => firmwareDeviceColumns($t)), defaultParams = computed(() => ({ ...firmwareProductScope(props.productId), context: { includeTags: false, includeBind: false, includeRelations: false } }))
  const statusMap = new Map<string, 'processing' | 'error' | 'warning'>([['online', 'processing'], ['offline', 'error'], ['notActive', 'warning']])
  function handleSearch(query: ConditionFilterLegacySearchPayload) { params.value = { terms: firmwareSelectionTerms(query.terms || []) } }
  function onCheckAllChange(event: { target: { checked: boolean } }) { selection._selectedRowKeys.value = event.target.checked ? [...checkAllData.value] : [] }
  return { ...selection, queryDetailList, dayjs, $t, statusMap, columns, params, state, checkAllData, defaultParams, handleSearch, onCheckAllChange }
}
