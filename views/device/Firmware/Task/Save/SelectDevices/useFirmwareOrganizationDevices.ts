import { computed, onScopeDispose, ref, watch, type PropType, type ExtractPropTypes } from 'vue'
import { getTreeData_api } from '@jetlinks-web-core/api/system/department'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { queryDetailList } from '@device-manager-ui/api/firmware'
import type { ConditionFilterTerm, ConditionFilterLegacySearchPayload } from '@jetlinks-web-core/components/ConditionFilter'
import { isFirmwareApiSuccess } from '../../../firmwareShared'
import type { FirmwareQuery } from '../../firmwareTaskTypes'

export const FirmwareOrganizationDevicesProps = {
  productId: { type: String, default: '' },
  data: { type: Array as PropType<ConditionFilterTerm[]>, default: () => [] },
} as const
export type FirmwareOrganizationDevicesProps = ExtractPropTypes<typeof FirmwareOrganizationDevicesProps>

/** 组织选择只确认当前产品内有设备的组织，计数读取拒绝旧组织响应。 */
export function useFirmwareOrganizationDevices(props: Readonly<FirmwareOrganizationDevicesProps>) {
  const { t: $t } = useI18n()
  const _selectedRowKeys = ref<string[]>([])
  const deviceCount = ref<number>()
  const params = ref<FirmwareQuery>({})
  const tableRef = ref<{ reload?: () => void }>()
  const loading = ref(false)
  const failed = ref(false)
  let version = 0
  let disposed = false

  const columns = computed(() => [
    { title: $t('Save.index.902471-6'), dataIndex: 'name', key: 'name', search: { type: 'string' }, ellipsis: true },
    { title: $t('Search.Sort.467776-0'), dataIndex: 'sortIndex', key: 'sortIndex', width: 200 },
  ])

  function handleSearch(query: ConditionFilterLegacySearchPayload) {
    params.value = { ...query }
  }

  async function getDevice(ids: string[]) {
    const current = ++version
    deviceCount.value = undefined
    failed.value = false
    if (!ids[0] || !props.productId) {
      loading.value = false
      return
    }
    loading.value = true
    try {
      const response = (await queryDetailList(
        {
          terms: [
            { column: 'id$dim-assets', value: JSON.stringify({ assetType: 'device', targets: [{ type: 'org', id: ids[0] }] }) },
            { column: 'productId', value: props.productId, type: 'and' },
          ],
        },
        { permission: 'save' },
      )) as { status?: number; success?: boolean; result?: { total?: number } }
      if (disposed || current !== version) return
      if (!isFirmwareApiSuccess(response)) throw new Error('organization-device-count')
      deviceCount.value = typeof response.result?.total === 'number' ? response.result.total : 0
    } catch {
      if (!disposed && current === version) failed.value = true
    } finally {
      if (!disposed && current === version) loading.value = false
    }
  }

  function retryCount() {
    failed.value = false
    if (_selectedRowKeys.value.length) void getDevice(_selectedRowKeys.value)
    tableRef.value?.reload?.()
  }

  function handleTreeError() {
    if (!disposed) failed.value = true
  }

  function onChange(keys: (string | number)[]) {
    _selectedRowKeys.value = keys.map(String)
    void getDevice(_selectedRowKeys.value)
  }

  watch(() => props.data, (terms) => {
    const condition = terms[0]
    if (condition?.column !== 'id$dim-assets' || typeof condition.value !== 'string') return
    try {
      const parsed: unknown = JSON.parse(condition.value)
      if (!parsed || typeof parsed !== 'object' || !('targets' in parsed) || !Array.isArray(parsed.targets)) return
      const target = parsed.targets[0]
      _selectedRowKeys.value = target && typeof target.id === 'string' ? [target.id] : []
      void getDevice(_selectedRowKeys.value)
    } catch {
      failed.value = true
    }
  }, { immediate: true, deep: true })

  async function onSave(): Promise<string | false> {
    if (!loading.value && !failed.value && (deviceCount.value ?? 0) > 0 && _selectedRowKeys.value[0]) {
      return _selectedRowKeys.value[0]
    }
    onlyMessage($t('Save.SelectDevices.386303-19'), 'error')
    return false
  }

  onScopeDispose(() => {
    disposed = true
    version++
  })

  return {
    getTreeData_api,
    $t,
    columns,
    _selectedRowKeys,
    deviceCount,
    params,
    tableRef,
    handleSearch,
    handleTreeError,
    onChange,
    retryCount,
    onSave,
    failed,
    loading,
  }
}
