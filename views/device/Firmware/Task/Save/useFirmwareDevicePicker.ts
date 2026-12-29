import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import { queryDetailListNoPaging, queryDetailList } from '../../../../../api/firmware'
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import type { ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareTaskRecord, FirmwareDeviceChoice, FirmwareQuery } from '../firmwareTaskTypes'
import { firmwareDeviceColumns, firmwareSelectionTerms, firmwareProductScope, useFirmwareRowSelection } from './firmwareDeviceSelection'
export const FirmwareDevicePickerProps = { data: { type: Object as PropType<FirmwareTaskRecord>, default: () => ({}) }, productId: { type: String, default: '' } } as const
export type FirmwareDevicePickerProps = ExtractPropTypes<typeof FirmwareDevicePickerProps>
export type FirmwareDevicePickerEvents = ['update:modelValue', 'change']

/** 旧设备选择入口保留 ID 返回值，编辑勾选与已确认选择分开，取消不修改确认值。 */
export function useFirmwareDevicePicker(props: Readonly<FirmwareDevicePickerProps>, emit: SetupContext<FirmwareDevicePickerEvents>['emit']) {
  const { t: $t } = useI18n(), selection = useFirmwareRowSelection(), params = ref<FirmwareQuery>({})
  const visible = ref(false), checkAllData = ref<string[]>([]), committed = ref<string[]>([]), names = ref(new Map<string, string>())
  const loading = ref(false), failed = ref(false)
  let version = 0, disposed = false, hydratedId = ''
  const columns = computed(() => firmwareDeviceColumns($t)), defaultParams = computed(() => ({ ...firmwareProductScope(props.productId), context: { includeTags: false, includeBind: false, includeRelations: false } }))
  const statusMap = new Map<string, 'processing' | 'error' | 'warning'>([['online', 'processing'], ['offline', 'error'], ['notActive', 'warning']])
  const state = computed(() => ({ checkAll: !!checkAllData.value.length && selection._selectedRowKeys.value.length === checkAllData.value.length, indeterminate: !!selection._selectedRowKeys.value.length && selection._selectedRowKeys.value.length < checkAllData.value.length }))
  const checkLable = computed(() => committed.value.map(id => names.value.get(id) || id).join(','))
  async function loadChoices() {
    const current = ++version
    loading.value = true; failed.value = false
    try {
      const response = await queryDetailListNoPaging({ ...defaultParams.value, paging: false })
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('firmware-devices')
      const rows: FirmwareDeviceChoice[] = response.result || []
      checkAllData.value = rows.map(row => row.id); names.value = new Map(rows.map(row => [row.id, row.name || row.id]))
      if (props.data.id && hydratedId !== props.data.id) { hydratedId = props.data.id; committed.value = [...(props.data.deviceId || [])]; selection._selectedRowKeys.value = [...committed.value]; emit('update:modelValue', committed.value) }
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function onCheckAllChange(event: { target: { checked: boolean } }) { selection._selectedRowKeys.value = event.target.checked ? [...checkAllData.value] : [] }
  function handleOk() { committed.value = [...selection._selectedRowKeys.value]; emit('update:modelValue', [...committed.value]); visible.value = false }
  function onVisible() { if (!props.data.view) { selection._selectedRowKeys.value = [...committed.value]; visible.value = true } }
  function handleCancel() { visible.value = false; selection._selectedRowKeys.value = [] }
  function handleSearch(query: ConditionFilterLegacySearchPayload) { params.value = { terms: firmwareSelectionTerms(query.terms || []) } }
  watch(() => props.productId, () => { void loadChoices() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { ...selection, queryDetailList, dayjs, $t, params, visible, state, checkAllData, checkLable, defaultParams, statusMap, columns,
    onCheckAllChange, handleOk, onVisible, handleCancel, handleSearch, loading, failed, loadChoices }
}
