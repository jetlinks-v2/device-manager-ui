import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes } from 'vue'
import { getTreeData_api } from '@jetlinks-web-core/api/system/department'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { queryDetailList } from '@device-manager-ui/api/firmware'
import type { ConditionFilterTerm, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import type { FirmwareQuery } from '../../firmwareTaskTypes'
export const FirmwareOrganizationDevicesProps = { productId: { type: String, default: '' }, data: { type: Array as PropType<ConditionFilterTerm[]>, default: () => [] } } as const
export type FirmwareOrganizationDevicesProps = ExtractPropTypes<typeof FirmwareOrganizationDevicesProps>

/** 组织选择只确认当前产品内有设备的组织，计数读取拒绝旧组织响应。 */
export function useFirmwareOrganizationDevices(props: Readonly<FirmwareOrganizationDevicesProps>) {
  const { t: $t } = useI18n(), _selectedRowKeys = ref<string[]>([]), deviceCount = ref(0), params = ref<FirmwareQuery>({})
  const loading = ref(false), failed = ref(false)
  let version = 0, disposed = false
  const columns = computed(() => [{ title: $t('Save.index.902471-6'), dataIndex: 'name', key: 'name', search: { type: 'string' }, ellipsis: true }, { title: $t('Search.Sort.467776-0'), dataIndex: 'sortIndex', key: 'sortIndex', width: 200 }])
  function handleSearch(query: ConditionFilterLegacySearchPayload) { params.value = { ...query } }
  async function getDevice(ids: string[]) {
    const current = ++version
    deviceCount.value = 0
    if (!ids[0] || !props.productId) return
    loading.value = true; failed.value = false
    try {
      const response = await queryDetailList({ terms: [
        { column: 'id$dim-assets', value: JSON.stringify({ assetType: 'device', targets: [{ type: 'org', id: ids[0] }] }) },
        { column: 'productId', value: props.productId, type: 'and' },
      ] }, { permission: 'save' })
      if (disposed || current !== version) return
      if (!response.success) throw new Error('organization-device-count')
      deviceCount.value = response.result?.total || 0
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function onChange(keys: (string | number)[]) { _selectedRowKeys.value = keys.map(String); void getDevice(_selectedRowKeys.value) }
  watch(() => props.data, terms => {
    const condition = terms[0]
    if (condition?.column !== 'id$dim-assets' || typeof condition.value !== 'string') return
    try {
      const parsed: unknown = JSON.parse(condition.value)
      if (!parsed || typeof parsed !== 'object' || !('targets' in parsed) || !Array.isArray(parsed.targets)) return
      const target = parsed.targets[0]
      _selectedRowKeys.value = target && typeof target.id === 'string' ? [target.id] : []
      void getDevice(_selectedRowKeys.value)
    } catch { failed.value = true }
  }, { immediate: true, deep: true })
  async function onSave(): Promise<string | false> {
    if (!loading.value && deviceCount.value > 0 && _selectedRowKeys.value[0]) return _selectedRowKeys.value[0]
    onlyMessage($t('Save.SelectDevices.386303-19'), 'error'); return false
  }
  onScopeDispose(() => { disposed = true; version++ })
  return { getTreeData_api, $t, columns, _selectedRowKeys, deviceCount, params, handleSearch, onChange, onSave, failed, loading }
}
